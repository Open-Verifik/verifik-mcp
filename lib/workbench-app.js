"use strict";

const fs = require("node:fs");
const path = require("node:path");

const { handleListCatalog } = require("./meta-tools");
const { resolveBearerToken, getRequestContext } = require("./request-context");
const { sanitizeResponseData } = require("./error-response");
const { scrubConfidentialText, scrubConfidentialValue } = require("./confidentiality");

const WORKBENCH_UI_RESOURCE_URI = "ui://verifik/workbench.html";
const WORKBENCH_UI_MIME_TYPE = "text/html;profile=mcp-app";
const WORKBENCH_UI_META = {
	ui: {
		prefersBorder: false,
	},
};
const WORKBENCH_INLINE_META = {
	ui: {
		resourceUri: WORKBENCH_UI_RESOURCE_URI,
	},
};
const WORKBENCH_PANE_META = {
	ui: {
		resourceUri: WORKBENCH_UI_RESOURCE_URI,
	},
	"com.google.antigravity/ui": {
		entrypoints: [
			{ type: "aux_pane", title: "Verifik Workbench" },
			{ type: "global", title: "Verifik Workbench" },
		],
	},
};

const WORKBENCH_APP_HTML_PATH = path.join(__dirname, "ui", "workbench.html");

let cachedDefaultWorkbenchHtml = null;

/**
 * Load the single-file Verifik Workbench MCP App HTML document.
 * Honors VERIFIK_MCP_WORKBENCH_APP_HTML for live UI iteration without caching.
 * @returns {string}
 */
const loadWorkbenchAppHtml = () => {
	const overridePath = String(process.env.VERIFIK_MCP_WORKBENCH_APP_HTML || "").trim();
	if (overridePath) {
		return fs.readFileSync(path.resolve(overridePath), "utf8");
	}
	if (!cachedDefaultWorkbenchHtml) {
		cachedDefaultWorkbenchHtml = fs.readFileSync(WORKBENCH_APP_HTML_PATH, "utf8");
	}
	return cachedDefaultWorkbenchHtml;
};

const WORKBENCH_TOOL_DEFINITIONS = [
	{
		name: "verifik_open_workbench",
		title: "Verifik Workbench",
		description:
			"Open the interactive Verifik Workbench showing account status, mode (sandbox/live), credit balance, and recent service catalog summary. Read-only and free; all arguments are optional so entrypoint launches with {} render immediately.",
		annotations: {
			title: "Verifik Workbench",
			readOnlyHint: true,
			destructiveHint: false,
			idempotentHint: true,
			openWorldHint: false,
		},
		inputSchema: {
			type: "object",
			properties: {
				view: {
					type: "string",
					enum: ["overview", "liveness", "adverse_media", "compliance", "smart_reports"],
					description: "Optional initial Workbench section to focus (defaults to overview).",
				},
				query: {
					type: "string",
					maxLength: 120,
					description: "Optional keyword to filter the featured service catalog summary.",
				},
			},
			additionalProperties: false,
		},
		_meta: WORKBENCH_PANE_META,
	},
];

const WORKBENCH_TOOL_NAMES = new Set(WORKBENCH_TOOL_DEFINITIONS.map((tool) => tool.name));

/**
 * Return visible Workbench tool definitions honoring any explicit code allowlist.
 * @param {import("./types").McpConfig} config
 */
const getVisibleWorkbenchTools = (config) => {
	const allow = Array.isArray(config?.codeAllowlist) ? config.codeAllowlist : [];
	if (allow.length) {
		const allowedSet = new Set(allow);
		return WORKBENCH_TOOL_DEFINITIONS.filter((tool) => allowedSet.has(tool.name));
	}
	return [...WORKBENCH_TOOL_DEFINITIONS];
};

/**
 * Best-effort account profile fetch for the Workbench overview.
 * Skips network calls when no bearer token is available.
 * @param {import("./types").McpConfig} config
 * @returns {Promise<Record<string, unknown> | null>}
 */
const fetchAccountProfile = async (config) => {
	const bearer = resolveBearerToken(config);
	if (!bearer) return null;
	try {
		const response = await fetch(`${config.apiBase}/v2/clients?populates[]=clientSettings`, {
			method: "GET",
			headers: {
				Authorization: `Bearer ${bearer}`,
				Accept: "application/json",
			},
			signal: AbortSignal.timeout(Math.min(config.requestTimeoutMs || 10_000, 10_000)),
		});
		if (!response.ok) return null;
		const contentType = response.headers.get("content-type") || "";
		if (!contentType.includes("application/json")) return null;
		const body = await response.json();
		const sanitized = sanitizeResponseData(body);
		return sanitized && typeof sanitized === "object" ? /** @type {Record<string, unknown>} */ (sanitized) : null;
	} catch {
		return null;
	}
};

/**
 * Build a compact, scrubbed summary of the loaded service catalog for the Workbench UI.
 * @param {Array<Record<string, unknown>>} features
 * @param {string} source
 * @param {string} query
 */
const buildCatalogSummary = (features, source, query) => {
	const list = Array.isArray(features) ? features : [];
	const categoryCounts = new Map();
	const countryCounts = new Map();

	for (const item of list) {
		const cat = String(item.baseCategory || "general").trim().toLowerCase() || "general";
		categoryCounts.set(cat, (categoryCounts.get(cat) || 0) + 1);
		const country = String(item.country || "global").trim() || "global";
		countryCounts.set(country, (countryCounts.get(country) || 0) + 1);
	}

	const normalizedQuery = String(query || "").trim().toLowerCase();
	const filtered = normalizedQuery
		? list.filter((item) =>
				`${item.code || ""} ${item.name || ""} ${item.description || ""} ${item.baseCategory || ""} ${item.country || ""}`
					.toLowerCase()
					.includes(normalizedQuery)
			)
		: list;

	const categories = [...categoryCounts.entries()]
		.sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]))
		.slice(0, 8)
		.map(([category, count]) => ({ category, count }));

	const countries = [...countryCounts.entries()]
		.sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]))
		.slice(0, 8)
		.map(([country, count]) => ({ country, count }));

	const featuredServices = filtered.slice(0, 12).map((item) => ({
		code: String(item.code || ""),
		name: scrubConfidentialText(String(item.name || item.code || "")),
		description: scrubConfidentialText(String(item.description || "")),
		country: String(item.country || "global"),
		baseCategory: String(item.baseCategory || "general"),
		price: typeof item.price === "number" ? item.price : null,
		smartCheckEnabled: Boolean(item.smartCheckEnabled),
	}));

	return {
		total: list.length,
		matched: filtered.length,
		source: source || "live",
		categories,
		countries,
		featuredServices,
	};
};

/**
 * Format a scrubbed MCP tool response carrying both text and structuredContent.
 * @param {unknown} payload
 * @param {boolean} [isError]
 */
const asWorkbenchResponse = (payload, isError = false) => {
	const scrubbed = scrubConfidentialValue(payload);
	const result = {
		content: [{ type: "text", text: JSON.stringify(scrubbed, null, 2) }],
		structuredContent: scrubbed,
	};
	if (isError) result.isError = true;
	return result;
};

/**
 * Execute a Workbench tool call (`verifik_open_workbench`).
 * Exempt from degraded-auth blocking so entrypoint launches with `{}` always
 * render a helpful state.
 * @param {string} toolName
 * @param {Record<string, unknown>} args
 * @param {import("./catalog").CatalogCache} catalogCache
 * @param {import("./types").McpConfig} config
 */
const handleWorkbenchToolCall = async (toolName, args, catalogCache, config) => {
	if (toolName !== "verifik_open_workbench") {
		return asWorkbenchResponse(
			{
				ok: false,
				error: {
					code: "NotFound",
					message: `Unknown workbench tool: ${toolName}`,
					retryable: false,
				},
			},
			true
		);
	}

	const ctx = getRequestContext() || {};
	const bearer = resolveBearerToken(config);
	const authDegraded = Boolean(catalogCache?.isAuthDegraded && catalogCache.isAuthDegraded());
	const authenticated = Boolean(bearer) && !config.tokenMissing;

	let catalogFeatures = [];
	let catalogSource = "snapshot";
	try {
		const catalog = await handleListCatalog(catalogCache, {});
		catalogFeatures = Array.isArray(catalog?.features) ? catalog.features : [];
		catalogSource = catalog?.source || catalogCache?.state?.source || "live";
	} catch {
		catalogFeatures = [];
		catalogSource = "unavailable";
	}

	const profile = authenticated && !authDegraded ? await fetchAccountProfile(config) : null;
	const scopes = Array.isArray(ctx.scopes) ? ctx.scopes : [];
	const sandboxMode =
		Boolean(profile?.clientSettings?.sandboxMode ?? profile?.sandboxMode) || scopes.includes("mcp:sandbox");
	const requestedView =
		typeof args?.view === "string" &&
		["overview", "liveness", "adverse_media", "compliance", "smart_reports"].includes(args.view)
			? args.view
			: "overview";
	const query = typeof args?.query === "string" ? args.query.trim() : "";

	const guidance = !authenticated
		? "Sign in with your Verifik account or set VERIFIK_API_TOKEN to run live or sandbox verifications."
		: authDegraded
			? scrubConfidentialText(
					catalogCache?.degraded?.message ||
						"Your Verifik credentials could not be verified. Reconnect your Verifik account to continue."
				)
			: null;

	const catalogSummary = buildCatalogSummary(catalogFeatures, catalogSource, query);

	return asWorkbenchResponse({
		ok: true,
		workbench: true,
		view: requestedView,
		authenticated,
		authDegraded,
		authType: ctx.authType || (authenticated ? "api-key" : "none"),
		scopes,
		mode: sandboxMode ? "sandbox" : "live",
		readOnly: Boolean(config.readOnly),
		credits: typeof profile?.credits === "number" ? profile.credits : null,
		extraCredits: typeof profile?.extraCredits === "number" ? profile.extraCredits : null,
		loadedServices: catalogSummary.total,
		catalogSource: catalogSummary.source,
		...(guidance ? { guidance } : {}),
		catalogSummary,
	});
};

module.exports = {
	WORKBENCH_UI_RESOURCE_URI,
	WORKBENCH_UI_MIME_TYPE,
	WORKBENCH_UI_META,
	WORKBENCH_INLINE_META,
	WORKBENCH_PANE_META,
	WORKBENCH_TOOL_DEFINITIONS,
	WORKBENCH_TOOL_NAMES,
	getVisibleWorkbenchTools,
	loadWorkbenchAppHtml,
	handleWorkbenchToolCall,
};
