#!/usr/bin/env node
"use strict";

const { randomUUID } = require("node:crypto");
const http = require("node:http");

const { StreamableHTTPServerTransport } = require("@modelcontextprotocol/sdk/server/streamableHttp.js");

const { version: packageVersion } = require("./package.json");
const { loadConfig, loadHttpSettings, parseBooleanEnv } = require("./lib/config");
const { renderLandingPage, LANDING_CSP, FAVICON_SVG } = require("./lib/landing-page");
const { CatalogLru } = require("./lib/catalog-lru");
const { TokenRateLimiter } = require("./lib/rate-limit");
const { hashToken, redactSecrets, runWithRequestContext } = require("./lib/request-context");
const { buildServer } = require("./lib/mcp-server");

const MCP_PATH = "/mcp";
const HEALTH_PATH = "/healthz";
const ROOT_PATH = "/";
const FAVICON_PATH = "/favicon.svg";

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
	if (path === HEALTH_PATH || path === `${HEALTH_PATH}/`) return HEALTH_PATH;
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
			"Authorization, Content-Type, Accept, Mcp-Protocol-Version, Mcp-Session-Id, x-api-key, x-request-id, x-verifik-read-only",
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

/**
 * @param {{
 *   config?: import("./lib/types").McpConfig,
 *   settings?: ReturnType<typeof loadHttpSettings>,
 *   catalogLru?: CatalogLru,
 *   rateLimiter?: TokenRateLimiter,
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
				if (path !== MCP_PATH) {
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
							: "Send the Verifik API token as Authorization: Bearer <token> or in the x-api-key header.",
					},
					{
						...sharedHeaders,
						"www-authenticate": 'Bearer realm="mcp.verifik.co", error="invalid_token"',
					}
				);
				return;
			}

			secrets = [credential.token];
			scrubRequestHeaders(req, ["authorization", "x-api-key"]);
			req.url = stripSensitiveQuery(req.url);

			const decision = rateLimiter.check(hashToken(credential.token));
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

			const loaded = await runWithRequestContext({ source: "http", token: credential.token }, () =>
				catalogLru.get(credential.token, baseConfig)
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
						"www-authenticate": 'Bearer realm="mcp.verifik.co", error="invalid_token"',
					}
				);
				return;
			}

			const requestUrl = new URL(req.url || MCP_PATH, "http://localhost");
			const readOnly =
				baseConfig.readOnly ||
				parseBooleanEnv(requestUrl.searchParams.get("read_only") || undefined, false) ||
				parseBooleanEnv(
					typeof req.headers["x-verifik-read-only"] === "string" ? req.headers["x-verifik-read-only"] : undefined,
					false
				);
			const serverConfig = readOnly === baseConfig.readOnly ? baseConfig : { ...baseConfig, readOnly };
			const mcpServer = buildServer({
				config: serverConfig,
				catalogCache: loaded.catalogCache,
				log: () => {},
				listChanged: false,
				maxResultChars: settings.maxResultChars,
			});
			const transport = new StreamableHTTPServerTransport({
				sessionIdGenerator: undefined,
				enableJsonResponse: true,
			});
			transport.onerror = () => {};
			req.auth = {
				token: credential.token,
				clientId: "api-key",
				scopes: [],
			};

			await mcpServer.connect(transport);
			try {
				await runWithRequestContext({ source: "http", token: credential.token }, () =>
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
	HEALTH_PATH,
	createHttpServer,
	startHttpServer,
	extractCredential,
	main,
};
