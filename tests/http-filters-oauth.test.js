"use strict";

const { describe, it, beforeEach, afterEach } = require("node:test");
const assert = require("node:assert/strict");

const { startHttpServer } = require("../http");
const { OAuthStore } = require("../lib/oauth");

const realFetch = global.fetch;

const rpc = (id, method, params = {}) => ({
	jsonrpc: "2.0",
	id,
	method,
	params,
});

const jsonResponse = (body, status = 200) => ({
	ok: status >= 200 && status < 300,
	status,
	statusText: status === 200 ? "OK" : "Error",
	headers: { get: () => "application/json" },
	json: async () => body,
	text: async () => JSON.stringify(body),
});

describe("hosted HTTP per-request filters & OAuth production secret guard", { concurrency: false }, () => {
	let started;
	let originalFetch;

	beforeEach(() => {
		originalFetch = global.fetch;
	});

	afterEach(async () => {
		global.fetch = originalFetch;
		if (started) {
			await started.close();
			started = null;
		}
	});

	it("filters tenant catalog per request via query params and headers without mutating shared cache", async () => {
		let catalogLoads = 0;
		global.fetch = async (url, init) => {
			const target = String(url);
			if (target.startsWith("http://127.0.0.1")) return realFetch(url, init);
			if (target.includes("/v2/client-features")) return jsonResponse({ data: [], page: 1, pages: 1 });
			if (target.includes("/v2/app-features")) {
				catalogLoads += 1;
				return jsonResponse({
					data: [
						{
							code: "colombia_api_identity_lookup",
							name: "Colombia Identity",
							description: "Colombia identity check",
							url: "v2/co/cedula",
							method: "GET",
							country: "Colombia",
							baseCategory: "identity",
							smartCheckEnabled: true,
							price: 0.3,
							dependencies: [],
						},
						{
							code: "colombia_api_vehicle",
							name: "Colombia Vehicle",
							description: "Colombia vehicle check",
							url: "v2/co/runt/vehiculo",
							method: "GET",
							country: "Colombia",
							baseCategory: "transit",
							smartCheckEnabled: false,
							price: 0.3,
							dependencies: [],
						},
						{
							code: "mexico_identity_lookup",
							name: "Mexico Identity",
							description: "Mexico identity check",
							url: "v2/mx/curp",
							method: "GET",
							country: "Mexico",
							baseCategory: "identity",
							smartCheckEnabled: true,
							price: 0.3,
							dependencies: [],
						},
					],
					page: 1,
					pages: 1,
					total: 3,
				});
			}
			throw new Error(`Unexpected upstream call: ${target}`);
		};

		started = await startHttpServer({
			settings: { corsOrigins: ["https://docs.verifik.co"], rateLimitRpm: 0 },
			log: () => {},
		});

		const callList = async (pathSuffix, extraHeaders = {}) => {
			const res = await realFetch(`${started.url}/mcp${pathSuffix}`, {
				method: "POST",
				headers: {
					Authorization: "Bearer tenant-filter-token",
					"Content-Type": "application/json",
					Accept: "application/json, text/event-stream",
					...extraHeaders,
				},
				body: JSON.stringify(rpc(1, "tools/list", {})),
			});
			assert.equal(res.status, 200);
			const json = await res.json();
			return json.result.tools.map((t) => t.name);
		};

		// 1. Query filter: country=CO & base_category=identity
		const coIdentity = await callList("?country=CO&base_category=identity");
		assert.ok(coIdentity.includes("colombia_api_identity_lookup"));
		assert.equal(coIdentity.includes("colombia_api_vehicle"), false);
		assert.equal(coIdentity.includes("mexico_identity_lookup"), false);

		// 2. Header filter: x-verifik-country: MX
		const mxOnly = await callList("", { "x-verifik-country": "MX" });
		assert.ok(mxOnly.includes("mexico_identity_lookup"));
		assert.equal(mxOnly.includes("colombia_api_identity_lookup"), false);

		// 3. Query filter: smartcheck_only=1
		const smartCheck = await callList("?smartcheck_only=1");
		assert.ok(smartCheck.includes("colombia_api_identity_lookup"));
		assert.ok(smartCheck.includes("mexico_identity_lookup"));
		assert.equal(smartCheck.includes("colombia_api_vehicle"), false);

		// 4. Header filter: x-verifik-codes
		const codeOnly = await callList("", { "x-verifik-codes": "colombia_api_vehicle" });
		assert.ok(codeOnly.includes("colombia_api_vehicle"));
		assert.equal(codeOnly.includes("colombia_api_identity_lookup"), false);

		// 5. Unfiltered follow-up sees ALL 3 cached features with only 1 upstream catalog fetch!
		const allTools = await callList("");
		assert.ok(allTools.includes("colombia_api_identity_lookup"));
		assert.ok(allTools.includes("colombia_api_vehicle"));
		assert.ok(allTools.includes("mexico_identity_lookup"));
		assert.equal(catalogLoads, 1);

		// 6. CORS preflight advertises all x-verifik-* filter headers
		const preflight = await realFetch(`${started.url}/mcp`, {
			method: "OPTIONS",
			headers: { Origin: "https://docs.verifik.co" },
		});
		assert.equal(preflight.status, 204);
		const allowedHeaders = (preflight.headers.get("access-control-allow-headers") || "").toLowerCase();
		for (const header of [
			"x-verifik-read-only",
			"x-verifik-country",
			"x-verifik-base-category",
			"x-verifik-codes",
			"x-verifik-smartcheck-only",
		]) {
			assert.ok(allowedHeaders.includes(header), `CORS should allow ${header}`);
		}
	});

	it("warns (and optionally throws) when NODE_ENV=production and OAuth secret is omitted", () => {
		const warnings = [];
		const store = new OAuthStore({
			secret: "",
			nodeEnv: "production",
			onWarn: (msg) => warnings.push(msg),
		});
		assert.equal(store.ephemeralSecret, true);
		assert.equal(warnings.length, 1);
		assert.match(warnings[0], /VERIFIK_MCP_OAUTH_SECRET/);

		assert.throws(
			() =>
				new OAuthStore({
					secret: "",
					nodeEnv: "production",
					requireSecretInProduction: true,
					onWarn: () => {},
				}),
			/VERIFIK_MCP_OAUTH_SECRET/
		);

		const stableWarnings = [];
		const stable = new OAuthStore({
			secret: "prod-stable-secret",
			nodeEnv: "production",
			onWarn: (msg) => stableWarnings.push(msg),
		});
		assert.equal(stable.ephemeralSecret, false);
		assert.equal(stableWarnings.length, 0);
	});
});
