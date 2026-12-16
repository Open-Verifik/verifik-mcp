"use strict";

const {
	interpolatePathParams,
	buildFeatureRequestUrl,
	normalizeHttpMethod,
	sanitizeRequestParams,
	splitRequestPayload,
} = require("./url-builder");
const { scrubConfidentialValue } = require("./confidentiality");
const { getRequestOverride, getParameterAliases } = require("./field-enrichment");
const { normalizeRequestParams } = require("./field-normalize");
const { getImageFieldsForFeature } = require("./image-fields");
const { resolveImageFields } = require("./image-input");
const { createInvalidParameterError } = require("./client-error");
const { redactCollectionScopedResponse } = require("./face-response-redact");
const {
	extractCreditsCharged,
	buildProxyErrorPayload,
	sanitizeResponseData,
	classifyUpstreamError,
} = require("./error-response");
const { resolveBearerToken } = require("./request-context");

/**
 * @param {import("./types").AppFeature} feature
 */
const resolveFeatureRequest = (feature) => {
	const override = getRequestOverride(feature.code);

	return {
		method: override?.method || feature.method,
		url: override?.url || feature.url,
	};
};

/**
 * @param {string} featureCode
 * @param {Record<string, unknown>} params
 */
const applyParameterAliases = (featureCode, params) => {
	const aliases = getParameterAliases(featureCode);
	const mapped = { ...params };

	for (const [from, to] of Object.entries(aliases)) {
		if (mapped[from] !== undefined) {
			mapped[to] = mapped[from];
			delete mapped[from];
		}
	}

	return mapped;
};

/**
 * @param {import("./types").AppFeature} feature
 * @param {Record<string, unknown>} args
 * @param {import("./types").McpConfig} config
 */
const invokeFeature = async (feature, args, config) => {
	const requestMeta = resolveFeatureRequest(feature);
	const method = normalizeHttpMethod(requestMeta.method);
	let params = applyParameterAliases(
		feature.code,
		normalizeRequestParams(sanitizeRequestParams(args))
	);
	const interpolated = interpolatePathParams(requestMeta.url, params);
	const url = buildFeatureRequestUrl(config.apiBase, interpolated.url);
	params = interpolated.remainingParams;

	const imageFields = getImageFieldsForFeature(feature);
	if (imageFields.length) {
		try {
			params = await resolveImageFields(feature, params, imageFields, {
				timeoutMs: config.requestTimeoutMs,
			});
		} catch (error) {
			const message = error instanceof Error ? error.message : String(error);
			return createInvalidParameterError(message);
		}
	}

	const { query, body } = splitRequestPayload(method, params);

	const requestInit = {
		method,
		headers: {
			Authorization: `Bearer ${resolveBearerToken(config)}`,
			Accept: "application/json",
		},
		signal: AbortSignal.timeout(config.requestTimeoutMs),
	};

	if (body !== undefined) {
		requestInit.headers["Content-Type"] = "application/json";
		requestInit.body = JSON.stringify({ ...body, includeCost: true });
	}

	const requestUrl = query ? appendQueryParams(url, { ...query, includeCost: "true" }) : url;
	const startedAt = Date.now();

	try {
		const response = await fetch(requestUrl, requestInit);
		const responseBody = await readResponseBody(response);
		const durationMs = Date.now() - startedAt;

		return {
			ok: response.ok,
			status: response.status,
			statusText: response.statusText,
			body: responseBody,
			durationMs,
			request: {
				method,
				url: requestUrl,
			},
		};
	} catch (error) {
		const durationMs = Date.now() - startedAt;

		if (error?.name === "TimeoutError" || error?.name === "AbortError") {
			return {
				ok: false,
				status: 504,
				statusText: "Gateway Timeout",
				body: null,
				durationMs,
				timedOut: true,
				request: {
					method,
					url: requestUrl,
				},
			};
		}

		throw error;
	}
};

/**
 * @param {string} url
 * @param {Record<string, unknown>} query
 */
const appendQueryParams = (url, query) => {
	const target = new URL(url);

	for (const [key, value] of Object.entries(query)) {
		if (Array.isArray(value)) {
			for (const entry of value) target.searchParams.append(key, String(entry));
			continue;
		}

		target.searchParams.set(key, String(value));
	}

	return target.toString();
};

/**
 * @param {Response} response
 */
const readResponseBody = async (response) => {
	const contentType = response.headers.get("content-type") || "";

	if (contentType.includes("application/json")) {
		return response.json();
	}

	return response.text();
};

/**
 * @param {{ status: number, statusText?: string, body: unknown, durationMs?: number, request?: { method: string, url: string }, timedOut?: boolean }} result
 */
const formatProxyResult = (result, context = {}) => {
	if (result.clientError) {
		return formatInvalidParameterError(result.error?.message || "Invalid parameter");
	}

	if (result.timedOut) {
		const payload = {
			ok: false,
			httpStatus: result.status,
			statusText: result.statusText,
			durationMs: result.durationMs,
			error: {
				code: "Timeout",
				message: "The Verifik request timed out. Try again.",
				retryable: true,
			},
		};

		return {
			text: JSON.stringify(payload, null, 2),
			structuredContent: payload,
		};
	}

	const creditsCharged = extractCreditsCharged(result.body);
	let data = result.ok ? sanitizeResponseData(result.body) : undefined;

	if (result.ok && data !== undefined && context.feature) {
		data = redactCollectionScopedResponse(context.feature.code, data, context.requestArgs);
	}

	if (result.ok && data !== undefined) {
		data = scrubConfidentialValue(data);
	}

	const payload = {
		ok: result.ok,
		httpStatus: result.status,
		statusText: result.statusText,
		durationMs: result.durationMs,
		...(creditsCharged != null ? { creditsCharged } : {}),
		...(result.ok ? { data } : {}),
	};

	if (!result.ok) {
		Object.assign(payload, buildProxyErrorPayload(result));
		delete payload.data;
	}

	const scrubbedPayload = scrubConfidentialValue(payload);

	return {
		text: JSON.stringify(scrubbedPayload, null, 2),
		structuredContent: scrubbedPayload,
	};
};

/**
 * @param {string} message
 */
const formatValidationError = (message, code = "ValidationError") => {
	const retryable = code === "ServiceUnavailable" || code === "UpstreamError" || code === "Timeout" || code === "RateLimited";
	const payload = {
		ok: false,
		error: {
			code,
			message,
			retryable,
		},
	};

	return {
		text: JSON.stringify(payload, null, 2),
		structuredContent: payload,
	};
};

/**
 * @param {string} message
 */
const formatInvalidParameterError = (message) => formatValidationError(message, "InvalidParameter");

module.exports = {
	invokeFeature,
	formatProxyResult,
	formatValidationError,
	formatInvalidParameterError,
	appendQueryParams,
	applyParameterAliases,
	resolveFeatureRequest,
	extractCreditsCharged,
	classifyUpstreamError,
};
