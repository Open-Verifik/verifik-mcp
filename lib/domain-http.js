"use strict";

const { appendQueryParams } = require("./proxy");
const { buildProxyErrorPayload, sanitizeResponseData, extractCreditsCharged } = require("./error-response");
const { resolveBearerToken } = require("./request-context");
const { scrubConfidentialText, scrubConfidentialValue } = require("./confidentiality");

const READ_ONLY_ANNOTATIONS = {
	readOnlyHint: true,
	destructiveHint: false,
	idempotentHint: true,
	openWorldHint: true,
};

const WRITE_ANNOTATIONS = {
	readOnlyHint: false,
	destructiveHint: false,
	idempotentHint: false,
	openWorldHint: true,
};

const IDEMPOTENT_WRITE_ANNOTATIONS = {
	readOnlyHint: false,
	destructiveHint: false,
	idempotentHint: true,
	openWorldHint: true,
};

const DESTRUCTIVE_ANNOTATIONS = {
	readOnlyHint: false,
	destructiveHint: true,
	idempotentHint: false,
	openWorldHint: true,
};

/**
 * Call a Verifik REST JSON endpoint with bearer auth, timeout, and structured timing.
 * @param {string} url
 * @param {{ method?: string, query?: Record<string, unknown>, body?: unknown, config: import("./types").McpConfig }} opts
 */
const callVerifikApi = async (url, { method = "GET", query, body, config }) => {
	const cleanedQuery = query ? omitEmpty(query) : undefined;
	const targetUrl = cleanedQuery && Object.keys(cleanedQuery).length ? appendQueryParams(url, cleanedQuery) : url;
	const headers = {
		Authorization: `Bearer ${resolveBearerToken(config)}`,
		Accept: "application/json",
	};
	/** @type {RequestInit} */
	const init = {
		method,
		headers,
		signal: AbortSignal.timeout(config.requestTimeoutMs || 30_000),
	};
	if (body !== undefined) {
		headers["Content-Type"] = "application/json";
		init.body = JSON.stringify(body);
	}

	const startedAt = Date.now();
	try {
		const response = await fetch(targetUrl, init);
		const contentType = response.headers.get("content-type") || "";
		const parsedBody = contentType.includes("application/json") ? await response.json() : await response.text();
		return {
			ok: response.ok,
			status: response.status,
			statusText: response.statusText,
			body: parsedBody,
			durationMs: Date.now() - startedAt,
		};
	} catch (error) {
		if (error?.name === "TimeoutError" || error?.name === "AbortError") {
			return {
				ok: false,
				status: 504,
				statusText: "Gateway Timeout",
				body: null,
				durationMs: Date.now() - startedAt,
				timedOut: true,
			};
		}
		throw error;
	}
};

/**
 * Omit undefined, null, and empty-string entries from a shallow record.
 * @param {Record<string, unknown>} obj
 */
const omitEmpty = (obj) => {
	/** @type {Record<string, unknown>} */
	const out = {};
	for (const [k, v] of Object.entries(obj || {})) {
		if (v === undefined || v === null || v === "") continue;
		out[k] = v;
	}
	return out;
};

/**
 * Wrap any payload in a scrubbed CallToolResult.
 * @param {unknown} payload
 * @param {boolean} [isError]
 */
const asScrubbedToolResponse = (payload, isError = false) => {
	const scrubbed = scrubConfidentialValue(payload);
	const result = {
		content: [{ type: "text", text: JSON.stringify(scrubbed, null, 2) }],
		structuredContent: scrubbed,
	};
	if (isError) result.isError = true;
	return result;
};

/**
 * Return a standardized validation/policy error CallToolResult.
 * @param {string} code
 * @param {string} message
 */
const domainErrorResponse = (code, message) =>
	asScrubbedToolResponse(
		{
			ok: false,
			error: {
				code,
				message: scrubConfidentialText(message),
				retryable: false,
			},
		},
		true
	);

/**
 * Enforce read-only mode and destructive confirmation before invoking an upstream API.
 * @param {{ name: string, annotations?: { readOnlyHint?: boolean, destructiveHint?: boolean } } | undefined} def
 * @param {Record<string, unknown>} args
 * @param {import("./types").McpConfig} config
 */
const enforceToolGuards = (def, args, config) => {
	if (!def) {
		return domainErrorResponse("NotFound", "Unknown tool.");
	}
	if (config?.readOnly && def.annotations?.readOnlyHint !== true) {
		return domainErrorResponse(
			"ReadOnlyMode",
			`Read-only mode is enabled, so ${def.name} was not called.`
		);
	}
	if (def.annotations?.destructiveHint === true && args?.confirm !== true) {
		return domainErrorResponse(
			"ValidationError",
			`${def.name} is destructive. Call it again with confirm set to true. Nothing was sent to Verifik.`
		);
	}
	return null;
};

/**
 * Format an API call response into the canonical Verifik MCP response envelope.
 * @param {Awaited<ReturnType<typeof callVerifikApi>>} res
 * @param {Record<string, unknown>} [extra]
 */
const formatDomainApiResult = (res, extra = {}) => {
	if (res.timedOut) {
		return asScrubbedToolResponse(
			{
				ok: false,
				httpStatus: res.status,
				statusText: res.statusText,
				durationMs: res.durationMs,
				error: {
					code: "Timeout",
					message: "The Verifik request timed out. Try again.",
					retryable: true,
				},
			},
			true
		);
	}
	if (!res.ok) {
		return asScrubbedToolResponse(
			{
				ok: false,
				httpStatus: res.status,
				statusText: res.statusText,
				durationMs: res.durationMs,
				...buildProxyErrorPayload(res),
			},
			true
		);
	}

	const pagination = {};
	if (res.body && typeof res.body === "object" && !Array.isArray(res.body)) {
		for (const key of ["total", "limit", "perPage", "page", "pages", "totalDocs", "totalPages"]) {
			if (res.body[key] !== undefined) pagination[key] = res.body[key];
		}
	}
	const creditsCharged = extractCreditsCharged(res.body);

	return asScrubbedToolResponse({
		ok: true,
		httpStatus: res.status,
		statusText: res.statusText,
		durationMs: res.durationMs,
		...(creditsCharged != null ? { creditsCharged } : {}),
		...pagination,
		...extra,
		data: sanitizeResponseData(res.body),
	});
};

/**
 * Filter a domain tool definition list by `config.codeAllowlist`.
 * @param {Array<{ name: string }>} definitions
 * @param {import("./types").McpConfig} config
 */
const filterDomainTools = (definitions, config) => {
	const allow = Array.isArray(config?.codeAllowlist) ? config.codeAllowlist : [];
	if (allow.length) {
		const allowedSet = new Set(allow);
		return definitions.filter((tool) => allowedSet.has(tool.name));
	}
	return [...definitions];
};

/**
 * Extract a required trimmed string ID or return an error response.
 * @param {Record<string, unknown>} args
 * @param {string} [field]
 */
const requireId = (args, field = "id") => {
	const value = typeof args?.[field] === "string" ? args[field].trim() : "";
	if (!value) {
		return { error: domainErrorResponse("ValidationError", `${field} is required.`), value: "" };
	}
	return { error: null, value };
};

module.exports = {
	READ_ONLY_ANNOTATIONS,
	WRITE_ANNOTATIONS,
	IDEMPOTENT_WRITE_ANNOTATIONS,
	DESTRUCTIVE_ANNOTATIONS,
	callVerifikApi,
	omitEmpty,
	asScrubbedToolResponse,
	domainErrorResponse,
	enforceToolGuards,
	formatDomainApiResult,
	filterDomainTools,
	requireId,
};
