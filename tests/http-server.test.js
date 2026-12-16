"use strict";

const { describe, it, beforeEach, afterEach } = require("node:test");
const assert = require("node:assert/strict");

const pkg = require("../package.json");
const { META_TOOL_DEFINITIONS } = require("../lib/meta-tools");
const { CatalogLru } = require("../lib/catalog-lru");
const { hashToken } = require("../lib/request-context");
const { startHttpServer } = require("../http");

const API_BASE = "https://api.verifik.test";
const TOKEN_A = "token-alpha-secret-aaa";
const TOKEN_B = "token-beta-secret-bbb";
const PII = "DOC-PII-998877";

const feature = (code, method = "GET") => ({
	code,
	name: code,
	description: `${code} lookup`,
	url: `v2/${code}`,
	method,
	smartCheckEnabled: true,
	country: "Colombia",
	baseCategory: "identity",
	price: 0.1,
	dependencies: [{ field: "documentNumber", type: "String", required: method !== "DELETE" }],
});

const jsonResponse = (body, status = 200) => ({
	ok: status >= 200 && status < 300,
	status,
	statusText: status === 200 ? "OK" : "Error",
	headers: { get: () => "application/json" },
	json: async () => body,
	text: async () => JSON.stringify(body),
});

const catalogBody = (features) => ({
	data: features,
	page: 1,
	pages: 1,
	total: features.length,
});

const baseConfig = () => ({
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
});

const rpc = (id, method, params) => ({ jsonrpc: "2.0", id, method, params });

const parseBody = (text) => {
	const trimmed = text.trim();
	if (!trimmed) return null;
	if (trimmed.startsWith("{") || trimmed.startsWith("[")) return JSON.parse(trimmed);
	const data = trimmed
		.split("\n")
		.filter((line) => line.startsWith("data:"))
		.map((line) => line.slice(5).trim())
		.filter(Boolean);
	return data.length ? JSON.parse(data[data.length - 1]) : null;
};

/**
 * @param {unknown} value
 * @param {string} secret
 * @param {Set<unknown>} [seen]
 */
const assertNoSecret = (value, secret, seen = new Set()) => {
	if (typeof value === "string") {
		assert.equal(value.includes(secret), false);
		return;
	}
	if (!value || typeof value !== "object") return;
	if (seen.has(value)) return;
	seen.add(value);
	if (value instanceof Map) {
		for (const [key, entry] of value) {
			assertNoSecret(key, secret, seen);
			assertNoSecret(entry, secret, seen);
		}
		return;
	}
	for (const entry of Object.values(value)) assertNoSecret(entry, secret, seen);
};

describe("streamable HTTP server", { concurrency: false }, () => {
	/** @type {typeof fetch} */
	let realFetch;
	let previousToken;
	/** @type {{ url: string, close: () => Promise<void> } | null} */
	let started;
	/** @type {string[]} */
	let logs;
	/** @type {{ url: string, token: string }[]} */
	let upstream;

	beforeEach(() => {
		realFetch = global.fetch;
		previousToken = process.env.VERIFIK_API_TOKEN;
		delete process.env.VERIFIK_API_TOKEN;
		started = null;
		logs = [];
		upstream = [];
	});

	afterEach(async () => {
		global.fetch = realFetch;
		if (previousToken === undefined) delete process.env.VERIFIK_API_TOKEN;
		else process.env.VERIFIK_API_TOKEN = previousToken;
		if (started) await started.close();
	});

	/**
	 * @param {{ tokenForCatalog?: (token: string) => { status?: number, features?: object[], body?: unknown, lookup?: (url: string) => unknown }} [behavior]
	 * @param {Record<string, unknown>} [options]
	 */
	const boot = async (behavior, options = {}) => {
		global.fetch = async (url, init) => {
			const target = String(url);
			if (started && target.startsWith(started.url)) return realFetch(url, init);

			const authorization = init?.headers?.Authorization || "";
			const token = authorization.startsWith("Bearer ") ? authorization.slice("Bearer ".length) : "";
			upstream.push({ url: target, token });

			if (behavior?.tokenForCatalog) {
				const plan = behavior.tokenForCatalog(token);
				if (target.includes("/v2/client-features")) {
					return jsonResponse({ data: [], page: 1, pages: 1 }, plan.status || 200);
				}
				if (target.includes("/v2/app-features")) {
					if (plan.status && plan.status !== 200) {
						return jsonResponse(plan.body || { message: "rejected" }, plan.status);
					}
					return jsonResponse(catalogBody(plan.features || [feature("alpha_lookup")]));
				}
				if (plan.lookup) return jsonResponse(plan.lookup(target));
				return jsonResponse({ data: { ok: true }, creditsCharged: 1 });
			}

			throw new Error(`unexpected upstream ${target.split("?")[0]}`);
		};

		const catalogLru = options.catalogLru || new CatalogLru({ ttlMs: 60_000, maxEntries: 8 });
		started = await startHttpServer({
			config: baseConfig(),
			catalogLru,
			log: (line) => logs.push(line),
			settings: {
				corsOrigins: [],
				rateLimitRpm: 0,
				catalogTtlMs: 60_000,
				maxBodyBytes: 12 * 1024 * 1024,
				maxResultChars: 45_000,
				...options.settings,
			},
		});
		started.catalogLru = catalogLru;
		return started;
	};

	const post = async (token, body, extraHeaders = {}, path = "/mcp") => {
		const headers = {
			"content-type": "application/json",
			accept: "application/json, text/event-stream",
			...extraHeaders,
		};
		if (token) headers.authorization = token.startsWith("Bearer ") || token.startsWith("Basic ") ? token : `Bearer ${token}`;
		const response = await realFetch(`${started.url}${path}`, {
			method: "POST",
			headers,
			body: typeof body === "string" ? body : JSON.stringify(body),
		});
		const text = await response.text();
		return { status: response.status, headers: response.headers, text, json: parseBody(text) };
	};

	const listTools = async (token, path = "/mcp") => {
		const response = await post(token, rpc(1, "tools/list", {}), {}, path);
		assert.equal(response.status, 200, response.text);
		return response.json.result.tools;
	};

	it("serves a public health check and rejects /mcp without a token", async () => {
		process.env.VERIFIK_API_TOKEN = "process-wide-token-should-not-be-used";
		await boot();

		const health = await realFetch(`${started.url}/healthz`);
		const healthBody = await health.json();
		assert.equal(health.status, 200);
		assert.deepEqual(healthBody, { status: "ok", version: pkg.version });
		assert.equal(health.headers.get("www-authenticate"), null);

		const missing = await post("", rpc(1, "initialize", { protocolVersion: "2025-03-26", capabilities: {}, clientInfo: { name: "t", version: "0" } }));
		assert.equal(missing.status, 401);
		assert.match(missing.headers.get("www-authenticate") || "", /Bearer/);
		assert.match(missing.json.message, /Authorization/);
		assert.equal(missing.text.includes("process-wide-token-should-not-be-used"), false);
		assert.equal(upstream.length, 0);

		const badScheme = await post("Basic process-wide-token-should-not-be-used", rpc(1, "tools/list", {}));
		assert.equal(badScheme.status, 401);
		assert.equal(badScheme.text.includes("process-wide-token-should-not-be-used"), false);

		const deniedGet = await realFetch(`${started.url}/mcp`);
		assert.equal(deniedGet.status, 401);
		const deniedDelete = await realFetch(`${started.url}/mcp`, { method: "DELETE" });
		assert.equal(deniedDelete.status, 401);
	});

	it("initializes over stateless JSON and serves the shared tool registry", async () => {
		await boot({
			tokenForCatalog: () => ({
				features: [feature("alpha_lookup")],
			}),
		});

		const init = await post(TOKEN_A, rpc(1, "initialize", {
			protocolVersion: "2025-03-26",
			capabilities: {},
			clientInfo: { name: "verifik-http-test", version: "0.0.0" },
		}));
		assert.equal(init.status, 200, init.text);
		assert.equal(init.json.result.serverInfo.name, "verifik");
		assert.equal(init.json.result.serverInfo.version, pkg.version);
		assert.equal(init.headers.get("mcp-session-id"), null);
		assert.equal(init.text.includes(TOKEN_A), false);

		const toolsA = await listTools(TOKEN_A);
		const namesA = toolsA.map((tool) => tool.name);
		for (const meta of META_TOOL_DEFINITIONS) assert.ok(namesA.includes(meta.name));
		assert.ok(namesA.includes("alpha_lookup"));
	});

	it("accepts x-api-key and keeps two tokens from seeing each other's catalog or credential", async () => {
		await boot({
			tokenForCatalog: (token) => ({
				features: [feature(token === TOKEN_A ? "alpha_lookup" : "beta_lookup")],
				lookup: (url) => ({ data: { url, marker: token === TOKEN_A ? "alpha" : "beta" }, creditsCharged: 1 }),
			}),
		});

		const keyResponse = await realFetch(`${started.url}/mcp`, {
			method: "POST",
			headers: {
				"content-type": "application/json",
				accept: "application/json, text/event-stream",
				"x-api-key": TOKEN_B,
			},
			body: JSON.stringify(rpc(1, "tools/list", {})),
		});
		const keyBody = parseBody(await keyResponse.text());
		assert.equal(keyResponse.status, 200);
		assert.ok(keyBody.result.tools.some((tool) => tool.name === "beta_lookup"));
		assert.equal(keyBody.result.tools.some((tool) => tool.name === "alpha_lookup"), false);

		const [callA, callB] = await Promise.all([
			post(TOKEN_A, rpc(2, "tools/call", { name: "alpha_lookup", arguments: { documentNumber: PII } })),
			post(TOKEN_B, rpc(3, "tools/call", { name: "beta_lookup", arguments: { documentNumber: "DOC-B-222" } })),
		]);
		assert.equal(callA.status, 200, callA.text);
		assert.equal(callB.status, 200, callB.text);
		assert.match(callA.json.result.content[0].text, /alpha/);
		assert.match(callB.json.result.content[0].text, /beta/);
		assert.equal(callA.text.includes(TOKEN_B), false);
		assert.equal(callB.text.includes(TOKEN_A), false);
		assert.equal(callA.text.includes(TOKEN_A), false);
		assert.equal(callB.text.includes(TOKEN_B), false);

		const lookups = upstream.filter((entry) => entry.url.includes("/v2/alpha_lookup") || entry.url.includes("/v2/beta_lookup"));
		assert.deepEqual(
			lookups.map((entry) => entry.token).sort(),
			[TOKEN_A, TOKEN_B].sort()
		);
		assert.equal(logs.join("\n").includes(TOKEN_A), false);
		assert.equal(logs.join("\n").includes(TOKEN_B), false);
		assert.equal(logs.join("\n").includes(PII), false);
		const callLog = logs.map((line) => JSON.parse(line)).find((entry) => entry.tool === "alpha_lookup");
		assert.ok(callLog);
		assert.equal(callLog.status, 200);
		assert.equal(typeof callLog.latencyMs, "number");
		assert.ok(callLog.requestId);
		assert.equal(callLog.mcpMethod, "tools/call");

		assertNoSecret(started.catalogLru, TOKEN_A);
		assertNoSecret(started.catalogLru, TOKEN_B);
		const hashes = [...started.catalogLru.entries.keys()];
		assert.ok(hashes.includes(hashToken(TOKEN_A)));
		assert.ok(hashes.includes(hashToken(TOKEN_B)));
	});

	it("returns 401 for a token the API rejects and caches that rejection", async () => {
		await boot({
			tokenForCatalog: () => ({ status: 401, body: { message: `rejected ${TOKEN_A} SSN-123-45-6789` } }),
		});

		const first = await post(TOKEN_A, rpc(1, "tools/list", {}));
		const second = await post(TOKEN_A, rpc(2, "tools/list", {}));
		assert.equal(first.status, 401);
		assert.equal(second.status, 401);
		assert.match(first.json.message, /rejected/);
		assert.equal(first.text.includes(TOKEN_A), false);
		assert.equal(first.text.includes("SSN-123-45-6789"), false);
		assert.equal(logs.join("\n").includes(TOKEN_A), false);
		assert.equal(logs.join("\n").includes("SSN-123-45-6789"), false);

		const catalogCalls = upstream.filter((entry) => entry.url.includes("/v2/app-features"));
		assert.equal(catalogCalls.length, 1);
		assertNoSecret(started.catalogLru, TOKEN_A);
	});

	it("falls back to the snapshot without putting upstream bodies in the response or logs", async () => {
		await boot({
			tokenForCatalog: () => ({ status: 500, body: { message: `down ${TOKEN_A} SSN-123-45-6789` } }),
		});

		const listed = await post(TOKEN_A, rpc(1, "tools/list", {}));
		assert.equal(listed.status, 200, listed.text);
		assert.ok(listed.json.result.tools.some((tool) => tool.name === "verifik_list_catalog"));
		assert.equal(listed.text.includes(TOKEN_A), false);
		assert.equal(listed.text.includes("SSN-123-45-6789"), false);
		assert.equal(logs.join("\n").includes(TOKEN_A), false);
		assert.equal(logs.join("\n").includes("SSN-123-45-6789"), false);
		const log = JSON.parse(logs[0]);
		assert.equal(log.cache, "snapshot");
	});

	it("rate limits per token and leaves other tokens alone", async () => {
		await boot(
			{ tokenForCatalog: () => ({ status: 401, body: { message: "no" } }) },
			{ settings: { rateLimitRpm: 2 } }
		);

		const first = await post(TOKEN_A, rpc(1, "tools/list", {}));
		const second = await post(TOKEN_A, rpc(2, "tools/list", {}));
		const third = await post(TOKEN_A, rpc(3, "tools/list", {}));
		const other = await post(TOKEN_B, rpc(4, "tools/list", {}));

		assert.equal(first.status, 401);
		assert.equal(second.status, 401);
		assert.equal(third.status, 429);
		assert.equal(third.json.error, "rate_limited");
		assert.ok(Number(third.headers.get("retry-after")) >= 1);
		assert.equal(third.text.includes(TOKEN_A), false);
		assert.equal(other.status, 401);
		assert.equal(logs.join("\n").includes(TOKEN_A), false);
	});

	it("rejects oversized bodies without logging them", async () => {
		await boot(undefined, { settings: { maxBodyBytes: 64 } });
		const bulky = JSON.stringify({
			jsonrpc: "2.0",
			id: 1,
			method: "tools/call",
			params: { name: "alpha_lookup", arguments: { documentNumber: PII, note: TOKEN_A.repeat(20) } },
		});
		const response = await post(TOKEN_A, bulky);
		assert.equal(response.status, 413);
		assert.equal(response.json.error, "payload_too_large");
		assert.equal(response.text.includes(TOKEN_A), false);
		assert.equal(response.text.includes(PII), false);
		assert.equal(logs.join("\n").includes(TOKEN_A), false);
		assert.equal(logs.join("\n").includes(PII), false);
		assert.equal(upstream.length, 0);
	});

	it("truncates oversized tool results and strips the active token", async () => {
		await boot({
			tokenForCatalog: () => ({
				features: [feature("alpha_lookup")],
				lookup: () => ({ data: { blob: `${TOKEN_A}${"x".repeat(180_000)}` }, creditsCharged: 1 }),
			}),
		});

		const response = await post(TOKEN_A, rpc(1, "tools/call", { name: "alpha_lookup", arguments: { documentNumber: "100" } }));
		assert.equal(response.status, 200, response.text);
		assert.ok(response.json.result.content[0].text.length <= 45_000);
		assert.match(response.json.result.content[0].text, /truncated/);
		assert.equal(response.text.includes(TOKEN_A), false);
		assert.equal(logs.join("\n").includes(TOKEN_A), false);
	});

	it("applies an explicit CORS allow-list and can hide writes for one request", async () => {
		await boot(
			{
				tokenForCatalog: () => ({
					features: [feature("alpha_lookup"), feature("alpha_delete", "DELETE")],
				}),
			},
			{ settings: { corsOrigins: ["https://verifik.co"] } }
		);

		const allowed = await realFetch(`${started.url}/mcp`, {
			method: "OPTIONS",
			headers: { origin: "https://verifik.co", "access-control-request-method": "POST" },
		});
		assert.equal(allowed.status, 204);
		assert.equal(allowed.headers.get("access-control-allow-origin"), "https://verifik.co");

		const blocked = await realFetch(`${started.url}/mcp`, {
			method: "OPTIONS",
			headers: { origin: "https://evil.example", "access-control-request-method": "POST" },
		});
		assert.equal(blocked.status, 403);
		assert.equal(blocked.headers.get("access-control-allow-origin"), null);
		const blockedText = await blocked.text();
		assert.equal(blockedText.includes("https://evil.example"), false);

		const tools = await listTools(TOKEN_A, "/mcp?read_only=1");
		const names = tools.map((tool) => tool.name);
		assert.ok(names.includes("alpha_lookup"));
		assert.equal(names.includes("alpha_delete"), false);

		const listed = await post(TOKEN_A, rpc(1, "tools/list", {}));
		assert.equal(listed.headers.get("access-control-allow-origin"), null);
		const withOrigin = await realFetch(`${started.url}/mcp`, {
			method: "POST",
			headers: {
				"content-type": "application/json",
				accept: "application/json, text/event-stream",
				authorization: `Bearer ${TOKEN_A}`,
				origin: "https://verifik.co",
			},
			body: JSON.stringify(rpc(2, "tools/list", {})),
		});
		assert.equal(withOrigin.headers.get("access-control-allow-origin"), "https://verifik.co");
		assert.equal(withOrigin.headers.get("access-control-allow-origin") === "https://evil.example", false);
	});

	it("serves the landing page without changing health, auth, or unknown routes", async () => {
		await boot();

		const home = await realFetch(`${started.url}/`);
		const html = await home.text();
		assert.equal(home.status, 200);
		assert.match(home.headers.get("content-type") || "", /^text\/html/);
		assert.equal(home.headers.get("x-content-type-options"), "nosniff");
		assert.match(home.headers.get("content-security-policy") || "", /default-src 'none'/);
		assert.match(html, new RegExp(`MCP Server v${pkg.version.replace(/\./g, "\\.")}`));
		assert.match(html, /https:\/\/mcp\.verifik\.co\/mcp/);
		assert.match(html, /verifik_list_catalog/);
		assert.match(html, /verifik_get_feature/);
		assert.match(html, /colombia_api_identity_lookup/);
		assert.match(html, /Authorization: Bearer YOUR_VERIFIK_TOKEN/);
		assert.match(html, /x-api-key: YOUR_VERIFIK_TOKEN/);
		assert.match(html, /read_only=1/);
		assert.match(html, /x-verifik-read-only/);
		assert.match(html, /claude mcp add --transport http verifik https:\/\/mcp\.verifik\.co\/mcp/);
		assert.match(html, /codex mcp add verifik --url https:\/\/mcp\.verifik\.co\/mcp --bearer-token-env-var VERIFIK_API_TOKEN/);
		assert.equal(/toolsets=|99\.9|SOC\s*2|<3s/i.test(html), false);
		assert.match(html, /OAuth 2\.1/);
		assert.match(html, /x-verifik-country/);
		assert.match(html, /verifik_list_projects/);
		assert.match(html, /verifik_list_webhooks/);

		const cursorHref = (html.match(/href="(cursor:\/\/[^"]+)"/) || [])[1].replace(/&amp;/g, "&");
		const cursorConfig = JSON.parse(
			Buffer.from(new URL(cursorHref).searchParams.get("config"), "base64url").toString("utf8")
		);
		assert.equal(cursorConfig.url, "https://mcp.verifik.co/mcp");
		assert.equal(cursorConfig.headers.Authorization, "Bearer YOUR_VERIFIK_TOKEN");

		const head = await realFetch(`${started.url}/`, { method: "HEAD" });
		assert.equal(head.status, 200);
		assert.match(head.headers.get("content-type") || "", /^text\/html/);
		assert.equal(head.headers.get("content-length"), String(Buffer.byteLength(html)));
		assert.equal(await head.text(), "");

		const postedHome = await realFetch(`${started.url}/`, { method: "POST" });
		assert.equal(postedHome.status, 405);
		assert.equal((await postedHome.json()).error, "method_not_allowed");

		const health = await realFetch(`${started.url}/healthz`);
		assert.equal(health.status, 200);
		assert.match(health.headers.get("content-type") || "", /application\/json/);
		assert.deepEqual(await health.json(), { status: "ok", version: pkg.version });

		const denied = await realFetch(`${started.url}/mcp`, {
			method: "POST",
			headers: {
				"content-type": "application/json",
				accept: "application/json, text/event-stream",
			},
			body: JSON.stringify(rpc(1, "initialize", {})),
		});
		assert.equal(denied.status, 401);
		assert.match(denied.headers.get("content-type") || "", /application\/json/);
		assert.equal((await denied.json()).error, "unauthorized");

		const unknown = await realFetch(`${started.url}/does-not-exist`);
		assert.equal(unknown.status, 404);
		assert.match(unknown.headers.get("content-type") || "", /application\/json/);
		assert.deepEqual(await unknown.json(), { error: "not_found", message: "Not found." });

		const icon = await realFetch(`${started.url}/favicon.svg`);
		assert.equal(icon.status, 200);
		assert.match(icon.headers.get("content-type") || "", /image\/svg\+xml/);
		assert.match(icon.headers.get("x-content-type-options") || "", /nosniff/);
		const svg = await icon.text();
		assert.match(svg, /<svg/);
		assert.match(svg, /#F4F5FF/);

		const iconHead = await realFetch(`${started.url}/favicon.svg`, { method: "HEAD" });
		assert.equal(iconHead.status, 200);
		assert.equal(await iconHead.text(), "");
	});

	it("answers GET and DELETE on /mcp once a token is valid", async () => {
		await boot({ tokenForCatalog: () => ({ features: [feature("alpha_lookup")] }) });

		const get = await realFetch(`${started.url}/mcp`, {
			method: "GET",
			headers: { authorization: `Bearer ${TOKEN_A}`, accept: "application/json" },
			signal: AbortSignal.timeout(2000),
		});
		assert.equal(get.status, 406);
		await get.text();

		const deleted = await realFetch(`${started.url}/mcp`, {
			method: "DELETE",
			headers: { authorization: `Bearer ${TOKEN_A}` },
			signal: AbortSignal.timeout(2000),
		});
		assert.equal(deleted.status, 200);
	});
});
