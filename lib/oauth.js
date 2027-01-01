"use strict";

const crypto = require("node:crypto");

const { createRedisClient } = require("./catalog-redis");

const OAUTH_PROTECTED_RESOURCE_PATH = "/.well-known/oauth-protected-resource";
const OAUTH_PROTECTED_RESOURCE_MCP_PATH = "/.well-known/oauth-protected-resource/mcp";
const OAUTH_PROTECTED_RESOURCE_LITE_PATH = "/.well-known/oauth-protected-resource/mcp/lite";
const OAUTH_AUTH_SERVER_PATH = "/.well-known/oauth-authorization-server";
const OAUTH_REGISTER_PATH = "/oauth/register";
const OAUTH_AUTHORIZE_PATH = "/oauth/authorize";
const OAUTH_TOKEN_PATH = "/oauth/token";

const SUPPORTED_SCOPES = ["mcp:read", "mcp:verify", "mcp:sandbox"];
const DEFAULT_SCOPES = ["mcp:read", "mcp:verify"];

const ACCESS_TOKEN_PREFIX = "vko_";
const REFRESH_TOKEN_PREFIX = "vkr_";
const CONSENT_TXN_PREFIX = "vkt_";
const AUTH_CODE_ENVELOPE_PREFIX = "vkce_";
const OAUTH_CLIENT_KEY_PREFIX = "oauth:client:";
const OAUTH_CODE_KEY_PREFIX = "oauth:code:";
const ACCESS_TOKEN_TTL_SECONDS = 3600;
const REFRESH_TOKEN_TTL_SECONDS = 30 * 24 * 3600;
const CLIENT_TTL_SECONDS = 30 * 24 * 3600;
const CONSENT_TXN_TTL_SECONDS = 10 * 60;
const AUTH_CODE_TTL_SECONDS = 300;
const MAX_CLIENTS = 1024;
const MAX_CODES = 1024;

const OAUTH_CONSENT_CSP =
	"default-src 'none'; style-src 'unsafe-inline'; img-src 'self' data:; form-action 'self'; base-uri 'none'; frame-ancestors 'none'";

/**
 * Build a strict CSP for the OAuth consent page whose `form-action` allows
 * `'self'` plus the single validated registered `redirect_uri` origin so
 * Chromium browsers allow the 302 redirect after `<form method="POST">`.
 * @param {string} redirectUri
 */
const buildAuthorizeCsp = (redirectUri) => {
	let target = "";
	try {
		const parsed = new URL(redirectUri);
		if (parsed.protocol === "https:" || parsed.protocol === "http:") {
			target = parsed.origin;
		} else if (ALLOWED_NATIVE_SCHEMES.has(parsed.protocol)) {
			target = parsed.protocol;
		}
	} catch {
		// fall back to 'self' only
	}
	const formAction = target ? `'self' ${target}` : "'self'";
	return `default-src 'none'; style-src 'unsafe-inline'; img-src 'self' data:; form-action ${formAction}; base-uri 'none'; frame-ancestors 'none'`;
};

const LOOPBACK_HOSTS = new Set(["localhost", "127.0.0.1", "[::1]", "::1"]);
const ALLOWED_NATIVE_SCHEMES = new Set(["antigravity:", "vscode:", "cursor:", "claude:"]);

/**
 * @param {string} value
 */
const escapeHtml = (value) =>
	String(value || "")
		.replace(/&/g, "&amp;")
		.replace(/</g, "&lt;")
		.replace(/>/g, "&gt;")
		.replace(/"/g, "&quot;")
		.replace(/'/g, "&#39;");

/**
 * @param {string} verifier
 */
const computeS256Challenge = (verifier) =>
	crypto.createHash("sha256").update(String(verifier), "utf8").digest("base64url");

/**
 * @param {string} a
 * @param {string} b
 */
const safeEqual = (a, b) => {
	const left = Buffer.from(String(a || ""), "utf8");
	const right = Buffer.from(String(b || ""), "utf8");
	if (left.length !== right.length) return false;
	return crypto.timingSafeEqual(left, right);
};

/**
 * @param {string} rawUri
 */
const isAllowedRedirectUri = (rawUri) => {
	if (typeof rawUri !== "string" || !rawUri.trim() || rawUri.length > 2048) return false;
	let parsed;
	try {
		parsed = new URL(rawUri);
	} catch {
		return false;
	}
	if (parsed.hash) return false;
	if (parsed.protocol === "https:") return Boolean(parsed.hostname);
	if (parsed.protocol === "http:") return LOOPBACK_HOSTS.has(parsed.hostname.toLowerCase());
	if (ALLOWED_NATIVE_SCHEMES.has(parsed.protocol)) return true;
	return false;
};

/**
 * @param {string | undefined} rawScope
 * @returns {string[]}
 */
const parseScopes = (rawScope) => {
	if (!rawScope || !String(rawScope).trim()) return [...DEFAULT_SCOPES];
	const requested = String(rawScope)
		.trim()
		.split(/\s+/)
		.filter((scope) => SUPPORTED_SCOPES.includes(scope));
	return requested.length ? Array.from(new Set(requested)) : [...DEFAULT_SCOPES];
};

/**
 * @param {import("node:http").IncomingMessage} req
 * @param {string} [configuredOrigin]
 */
const resolvePublicOrigin = (req, configuredOrigin = "") => {
	const explicit = String(configuredOrigin || "").trim().replace(/\/+$/, "");
	if (explicit) return explicit;

	const forwardedProto = String(req.headers["x-forwarded-proto"] || "")
		.split(",")[0]
		.trim()
		.toLowerCase();
	const host = String(req.headers["x-forwarded-host"] || req.headers.host || "mcp.verifik.co")
		.split(",")[0]
		.trim();
	const isLocal = /^(localhost|127\.0\.0\.1|\[::1\])(?::\d+)?$/i.test(host);
	const proto = forwardedProto === "http" || forwardedProto === "https" ? forwardedProto : isLocal ? "http" : "https";
	return `${proto}://${host}`;
};

/**
 * @param {string} origin
 * @param {string} [oauthIssuer]
 * @param {string} [resourcePath] strict clients need this to equal the address they connect to
 */
const buildProtectedResourceMetadata = (origin, oauthIssuer = "", resourcePath = "/mcp") => {
	const cleanOrigin = origin.replace(/\/+$/, "");
	const issuer = String(oauthIssuer || cleanOrigin).replace(/\/+$/, "");
	return {
		resource: `${cleanOrigin}${resourcePath}`,
		authorization_servers: [issuer],
		bearer_methods_supported: ["header"],
		scopes_supported: [...SUPPORTED_SCOPES],
		resource_name: "Verifik MCP",
		resource_documentation: "https://docs.verifik.co/mcp",
	};
};

/**
 * @param {string} origin
 * @param {string} [oauthIssuer]
 */
const buildAuthorizationServerMetadata = (origin, oauthIssuer = "") => {
	const cleanOrigin = origin.replace(/\/+$/, "");
	const issuer = String(oauthIssuer || cleanOrigin).replace(/\/+$/, "");
	return {
		issuer,
		authorization_endpoint: `${issuer}${OAUTH_AUTHORIZE_PATH}`,
		token_endpoint: `${issuer}${OAUTH_TOKEN_PATH}`,
		registration_endpoint: `${issuer}${OAUTH_REGISTER_PATH}`,
		response_types_supported: ["code"],
		grant_types_supported: ["authorization_code", "refresh_token"],
		code_challenge_methods_supported: ["S256"],
		token_endpoint_auth_methods_supported: ["none", "client_secret_post"],
		scopes_supported: [...SUPPORTED_SCOPES],
		service_documentation: "https://docs.verifik.co/mcp",
	};
};

/**
 * @param {string} origin
 * @param {string} [error]
 * @param {string} [metadataPath]
 */
const buildWwwAuthenticateHeader = (origin, error = "invalid_token", metadataPath = OAUTH_PROTECTED_RESOURCE_PATH) => {
	const cleanOrigin = origin.replace(/\/+$/, "");
	let realm = "mcp.verifik.co";
	try {
		realm = new URL(cleanOrigin).host || realm;
	} catch {
		// keep default realm
	}
	return `Bearer realm="${realm}", resource_metadata="${cleanOrigin}${metadataPath}", error="${error}"`;
};

class OAuthStore {
	/**
	 * @param {{
	 *   secret?: string,
	 *   accessTokenTtlSeconds?: number,
	 *   refreshTokenTtlSeconds?: number,
	 *   clientTtlSeconds?: number,
	 *   authCodeTtlSeconds?: number,
	 *   redisUrl?: string,
	 *   redis?: {
	 *     get: (key: string) => Promise<string | null>,
	 *     set: (key: string, value: string, ttlSeconds: number) => Promise<void>,
	 *     del?: (key: string) => Promise<number>,
	 *     getdel?: (key: string) => Promise<string | null>,
	 *   } | null,
	 * }} [options]
	 */
	constructor(options = {}) {
		const seed = String(options.secret || "").trim();
		const isProduction = String(options.nodeEnv ?? process.env.NODE_ENV ?? "").trim().toLowerCase() === "production";
		this.ephemeralSecret = !seed;
		if (!seed && isProduction) {
			const warning =
				"[verifik-mcp] ERROR: VERIFIK_MCP_OAUTH_SECRET is not set while NODE_ENV=production. Generating an ephemeral random key — OAuth access and refresh tokens will be invalidated across restarts or replicas.";
			if (typeof options.onWarn === "function") {
				options.onWarn(warning);
			} else {
				process.stderr.write(`${warning}\n`);
			}
			if (options.requireSecretInProduction) {
				throw new Error(warning);
			}
		}
		this.key = seed
			? crypto.createHash("sha256").update(seed, "utf8").digest()
			: crypto.randomBytes(32);
		this.accessTokenTtlSeconds =
			Number.isFinite(options.accessTokenTtlSeconds) && options.accessTokenTtlSeconds > 0
				? options.accessTokenTtlSeconds
				: ACCESS_TOKEN_TTL_SECONDS;
		this.refreshTokenTtlSeconds =
			Number.isFinite(options.refreshTokenTtlSeconds) && options.refreshTokenTtlSeconds > 0
				? options.refreshTokenTtlSeconds
				: REFRESH_TOKEN_TTL_SECONDS;
		this.clientTtlSeconds =
			Number.isFinite(options.clientTtlSeconds) && options.clientTtlSeconds > 0
				? Math.floor(options.clientTtlSeconds)
				: CLIENT_TTL_SECONDS;
		this.authCodeTtlSeconds =
			Number.isFinite(options.authCodeTtlSeconds) && options.authCodeTtlSeconds > 0
				? Math.floor(options.authCodeTtlSeconds)
				: AUTH_CODE_TTL_SECONDS;
		this.redis = options.redis || null;
		if (!this.redis && options.redisUrl) {
			try {
				this.redis = createRedisClient(options.redisUrl);
			} catch {
				this.redis = null;
			}
		}
		/** @type {Map<string, { client_id: string, client_name: string, redirect_uris: string[], token_endpoint_auth_method: string, createdAt: number }>} */
		this.clients = new Map();
		/** @type {Map<string, { clientId: string, redirectUri: string, codeChallenge: string, scopes: string[], verifikToken: string, resource: string, expiresAt: number }>} */
		this.codes = new Map();
	}

	/**
	 * @param {string} prefix
	 * @param {Record<string, unknown>} payload
	 */
	sealToken(prefix, payload) {
		const iv = crypto.randomBytes(12);
		const cipher = crypto.createCipheriv("aes-256-gcm", this.key, iv);
		const plaintext = Buffer.from(JSON.stringify(payload), "utf8");
		const ciphertext = Buffer.concat([cipher.update(plaintext), cipher.final()]);
		const tag = cipher.getAuthTag();
		return `${prefix}${Buffer.concat([iv, tag, ciphertext]).toString("base64url")}`;
	}

	/**
	 * @param {string} prefix
	 * @param {string} raw
	 */
	unsealToken(prefix, raw) {
		if (typeof raw !== "string" || !raw.startsWith(prefix)) return null;
		try {
			const buf = Buffer.from(raw.slice(prefix.length), "base64url");
			if (buf.length < 29) return null;
			const iv = buf.subarray(0, 12);
			const tag = buf.subarray(12, 28);
			const ciphertext = buf.subarray(28);
			const decipher = crypto.createDecipheriv("aes-256-gcm", this.key, iv);
			decipher.setAuthTag(tag);
			const plaintext = Buffer.concat([decipher.update(ciphertext), decipher.final()]).toString("utf8");
			const parsed = JSON.parse(plaintext);
			if (!parsed || typeof parsed !== "object") return null;
			return parsed;
		} catch {
			return null;
		}
	}

	/**
	 * @param {{ client_id: string, client_name: string, redirect_uris: string[], token_endpoint_auth_method: string, createdAt: number }} record
	 */
	cacheClient(record) {
		if (this.clients.size >= MAX_CLIENTS && !this.clients.has(record.client_id)) {
			const oldestKey = this.clients.keys().next().value;
			if (oldestKey) this.clients.delete(oldestKey);
		}
		this.clients.set(record.client_id, record);
	}

	/**
	 * Look up a registered DCR client from memory or Redis.
	 * @param {string} clientId
	 */
	async getClient(clientId) {
		if (!clientId) return null;
		const cached = this.clients.get(clientId);
		if (cached) return cached;
		if (!this.redis) return null;

		try {
			const raw = await this.redis.get(`${OAUTH_CLIENT_KEY_PREFIX}${clientId}`);
			if (!raw || typeof raw !== "string") return null;
			const parsed = JSON.parse(raw);
			if (
				!parsed ||
				typeof parsed !== "object" ||
				parsed.client_id !== clientId ||
				!Array.isArray(parsed.redirect_uris) ||
				!parsed.redirect_uris.length ||
				!parsed.redirect_uris.every(isAllowedRedirectUri)
			) {
				return null;
			}
			const record = {
				client_id: parsed.client_id,
				client_name:
					typeof parsed.client_name === "string" && parsed.client_name.trim()
						? parsed.client_name.trim().slice(0, 120)
						: "MCP Client",
				redirect_uris: parsed.redirect_uris,
				token_endpoint_auth_method: parsed.token_endpoint_auth_method === "client_secret_post" ? "client_secret_post" : "none",
				createdAt: Number.isFinite(parsed.createdAt) ? parsed.createdAt : Date.now(),
			};
			this.cacheClient(record);
			return record;
		} catch {
			return null;
		}
	}

	/**
	 * RFC 7591 Dynamic Client Registration.
	 * @param {unknown} body
	 */
	async registerClient(body) {
		if (!body || typeof body !== "object" || Array.isArray(body)) {
			return { ok: false, error: "invalid_client_metadata", description: "Request body must be a JSON object." };
		}

		const rawRedirects = Array.isArray(body.redirect_uris) ? body.redirect_uris : [];
		if (!rawRedirects.length || !rawRedirects.every(isAllowedRedirectUri)) {
			return {
				ok: false,
				error: "invalid_redirect_uri",
				description: "redirect_uris must be a non-empty array of valid https, loopback http, or supported app redirect URIs without fragments.",
			};
		}

		const clientName =
			typeof body.client_name === "string" && body.client_name.trim()
				? body.client_name.trim().slice(0, 120)
				: "MCP Client";
		const authMethod = body.token_endpoint_auth_method === "client_secret_post" ? "client_secret_post" : "none";
		const clientId = `vkc_${crypto.randomBytes(16).toString("base64url")}`;

		const record = {
			client_id: clientId,
			client_name: clientName,
			redirect_uris: Array.from(new Set(rawRedirects)),
			token_endpoint_auth_method: authMethod,
			createdAt: Date.now(),
		};
		this.cacheClient(record);

		if (this.redis) {
			try {
				await this.redis.set(`${OAUTH_CLIENT_KEY_PREFIX}${clientId}`, JSON.stringify(record), this.clientTtlSeconds);
			} catch {
				// Fall back cleanly to in-memory storage on transient Redis errors.
			}
		}

		return {
			ok: true,
			client: {
				client_id: record.client_id,
				client_id_issued_at: Math.floor(record.createdAt / 1000),
				client_name: record.client_name,
				redirect_uris: record.redirect_uris,
				grant_types: ["authorization_code", "refresh_token"],
				response_types: ["code"],
				token_endpoint_auth_method: record.token_endpoint_auth_method,
			},
		};
	}

	/**
	 * @param {URLSearchParams} params
	 */
	async validateAuthorizeParams(params) {
		const clientId = String(params.get("client_id") || "").trim();
		const redirectUri = String(params.get("redirect_uri") || "").trim();
		const responseType = String(params.get("response_type") || "").trim();
		const codeChallenge = String(params.get("code_challenge") || "").trim();
		const codeChallengeMethod = String(params.get("code_challenge_method") || "").trim();
		const state = String(params.get("state") || "").trim();
		const resource = String(params.get("resource") || "").trim();
		const scopes = parseScopes(params.get("scope") || undefined);

		const client = await this.getClient(clientId);
		if (!client) {
			return { ok: false, error: "invalid_client", description: "Unknown client_id. Register via /oauth/register first." };
		}
		if (!redirectUri || !client.redirect_uris.includes(redirectUri)) {
			return { ok: false, error: "invalid_request", description: "redirect_uri is not registered for this client." };
		}
		if (responseType !== "code") {
			return { ok: false, error: "unsupported_response_type", description: "Only response_type=code is supported.", redirectUri, state };
		}
		if (codeChallengeMethod !== "S256" || !/^[A-Za-z0-9_-]{43,128}$/.test(codeChallenge)) {
			return {
				ok: false,
				error: "invalid_request",
				description: "PKCE with code_challenge_method=S256 and a valid code_challenge is required.",
				redirectUri,
				state,
			};
		}

		return {
			ok: true,
			client,
			params: {
				clientId,
				redirectUri,
				codeChallenge,
				codeChallengeMethod,
				state,
				resource,
				scopes,
			},
		};
	}

	/**
	 * Mint a signed, tamper-proof short-lived consent transaction (`vkt_...`)
	 * so an external first-party consent page (e.g. `verifik.app/auth/mcp-connect`)
	 * can authenticate the user and POST back without exposing client secrets.
	 * @param {{ clientId: string, redirectUri: string, codeChallenge: string, codeChallengeMethod: string, state: string, resource: string, scopes: string[] }} params
	 * @param {{ client_name: string }} client
	 */
	createConsentTransaction(params, client) {
		const nowSec = Math.floor(Date.now() / 1000);
		return this.sealToken(CONSENT_TXN_PREFIX, {
			k: "txn",
			c: params.clientId,
			cn: client?.client_name || "MCP Client",
			r: params.redirectUri,
			cc: params.codeChallenge,
			cm: params.codeChallengeMethod || "S256",
			s: params.scopes,
			st: params.state || "",
			res: params.resource || "",
			exp: nowSec + CONSENT_TXN_TTL_SECONDS,
		});
	}

	/**
	 * Validate and unpack a consent transaction (`vkt_...`).
	 * @param {string} rawTxn
	 */
	resolveConsentTransaction(rawTxn) {
		const decoded = this.unsealToken(CONSENT_TXN_PREFIX, String(rawTxn || "").trim());
		const nowSec = Math.floor(Date.now() / 1000);
		if (
			!decoded ||
			decoded.k !== "txn" ||
			typeof decoded.exp !== "number" ||
			decoded.exp <= nowSec ||
			typeof decoded.c !== "string" ||
			!decoded.c ||
			typeof decoded.r !== "string" ||
			!isAllowedRedirectUri(decoded.r) ||
			typeof decoded.cc !== "string" ||
			!/^[A-Za-z0-9_-]{43,128}$/.test(decoded.cc)
		) {
			return {
				ok: false,
				error: "invalid_request",
				description: "OAuth consent transaction is invalid or expired. Restart sign-in from your MCP client.",
			};
		}

		const scopes = Array.isArray(decoded.s) && decoded.s.length ? decoded.s : [...DEFAULT_SCOPES];
		return {
			ok: true,
			client: {
				client_id: decoded.c,
				client_name: typeof decoded.cn === "string" && decoded.cn ? decoded.cn : "MCP Client",
			},
			params: {
				clientId: decoded.c,
				redirectUri: decoded.r,
				codeChallenge: decoded.cc,
				codeChallengeMethod: decoded.cm === "S256" ? "S256" : "S256",
				state: typeof decoded.st === "string" ? decoded.st : "",
				resource: typeof decoded.res === "string" ? decoded.res : "",
				scopes,
			},
		};
	}

	/**
	 * @param {{ clientId: string, redirectUri: string, codeChallenge: string, scopes: string[], verifikToken: string, resource?: string }} input
	 */
	async issueAuthorizationCode(input) {
		const now = Date.now();
		for (const [key, entry] of this.codes.entries()) {
			if (entry.expiresAt <= now) this.codes.delete(key);
		}

		const code = `vkcode_${crypto.randomBytes(24).toString("base64url")}`;
		const record = {
			clientId: input.clientId,
			redirectUri: input.redirectUri,
			codeChallenge: input.codeChallenge,
			scopes: [...input.scopes],
			verifikToken: input.verifikToken,
			resource: input.resource || "",
			expiresAt: now + this.authCodeTtlSeconds * 1000,
		};

		let persistedToRedis = false;
		if (this.redis) {
			try {
				const sealed = this.sealToken(AUTH_CODE_ENVELOPE_PREFIX, record);
				await this.redis.set(`${OAUTH_CODE_KEY_PREFIX}${code}`, sealed, this.authCodeTtlSeconds);
				persistedToRedis = true;
			} catch {
				// Fall back cleanly to in-memory storage on transient Redis errors.
			}
		}

		if (!persistedToRedis) {
			if (this.codes.size >= MAX_CODES) {
				const oldestKey = this.codes.keys().next().value;
				if (oldestKey) this.codes.delete(oldestKey);
			}
			this.codes.set(code, record);
		}

		return code;
	}

	/**
	 * @param {{ clientId: string, scopes: string[], verifikToken: string }} input
	 */
	mintTokenPair(input) {
		const nowSec = Math.floor(Date.now() / 1000);
		const accessToken = this.sealToken(ACCESS_TOKEN_PREFIX, {
			k: "access",
			c: input.clientId,
			s: input.scopes,
			t: input.verifikToken,
			exp: nowSec + this.accessTokenTtlSeconds,
		});
		const refreshToken = this.sealToken(REFRESH_TOKEN_PREFIX, {
			k: "refresh",
			c: input.clientId,
			s: input.scopes,
			t: input.verifikToken,
			exp: nowSec + this.refreshTokenTtlSeconds,
		});
		return {
			access_token: accessToken,
			token_type: "Bearer",
			expires_in: this.accessTokenTtlSeconds,
			refresh_token: refreshToken,
			scope: input.scopes.join(" "),
		};
	}

	/**
	 * Atomically consume a single-use authorization code from Redis.
	 * @param {string} code
	 */
	async consumeRedisCode(code) {
		if (!this.redis || !code) return null;
		const key = `${OAUTH_CODE_KEY_PREFIX}${code}`;
		try {
			let raw = null;
			if (typeof this.redis.getdel === "function") {
				raw = await this.redis.getdel(key);
			} else {
				raw = await this.redis.get(key);
				if (raw && typeof this.redis.del === "function") {
					await this.redis.del(key);
				}
			}
			if (!raw || typeof raw !== "string") return null;
			return this.unsealToken(AUTH_CODE_ENVELOPE_PREFIX, raw);
		} catch {
			return null;
		}
	}

	/**
	 * @param {{ code: string, clientId: string, redirectUri: string, codeVerifier: string }} input
	 */
	async exchangeAuthorizationCode(input) {
		const code = String(input.code || "").trim();
		if (!code) {
			return { ok: false, error: "invalid_grant", description: "Authorization code is invalid or expired." };
		}

		let entry = await this.consumeRedisCode(code);
		if (!entry) {
			const local = this.codes.get(code);
			// Single-use: always consume immediately when found.
			if (local) {
				this.codes.delete(code);
				entry = local;
			}
		}

		if (!entry || typeof entry.expiresAt !== "number" || entry.expiresAt <= Date.now()) {
			return { ok: false, error: "invalid_grant", description: "Authorization code is invalid or expired." };
		}
		if (entry.clientId !== String(input.clientId || "").trim()) {
			return { ok: false, error: "invalid_grant", description: "client_id does not match the authorization code." };
		}
		if (entry.redirectUri !== String(input.redirectUri || "").trim()) {
			return { ok: false, error: "invalid_grant", description: "redirect_uri does not match the authorization code." };
		}
		const verifier = String(input.codeVerifier || "").trim();
		if (!/^[A-Za-z0-9._~-]{43,128}$/.test(verifier)) {
			return { ok: false, error: "invalid_grant", description: "PKCE code_verifier is missing or invalid." };
		}
		if (!safeEqual(computeS256Challenge(verifier), entry.codeChallenge)) {
			return { ok: false, error: "invalid_grant", description: "PKCE code_verifier verification failed." };
		}

		return {
			ok: true,
			tokenResponse: this.mintTokenPair({
				clientId: entry.clientId,
				scopes: entry.scopes,
				verifikToken: entry.verifikToken,
			}),
		};
	}

	/**
	 * @param {{ refreshToken: string, clientId: string, scope?: string }} input
	 */
	refreshAccessToken(input) {
		const decoded = this.unsealToken(REFRESH_TOKEN_PREFIX, String(input.refreshToken || "").trim());
		const nowSec = Math.floor(Date.now() / 1000);
		if (!decoded || decoded.k !== "refresh" || typeof decoded.exp !== "number" || decoded.exp <= nowSec) {
			return { ok: false, error: "invalid_grant", description: "Refresh token is invalid or expired." };
		}
		const clientId = String(input.clientId || "").trim();
		if (clientId && decoded.c !== clientId) {
			return { ok: false, error: "invalid_grant", description: "client_id does not match refresh token." };
		}

		const grantedScopes = Array.isArray(decoded.s) ? decoded.s : [...DEFAULT_SCOPES];
		const requested = input.scope ? parseScopes(input.scope).filter((s) => grantedScopes.includes(s)) : grantedScopes;
		const finalScopes = requested.length ? requested : grantedScopes;

		return {
			ok: true,
			tokenResponse: this.mintTokenPair({
				clientId: decoded.c,
				scopes: finalScopes,
				verifikToken: decoded.t,
			}),
		};
	}

	/**
	 * Unwraps an OAuth access token (`vko_...`) or passes through a direct Verifik API token.
	 * @param {string} rawToken
	 */
	resolveBearerCredential(rawToken) {
		if (typeof rawToken !== "string" || !rawToken.trim()) {
			return { rejected: true, token: "", scopes: [], clientId: "", authType: "none" };
		}
		if (!rawToken.startsWith(ACCESS_TOKEN_PREFIX)) {
			return {
				rejected: false,
				token: rawToken,
				scopes: [],
				clientId: "api-key",
				authType: "api-key",
			};
		}

		const decoded = this.unsealToken(ACCESS_TOKEN_PREFIX, rawToken);
		const nowSec = Math.floor(Date.now() / 1000);
		if (!decoded || decoded.k !== "access" || typeof decoded.t !== "string" || !decoded.t || typeof decoded.exp !== "number" || decoded.exp <= nowSec) {
			return { rejected: true, token: "", scopes: [], clientId: "", authType: "oauth" };
		}

		return {
			rejected: false,
			token: decoded.t,
			scopes: Array.isArray(decoded.s) ? decoded.s : [],
			clientId: typeof decoded.c === "string" ? decoded.c : "oauth-client",
			authType: "oauth",
		};
	}
}

/**
 * Render the OAuth 2.1 PKCE consent page for connecting a Verifik account.
 * @param {{
 *   client: { client_id: string, client_name: string },
 *   params: { clientId: string, redirectUri: string, codeChallenge: string, codeChallengeMethod: string, state: string, resource: string, scopes: string[] },
 *   errorMessage?: string
 * }} view
 */
const renderAuthorizePage = ({ client, params, errorMessage = "" }) => {
	const scopeBadges = params.scopes
		.map((scope) => `<span class="badge">${escapeHtml(scope)}</span>`)
		.join(" ");
	const errorBlock = errorMessage
		? `<div class="alert" role="alert">${escapeHtml(errorMessage)}</div>`
		: "";

	return `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>Connect Verifik Account — OAuth</title>
<style>
	* { box-sizing: border-box; }
	body {
		margin: 0;
		min-height: 100vh;
		display: grid;
		place-items: center;
		padding: 24px;
		background: #0b0d12;
		color: #f3f5f8;
		font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif;
	}
	.card {
		width: 100%;
		max-width: 440px;
		background: #141821;
		border: 1px solid #262c3a;
		border-radius: 16px;
		padding: 28px;
		box-shadow: 0 24px 60px rgba(0, 0, 0, 0.45);
	}
	h1 { margin: 0 0 8px; font-size: 20px; font-weight: 600; }
	p { margin: 0 0 16px; font-size: 14px; line-height: 1.5; color: #a7b0c0; }
	.scopes { display: flex; flex-wrap: wrap; gap: 8px; margin-bottom: 18px; }
	.badge {
		padding: 4px 10px;
		border-radius: 999px;
		background: #1e2638;
		border: 1px solid #303b54;
		color: #d6e0f5;
		font-size: 12px;
		font-family: ui-monospace, SFMono-Regular, Menlo, monospace;
	}
	label { display: block; margin-bottom: 6px; font-size: 13px; font-weight: 500; color: #dbe2ef; }
	input[type="password"] {
		width: 100%;
		padding: 10px 12px;
		border-radius: 10px;
		border: 1px solid #323b4d;
		background: #0e121a;
		color: #f3f5f8;
		font-size: 14px;
		margin-bottom: 14px;
	}
	button {
		width: 100%;
		padding: 11px 16px;
		border-radius: 10px;
		border: 0;
		background: #4f6ef7;
		color: #ffffff;
		font-size: 14px;
		font-weight: 600;
		cursor: pointer;
	}
	button:hover { background: #3f5de5; }
	.alert {
		margin-bottom: 16px;
		padding: 10px 12px;
		border-radius: 10px;
		background: rgba(239, 68, 68, 0.14);
		border: 1px solid rgba(239, 68, 68, 0.4);
		color: #fecaca;
		font-size: 13px;
	}
	.meta { margin-top: 14px; font-size: 12px; color: #8792a5; }
	a { color: #8ba4ff; text-decoration: none; }
</style>
</head>
<body>
	<main class="card">
		<h1>Connect Verifik</h1>
		<p><strong>${escapeHtml(client.client_name)}</strong> is requesting access to your Verifik MCP account.</p>
		<div class="scopes">${scopeBadges}</div>
		${errorBlock}
		<form method="POST" action="${OAUTH_AUTHORIZE_PATH}">
			<input type="hidden" name="client_id" value="${escapeHtml(params.clientId)}">
			<input type="hidden" name="redirect_uri" value="${escapeHtml(params.redirectUri)}">
			<input type="hidden" name="response_type" value="code">
			<input type="hidden" name="code_challenge" value="${escapeHtml(params.codeChallenge)}">
			<input type="hidden" name="code_challenge_method" value="${escapeHtml(params.codeChallengeMethod)}">
			<input type="hidden" name="scope" value="${escapeHtml(params.scopes.join(" "))}">
			<input type="hidden" name="state" value="${escapeHtml(params.state)}">
			<input type="hidden" name="resource" value="${escapeHtml(params.resource)}">
			<label for="api_token">Verifik API Token</label>
			<input id="api_token" name="api_token" type="password" required autocomplete="off" placeholder="Paste your Verifik API token">
			<button type="submit">Authorize &amp; Connect</button>
		</form>
		<p class="meta">Credentials are verified against Verifik and bound to this OAuth session. Need a token? Create one at <a href="https://verifik.app" target="_blank" rel="noopener noreferrer">verifik.app</a>.</p>
	</main>
</body>
</html>`;
};

module.exports = {
	OAUTH_PROTECTED_RESOURCE_PATH,
	OAUTH_PROTECTED_RESOURCE_MCP_PATH,
	OAUTH_PROTECTED_RESOURCE_LITE_PATH,
	OAUTH_AUTH_SERVER_PATH,
	OAUTH_REGISTER_PATH,
	OAUTH_AUTHORIZE_PATH,
	OAUTH_TOKEN_PATH,
	OAUTH_CONSENT_CSP,
	buildAuthorizeCsp,
	SUPPORTED_SCOPES,
	DEFAULT_SCOPES,
	ACCESS_TOKEN_PREFIX,
	REFRESH_TOKEN_PREFIX,
	CONSENT_TXN_PREFIX,
	OAUTH_CLIENT_KEY_PREFIX,
	OAUTH_CODE_KEY_PREFIX,
	CLIENT_TTL_SECONDS,
	AUTH_CODE_TTL_SECONDS,
	OAuthStore,
	computeS256Challenge,
	isAllowedRedirectUri,
	parseScopes,
	resolvePublicOrigin,
	buildProtectedResourceMetadata,
	buildAuthorizationServerMetadata,
	buildWwwAuthenticateHeader,
	renderAuthorizePage,
};
