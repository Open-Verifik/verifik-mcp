"use strict";

const { describe, it, beforeEach, afterEach } = require("node:test");
const assert = require("node:assert/strict");

const { Client } = require("@modelcontextprotocol/sdk/client/index.js");
const { InMemoryTransport } = require("@modelcontextprotocol/sdk/inMemory.js");
const { ToolListChangedNotificationSchema } = require("@modelcontextprotocol/sdk/types.js");

const { createApp } = require("../server");
const { CatalogCache } = require("../lib/catalog");
const { formatToolError } = require("../lib/tool-error");
const {
	REPORTS_TOOL_DEFINITIONS,
	REPORTS_APP_TOOL_DEFINITIONS,
} = require("../lib/reports-tools");
const { CURATED_TOOL_DEFINITIONS } = require("../lib/curated-tools");
const { WORKBENCH_TOOL_DEFINITIONS } = require("../lib/workbench-app");
const { SMARTENROLL_TOOL_DEFINITIONS } = require("../lib/smartenroll-tools");
const { SMARTSCAN_TOOL_DEFINITIONS } = require("../lib/smartscan-tools");
const { WEBHOOK_TOOL_DEFINITIONS } = require("../lib/webhook-tools");
const { FLEET_PLANS_TOOL_DEFINITIONS } = require("../lib/fleet-plans-tools");
const { SMARTSIGN_TOOL_DEFINITIONS } = require("../lib/smartsign-tools");
const { COURT_MONITORING_TOOL_DEFINITIONS } = require("../lib/court-monitoring-tools");

const ENV_KEYS = [
	"VERIFIK_API_TOKEN",
	"VERIFIK_API_BASE",
	"VERIFIK_MCP_SMARTCHECK_ONLY",
	"VERIFIK_MCP_COUNTRY",
	"VERIFIK_MCP_BASE_CATEGORY",
	"VERIFIK_MCP_CODES",
	"VERIFIK_MCP_CATALOG_REFRESH_MS",
	"VERIFIK_MCP_CATALOG_TIMEOUT_MS",
	"VERIFIK_MCP_REQUEST_TIMEOUT_MS",
];

const savedEnv = new Map();

const feature = (code, extra = {}) => ({
	code,
	name: code,
	description: `${code} lookup`,
	url: `v2/${code}`,
	method: "GET",
	smartCheckEnabled: true,
	country: "Colombia",
	baseCategory: "identity",
	price: 0.09999999999999998,
	dependencies: [{ field: "documentNumber", type: "String", required: true }],
	...extra,
});

const jsonResponse = (body, status = 200) => ({
	ok: status >= 200 && status < 300,
	status,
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

const connectClient = async (server) => {
	const client = new Client({ name: "verifik-startup-test", version: "0.0.0" });
	const notifications = [];
	client.setNotificationHandler(ToolListChangedNotificationSchema, () => {
		notifications.push("tools/list_changed");
	});
	const [clientTransport, serverTransport] = InMemoryTransport.createLinkedPair();
	await Promise.all([server.connect(serverTransport), client.connect(clientTransport)]);
	return { client, notifications };
};

const toolText = (result) => JSON.parse(result.content[0].text);

describe("startup and catalog fallback", { concurrency: false }, () => {
	let originalFetch;

	beforeEach(() => {
		originalFetch = global.fetch;
		for (const key of ENV_KEYS) {
			savedEnv.set(key, process.env[key]);
			delete process.env[key];
		}
	});

	afterEach(() => {
		global.fetch = originalFetch;
		for (const key of ENV_KEYS) {
			const previous = savedEnv.get(key);
			if (previous === undefined) delete process.env[key];
			else process.env[key] = previous;
		}
		savedEnv.clear();
	});

	it("connects with no token and explains how to create one", async () => {
		let fetched = false;
		global.fetch = async () => {
			fetched = true;
			throw new Error("network should not be used without a token");
		};

		const logs = [];
		const { server } = await createApp({ log: (message) => logs.push(message) });
		const { client } = await connectClient(server);

		assert.equal(client.getServerCapabilities().tools.listChanged, true);
		assert.match(client.getInstructions(), /verifik_get_started/);

		const listed = await client.listTools();
		const names = listed.tools.map((tool) => tool.name);
		assert.equal(names[0], "verifik_get_started");
		assert.ok(names.includes("verifik_list_catalog"));
		assert.ok(names.includes("verifik_get_feature"));
		assert.ok(names.includes("colombia_api_identity_lookup"));
		assert.equal(fetched, false);

		const started = toolText(await client.callTool({ name: "verifik_get_started", arguments: {} }));
		assert.equal(started.error.code, "AuthError");
		assert.match(started.error.message, /VERIFIK_API_TOKEN/);
		assert.match(started.error.message, /Settings → API Tokens/);
		assert.match(started.error.message, /https:\/\/ai\.verifik\.co/);
		assert.match(started.error.message, /https:\/\/docs\.verifik\.co/);
		assert.equal(started.error.retryable, false);

		const blocked = toolText(
			await client.callTool({ name: "colombia_api_identity_lookup", arguments: { documentNumber: "1" } })
		);
		assert.equal(blocked.error.code, "AuthError");
		assert.match(logs[0], /VERIFIK_API_TOKEN is not set/);
		assert.equal(logs.filter((line) => /VERIFIK_API_TOKEN is not set/.test(line)).length, 1);

		await client.close();
	});

	it("connects with a rejected token and names HTTP 401", async () => {
		const logs = [];
		global.fetch = async (url) => {
			const target = String(url);
			if (target.includes("/v2/client-features")) return jsonResponse({ data: [], page: 1, pages: 1 });
			return jsonResponse({ message: "unauthorized" }, 401);
		};

		process.env.VERIFIK_API_TOKEN = "super-secret-token";
		const { server } = await createApp({ log: (message) => logs.push(message) });
		const { client } = await connectClient(server);
		const started = toolText(await client.callTool({ name: "verifik_get_started", arguments: {} }));

		assert.match(started.error.message, /HTTP 401/);
		assert.match(started.error.message, /Settings → API Tokens/);
		assert.match(logs.join("\n"), /HTTP 401/);
		assert.equal(logs.join("\n").includes("super-secret-token"), false);

		const catalog = toolText(await client.callTool({ name: "verifik_list_catalog", arguments: {} }));
		assert.equal(catalog.source, "snapshot");

		await client.close();
	});

	it("keeps the live tool list unchanged when the token is valid", async () => {
		global.fetch = async (url) => {
			const target = String(url);
			if (target.includes("/v2/client-features")) return jsonResponse({ data: [], page: 1, pages: 1 });
			return jsonResponse(catalogBody([feature("colombia_api_identity_lookup")]));
		};

		process.env.VERIFIK_API_TOKEN = "live-token";
		const { server } = await createApp({ log: () => {} });
		const { client } = await connectClient(server);
		const listed = await client.listTools();
		const names = listed.tools.map((tool) => tool.name).sort();

		const expectedNames = [
			"colombia_api_identity_lookup",
			"verifik_get_feature",
			"verifik_list_catalog",
			...WORKBENCH_TOOL_DEFINITIONS.map((tool) => tool.name),
			...CURATED_TOOL_DEFINITIONS.map((tool) => tool.name),
			...SMARTENROLL_TOOL_DEFINITIONS.map((tool) => tool.name),
			...SMARTSCAN_TOOL_DEFINITIONS.map((tool) => tool.name),
			...WEBHOOK_TOOL_DEFINITIONS.map((tool) => tool.name),
			...FLEET_PLANS_TOOL_DEFINITIONS.map((tool) => tool.name),
			...SMARTSIGN_TOOL_DEFINITIONS.map((tool) => tool.name),
			...COURT_MONITORING_TOOL_DEFINITIONS.map((tool) => tool.name),
			...REPORTS_TOOL_DEFINITIONS.map((tool) => tool.name),
			...REPORTS_APP_TOOL_DEFINITIONS.map((tool) => tool.name),
		].sort();
		assert.deepEqual(names, expectedNames);
		assert.doesNotMatch(client.getInstructions(), /verifik_get_started/);

		const catalog = toolText(
			await client.callTool({ name: "verifik_list_catalog", arguments: { code: "colombia_api_identity_lookup" } })
		);
		assert.equal(catalog.source, "live");
		assert.equal(catalog.features[0].price, 0.1);

		const missing = toolText(await client.callTool({ name: "not_a_real_tool", arguments: {} }));
		assert.equal(missing.error.code, "NotFound");
		assert.equal(missing.error.retryable, false);

		const invalid = toolText(await client.callTool({ name: "colombia_api_identity_lookup", arguments: {} }));
		assert.equal(invalid.error.code, "ValidationError");
		assert.equal(invalid.error.retryable, false);

		const unknownFeature = toolText(
			await client.callTool({ name: "verifik_get_feature", arguments: { code: "does_not_exist" } })
		);
		assert.equal(unknownFeature.error.code, "NotFound");

		await client.close();
	});

	it("maps a network failure on a live call to UpstreamError", async () => {
		let calls = 0;
		global.fetch = async (url) => {
			const target = String(url);
			calls += 1;
			if (target.includes("/v2/app-features") || target.includes("/v2/client-features")) {
				if (target.includes("/v2/client-features")) return jsonResponse({ data: [], page: 1, pages: 1 });
				return jsonResponse(catalogBody([feature("colombia_api_identity_lookup")]));
			}
			throw new TypeError("fetch failed");
		};

		process.env.VERIFIK_API_TOKEN = "live-token";
		const { server } = await createApp({ log: () => {} });
		const { client } = await connectClient(server);
		const result = toolText(
			await client.callTool({
				name: "colombia_api_identity_lookup",
				arguments: { documentNumber: "1234567890" },
			})
		);

		assert.equal(result.error.code, "UpstreamError");
		assert.equal(result.error.retryable, true);
		assert.ok(calls > 1);
		await client.close();
	});

	it("uses the snapshot when the catalog API is down and emits list_changed after a real change", async () => {
		let catalogCalls = 0;
		global.fetch = async (url) => {
			const target = String(url);
			if (target.includes("/v2/client-features")) return jsonResponse({ data: [], page: 1, pages: 1 });
			catalogCalls += 1;
			if (catalogCalls <= 2) throw new Error("fetch failed");
			const code = catalogCalls === 3 ? "alpha_lookup" : "beta_lookup";
			return jsonResponse(catalogBody([feature(code)]));
		};

		const cache = new CatalogCache(
			{
				apiBase: "https://api.verifik.co",
				token: "live-token",
				smartCheckOnly: false,
				countryFilter: [],
				baseCategoryFilter: [],
				codeAllowlist: [],
				catalogRefreshMs: 0,
				catalogTimeoutMs: 1000,
				catalogRetryDelayMs: 0,
				requestTimeoutMs: 1000,
			},
			{ log: () => {} }
		);

		const events = [];
		cache.onToolsChanged(() => events.push("changed"));

		const fallback = await cache.getState();
		assert.equal(fallback.source, "snapshot");
		assert.equal(cache.degraded.code, "UpstreamError");
		assert.equal(events.length, 0);
		assert.ok(catalogCalls >= 2);

		const recovered = await cache.getState(true);
		assert.equal(recovered.source, "live");
		assert.equal(recovered.tools[0].name, "alpha_lookup");
		assert.equal(events.length, 1);
		assert.equal(cache.degraded, null);

		const renamed = await cache.getState(true);
		assert.equal(renamed.tools[0].name, "beta_lookup");
		assert.equal(events.length, 2);

		process.env.VERIFIK_API_TOKEN = "live-token";
		global.fetch = async (url) => {
			const target = String(url);
			if (target.includes("/v2/client-features")) return jsonResponse({ data: [], page: 1, pages: 1 });
			return jsonResponse(catalogBody([feature("alpha_lookup")]));
		};

		const { server, catalogCache } = await createApp({ log: () => {} });
		const { client, notifications } = await connectClient(server);
		assert.equal(client.getServerCapabilities().tools.listChanged, true);

		global.fetch = async (url) => {
			const target = String(url);
			if (target.includes("/v2/client-features")) return jsonResponse({ data: [], page: 1, pages: 1 });
			return jsonResponse(catalogBody([feature("beta_lookup")]));
		};

		await catalogCache.getState(true);
		await new Promise((resolve) => setTimeout(resolve, 30));
		assert.ok(notifications.includes("tools/list_changed"));

		const listed = await client.listTools();
		assert.ok(listed.tools.some((tool) => tool.name === "beta_lookup"));
		await client.close();
	});

	it("bounds a hanging catalog load by the timeout and falls back to the snapshot", async () => {
		global.fetch = (_url, init) =>
			new Promise((resolve, reject) => {
				const timer = setTimeout(() => resolve(jsonResponse(catalogBody([]))), 5_000);
				init.signal.addEventListener("abort", () => {
					clearTimeout(timer);
					const error = new Error("The operation was aborted due to timeout");
					error.name = "TimeoutError";
					reject(error);
				});
			});

		const started = Date.now();
		const cache = new CatalogCache(
			{
				apiBase: "https://api.verifik.co",
				token: "live-token",
				smartCheckOnly: false,
				countryFilter: [],
				baseCategoryFilter: [],
				codeAllowlist: ["colombia_api_identity_lookup"],
				catalogRefreshMs: 0,
				catalogTimeoutMs: 100,
				catalogRetryDelayMs: 0,
				requestTimeoutMs: 1000,
			},
			{ log: () => {} }
		);

		const state = await cache.getState();
		const elapsed = Date.now() - started;
		assert.equal(state.source, "snapshot");
		assert.equal(cache.degraded.code, "Timeout");
		assert.ok(state.tools.some((tool) => tool.name === "colombia_api_identity_lookup"));
		assert.ok(elapsed < 500, `catalog load blocked for ${elapsed}ms`);
	});

	it("returns core tools before a slow catalog load and emits list_changed when it finishes", async () => {
		let release;
		const gate = new Promise((resolve) => {
			release = resolve;
		});
		let clientInFlight = 0;
		let maxClientInFlight = 0;
		let clientPages = 0;

		global.fetch = async (url) => {
			const target = String(url);
			if (target.includes("/v2/client-features")) {
				clientInFlight += 1;
				maxClientInFlight = Math.max(maxClientInFlight, clientInFlight);
				const page = Number(new URL(target).searchParams.get("page") || "1");
				clientPages += 1;
				try {
					if (page > 1) await gate;
					return jsonResponse({
						data: [{ code: page === 1 ? "colombia_api_identity_lookup" : `extra_${page}` }],
						page,
						pages: 6,
					});
				} finally {
					clientInFlight -= 1;
				}
			}

			await gate;
			return jsonResponse(catalogBody([feature("colombia_api_identity_lookup")]));
		};

		process.env.VERIFIK_API_TOKEN = "live-token";
		const started = Date.now();
		const { server, catalogReady } = await createApp({
			log: () => {},
			waitForCatalog: false,
			listWaitMs: 30,
			diskCache: false,
		});
		const elapsed = Date.now() - started;
		assert.ok(elapsed < 500, `stdio setup waited ${elapsed}ms for the catalog`);

		const { client, notifications } = await connectClient(server);
		assert.equal(client.getServerCapabilities().tools.listChanged, true);

		const early = await client.listTools();
		const earlyNames = early.tools.map((tool) => tool.name);
		assert.ok(earlyNames.includes("verifik_list_catalog"));
		assert.ok(earlyNames.includes("verifik_get_feature"));
		assert.equal(earlyNames.includes("colombia_api_identity_lookup"), false);
		assert.equal(early.tools[0]._meta["anthropic/maxResultSizeChars"], 45_000);

		release();
		await catalogReady;
		await new Promise((resolve) => setTimeout(resolve, 40));
		assert.ok(notifications.includes("tools/list_changed"));

		const listed = await client.listTools();
		assert.ok(listed.tools.some((tool) => tool.name === "colombia_api_identity_lookup"));
		assert.ok(maxClientInFlight <= 5, `client-feature concurrency peaked at ${maxClientInFlight}`);
		assert.equal(clientPages, 6);
		await client.close();
	});
});

describe("tool error codes", () => {
	it("includes a retryable flag on every supported code", () => {
		for (const code of [
			"ValidationError",
			"AuthError",
			"NotFound",
			"UpstreamError",
			"Timeout",
			"RateLimited",
			"InsufficientCredits",
		]) {
			const formatted = formatToolError(code, "example");
			assert.equal(formatted.structuredContent.error.code, code);
			assert.equal(typeof formatted.structuredContent.error.retryable, "boolean");
		}

		assert.equal(formatToolError("Timeout", "slow").structuredContent.error.retryable, true);
		assert.equal(formatToolError("InsufficientCredits", "empty").structuredContent.error.retryable, false);
	});
});
