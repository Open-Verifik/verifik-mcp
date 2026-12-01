"use strict";

const { describe, it, beforeEach, afterEach } = require("node:test");
const assert = require("node:assert/strict");

const { Client } = require("@modelcontextprotocol/sdk/client/index.js");
const { InMemoryTransport } = require("@modelcontextprotocol/sdk/inMemory.js");

const { createApp } = require("../server");
const { META_TOOL_DEFINITIONS } = require("../lib/meta-tools");
const { invokeFeature } = require("../lib/proxy");
const { resolveBearerToken, runWithRequestContext } = require("../lib/request-context");

const feature = (code) => ({
	code,
	name: code,
	description: `${code} lookup`,
	url: `v2/${code}`,
	method: "GET",
	smartCheckEnabled: true,
	country: "Colombia",
	baseCategory: "identity",
	price: 0.1,
	dependencies: [{ field: "documentNumber", type: "String", required: true }],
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

describe("stdio credential context", { concurrency: false }, () => {
	let originalFetch;
	let previousToken;

	beforeEach(() => {
		originalFetch = global.fetch;
		previousToken = process.env.VERIFIK_API_TOKEN;
		delete process.env.VERIFIK_API_TOKEN;
	});

	afterEach(() => {
		global.fetch = originalFetch;
		if (previousToken === undefined) delete process.env.VERIFIK_API_TOKEN;
		else process.env.VERIFIK_API_TOKEN = previousToken;
	});

	it("keeps using VERIFIK_API_TOKEN for stdio and does not stick the first token", async () => {
		const seen = [];
		global.fetch = async (url, init) => {
			const target = String(url);
			const authorization = init?.headers?.Authorization || "";
			seen.push({ target, authorization });
			if (target.includes("/v2/client-features")) return jsonResponse({ data: [], page: 1, pages: 1 });
			if (target.includes("/v2/app-features")) return jsonResponse(catalogBody([feature("alpha_lookup")]));
			return jsonResponse({ data: { ok: true }, creditsCharged: 1 });
		};

		process.env.VERIFIK_API_TOKEN = "stdio-token-alpha";
		const first = await createApp({ log: () => {} });
		const client = new Client({ name: "verifik-stdio-test", version: "0.0.0" });
		const [clientTransport, serverTransport] = InMemoryTransport.createLinkedPair();
		await Promise.all([first.server.connect(serverTransport), client.connect(clientTransport)]);

		const listed = await client.listTools();
		const names = listed.tools.map((tool) => tool.name);
		for (const meta of META_TOOL_DEFINITIONS) assert.ok(names.includes(meta.name));
		assert.ok(names.includes("alpha_lookup"));

		await client.callTool({
			name: "alpha_lookup",
			arguments: { documentNumber: "100" },
		});
		await client.close();

		process.env.VERIFIK_API_TOKEN = "stdio-token-beta";
		const second = await createApp({ log: () => {} });
		const clientB = new Client({ name: "verifik-stdio-test-b", version: "0.0.0" });
		const [clientTransportB, serverTransportB] = InMemoryTransport.createLinkedPair();
		await Promise.all([second.server.connect(serverTransportB), clientB.connect(clientTransportB)]);
		await clientB.callTool({
			name: "alpha_lookup",
			arguments: { documentNumber: "200" },
		});
		await clientB.close();

		const lookups = seen.filter((entry) => entry.target.includes("/v2/alpha_lookup"));
		assert.deepEqual(
			lookups.map((entry) => entry.authorization),
			["Bearer stdio-token-alpha", "Bearer stdio-token-beta"]
		);
	});

	it("prefers authInfo, then the config token, then the async context", async () => {
		const config = { token: "config-token-value" };
		assert.equal(resolveBearerToken(config, { authInfo: { token: "auth-token-value" } }), "auth-token-value");
		assert.equal(resolveBearerToken(config), "config-token-value");

		await runWithRequestContext({ source: "stdio", token: "context-token-value" }, async () => {
			assert.equal(resolveBearerToken({ token: "" }), "context-token-value");
			assert.equal(resolveBearerToken(config), "config-token-value");

			let authorization = "";
			global.fetch = async (_url, init) => {
				authorization = init.headers.Authorization;
				return jsonResponse({ data: { ok: true } });
			};

			await invokeFeature(feature("alpha_lookup"), { documentNumber: "100" }, { token: "", apiBase: "https://api.verifik.co", requestTimeoutMs: 1000 });
			assert.equal(authorization, "Bearer context-token-value");
		});
	});
});
