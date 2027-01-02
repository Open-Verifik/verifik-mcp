"use strict";

const { describe, it, beforeEach, afterEach } = require("node:test");
const assert = require("node:assert/strict");

const { Client } = require("@modelcontextprotocol/sdk/client/index.js");
const { InMemoryTransport } = require("@modelcontextprotocol/sdk/inMemory.js");

const { createApp } = require("../server");
const { META_TOOL_DEFINITIONS } = require("../lib/meta-tools");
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

const ENV_KEYS = ["VERIFIK_API_TOKEN", "VERIFIK_MCP_READ_ONLY", "VERIFIK_MCP_CODES"];

const feature = (code, method) => ({
	code,
	name: code === "face_recognition_persons_delete" ? "Global - Delete Face Person" : code,
	description: `${code} tool`,
	url: `v2/${code}`,
	method,
	smartCheckEnabled: true,
	country: "world",
	baseCategory: "identity",
	price: method === "DELETE" ? 0.00001 : 0.1,
	dependencies: [{ field: "id", type: "String", required: true }],
});

const jsonResponse = (body, status = 200) => ({
	ok: status >= 200 && status < 300,
	status,
	headers: { get: () => "application/json" },
	json: async () => body,
	text: async () => JSON.stringify(body),
});

const connectClient = async (server) => {
	const client = new Client({ name: "verifik-annotations-test", version: "0.0.0" });
	const [clientTransport, serverTransport] = InMemoryTransport.createLinkedPair();
	await Promise.all([server.connect(serverTransport), client.connect(clientTransport)]);
	return client;
};

const toolText = (result) => JSON.parse(result.content[0].text);

describe("tool annotations and read-only mode", { concurrency: false }, () => {
	const saved = new Map();
	let originalFetch;

	beforeEach(() => {
		originalFetch = global.fetch;
		for (const key of ENV_KEYS) {
			saved.set(key, process.env[key]);
			delete process.env[key];
		}
	});

	afterEach(() => {
		global.fetch = originalFetch;
		for (const key of ENV_KEYS) {
			const previous = saved.get(key);
			if (previous === undefined) delete process.env[key];
			else process.env[key] = previous;
		}
	});

	it("annotates every listed tool, including meta tools", async () => {
		global.fetch = async (url) => {
			if (String(url).includes("/v2/client-features")) return jsonResponse({ data: [], page: 1, pages: 1 });
			return jsonResponse({
				data: [
					feature("colombia_api_identity_lookup", "GET"),
					feature("face_recognition_liveness", "POST"),
					feature("face_recognition_persons_delete", "DELETE"),
				],
				page: 1,
				pages: 1,
				total: 3,
			});
		};

		process.env.VERIFIK_API_TOKEN = "live-token";
		const { server } = await createApp({ log: () => {} });
		const client = await connectClient(server);
		const listed = await client.listTools();

		const expectedCount =
			META_TOOL_DEFINITIONS.length +
			WORKBENCH_TOOL_DEFINITIONS.length +
			CURATED_TOOL_DEFINITIONS.length +
			SMARTENROLL_TOOL_DEFINITIONS.length +
			SMARTSCAN_TOOL_DEFINITIONS.length +
			WEBHOOK_TOOL_DEFINITIONS.length +
			FLEET_PLANS_TOOL_DEFINITIONS.length +
			SMARTSIGN_TOOL_DEFINITIONS.length +
			COURT_MONITORING_TOOL_DEFINITIONS.length +
			REPORTS_TOOL_DEFINITIONS.length +
			REPORTS_APP_TOOL_DEFINITIONS.length +
			3;
		assert.equal(listed.tools.length, expectedCount);
		for (const tool of listed.tools) {
			assert.equal(typeof tool.title, "string", tool.name);
			assert.equal(typeof tool.annotations.readOnlyHint, "boolean", tool.name);
			assert.equal(typeof tool.annotations.destructiveHint, "boolean", tool.name);
			assert.equal(typeof tool.annotations.idempotentHint, "boolean", tool.name);
			assert.equal(typeof tool.annotations.openWorldHint, "boolean", tool.name);
		}

		const lookup = listed.tools.find((tool) => tool.name === "colombia_api_identity_lookup");
		assert.equal(lookup.annotations.readOnlyHint, true);
		assert.equal(lookup.annotations.idempotentHint, true);
		assert.equal(lookup.annotations.openWorldHint, true);
		assert.equal(lookup.annotations.destructiveHint, false);
		assert.match(lookup.title, /0\.10 credits/);

		const post = listed.tools.find((tool) => tool.name === "face_recognition_liveness");
		assert.equal(post.annotations.readOnlyHint, false);
		assert.equal(post.annotations.destructiveHint, false);

		const deletion = listed.tools.find((tool) => tool.name === "face_recognition_persons_delete");
		assert.equal(deletion.annotations.destructiveHint, true);
		assert.equal(deletion.annotations.readOnlyHint, false);
		assert.equal(deletion.inputSchema.properties.confirm.type, "boolean");

		for (const meta of META_TOOL_DEFINITIONS) {
			assert.equal(meta.annotations.readOnlyHint, true);
			assert.equal(meta.annotations.destructiveHint, false);
		}

		await client.close();
	});

	it("requires confirm: true before a destructive call", async () => {
		const apiCalls = [];
		global.fetch = async (url) => {
			const target = String(url);
			if (target.includes("/v2/app-features") || target.includes("/v2/client-features")) {
				if (target.includes("/v2/client-features")) return jsonResponse({ data: [], page: 1, pages: 1 });
				return jsonResponse({
					data: [feature("face_recognition_persons_delete", "DELETE")],
					page: 1,
					pages: 1,
					total: 1,
				});
			}
			apiCalls.push(target);
			return jsonResponse({ data: { deleted: true } });
		};

		process.env.VERIFIK_API_TOKEN = "live-token";
		const { server } = await createApp({ log: () => {} });
		const client = await connectClient(server);

		const refused = toolText(
			await client.callTool({ name: "face_recognition_persons_delete", arguments: { id: "person-1" } })
		);
		assert.equal(refused.error.code, "ValidationError");
		assert.match(refused.error.message, /confirm/);
		assert.equal(apiCalls.length, 0);

		const allowed = toolText(
			await client.callTool({
				name: "face_recognition_persons_delete",
				arguments: { id: "person-1", confirm: true },
			})
		);
		assert.equal(allowed.ok, true);
		assert.equal(apiCalls.length, 1);
		assert.equal(apiCalls[0].includes("confirm"), false);
		assert.match(apiCalls[0], /id=person-1/);

		await client.close();
	});

	it("hides and refuses write tools in read-only mode", async () => {
		const apiCalls = [];
		global.fetch = async (url) => {
			const target = String(url);
			if (target.includes("/v2/client-features")) return jsonResponse({ data: [], page: 1, pages: 1 });
			if (target.includes("/v2/app-features")) {
				return jsonResponse({
					data: [
						feature("colombia_api_identity_lookup", "GET"),
						feature("face_recognition_liveness", "POST"),
						feature("face_recognition_persons_delete", "DELETE"),
					],
					page: 1,
					pages: 1,
					total: 3,
				});
			}
			apiCalls.push(target);
			return jsonResponse({ data: { fullName: "Ada" } });
		};

		process.env.VERIFIK_API_TOKEN = "live-token";
		process.env.VERIFIK_MCP_READ_ONLY = "true";
		const { server } = await createApp({ log: () => {} });
		const client = await connectClient(server);
		assert.match(client.getInstructions(), /Read-only mode is on/);

		const names = (await client.listTools()).tools.map((tool) => tool.name);
		assert.ok(names.includes("colombia_api_identity_lookup"));
		assert.ok(names.includes("verifik_list_catalog"));
		assert.equal(names.includes("face_recognition_liveness"), false);
		assert.equal(names.includes("face_recognition_persons_delete"), false);

		const refused = toolText(
			await client.callTool({
				name: "face_recognition_persons_delete",
				arguments: { id: "person-1", confirm: true },
			})
		);
		assert.equal(refused.error.code, "ReadOnlyMode");
		assert.equal(apiCalls.length, 0);

		await client.close();
	});
});
