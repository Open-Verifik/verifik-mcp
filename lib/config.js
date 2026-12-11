"use strict";

const DEFAULT_API_BASE = "https://api.verifik.co";

/**
 * @param {{ omitToken?: boolean, token?: string }} [overrides]
 * @returns {import("./types").McpConfig}
 */
const loadConfig = (overrides = {}) => {
	const apiBase = String(process.env.VERIFIK_API_BASE || DEFAULT_API_BASE).replace(/\/+$/, "");
	const token = overrides.omitToken
		? ""
		: overrides.token != null
			? String(overrides.token).trim()
			: String(process.env.VERIFIK_API_TOKEN || "").trim();
	const smartCheckOnly = parseBooleanEnv(process.env.VERIFIK_MCP_SMARTCHECK_ONLY, false);
	const countryFilter = parseListEnv(process.env.VERIFIK_MCP_COUNTRY);
	const baseCategoryFilter = parseListEnv(process.env.VERIFIK_MCP_BASE_CATEGORY);
	const codeAllowlist = parseListEnv(process.env.VERIFIK_MCP_CODES);
	const catalogRefreshMs = parsePositiveInt(process.env.VERIFIK_MCP_CATALOG_REFRESH_MS, 0);
	const requestTimeoutMs = parsePositiveInt(process.env.VERIFIK_MCP_REQUEST_TIMEOUT_MS, 90_000);
	const catalogTimeoutMs = parsePositiveInt(process.env.VERIFIK_MCP_CATALOG_TIMEOUT_MS, 15_000);
	const readOnly = parseBooleanEnv(process.env.VERIFIK_MCP_READ_ONLY, false);
	const catalogPageConcurrency = parsePositiveInt(
		process.env.VERIFIK_MCP_CATALOG_PAGE_CONCURRENCY,
		DEFAULT_CATALOG_PAGE_CONCURRENCY
	);
	const catalogListWaitMs = parsePositiveInt(process.env.VERIFIK_MCP_CATALOG_LIST_WAIT_MS, DEFAULT_CATALOG_LIST_WAIT_MS);

	return {
		apiBase,
		token,
		tokenMissing: !token,
		readOnly,
		smartCheckOnly,
		countryFilter,
		baseCategoryFilter,
		codeAllowlist,
		catalogRefreshMs,
		requestTimeoutMs,
		catalogTimeoutMs: catalogTimeoutMs > 0 ? catalogTimeoutMs : 15_000,
		catalogPageConcurrency: catalogPageConcurrency > 0 ? catalogPageConcurrency : DEFAULT_CATALOG_PAGE_CONCURRENCY,
		catalogListWaitMs,
		maxResultChars: resolveMaxResultChars(),
	};
};

/**
 * @param {string|undefined} value
 * @param {boolean} defaultValue
 */
const parseBooleanEnv = (value, defaultValue) => {
	if (value == null || value === "") return defaultValue;
	const normalized = String(value).trim().toLowerCase();
	if (["1", "true", "yes", "on"].includes(normalized)) return true;
	if (["0", "false", "no", "off"].includes(normalized)) return false;
	return defaultValue;
};

/**
 * @param {string|undefined} value
 * @returns {string[]}
 */
const parseListEnv = (value) => {
	if (!value || !String(value).trim()) return [];
	return String(value)
		.split(",")
		.map((entry) => entry.trim())
		.filter(Boolean);
};

/**
 * @param {string|undefined} value
 * @param {number} defaultValue
 */
const parsePositiveInt = (value, defaultValue) => {
	if (value == null || value === "") return defaultValue;
	const parsed = Number.parseInt(String(value), 10);
	if (!Number.isFinite(parsed) || parsed < 0) return defaultValue;
	return parsed;
};

const DEFAULT_HTTP_PORT = 8080;
const DEFAULT_CATALOG_CACHE_TTL_MS = 5 * 60 * 1000;
const DEFAULT_CATALOG_CACHE_MAX = 256;
const DEFAULT_RATE_LIMIT_RPM = 60;
const DEFAULT_MAX_BODY_BYTES = 12 * 1024 * 1024;
const DEFAULT_MAX_RESULT_CHARS = 45_000;
const DEFAULT_CATALOG_PAGE_CONCURRENCY = 5;
const DEFAULT_CATALOG_LIST_WAIT_MS = 1_500;

/**
 * Claude Code writes tool results over about 50k characters out to a file.
 * Stay under that so the model still sees the payload inline.
 */
const resolveMaxResultChars = () => {
	const parsed = parsePositiveInt(process.env.VERIFIK_MCP_MAX_RESULT_CHARS, DEFAULT_MAX_RESULT_CHARS);
	return Math.max(1, parsed || DEFAULT_MAX_RESULT_CHARS);
};

/**
 * Settings for the stateless Streamable HTTP server. The process environment
 * token is ignored: each request brings its own credential.
 */
const loadHttpSettings = () => {
	const port = parsePositiveInt(process.env.PORT || process.env.VERIFIK_MCP_HTTP_PORT, DEFAULT_HTTP_PORT);

	return {
		host: String(process.env.VERIFIK_MCP_HTTP_HOST || "0.0.0.0").trim() || "0.0.0.0",
		port: port > 0 ? port : DEFAULT_HTTP_PORT,
		catalogTtlMs: parsePositiveInt(process.env.VERIFIK_MCP_CATALOG_CACHE_TTL_MS, DEFAULT_CATALOG_CACHE_TTL_MS),
		catalogMaxEntries: Math.max(
			1,
			parsePositiveInt(process.env.VERIFIK_MCP_CATALOG_CACHE_MAX, DEFAULT_CATALOG_CACHE_MAX) || DEFAULT_CATALOG_CACHE_MAX
		),
		rateLimitRpm: parsePositiveInt(process.env.VERIFIK_MCP_RATE_LIMIT_RPM, DEFAULT_RATE_LIMIT_RPM),
		maxBodyBytes: Math.max(
			1,
			parsePositiveInt(process.env.VERIFIK_MCP_MAX_BODY_BYTES, DEFAULT_MAX_BODY_BYTES) || DEFAULT_MAX_BODY_BYTES
		),
		corsOrigins: parseListEnv(process.env.VERIFIK_MCP_CORS_ORIGINS),
		maxResultChars: resolveMaxResultChars(),
		redisUrl: String(process.env.REDIS_URL || "").trim(),
		publicOrigin: String(process.env.VERIFIK_MCP_PUBLIC_ORIGIN || "").trim().replace(/\/+$/, ""),
		oauthIssuer: String(process.env.VERIFIK_MCP_OAUTH_ISSUER || "").trim().replace(/\/+$/, ""),
		oauthSecret: String(process.env.VERIFIK_MCP_OAUTH_SECRET || "").trim(),
		oauthConsentUrl: String(process.env.VERIFIK_MCP_CONSENT_URL || "").trim(),
	};
};

module.exports = {
	DEFAULT_API_BASE,
	DEFAULT_HTTP_PORT,
	DEFAULT_CATALOG_CACHE_TTL_MS,
	DEFAULT_RATE_LIMIT_RPM,
	DEFAULT_MAX_BODY_BYTES,
	DEFAULT_MAX_RESULT_CHARS,
	DEFAULT_CATALOG_PAGE_CONCURRENCY,
	DEFAULT_CATALOG_LIST_WAIT_MS,
	resolveMaxResultChars,
	loadConfig,
	loadHttpSettings,
	parseBooleanEnv,
	parseListEnv,
	parsePositiveInt,
};
