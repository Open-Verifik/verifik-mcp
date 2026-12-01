"use strict";

const { AsyncLocalStorage } = require("node:async_hooks");
const { createHash } = require("node:crypto");

const storage = new AsyncLocalStorage();

/**
 * Per-request credential bag. HTTP sets this around one request. Stdio sets it
 * once from VERIFIK_API_TOKEN. The raw token is never a cache key.
 * @param {{ token?: string, source?: string }} context
 * @param {() => unknown} fn
 */
const runWithRequestContext = (context, fn) => storage.run(context, fn);

/**
 * @param {{ token?: string, source?: string }} context
 */
const enterRequestContext = (context) => {
	storage.enterWith(context);
};

const getRequestContext = () => storage.getStore() || null;

/**
 * sha256 hex of the token. Safe to store and to use as a cache or rate-limit key.
 * @param {string} token
 */
const hashToken = (token) => createHash("sha256").update(String(token)).digest("hex");

/**
 * Resolve the bearer token for this call.
 *
 * Precedence is deliberate: an explicit MCP authInfo wins, then a token already
 * placed on the config object for this server or catalog load, then the async
 * context. A non-empty config token is never replaced by a leaked async
 * context, so one tenant cannot pick up another's credential.
 *
 * @param {{ token?: string } | null | undefined} config
 * @param {{ authInfo?: { token?: string } } | null | undefined} [extra]
 */
const resolveBearerToken = (config, extra) => {
	const fromAuth = typeof extra?.authInfo?.token === "string" ? extra.authInfo.token.trim() : "";
	if (fromAuth) return fromAuth;

	const fromConfig = typeof config?.token === "string" ? config.token.trim() : "";
	if (fromConfig) return fromConfig;

	const fromContext = getRequestContext()?.token;
	if (typeof fromContext === "string" && fromContext.trim()) return fromContext.trim();

	return "";
};

/**
 * Config copy whose token is the credential for this call.
 * @param {import("./types").McpConfig} config
 * @param {{ authInfo?: { token?: string } } | null | undefined} [extra]
 */
const credentialsFor = (config, extra) => {
	const token = resolveBearerToken(config, extra);
	const current = typeof config?.token === "string" ? config.token : "";
	if (token === current) return config;
	return {
		...config,
		token,
		tokenMissing: !token,
	};
};

/**
 * Remove known secrets from a string. Tokens shorter than 8 characters are
 * left alone so a tiny overlap cannot blank unrelated text.
 * @param {unknown} value
 * @param {Array<string | undefined | null>} secrets
 */
const redactSecrets = (value, secrets = []) => {
	let text = typeof value === "string" ? value : String(value ?? "");

	for (const secret of secrets) {
		if (typeof secret !== "string") continue;
		const trimmed = secret.trim();
		if (trimmed.length < 8 || !text.includes(trimmed)) continue;
		text = text.split(trimmed).join("[redacted]");
	}

	return text
		.replace(/Bearer\s+[A-Za-z0-9._~+/=-]{8,}/gi, "Bearer [redacted]")
		.replace(/\b(x-api-key\s*[:=]\s*)(\S{8,})/gi, "$1[redacted]");
};

module.exports = {
	runWithRequestContext,
	enterRequestContext,
	getRequestContext,
	hashToken,
	resolveBearerToken,
	credentialsFor,
	redactSecrets,
};
