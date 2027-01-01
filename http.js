#!/usr/bin/env node
"use strict";

const { randomUUID } = require("node:crypto");
const http = require("node:http");

const { StreamableHTTPServerTransport } = require("@modelcontextprotocol/sdk/server/streamableHttp.js");

const { version: packageVersion } = require("./package.json");
const { loadConfig, loadHttpSettings, parseBooleanEnv, parseListEnv } = require("./lib/config");
const { buildCatalogState } = require("./lib/catalog");
const { renderLandingPage, LANDING_CSP, FAVICON_SVG } = require("./lib/landing-page");
const { CatalogLru } = require("./lib/catalog-lru");
const { TokenRateLimiter } = require("./lib/rate-limit");
const { hashToken, redactSecrets, runWithRequestContext } = require("./lib/request-context");
const { buildServer } = require("./lib/mcp-server");
const {
	OAUTH_PROTECTED_RESOURCE_PATH,
	OAUTH_PROTECTED_RESOURCE_MCP_PATH,
	OAUTH_PROTECTED_RESOURCE_LITE_PATH,
	OAUTH_AUTH_SERVER_PATH,
	OAUTH_REGISTER_PATH,
	OAUTH_AUTHORIZE_PATH,
	OAUTH_TOKEN_PATH,
	buildAuthorizeCsp,
	OAuthStore,
	resolvePublicOrigin,
	buildProtectedResourceMetadata,
	buildAuthorizationServerMetadata,
	buildWwwAuthenticateHeader,
	renderAuthorizePage,
} = require("./lib/oauth");

const MCP_PATH = "/mcp";
const MCP_LITE_PATH = "/mcp/lite";
const HEALTH_PATH = "/healthz";
const ROOT_PATH = "/";
const FAVICON_PATH = "/favicon.svg";
const OAUTH_MAX_BODY_BYTES = 64 * 1024;

const LOG_FIELDS = ["requestId", "httpMethod", "path", "mcpMethod", "tool", "status", "latencyMs", "cache", "event", "code"];
const SAFE_TOKEN = /^[A-Za-z0-9._/-]{1,128}$/;

/**
 * @param {(line: string) => void} write
 * @param {Record<string, unknown>} event
 * @param {string[]} secrets
 */
const writeLog = (write, event, secrets) => {
	const line = {
		time: new Date().toISOString(),
		level: event.level === "warn" || event.level === "error" ? event.level : "info",
	};

	for (const key of LOG_FIELDS) {
		const value = event[key];
		if (typeof value === "number" && Number.isFinite(value)) {
			line[key] = value;
			continue;
		}
		if (typeof value !== "string" || !value) continue;
		const redacted = redactSecrets(value, secrets);
		if (secrets.some((secret) => typeof secret === "string" && secret.trim() && redacted === secret.trim())) continue;
		if (!SAFE_TOKEN.test(redacted)) continue;
		line[key] = redacted;
	}

	write(`${JSON.stringify(line)}\n`);
};

/**
 * Remove credential headers from both the parsed header map and the raw list
 * the transport copies into request info.
 * @param {import("node:http").IncomingMessage} req
 * @param {string[]} names
 */
const scrubRequestHeaders = (req, names) => {
	const blocked = new Set(names.map((name) => name.toLowerCase()));
	for (const name of blocked) delete req.headers[name];
	if (!Array.isArray(req.rawHeaders)) return;

	for (let index = req.rawHeaders.length - 2; index >= 0; index -= 2) {
		if (blocked.has(String(req.rawHeaders[index]).toLowerCase())) {
			req.rawHeaders.splice(index, 2);
		}
	}
};

/**
 * @param {import("node:http").IncomingMessage} req
 */
const extractCredential = (req) => {
	const authorization = req.headers.authorization;
	if (Array.isArray(authorization)) return { token: "", presented: true };
	if (typeof authorization === "string" && authorization.trim()) {
		const match = authorization.match(/^Bearer\s+(\S+)\s*$/i);
		if (!match) return { token: "", presented: true };
		return { token: match[1], presented: true };
	}

	const apiKey = req.headers["x-api-key"];
	if (Array.isArray(apiKey)) return { token: "", presented: true };
	if (typeof apiKey === "string" && apiKey.trim()) {
		if (/\s/.test(apiKey.trim())) return { token: "", presented: true };
		return { token: apiKey.trim(), presented: true };
	}

	return { token: "", presented: false };
};

/**
 * @param {string | undefined} rawUrl
 */
const publicPath = (rawUrl) => {
	const path = String(rawUrl || "/").split("?")[0];
	if (path === ROOT_PATH) return ROOT_PATH;
	if (path === FAVICON_PATH) return FAVICON_PATH;
	if (path === MCP_PATH || path === `${MCP_PATH}/`) return MCP_PATH;
	if (path === MCP_LITE_PATH || path === `${MCP_LITE_PATH}/`) return MCP_LITE_PATH;
	if (path === HEALTH_PATH || path === `${HEALTH_PATH}/`) return HEALTH_PATH;
	if (path === OAUTH_PROTECTED_RESOURCE_PATH || path === OAUTH_PROTECTED_RESOURCE_MCP_PATH) {
		return OAUTH_PROTECTED_RESOURCE_PATH;
	}
	if (path === OAUTH_PROTECTED_RESOURCE_LITE_PATH) return OAUTH_PROTECTED_RESOURCE_LITE_PATH;
	if (path === OAUTH_AUTH_SERVER_PATH) return OAUTH_AUTH_SERVER_PATH;
	if (path === OAUTH_REGISTER_PATH) return OAUTH_REGISTER_PATH;
	if (path === OAUTH_AUTHORIZE_PATH) return OAUTH_AUTHORIZE_PATH;
	if (path === OAUTH_TOKEN_PATH) return OAUTH_TOKEN_PATH;
	return "";
};

/**
 * Drop query secrets before the transport copies the URL into request info.
 * @param {string | undefined} rawUrl
 */
const stripSensitiveQuery = (rawUrl) => {
	const raw = String(rawUrl || "/");
	let url;
	try {
		url = new URL(raw, "http://localhost");
	} catch {
		return raw.split("?")[0] || "/";
	}

	for (const key of ["token", "api_key", "apikey", "access_token", "authorization", "key"]) {
		url.searchParams.delete(key);
	}

	const query = url.searchParams.toString();
	return query ? `${url.pathname}?${query}` : url.pathname;
};

/**
 * @param {import("node:http").IncomingMessage} req
 * @param {number} maxBytes
 */
const readBody = (req, maxBytes) =>
	new Promise((resolve, reject) => {
		const declared = Number(req.headers["content-length"]);
		if (Number.isFinite(declared) && declared > maxBytes) {
			resolve({ tooLarge: true, text: "" });
			req.resume();
			return;
		}

		const chunks = [];
		let size = 0;
		let settled = false;
		const finish = (value) => {
			if (settled) return;
			settled = true;
			resolve(value);
		};

		req.on("data", (chunk) => {
			size += chunk.length;
			if (size > maxBytes) {
				finish({ tooLarge: true, text: "" });
				req.destroy();
				return;
			}
			chunks.push(chunk);
		});
		req.on("end", () => {
			finish({ tooLarge: false, text: Buffer.concat(chunks).toString("utf8") });
		});
		req.on("error", (error) => {
			if (settled) return;
			settled = true;
			reject(error);
		});
	});

/**
 * @param {unknown} body
 */
const summarizeRpc = (body) => {
	const message = (Array.isArray(body) ? body : [body]).find((entry) => entry && typeof entry === "object" && "method" in entry);
	if (!message || typeof message.method !== "string") return {};
	const summary = { mcpMethod: message.method };
	if (message.method === "tools/call" && message.params && typeof message.params.name === "string") {
		summary.tool = message.params.name;
	}
	return summary;
};

/**
 * @param {import("node:http").IncomingMessage} req
 * @param {string[]} allowedOrigins
 */
const originAllowed = (req, allowedOrigins) => {
	const origin = req.headers.origin;
	if (typeof origin !== "string" || !origin) return "";
	return allowedOrigins.includes(origin) ? origin : "";
};

/**
 * @param {string} origin
 */
const corsHeaders = (origin) => {
	if (!origin) return {};
	return {
		"access-control-allow-origin": origin,
		"access-control-allow-methods": "POST, GET, DELETE, OPTIONS",
		"access-control-allow-headers":
			"Authorization, Content-Type, Accept, Mcp-Protocol-Version, Mcp-Session-Id, x-api-key, x-request-id, x-verifik-read-only, x-verifik-country, x-verifik-base-category, x-verifik-codes, x-verifik-smartcheck-only",
		"access-control-max-age": "600",
		vary: "Origin",
	};
};

/**
 * @param {import("node:http").ServerResponse} res
 * @param {number} status
 * @param {unknown} payload
 * @param {Record<string, string | number>} [headers]
 */
const sendJson = (res, status, payload, headers = {}) => {
	if (res.headersSent) return;
	const body = JSON.stringify(payload);
	res.writeHead(status, {
		"content-type": "application/json; charset=utf-8",
		"content-length": Buffer.byteLength(body),
		"cache-control": "no-store",
		"x-content-type-options": "nosniff",
		...headers,
	});
	res.end(body);
};

const parseFormOrJsonBody = (rawText, contentType) => {
	const ct = String(contentType || "").toLowerCase();
	if (ct.includes("application/x-www-form-urlencoded")) {
		const params = new URLSearchParams(rawText);
		/** @type {Record<string, string>} */
		const out = {};
		for (const [k, v] of params.entries()) out[k] = v;
		return out;
	}
	return JSON.parse(rawText);
};

/**
 * Build a lightweight per-request filtered view over a cached tenant CatalogCache
 * so hosted HTTP query/header filters (`country`, `base_category`, `codes`, `smartcheck_only`)
 * slice the tenant's cached features without mutating the shared LRU entry or re-fetching upstream.
 *
 * @param {import("./lib/catalog").CatalogCache} baseCatalogCache
 * @param {import("./lib/types").McpConfig} filteredConfig
 */
const createFilteredCatalogView = (baseCatalogCache, filteredConfig) => {
	const baseState = baseCatalogCache?.state || null;
	const sourceFeatures = Array.isArray(baseState?.allFeatures)
		? baseState.allFeatures
		: Array.isArray(baseState?.features)
			? baseState.features
			: [];
	const filteredState = baseState
		? buildCatalogState(sourceFeatures, filteredConfig, baseState.grantedFeatureCodes ?? null, {
				source: baseState.source || "live",
				loadedAt: baseState.loadedAt,
				allFeatures: sourceFeatures,
			})
		: null;

	return {
		config: filteredConfig,
		state: filteredState,
		degraded: baseCatalogCache?.degraded || null,
		isAuthDegraded: () => Boolean(baseCatalogCache?.isAuthDegraded?.()),
		onToolsChanged: () => () => {},
		getState: async () => {
			if (filteredState) return filteredState;
			const loaded = await baseCatalogCache.getState();
			const raw = Array.isArray(loaded?.allFeatures) ? loaded.allFeatures : loaded?.features || [];
			return buildCatalogState(raw, filteredConfig, loaded?.grantedFeatureCodes ?? null, {
				source: loaded?.source || "live",
				loadedAt: loaded?.loadedAt,
				allFeatures: raw,
			});
		},
		getStateForList: async () => {
			if (filteredState) return filteredState;
			const loaded = baseCatalogCache.getStateForList
				? await baseCatalogCache.getStateForList()
				: await baseCatalogCache.getState();
			if (!loaded) return null;
			const raw = Array.isArray(loaded?.allFeatures) ? loaded.allFeatures : loaded?.features || [];
			return buildCatalogState(raw, filteredConfig, loaded?.grantedFeatureCodes ?? null, {
				source: loaded?.source || "live",
				loadedAt: loaded?.loadedAt,
				allFeatures: raw,
			});
		},
		findFeatureByCode: (code) => {
			if (!filteredState) return null;
			return filteredState.features.find((feature) => feature.code === code) || null;
		},
		resolveFeatureByToolName: (toolName) => {
			if (!filteredState) return null;
			return filteredState.registry.toolNameToFeature.get(toolName) || null;
		},
	};
};

/**
 * @param {{
 *   config?: import("./lib/types").McpConfig,
 *   settings?: ReturnType<typeof loadHttpSettings>,
 *   catalogLru?: CatalogLru,
 *   rateLimiter?: TokenRateLimiter,
 *   oauthStore?: OAuthStore,
 *   log?: (line: string) => void,
 * }} [options]
 */
const createHttpServer = (options = {}) => {
	const settings = { ...loadHttpSettings(), ...options.settings };
	const baseConfig = options.config || loadConfig({ omitToken: true });
	const catalogLru =
		options.catalogLru ||
		new CatalogLru({
			ttlMs: settings.catalogTtlMs,
			maxEntries: settings.catalogMaxEntries,
			redisUrl: settings.redisUrl,
		});
	const rateLimiter =
		options.rateLimiter ||
		new TokenRateLimiter({
			limit: settings.rateLimitRpm,
			windowMs: 60_000,
		});
	const oauthStore =
		options.oauthStore ||
		new OAuthStore({
			secret: settings.oauthSecret,
			redisUrl: settings.redisUrl,
		});
	const write = options.log || ((line) => process.stdout.write(line));

	const server = http.createServer(async (req, res) => {
		const started = Date.now();
		const requestId = randomUUID();
		const path = publicPath(req.url);
		const allowedOrigin = originAllowed(req, settings.corsOrigins);
		const sharedHeaders = {
			...corsHeaders(allowedOrigin),
			"x-request-id": requestId,
		};
		const originalWriteHead = res.writeHead;
		res.writeHead = function writeHead(statusCode, second, third) {
			if (second == null) return originalWriteHead.call(res, statusCode, sharedHeaders);
			if (typeof second === "string") {
				return originalWriteHead.call(res, statusCode, second, { ...(third || {}), ...sharedHeaders });
			}
			return originalWriteHead.call(res, statusCode, { ...second, ...sharedHeaders });
		};
		let status = 500;
		let mcpMethod;
		let tool;
		let cache;
		/** @type {string[]} */
		let secrets = [];

		const logLine = (extra = {}) => {
			writeLog(
				write,
				{
					requestId,
					httpMethod: req.method,
					path: path || "other",
					mcpMethod,
					tool,
					status,
					latencyMs: Date.now() - started,
					cache,
					...extra,
				},
				secrets
			);
		};

		try {
			if (path === ROOT_PATH || path === FAVICON_PATH) {
				if (req.method !== "GET" && req.method !== "HEAD") {
					status = 405;
					sendJson(
						res,
						status,
						{ error: "method_not_allowed", message: "Use GET." },
						{ ...sharedHeaders, allow: "GET, HEAD" }
					);
					return;
				}

				const isIcon = path === FAVICON_PATH;
				const body = Buffer.from(isIcon ? FAVICON_SVG : renderLandingPage(), "utf8");
				status = 200;
				/** @type {Record<string, string | number>} */
				const headers = {
					"content-type": isIcon ? "image/svg+xml" : "text/html; charset=utf-8",
					"content-length": body.length,
					"cache-control": isIcon ? "public, max-age=86400" : "no-store",
					"x-content-type-options": "nosniff",
				};
				if (!isIcon) {
					headers["referrer-policy"] = "strict-origin-when-cross-origin";
					headers["x-frame-options"] = "DENY";
					headers["content-security-policy"] = LANDING_CSP;
					headers["permissions-policy"] = "camera=(), microphone=(), geolocation=()";
				}
				res.writeHead(status, { ...headers, ...sharedHeaders });
				res.end(req.method === "HEAD" ? undefined : body);
				return;
			}

			if (!path) {
				status = 404;
				sendJson(res, status, { error: "not_found", message: "Not found." }, sharedHeaders);
				return;
			}

			if (req.method === "OPTIONS") {
				if (path !== MCP_PATH && path !== MCP_LITE_PATH) {
					status = 404;
					sendJson(res, status, { error: "not_found", message: "Not found." }, sharedHeaders);
					return;
				}
				if (req.headers.origin && !allowedOrigin) {
					status = 403;
					sendJson(
						res,
						status,
						{ error: "origin_not_allowed", message: "This origin is not on the CORS allow-list." },
						sharedHeaders
					);
					return;
				}
				status = 204;
				res.writeHead(status, sharedHeaders);
				res.end();
				return;
			}

			if (path === HEALTH_PATH) {
				if (req.method !== "GET" && req.method !== "HEAD") {
					status = 405;
					sendJson(res, status, { error: "method_not_allowed", message: "Use GET." }, { ...sharedHeaders, allow: "GET" });
					return;
				}
				status = 200;
				const payload = { status: "ok", version: packageVersion };
				if (req.method === "HEAD") {
					const body = JSON.stringify(payload);
					res.writeHead(status, {
						"content-type": "application/json; charset=utf-8",
						"content-length": Buffer.byteLength(body),
						"cache-control": "no-store",
						...sharedHeaders,
					});
					res.end();
					return;
				}
				sendJson(res, status, payload, sharedHeaders);
				return;
			}

			const origin = resolvePublicOrigin(req, settings.publicOrigin);

			if (
				path === OAUTH_PROTECTED_RESOURCE_PATH ||
				path === OAUTH_PROTECTED_RESOURCE_LITE_PATH ||
				path === OAUTH_AUTH_SERVER_PATH
			) {
				if (req.method !== "GET" && req.method !== "HEAD") {
					status = 405;
					sendJson(res, status, { error: "method_not_allowed", message: "Use GET." }, { ...sharedHeaders, allow: "GET, HEAD" });
					return;
				}
				status = 200;
				const payload =
					path === OAUTH_AUTH_SERVER_PATH
						? buildAuthorizationServerMetadata(origin, settings.oauthIssuer)
						: buildProtectedResourceMetadata(
								origin,
								settings.oauthIssuer,
								path === OAUTH_PROTECTED_RESOURCE_LITE_PATH ? MCP_LITE_PATH : MCP_PATH
							);
				if (req.method === "HEAD") {
					const body = JSON.stringify(payload);
					res.writeHead(status, {
						"content-type": "application/json; charset=utf-8",
						"content-length": Buffer.byteLength(body),
						"cache-control": "public, max-age=300",
						...sharedHeaders,
					});
					res.end();
					return;
				}
				sendJson(res, status, payload, { ...sharedHeaders, "cache-control": "public, max-age=300" });
				return;
			}

			if (path === OAUTH_REGISTER_PATH) {
				if (req.method !== "POST") {
					status = 405;
					sendJson(res, status, { error: "method_not_allowed", message: "Use POST." }, { ...sharedHeaders, allow: "POST" });
					return;
				}
				const body = await readBody(req, OAUTH_MAX_BODY_BYTES);
				if (body.tooLarge) {
					status = 413;
					sendJson(res, status, { error: "invalid_client_metadata", error_description: "Payload too large." }, sharedHeaders);
					return;
				}
				let parsed;
				try {
					parsed = JSON.parse(body.text || "{}");
				} catch {
					status = 400;
					sendJson(res, status, { error: "invalid_client_metadata", error_description: "Body must be valid JSON." }, sharedHeaders);
					return;
				}
				const registered = await oauthStore.registerClient(parsed);
				if (!registered.ok) {
					status = 400;
					sendJson(res, status, { error: registered.error, error_description: registered.description }, sharedHeaders);
					return;
				}
				status = 201;
				sendJson(res, status, registered.client, sharedHeaders);
				return;
			}

			if (path === OAUTH_AUTHORIZE_PATH) {
				if (req.method === "GET") {
					const url = new URL(req.url || OAUTH_AUTHORIZE_PATH, "http://localhost");
					const checked = await oauthStore.validateAuthorizeParams(url.searchParams);
					if (!checked.ok) {
						status = 400;
						sendJson(res, status, { error: checked.error, error_description: checked.description }, sharedHeaders);
						return;
					}

					if (settings.oauthConsentUrl) {
						let consentTarget;
						try {
							consentTarget = new URL(settings.oauthConsentUrl);
						} catch {
							consentTarget = null;
						}
						if (consentTarget && (consentTarget.protocol === "https:" || consentTarget.protocol === "http:")) {
							const txn = oauthStore.createConsentTransaction(checked.params, checked.client);
							consentTarget.searchParams.set("txn", txn);
							consentTarget.searchParams.set("mcp_origin", origin);
							consentTarget.searchParams.set("client_name", checked.client.client_name);
							consentTarget.searchParams.set("scope", checked.params.scopes.join(" "));
							status = 302;
							res.writeHead(status, {
								location: consentTarget.toString(),
								"cache-control": "no-store",
								"referrer-policy": "no-referrer",
								...sharedHeaders,
							});
							res.end();
							return;
						}
					}

					const html = Buffer.from(renderAuthorizePage({ client: checked.client, params: checked.params }), "utf8");
					status = 200;
					res.writeHead(status, {
						"content-type": "text/html; charset=utf-8",
						"content-length": html.length,
						"cache-control": "no-store",
						"x-content-type-options": "nosniff",
						"x-frame-options": "DENY",
						"referrer-policy": "no-referrer",
						"content-security-policy": buildAuthorizeCsp(checked.params.redirectUri),
						...sharedHeaders,
					});
					res.end(html);
					return;
				}

				if (req.method === "POST") {
					const body = await readBody(req, OAUTH_MAX_BODY_BYTES);
					if (body.tooLarge) {
						status = 413;
						sendJson(res, status, { error: "invalid_request", error_description: "Payload too large." }, sharedHeaders);
						return;
					}
					let form;
					try {
						form = parseFormOrJsonBody(body.text || "", req.headers["content-type"]);
					} catch {
						status = 400;
						sendJson(res, status, { error: "invalid_request", error_description: "Invalid form payload." }, sharedHeaders);
						return;
					}

					const rawTxn = typeof form?.txn === "string" ? form.txn.trim() : "";
					let checked;
					if (rawTxn) {
						checked = oauthStore.resolveConsentTransaction(rawTxn);
						if (checked.ok && typeof form?.scope === "string" && form.scope.trim()) {
							const allowed = new Set(checked.params.scopes);
							const narrowed = form.scope
								.trim()
								.split(/\s+/)
								.filter((scope) => allowed.has(scope));
							if (narrowed.length) checked.params.scopes = Array.from(new Set(narrowed));
						}
					} else {
						const formParams = new URLSearchParams();
						for (const [k, v] of Object.entries(form || {})) {
							if (typeof v === "string") formParams.set(k, v);
						}
						checked = await oauthStore.validateAuthorizeParams(formParams);
					}

					if (!checked.ok) {
						status = 400;
						sendJson(res, status, { error: checked.error, error_description: checked.description }, sharedHeaders);
						return;
					}

					if (String(form?.action || "").trim().toLowerCase() === "deny") {
						const denyTarget = new URL(checked.params.redirectUri);
						denyTarget.searchParams.set("error", "access_denied");
						denyTarget.searchParams.set("error_description", "The user denied the authorization request.");
						if (checked.params.state) denyTarget.searchParams.set("state", checked.params.state);
						status = 302;
						res.writeHead(status, {
							location: denyTarget.toString(),
							"cache-control": "no-store",
							"referrer-policy": "no-referrer",
							...sharedHeaders,
						});
						res.end();
						return;
					}

					const redirectExternalConsentError = (errorCode) => {
						if (!rawTxn || !settings.oauthConsentUrl) return false;
						let retryUrl;
						try {
							retryUrl = new URL(settings.oauthConsentUrl);
						} catch {
							return false;
						}
						if (retryUrl.protocol !== "https:" && retryUrl.protocol !== "http:") return false;
						retryUrl.searchParams.set("txn", rawTxn);
						retryUrl.searchParams.set("mcp_origin", origin);
						retryUrl.searchParams.set("client_name", checked.client.client_name);
						retryUrl.searchParams.set("scope", checked.params.scopes.join(" "));
						retryUrl.searchParams.set("error", errorCode);
						status = 302;
						res.writeHead(status, {
							location: retryUrl.toString(),
							"cache-control": "no-store",
							"referrer-policy": "no-referrer",
							...sharedHeaders,
						});
						res.end();
						return true;
					};

					const apiToken = typeof form?.api_token === "string" ? form.api_token.trim() : "";
					if (!apiToken) {
						if (redirectExternalConsentError("missing_token")) return;
						const html = Buffer.from(
							renderAuthorizePage({
								client: checked.client,
								params: checked.params,
								errorMessage: "Please enter a valid Verifik API token.",
							}),
							"utf8"
						);
						status = 400;
						res.writeHead(status, {
							"content-type": "text/html; charset=utf-8",
							"content-length": html.length,
							"cache-control": "no-store",
							"x-content-type-options": "nosniff",
							"x-frame-options": "DENY",
							"referrer-policy": "no-referrer",
							"content-security-policy": buildAuthorizeCsp(checked.params.redirectUri),
							...sharedHeaders,
						});
						res.end(html);
						return;
					}

					secrets = [apiToken];
					const verified = await runWithRequestContext({ source: "oauth-authorize", token: apiToken }, () =>
						catalogLru.get(apiToken, baseConfig)
					);
					if (verified.rejected || !verified.catalogCache) {
						if (redirectExternalConsentError("token_rejected")) return;
						const html = Buffer.from(
							renderAuthorizePage({
								client: checked.client,
								params: checked.params,
								errorMessage: "Verifik rejected this API token. Check your token and try again.",
							}),
							"utf8"
						);
						status = 401;
						res.writeHead(status, {
							"content-type": "text/html; charset=utf-8",
							"content-length": html.length,
							"cache-control": "no-store",
							"x-content-type-options": "nosniff",
							"x-frame-options": "DENY",
							"referrer-policy": "no-referrer",
							"content-security-policy": buildAuthorizeCsp(checked.params.redirectUri),
							...sharedHeaders,
						});
						res.end(html);
						return;
					}

					const code = await oauthStore.issueAuthorizationCode({
						clientId: checked.params.clientId,
						redirectUri: checked.params.redirectUri,
						codeChallenge: checked.params.codeChallenge,
						scopes: checked.params.scopes,
						verifikToken: apiToken,
						resource: checked.params.resource,
					});
					const redirectTarget = new URL(checked.params.redirectUri);
					redirectTarget.searchParams.set("code", code);
					if (checked.params.state) redirectTarget.searchParams.set("state", checked.params.state);
					status = 302;
					res.writeHead(status, {
						location: redirectTarget.toString(),
						"cache-control": "no-store",
						"referrer-policy": "no-referrer",
						...sharedHeaders,
					});
					res.end();
					return;
				}

				status = 405;
				sendJson(res, status, { error: "method_not_allowed", message: "Use GET or POST." }, { ...sharedHeaders, allow: "GET, POST" });
				return;
			}

			if (path === OAUTH_TOKEN_PATH) {
				if (req.method !== "POST") {
					status = 405;
					sendJson(res, status, { error: "method_not_allowed", message: "Use POST." }, { ...sharedHeaders, allow: "POST" });
					return;
				}
				const body = await readBody(req, OAUTH_MAX_BODY_BYTES);
				if (body.tooLarge) {
					status = 413;
					sendJson(res, status, { error: "invalid_request", error_description: "Payload too large." }, sharedHeaders);
					return;
				}
				let params;
				try {
					params = parseFormOrJsonBody(body.text || "", req.headers["content-type"]);
				} catch {
					status = 400;
					sendJson(res, status, { error: "invalid_request", error_description: "Malformed token request body." }, sharedHeaders);
					return;
				}
				const grantType = String(params?.grant_type || "").trim();
				let exchanged;
				if (grantType === "authorization_code") {
					exchanged = await oauthStore.exchangeAuthorizationCode({
						code: params.code,
						clientId: params.client_id,
						redirectUri: params.redirect_uri,
						codeVerifier: params.code_verifier,
					});
				} else if (grantType === "refresh_token") {
					exchanged = oauthStore.refreshAccessToken({
						refreshToken: params.refresh_token,
						clientId: params.client_id,
						scope: params.scope,
					});
				} else {
					status = 400;
					sendJson(
						res,
						status,
						{ error: "unsupported_grant_type", error_description: "Use authorization_code or refresh_token." },
						sharedHeaders
					);
					return;
				}

				if (!exchanged.ok) {
					status = 400;
					sendJson(res, status, { error: exchanged.error, error_description: exchanged.description }, sharedHeaders);
					return;
				}
				status = 200;
				sendJson(res, status, exchanged.tokenResponse, { ...sharedHeaders, pragma: "no-cache" });
				return;
			}

			if (req.method !== "POST" && req.method !== "GET" && req.method !== "DELETE") {
				status = 405;
				sendJson(
					res,
					status,
					{ error: "method_not_allowed", message: "Use POST, GET, or DELETE." },
					{ ...sharedHeaders, allow: "POST, GET, DELETE" }
				);
				return;
			}

			const lite = path === MCP_LITE_PATH;
			const wwwAuthenticate = buildWwwAuthenticateHeader(
				origin,
				"invalid_token",
				lite ? OAUTH_PROTECTED_RESOURCE_LITE_PATH : OAUTH_PROTECTED_RESOURCE_PATH
			);

			const credential = extractCredential(req);
			if (!credential.token) {
				status = 401;
				sendJson(
					res,
					status,
					{
						error: "unauthorized",
						message: credential.presented
							? "The Authorization header must be Bearer <token>, or send the token in x-api-key."
							: "Send the Verifik API token as Authorization: Bearer <token>, in x-api-key, or connect via OAuth.",
					},
					{
						...sharedHeaders,
						"www-authenticate": wwwAuthenticate,
					}
				);
				return;
			}

			const resolvedCredential = oauthStore.resolveBearerCredential(credential.token);
			if (resolvedCredential.rejected || !resolvedCredential.token) {
				status = 401;
				sendJson(
					res,
					status,
					{
						error: "unauthorized",
						message: "The OAuth access token is invalid or expired. Re-authenticate via OAuth.",
					},
					{
						...sharedHeaders,
						"www-authenticate": wwwAuthenticate,
					}
				);
				return;
			}

			secrets = [credential.token, resolvedCredential.token];
			scrubRequestHeaders(req, ["authorization", "x-api-key"]);
			req.url = stripSensitiveQuery(req.url);

			const decision = rateLimiter.check(hashToken(resolvedCredential.token));
			if (!decision.allowed) {
				status = 429;
				sendJson(
					res,
					status,
					{ error: "rate_limited", message: "Too many requests for this token. Try again later." },
					{ ...sharedHeaders, "retry-after": String(decision.retryAfterSeconds) }
				);
				return;
			}

			let parsedBody;
			if (req.method === "POST") {
				const body = await readBody(req, settings.maxBodyBytes);
				if (body.tooLarge) {
					status = 413;
					sendJson(
						res,
						status,
						{ error: "payload_too_large", message: "The request body exceeds the configured limit." },
						sharedHeaders
					);
					return;
				}
				if (body.text.trim()) {
					try {
						parsedBody = JSON.parse(body.text);
					} catch {
						status = 400;
						sendJson(res, status, { error: "invalid_json", message: "The request body is not valid JSON." }, sharedHeaders);
						return;
					}
				}
				const summary = summarizeRpc(parsedBody);
				mcpMethod = summary.mcpMethod;
				tool = summary.tool;
			}

			const requestContextBag = {
				source: "http",
				token: resolvedCredential.token,
				scopes: resolvedCredential.scopes,
				authType: resolvedCredential.authType,
				clientId: resolvedCredential.clientId,
			};

			const loaded = await runWithRequestContext(requestContextBag, () =>
				catalogLru.get(resolvedCredential.token, baseConfig)
			);
			cache = loaded.cacheHit ? "hit" : loaded.rejected ? "rejected" : loaded.catalogCache?.state?.source || "miss";

			if (loaded.rejected || !loaded.catalogCache) {
				status = 401;
				sendJson(
					res,
					status,
					{
						error: "unauthorized",
						message:
							"The API token was rejected. Create a token in Smart-Agent at https://ai.verifik.co under Settings, API Tokens.",
					},
					{
						...sharedHeaders,
						"www-authenticate": wwwAuthenticate,
					}
				);
				return;
			}

			const requestUrl = new URL(req.url || MCP_PATH, "http://localhost");
			const headerValue = (name) => {
				const raw = req.headers[name];
				return typeof raw === "string" ? raw : undefined;
			};
			const oauthReadOnly =
				resolvedCredential.authType === "oauth" &&
				resolvedCredential.scopes.includes("mcp:read") &&
				!resolvedCredential.scopes.includes("mcp:verify");
			const readOnly =
				baseConfig.readOnly ||
				oauthReadOnly ||
				parseBooleanEnv(requestUrl.searchParams.get("read_only") || undefined, false) ||
				parseBooleanEnv(headerValue("x-verifik-read-only"), false);

			const requestCountry = parseListEnv(
				requestUrl.searchParams.get("country") || headerValue("x-verifik-country")
			);
			const requestBaseCategory = parseListEnv(
				requestUrl.searchParams.get("base_category") || headerValue("x-verifik-base-category")
			);
			const requestCodes = parseListEnv(
				requestUrl.searchParams.get("codes") || headerValue("x-verifik-codes")
			);
			const rawSmartCheckOnly =
				requestUrl.searchParams.get("smartcheck_only") ?? headerValue("x-verifik-smartcheck-only");
			const smartCheckOnly =
				rawSmartCheckOnly !== null && rawSmartCheckOnly !== undefined && rawSmartCheckOnly !== ""
					? parseBooleanEnv(rawSmartCheckOnly, baseConfig.smartCheckOnly)
					: baseConfig.smartCheckOnly;

			const countryFilter = requestCountry.length ? requestCountry : baseConfig.countryFilter;
			const baseCategoryFilter = requestBaseCategory.length
				? requestBaseCategory
				: baseConfig.baseCategoryFilter;
			const codeAllowlist = requestCodes.length ? requestCodes : baseConfig.codeAllowlist;

			const hasCatalogFilterOverride =
				requestCountry.length > 0 ||
				requestBaseCategory.length > 0 ||
				requestCodes.length > 0 ||
				smartCheckOnly !== baseConfig.smartCheckOnly;

			const serverConfig =
				readOnly === baseConfig.readOnly && !hasCatalogFilterOverride
					? baseConfig
					: {
							...baseConfig,
							readOnly,
							countryFilter,
							baseCategoryFilter,
							codeAllowlist,
							smartCheckOnly,
						};

			const requestCatalogCache = hasCatalogFilterOverride
				? createFilteredCatalogView(loaded.catalogCache, serverConfig)
				: loaded.catalogCache;

			const mcpServer = buildServer({
				config: serverConfig,
				catalogCache: requestCatalogCache,
				log: () => {},
				listChanged: false,
				maxResultChars: settings.maxResultChars,
				lite,
			});
			const transport = new StreamableHTTPServerTransport({
				sessionIdGenerator: undefined,
				enableJsonResponse: true,
			});
			transport.onerror = () => {};
			req.auth = {
				token: resolvedCredential.token,
				clientId: resolvedCredential.clientId,
				scopes: resolvedCredential.scopes,
			};

			await mcpServer.connect(transport);
			try {
				await runWithRequestContext(requestContextBag, () =>
					transport.handleRequest(req, res, parsedBody)
				);
			} finally {
				status = res.statusCode || status;
				await Promise.allSettled([transport.close(), mcpServer.close()]);
			}
		} catch {
			status = 500;
			sendJson(res, status, { error: "internal_error", message: "The request could not be completed." }, sharedHeaders);
		} finally {
			status = res.statusCode || status;
			try {
				logLine();
			} catch {
				// A log failure must not change the HTTP response.
			}
		}
	});

	return server;
};

/**
 * @param {Parameters<typeof createHttpServer>[0] & { host?: string, port?: number }} [options]
 */
const startHttpServer = (options = {}) =>
	new Promise((resolve, reject) => {
		const host = options.host || "127.0.0.1";
		const port = options.port == null ? 0 : options.port;
		const httpServer = createHttpServer(options);
		httpServer.once("error", reject);
		httpServer.listen(port, host, () => {
			const address = httpServer.address();
			const boundPort = address && typeof address === "object" ? address.port : port;
			resolve({
				httpServer,
				url: `http://${host === "0.0.0.0" ? "127.0.0.1" : host}:${boundPort}`,
				close: () =>
					new Promise((done, fail) => {
						httpServer.close((error) => (error ? fail(error) : done()));
					}),
			});
		});
	});

const main = async () => {
	const settings = loadHttpSettings();
	const httpServer = createHttpServer();
	await new Promise((resolve, reject) => {
		httpServer.once("error", reject);
		httpServer.listen(settings.port, settings.host, resolve);
	});
	process.stderr.write(`[verifik] http listening on ${settings.host}:${settings.port}\n`);

	const shutdown = () => {
		httpServer.close(() => process.exit(0));
	};
	process.on("SIGINT", shutdown);
	process.on("SIGTERM", shutdown);
};

if (require.main === module) {
	main().catch(() => {
		process.exit(1);
	});
}

module.exports = {
	MCP_PATH,
	MCP_LITE_PATH,
	HEALTH_PATH,
	createHttpServer,
	startHttpServer,
	extractCredential,
	createFilteredCatalogView,
	main,
};
