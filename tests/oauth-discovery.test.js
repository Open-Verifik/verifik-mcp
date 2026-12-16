"use strict";

const { describe, it, beforeEach, afterEach } = require("node:test");
const assert = require("node:assert/strict");
const crypto = require("node:crypto");
const net = require("node:net");

const { startHttpServer } = require("../http");
const { CatalogLru } = require("../lib/catalog-lru");
const {
	OAUTH_PROTECTED_RESOURCE_PATH,
	OAUTH_AUTH_SERVER_PATH,
	OAUTH_REGISTER_PATH,
	OAUTH_AUTHORIZE_PATH,
	OAUTH_TOKEN_PATH,
	OAUTH_CLIENT_KEY_PREFIX,
	OAUTH_CODE_KEY_PREFIX,
	CLIENT_TTL_SECONDS,
	AUTH_CODE_TTL_SECONDS,
	OAuthStore,
	computeS256Challenge,
} = require("../lib/oauth");

const API_BASE = "https://api.verifik.test";
const VALID_TOKEN = "vk_live_valid_secret_token_123456";

const jsonResponse = (body, status = 200) => ({
	ok: status >= 200 && status < 300,
	status,
	statusText: status === 200 ? "OK" : "Error",
	headers: { get: () => "application/json" },
	json: async () => body,
	text: async () => JSON.stringify(body),
});

describe("OAuth 2.1 & MCP Authorization Discovery", { concurrency: false }, () => {
	let realFetch;
	let started;

	beforeEach(() => {
		realFetch = global.fetch;
		started = null;
	});

	afterEach(async () => {
		global.fetch = realFetch;
		if (started) await started.close();
	});

	const boot = async (extraSettings = {}) => {
		global.fetch = async (url, init) => {
			const target = String(url);
			if (started && target.startsWith(started.url)) return realFetch(url, init);
			const auth = init?.headers?.Authorization || "";
			if (auth !== `Bearer ${VALID_TOKEN}`) {
				return jsonResponse({ code: "Unauthorized", message: "Invalid token" }, 401);
			}
			if (target.includes("/v2/client-features")) return jsonResponse({ data: [], page: 1, pages: 1 });
			if (target.includes("/v2/app-features")) {
				return jsonResponse({
					data: [
						{
							code: "colombia_api_identity_lookup",
							name: "Colombia Identity Lookup",
							description: "Verify a citizen ID in Colombia",
							url: "v2/co/cedula",
							method: "GET",
							smartCheckEnabled: true,
							country: "Colombia",
							baseCategory: "identity",
							price: 0.1,
							dependencies: [{ field: "documentNumber", type: "String", required: true }],
						},
					],
					page: 1,
					pages: 1,
					total: 1,
				});
			}
			if (target.includes("/v2/clients?populates[]=clientSettings")) {
				return jsonResponse({
					data: {
						credits: 42.5,
						extraCredits: 5,
						clientSettings: { sandboxMode: false },
					},
				});
			}
			return jsonResponse({ data: { ok: true } });
		};

		started = await startHttpServer({
			config: {
				apiBase: API_BASE,
				token: "",
				tokenMissing: true,
				readOnly: false,
				smartCheckOnly: false,
				countryFilter: [],
				baseCategoryFilter: [],
				codeAllowlist: [],
				catalogRefreshMs: 0,
				catalogTimeoutMs: 1000,
				catalogRetryDelayMs: 0,
				requestTimeoutMs: 1000,
			},
			catalogLru: new CatalogLru({ ttlMs: 60_000, maxEntries: 8 }),
			log: () => {},
			settings: {
				corsOrigins: [],
				rateLimitRpm: 0,
				catalogTtlMs: 60_000,
				maxBodyBytes: 12 * 1024 * 1024,
				maxResultChars: 45_000,
				oauthSecret: "unit-test-oauth-signing-secret-32b",
				...extraSettings,
			},
		});
		return started;
	};

	it("serves RFC 9728, RFC 8414 metadata and 401 WWW-Authenticate resource_metadata", async () => {
		const srv = await boot();

		const pr = await fetch(`${srv.url}${OAUTH_PROTECTED_RESOURCE_PATH}`);
		assert.equal(pr.status, 200);
		const prJson = await pr.json();
		assert.equal(prJson.resource, `${srv.url}/mcp`);
		assert.deepEqual(prJson.authorization_servers, [srv.url]);
		assert.deepEqual(prJson.bearer_methods_supported, ["header"]);
		assert.ok(prJson.scopes_supported.includes("mcp:read"));
		assert.ok(prJson.scopes_supported.includes("mcp:verify"));
		assert.ok(prJson.scopes_supported.includes("mcp:sandbox"));

		const asMeta = await fetch(`${srv.url}${OAUTH_AUTH_SERVER_PATH}`);
		assert.equal(asMeta.status, 200);
		const asJson = await asMeta.json();
		assert.equal(asJson.issuer, srv.url);
		assert.equal(asJson.authorization_endpoint, `${srv.url}${OAUTH_AUTHORIZE_PATH}`);
		assert.equal(asJson.token_endpoint, `${srv.url}${OAUTH_TOKEN_PATH}`);
		assert.equal(asJson.registration_endpoint, `${srv.url}${OAUTH_REGISTER_PATH}`);
		assert.deepEqual(asJson.code_challenge_methods_supported, ["S256"]);

		const unauth = await fetch(`${srv.url}/mcp`, {
			method: "POST",
			headers: { "content-type": "application/json", accept: "application/json, text/event-stream" },
			body: JSON.stringify({ jsonrpc: "2.0", id: 1, method: "tools/list", params: {} }),
		});
		assert.equal(unauth.status, 401);
		const wwwAuth = unauth.headers.get("www-authenticate") || "";
		assert.match(wwwAuth, /Bearer /);
		assert.match(wwwAuth, new RegExp(`resource_metadata="${srv.url.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}${OAUTH_PROTECTED_RESOURCE_PATH}"`));
	});

	it("completes Dynamic Client Registration + PKCE S256 + MCP call + refresh_token", async () => {
		const srv = await boot();

		// Reject unsafe redirect URIs
		const badReg = await fetch(`${srv.url}${OAUTH_REGISTER_PATH}`, {
			method: "POST",
			headers: { "content-type": "application/json" },
			body: JSON.stringify({ client_name: "Bad", redirect_uris: ["http://evil.example/cb"] }),
		});
		assert.equal(badReg.status, 400);

		// Register loopback Antigravity client
		const redirectUri = "http://127.0.0.1:49200/callback";
		const regRes = await fetch(`${srv.url}${OAUTH_REGISTER_PATH}`, {
			method: "POST",
			headers: { "content-type": "application/json" },
			body: JSON.stringify({ client_name: "Antigravity IDE", redirect_uris: [redirectUri] }),
		});
		assert.equal(regRes.status, 201);
		const client = await regRes.json();
		assert.match(client.client_id, /^vkc_/);

		const verifier = crypto.randomBytes(32).toString("base64url");
		const challenge = computeS256Challenge(verifier);

		// GET consent page
		const authUrl = new URL(`${srv.url}${OAUTH_AUTHORIZE_PATH}`);
		authUrl.searchParams.set("client_id", client.client_id);
		authUrl.searchParams.set("redirect_uri", redirectUri);
		authUrl.searchParams.set("response_type", "code");
		authUrl.searchParams.set("code_challenge", challenge);
		authUrl.searchParams.set("code_challenge_method", "S256");
		authUrl.searchParams.set("scope", "mcp:read mcp:verify");
		authUrl.searchParams.set("state", "xyz-state");

		const consentRes = await fetch(authUrl);
		assert.equal(consentRes.status, 200);
		const consentCsp = consentRes.headers.get("content-security-policy") || "";
		assert.match(consentCsp, /default-src 'none'/);
		assert.match(consentCsp, /form-action 'self' http:\/\/127\.0\.0\.1:49200/);
		const consentHtml = await consentRes.text();
		assert.match(consentHtml, /Antigravity IDE/);

		// POST consent with rejected token -> 401
		const badSubmit = await fetch(`${srv.url}${OAUTH_AUTHORIZE_PATH}`, {
			method: "POST",
			headers: { "content-type": "application/x-www-form-urlencoded" },
			redirect: "manual",
			body: new URLSearchParams({
				client_id: client.client_id,
				redirect_uri: redirectUri,
				response_type: "code",
				code_challenge: challenge,
				code_challenge_method: "S256",
				scope: "mcp:read mcp:verify",
				state: "xyz-state",
				api_token: "wrong-token",
			}),
		});
		assert.equal(badSubmit.status, 401);

		// POST consent with valid token -> 302 redirect with code + state
		const okSubmit = await fetch(`${srv.url}${OAUTH_AUTHORIZE_PATH}`, {
			method: "POST",
			headers: { "content-type": "application/x-www-form-urlencoded" },
			redirect: "manual",
			body: new URLSearchParams({
				client_id: client.client_id,
				redirect_uri: redirectUri,
				response_type: "code",
				code_challenge: challenge,
				code_challenge_method: "S256",
				scope: "mcp:read mcp:verify",
				state: "xyz-state",
				api_token: VALID_TOKEN,
			}),
		});
		assert.equal(okSubmit.status, 302);
		const location = new URL(okSubmit.headers.get("location") || "");
		assert.equal(location.origin + location.pathname, redirectUri);
		assert.equal(location.searchParams.get("state"), "xyz-state");
		const code = location.searchParams.get("code");
		assert.match(code || "", /^vkcode_/);

		// Exchange code with valid verifier
		const tokenRes = await fetch(`${srv.url}${OAUTH_TOKEN_PATH}`, {
			method: "POST",
			headers: { "content-type": "application/x-www-form-urlencoded" },
			body: new URLSearchParams({
				grant_type: "authorization_code",
				code,
				client_id: client.client_id,
				redirect_uri: redirectUri,
				code_verifier: verifier,
			}),
		});
		assert.equal(tokenRes.status, 200);
		const tokens = await tokenRes.json();
		assert.match(tokens.access_token, /^vko_/);
		assert.match(tokens.refresh_token, /^vkr_/);
		assert.equal(tokens.token_type, "Bearer");

		// Replay of single-use code fails
		const replayRes = await fetch(`${srv.url}${OAUTH_TOKEN_PATH}`, {
			method: "POST",
			headers: { "content-type": "application/x-www-form-urlencoded" },
			body: new URLSearchParams({
				grant_type: "authorization_code",
				code,
				client_id: client.client_id,
				redirect_uri: redirectUri,
				code_verifier: verifier,
			}),
		});
		assert.equal(replayRes.status, 400);

		// Call /mcp with OAuth access token -> verifik_account_status sees oauth authType + scopes
		const mcpRes = await fetch(`${srv.url}/mcp`, {
			method: "POST",
			headers: {
				authorization: `Bearer ${tokens.access_token}`,
				"content-type": "application/json",
				accept: "application/json, text/event-stream",
			},
			body: JSON.stringify({
				jsonrpc: "2.0",
				id: 2,
				method: "tools/call",
				params: { name: "verifik_account_status", arguments: {} },
			}),
		});
		assert.equal(mcpRes.status, 200);
		const mcpBody = await mcpRes.json();
		const statusPayload = JSON.parse(mcpBody.result.content[0].text);
		assert.equal(statusPayload.authenticated, true);
		assert.equal(statusPayload.authType, "oauth");
		assert.deepEqual(statusPayload.scopes, ["mcp:read", "mcp:verify"]);
		assert.equal(statusPayload.credits, 42.5);

		// Refresh token mints a read-only scoped token when narrowed to mcp:read
		const refreshRes = await fetch(`${srv.url}${OAUTH_TOKEN_PATH}`, {
			method: "POST",
			headers: { "content-type": "application/x-www-form-urlencoded" },
			body: new URLSearchParams({
				grant_type: "refresh_token",
				refresh_token: tokens.refresh_token,
				client_id: client.client_id,
				scope: "mcp:read",
			}),
		});
		assert.equal(refreshRes.status, 200);
		const refreshed = await refreshRes.json();
		assert.equal(refreshed.scope, "mcp:read");

		// mcp:read-only token hides write tools such as verifik_document_liveness
		const listRes = await fetch(`${srv.url}/mcp`, {
			method: "POST",
			headers: {
				authorization: `Bearer ${refreshed.access_token}`,
				"content-type": "application/json",
				accept: "application/json, text/event-stream",
			},
			body: JSON.stringify({ jsonrpc: "2.0", id: 3, method: "tools/list", params: {} }),
		});
		assert.equal(listRes.status, 200);
		const listBody = await listRes.json();
		const toolNames = listBody.result.tools.map((t) => t.name);
		assert.ok(toolNames.includes("verifik_account_status"));
		assert.equal(toolNames.includes("verifik_document_liveness"), false);
	});

	it("delegates GET/POST /oauth/authorize to external consent URL via signed txn (approve, deny, token_rejected)", async () => {
		const consentUrl = "https://ai.verifik.co/auth/mcp-connect";
		const srv = await boot({ oauthConsentUrl: consentUrl });

		const redirectUri = "http://127.0.0.1:49201/callback";
		const regRes = await fetch(`${srv.url}${OAUTH_REGISTER_PATH}`, {
			method: "POST",
			headers: { "content-type": "application/json" },
			body: JSON.stringify({ client_name: "Google Antigravity", redirect_uris: [redirectUri] }),
		});
		assert.equal(regRes.status, 201);
		const client = await regRes.json();

		const verifier = crypto.randomBytes(32).toString("base64url");
		const challenge = computeS256Challenge(verifier);

		// 1. GET /oauth/authorize redirects to ai.verifik.co/auth/mcp-connect with signed vkt_ txn
		const authUrl = new URL(`${srv.url}${OAUTH_AUTHORIZE_PATH}`);
		authUrl.searchParams.set("client_id", client.client_id);
		authUrl.searchParams.set("redirect_uri", redirectUri);
		authUrl.searchParams.set("response_type", "code");
		authUrl.searchParams.set("code_challenge", challenge);
		authUrl.searchParams.set("code_challenge_method", "S256");
		authUrl.searchParams.set("scope", "mcp:read mcp:verify");
		authUrl.searchParams.set("state", "ext-state-1");

		const getRes = await fetch(authUrl, { redirect: "manual" });
		assert.equal(getRes.status, 302);
		const consentRedirect = new URL(getRes.headers.get("location") || "");
		assert.equal(`${consentRedirect.origin}${consentRedirect.pathname}`, consentUrl);
		const txn = consentRedirect.searchParams.get("txn") || "";
		assert.match(txn, /^vkt_/);
		assert.equal(consentRedirect.searchParams.get("mcp_origin"), srv.url);
		assert.equal(consentRedirect.searchParams.get("client_name"), "Google Antigravity");
		assert.equal(consentRedirect.searchParams.get("scope"), "mcp:read mcp:verify");

		// 2. Deny posts action=deny -> 302 to redirect_uri with error=access_denied
		const denyRes = await fetch(`${srv.url}${OAUTH_AUTHORIZE_PATH}`, {
			method: "POST",
			headers: { "content-type": "application/x-www-form-urlencoded" },
			redirect: "manual",
			body: new URLSearchParams({ txn, action: "deny" }),
		});
		assert.equal(denyRes.status, 302);
		const denyLoc = new URL(denyRes.headers.get("location") || "");
		assert.equal(`${denyLoc.origin}${denyLoc.pathname}`, redirectUri);
		assert.equal(denyLoc.searchParams.get("error"), "access_denied");
		assert.equal(denyLoc.searchParams.get("state"), "ext-state-1");

		// 3. Invalid token redirects back to consentUrl with error=token_rejected
		const badTokRes = await fetch(`${srv.url}${OAUTH_AUTHORIZE_PATH}`, {
			method: "POST",
			headers: { "content-type": "application/x-www-form-urlencoded" },
			redirect: "manual",
			body: new URLSearchParams({ txn, api_token: "bad-token" }),
		});
		assert.equal(badTokRes.status, 302);
		const retryLoc = new URL(badTokRes.headers.get("location") || "");
		assert.equal(`${retryLoc.origin}${retryLoc.pathname}`, consentUrl);
		assert.equal(retryLoc.searchParams.get("error"), "token_rejected");

		// 4. Valid token with narrowed scope mcp:read completes PKCE code grant
		const okRes = await fetch(`${srv.url}${OAUTH_AUTHORIZE_PATH}`, {
			method: "POST",
			headers: { "content-type": "application/x-www-form-urlencoded" },
			redirect: "manual",
			body: new URLSearchParams({ txn, api_token: VALID_TOKEN, scope: "mcp:read" }),
		});
		assert.equal(okRes.status, 302);
		const okLoc = new URL(okRes.headers.get("location") || "");
		assert.equal(`${okLoc.origin}${okLoc.pathname}`, redirectUri);
		assert.equal(okLoc.searchParams.get("state"), "ext-state-1");
		const code = okLoc.searchParams.get("code") || "";
		assert.match(code, /^vkcode_/);

		const tokenRes = await fetch(`${srv.url}${OAUTH_TOKEN_PATH}`, {
			method: "POST",
			headers: { "content-type": "application/x-www-form-urlencoded" },
			body: new URLSearchParams({
				grant_type: "authorization_code",
				code,
				client_id: client.client_id,
				redirect_uri: redirectUri,
				code_verifier: verifier,
			}),
		});
		assert.equal(tokenRes.status, 200);
		const tokens = await tokenRes.json();
		assert.equal(tokens.scope, "mcp:read");
		assert.match(tokens.access_token, /^vko_/);
	});

	it("persists DCR clients and single-use auth codes in Redis across two separate HTTP server instances", async () => {
		const store = new Map();
		const ttls = new Map();
		const commandsSeen = [];

		const readRespCommand = (buf) => {
			if (!buf.startsWith("*")) return null;
			const headerEnd = buf.indexOf("\r\n");
			if (headerEnd < 0) return null;
			const count = Number(buf.slice(1, headerEnd));
			let offset = headerEnd + 2;
			const parts = [];
			for (let i = 0; i < count; i += 1) {
				if (buf[offset] !== "$") return null;
				const lenEnd = buf.indexOf("\r\n", offset);
				if (lenEnd < 0) return null;
				const byteLen = Number(buf.slice(offset + 1, lenEnd));
				const restBuf = Buffer.from(buf.slice(lenEnd + 2), "utf8");
				if (restBuf.length < byteLen + 2) return null;
				parts.push(restBuf.subarray(0, byteLen).toString("utf8"));
				const consumedChars = Buffer.byteLength(buf.slice(0, lenEnd + 2), "utf8") + byteLen + 2;
				buf = Buffer.from(buf, "utf8").subarray(consumedChars).toString("utf8");
				offset = 0;
			}
			return { parts, rest: buf };
		};

		const redisServer = net.createServer((socket) => {
			let buffer = "";
			socket.on("data", (chunk) => {
				buffer += chunk.toString("utf8");
				while (buffer.length) {
					const cmd = readRespCommand(buffer);
					if (!cmd) return;
					buffer = cmd.rest;
					const [rawName, key, value, flag, ttl] = cmd.parts;
					const name = String(rawName || "").toUpperCase();
					commandsSeen.push(name);
					if (name === "SET") {
						store.set(key, value);
						if (String(flag || "").toUpperCase() === "EX") ttls.set(key, Number(ttl));
						socket.write("+OK\r\n");
						continue;
					}
					if (name === "GET") {
						const stored = store.get(key);
						socket.write(stored == null ? "$-1\r\n" : `$${Buffer.byteLength(stored)}\r\n${stored}\r\n`);
						continue;
					}
					if (name === "GETDEL") {
						const stored = store.get(key);
						store.delete(key);
						socket.write(stored == null ? "$-1\r\n" : `$${Buffer.byteLength(stored)}\r\n${stored}\r\n`);
						continue;
					}
					if (name === "DEL") {
						const existed = store.delete(key) ? 1 : 0;
						socket.write(`:${existed}\r\n`);
						continue;
					}
					socket.write(`-ERR unknown command '${name}'\r\n`);
				}
			});
		});

		await new Promise((resolve) => redisServer.listen(0, "127.0.0.1", resolve));
		const { port: redisPort } = redisServer.address();
		const redisUrl = `redis://127.0.0.1:${redisPort}`;

		const serverUrls = [];
		global.fetch = async (url, init) => {
			const target = String(url);
			if (serverUrls.some((base) => target.startsWith(base))) return realFetch(url, init);
			const auth = init?.headers?.Authorization || "";
			if (auth !== `Bearer ${VALID_TOKEN}`) {
				return jsonResponse({ code: "Unauthorized", message: "Invalid token" }, 401);
			}
			if (target.includes("/v2/client-features")) return jsonResponse({ data: [], page: 1, pages: 1 });
			if (target.includes("/v2/app-features")) {
				return jsonResponse({ data: [], page: 1, pages: 1, total: 0 });
			}
			if (target.includes("/v2/clients?populates[]=clientSettings")) {
				return jsonResponse({
					data: {
						credits: 99,
						extraCredits: 0,
						clientSettings: { sandboxMode: false },
					},
				});
			}
			return jsonResponse({ data: { ok: true } });
		};

		const makeInstance = () =>
			startHttpServer({
				config: {
					apiBase: API_BASE,
					token: "",
					tokenMissing: true,
					readOnly: false,
					smartCheckOnly: false,
					countryFilter: [],
					baseCategoryFilter: [],
					codeAllowlist: [],
					catalogRefreshMs: 0,
					catalogTimeoutMs: 1000,
					catalogRetryDelayMs: 0,
					requestTimeoutMs: 1000,
				},
				catalogLru: new CatalogLru({ ttlMs: 60_000, maxEntries: 8 }),
				log: () => {},
				settings: {
					corsOrigins: [],
					rateLimitRpm: 0,
					catalogTtlMs: 60_000,
					maxBodyBytes: 12 * 1024 * 1024,
					maxResultChars: 45_000,
					oauthSecret: "shared-multi-replica-oauth-secret-32b",
					redisUrl,
				},
			});

		let srvA;
		let srvB;
		try {
			srvA = await makeInstance();
			srvB = await makeInstance();
			serverUrls.push(srvA.url, srvB.url);

			// 1. Register client on instance A
			const redirectUri = "http://127.0.0.1:49202/callback";
			const regRes = await fetch(`${srvA.url}${OAUTH_REGISTER_PATH}`, {
				method: "POST",
				headers: { "content-type": "application/json" },
				body: JSON.stringify({ client_name: "Antigravity Replica Test", redirect_uris: [redirectUri] }),
			});
			assert.equal(regRes.status, 201);
			const client = await regRes.json();
			assert.equal(ttls.get(`${OAUTH_CLIENT_KEY_PREFIX}${client.client_id}`), CLIENT_TTL_SECONDS);

			const verifier = crypto.randomBytes(32).toString("base64url");
			const challenge = computeS256Challenge(verifier);

			// 2. Authorize (GET + POST) on instance B using client registered on A
			const authUrl = new URL(`${srvB.url}${OAUTH_AUTHORIZE_PATH}`);
			authUrl.searchParams.set("client_id", client.client_id);
			authUrl.searchParams.set("redirect_uri", redirectUri);
			authUrl.searchParams.set("response_type", "code");
			authUrl.searchParams.set("code_challenge", challenge);
			authUrl.searchParams.set("code_challenge_method", "S256");
			authUrl.searchParams.set("scope", "mcp:read mcp:verify");
			authUrl.searchParams.set("state", "replica-state-1");

			const getConsent = await fetch(authUrl);
			assert.equal(getConsent.status, 200);
			assert.match(await getConsent.text(), /Antigravity Replica Test/);

			const postConsent = await fetch(`${srvB.url}${OAUTH_AUTHORIZE_PATH}`, {
				method: "POST",
				headers: { "content-type": "application/x-www-form-urlencoded" },
				redirect: "manual",
				body: new URLSearchParams({
					client_id: client.client_id,
					redirect_uri: redirectUri,
					response_type: "code",
					code_challenge: challenge,
					code_challenge_method: "S256",
					scope: "mcp:read mcp:verify",
					state: "replica-state-1",
					api_token: VALID_TOKEN,
				}),
			});
			assert.equal(postConsent.status, 302);
			const callbackLoc = new URL(postConsent.headers.get("location") || "");
			const code = callbackLoc.searchParams.get("code") || "";
			assert.match(code, /^vkcode_/);

			// Verify auth code stored in Redis with 300s TTL and sealed (never stores raw API token in plaintext)
			const codeRedisKey = `${OAUTH_CODE_KEY_PREFIX}${code}`;
			assert.equal(ttls.get(codeRedisKey), AUTH_CODE_TTL_SECONDS);
			assert.equal(String(store.get(codeRedisKey) || "").includes(VALID_TOKEN), false);

			// 3. Exchange single-use code on instance A
			const tokenRes = await fetch(`${srvA.url}${OAUTH_TOKEN_PATH}`, {
				method: "POST",
				headers: { "content-type": "application/x-www-form-urlencoded" },
				body: new URLSearchParams({
					grant_type: "authorization_code",
					code,
					client_id: client.client_id,
					redirect_uri: redirectUri,
					code_verifier: verifier,
				}),
			});
			assert.equal(tokenRes.status, 200);
			const tokens = await tokenRes.json();
			assert.match(tokens.access_token, /^vko_/);
			assert.match(tokens.refresh_token, /^vkr_/);
			assert.ok(commandsSeen.includes("GETDEL"));
			assert.equal(store.has(codeRedisKey), false);

			// 4. Replay on BOTH instance A and instance B must fail
			for (const targetSrv of [srvA, srvB]) {
				const replay = await fetch(`${targetSrv.url}${OAUTH_TOKEN_PATH}`, {
					method: "POST",
					headers: { "content-type": "application/x-www-form-urlencoded" },
					body: new URLSearchParams({
						grant_type: "authorization_code",
						code,
						client_id: client.client_id,
						redirect_uri: redirectUri,
						code_verifier: verifier,
					}),
				});
				assert.equal(replay.status, 400);
				const replayJson = await replay.json();
				assert.equal(replayJson.error, "invalid_grant");
			}

			// 5. Resulting stateless access token works on instance B
			const mcpRes = await fetch(`${srvB.url}/mcp`, {
				method: "POST",
				headers: {
					authorization: `Bearer ${tokens.access_token}`,
					"content-type": "application/json",
					accept: "application/json, text/event-stream",
				},
				body: JSON.stringify({
					jsonrpc: "2.0",
					id: 1,
					method: "tools/call",
					params: { name: "verifik_account_status", arguments: {} },
				}),
			});
			assert.equal(mcpRes.status, 200);
			const mcpJson = await mcpRes.json();
			const statusPayload = JSON.parse(mcpJson.result.content[0].text);
			assert.equal(statusPayload.authenticated, true);
			assert.equal(statusPayload.credits, 99);
		} finally {
			if (srvA) await srvA.close();
			if (srvB) await srvB.close();
			await new Promise((resolve) => redisServer.close(resolve));
		}
	});

	it("falls back cleanly to GET+DEL on older Redis without GETDEL and to in-memory Maps on Redis error", async () => {
		// 1. Redis without GETDEL (returns unknown command error)
		const backing = new Map();
		const legacyRedis = {
			async get(key) {
				return backing.has(key) ? backing.get(key) : null;
			},
			async set(key, value) {
				backing.set(key, value);
			},
			async del(key) {
				return backing.delete(key) ? 1 : 0;
			},
		};
		const storeA = new OAuthStore({ secret: "legacy-redis-secret", redis: legacyRedis });
		const storeB = new OAuthStore({ secret: "legacy-redis-secret", redis: legacyRedis });
		const reg = await storeA.registerClient({ client_name: "Legacy", redirect_uris: ["http://127.0.0.1:49203/cb"] });
		assert.equal(reg.ok, true);
		const verifier = crypto.randomBytes(32).toString("base64url");
		const challenge = computeS256Challenge(verifier);
		const check = await storeB.validateAuthorizeParams(
			new URLSearchParams({
				client_id: reg.client.client_id,
				redirect_uri: "http://127.0.0.1:49203/cb",
				response_type: "code",
				code_challenge: challenge,
				code_challenge_method: "S256",
			})
		);
		assert.equal(check.ok, true);
		const code = await storeB.issueAuthorizationCode({
			clientId: reg.client.client_id,
			redirectUri: "http://127.0.0.1:49203/cb",
			codeChallenge: challenge,
			scopes: ["mcp:read"],
			verifikToken: VALID_TOKEN,
		});
		const exchanged = await storeA.exchangeAuthorizationCode({
			code,
			clientId: reg.client.client_id,
			redirectUri: "http://127.0.0.1:49203/cb",
			codeVerifier: verifier,
		});
		assert.equal(exchanged.ok, true);
		const replay = await storeA.exchangeAuthorizationCode({
			code,
			clientId: reg.client.client_id,
			redirectUri: "http://127.0.0.1:49203/cb",
			codeVerifier: verifier,
		});
		assert.equal(replay.ok, false);

		// 2. Transient Redis error falls back cleanly to in-memory Maps
		const brokenRedis = {
			async get() {
				throw new Error("ECONNREFUSED");
			},
			async set() {
				throw new Error("ECONNREFUSED");
			},
			async getdel() {
				throw new Error("ECONNREFUSED");
			},
		};
		const fallbackStore = new OAuthStore({ secret: "fallback-secret", redis: brokenRedis });
		const regFallback = await fallbackStore.registerClient({
			client_name: "Fallback",
			redirect_uris: ["http://127.0.0.1:49204/cb"],
		});
		assert.equal(regFallback.ok, true);
		const codeFallback = await fallbackStore.issueAuthorizationCode({
			clientId: regFallback.client.client_id,
			redirectUri: "http://127.0.0.1:49204/cb",
			codeChallenge: challenge,
			scopes: ["mcp:read"],
			verifikToken: VALID_TOKEN,
		});
		const exchangedFallback = await fallbackStore.exchangeAuthorizationCode({
			code: codeFallback,
			clientId: regFallback.client.client_id,
			redirectUri: "http://127.0.0.1:49204/cb",
			codeVerifier: verifier,
		});
		assert.equal(exchangedFallback.ok, true);
	});
});
