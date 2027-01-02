"use strict";

const { describe, it, beforeEach, afterEach } = require("node:test");
const assert = require("node:assert/strict");

const { Client } = require("@modelcontextprotocol/sdk/client/index.js");
const { StreamableHTTPClientTransport } = require("@modelcontextprotocol/sdk/client/streamableHttp.js");

const { startHttpServer } = require("../http");
const { OAuthStore } = require("../lib/oauth");
const { features: snapshotFeatures } = require("../data/catalog-snapshot.json");

const realFetch = global.fetch;
const TOKEN = "lite-tenant-token";
const LITE_TOOLS = ["verifik_list_catalog", "verifik_get_feature", "verifik_run_check"];

const jsonResponse = (body, status = 200) =>
	new Response(JSON.stringify(body), { status, headers: { "content-type": "application/json" } });

describe("lite endpoint (/mcp/lite)", { concurrency: false }, () => {
	let started;
	let oauthStore;
	let clients;
	/** Requests that reached the Verifik API, other than the free catalog load. */
	let upstream;
	let upstreamReply;

	beforeEach(async () => {
		upstream = [];
		clients = [];
		upstreamReply = () => jsonResponse({ data: { fullName: "MARIA GOMEZ" }, cost: 0.3 });
		global.fetch = async (url, init) => {
			const target = String(url);
			if (target.startsWith("http://127.0.0.1")) return realFetch(url, init);
			if (target.includes("/v2/client-features")) return jsonResponse({ data: [], page: 1, pages: 1 });
			if (target.includes("/v2/app-features")) {
				return jsonResponse({ data: snapshotFeatures, page: 1, pages: 1, total: snapshotFeatures.length });
			}
			upstream.push({ url: target, method: init.method, authorization: init.headers.Authorization, body: init.body });
			return upstreamReply();
		};
		oauthStore = new OAuthStore({ secret: "lite-test-secret" });
		started = await startHttpServer({ settings: { rateLimitRpm: 0 }, oauthStore, log: () => {} });
	});

	afterEach(async () => {
		await Promise.all(clients.map((client) => client.close()));
		global.fetch = realFetch;
		await started.close();
	});

	const connect = async (path = "/mcp/lite", token = TOKEN) => {
		const client = new Client({ name: "lite-test", version: "0" });
		await client.connect(
			new StreamableHTTPClientTransport(new URL(`${started.url}${path}`), {
				requestInit: { headers: { Authorization: `Bearer ${token}` } },
			})
		);
		clients.push(client);
		return client;
	};
	const call = async (client, name, args = {}) => {
		const result = await client.callTool({ name, arguments: args });
		return { ...result.structuredContent, isError: Boolean(result.isError) };
	};

	it("lists exactly three tools, while /mcp keeps its full set without the run tool", async () => {
		const lite = (await (await connect()).listTools()).tools;
		assert.deepEqual(lite.map((tool) => tool.name), LITE_TOOLS);
		assert.ok(JSON.stringify(lite).length < 6_000, "tool definitions stay small");

		const full = (await (await connect("/mcp")).listTools()).tools.map((tool) => tool.name);
		assert.ok(full.length > 200);
		assert.equal(full.includes("verifik_run_check"), false);
	});

	it("goes from finding a check to running it, charged to the caller's token", async () => {
		const client = await connect();

		const found = await call(client, "verifik_list_catalog", { query: "cedula identity", country: "CO" });
		const row = found.features.find((feature) => feature.code === "colombia_api_identity_lookup");
		assert.equal(row.credits, 0.3);
		assert.ok(row.description);

		const feature = await call(client, "verifik_get_feature", { code: row.code });
		assert.equal(feature.credits, 0.3);
		assert.ok(feature.inputSchema.required.includes("documentNumber"));
		assert.equal("toolName" in feature, false);
		assert.equal(upstream.length, 0, "finding and reading a check is free");

		const run = await call(client, "verifik_run_check", {
			code: row.code,
			input: { documentType: "CC", documentNumber: "123456789" },
		});
		assert.equal(run.isError, false);
		assert.equal(run.data.data?.fullName ?? run.data.fullName, "MARIA GOMEZ");
		assert.equal(upstream.length, 1);
		assert.equal(upstream[0].authorization, `Bearer ${TOKEN}`);
		assert.match(upstream[0].url, /documentNumber=123456789/);
	});

	it("sends the same request and returns the same result as the tool on /mcp", async () => {
		const input = { documentType: "CC", documentNumber: "123456789" };
		const lite = await call(await connect(), "verifik_run_check", { code: "colombia_api_identity_lookup", input });
		const full = await call(await connect("/mcp"), "colombia_api_identity_lookup", input);
		assert.deepEqual(upstream[0], upstream[1]);
		assert.deepEqual({ ...lite, durationMs: 0 }, { ...full, durationMs: 0 });
	});

	it("returns the whole catalog without truncating it", async () => {
		const all = await call(await connect(), "verifik_list_catalog");
		assert.ok(all.total > 150);
		assert.equal(all.features.length, all.total);
		assert.equal("truncated" in all, false);
	});

	it("lists and describes the new Colombia court lookups", async () => {
		const client = await connect();
		const found = await call(client, "verifik_list_catalog", { query: "radicado", country: "CO" });
		const codes = found.features.map((feature) => feature.code);
		assert.ok(codes.includes("colombia_api_judicial_radicado"));
		assert.ok(codes.includes("colombia_api_judicial_process_details"));

		const feature = await call(client, "verifik_get_feature", { code: "colombia_api_judicial_processes" });
		assert.equal(feature.inputSchema.required, undefined);
		assert.match(feature.inputSchema.description, /personType/);
		assert.equal(feature.inputSchema.properties.force, undefined);

		const monitoring = await call(client, "verifik_run_check", {
			code: "court_monitoring_case_month",
			input: {},
		});
		assert.equal(monitoring.error.code, "NotFound");
	});

	it("refuses bad calls before anything reaches Verifik", async () => {
		const client = await connect();
		const code = "colombia_api_identity_lookup";
		const cases = [
			[{ code, input: {} }, "ValidationError"],
			[{ code }, "ValidationError"],
			[{ code, input: "not json" }, "ValidationError"],
			[{ code, input: { documentType: "CC", documentNumber: "123456789", cedula: "1" } }, "ValidationError"],
			[{ code: "not_a_check", input: {} }, "NotFound"],
			[{ code: "credit_intent", input: { externalDatabaseRefID: "x" } }, "NotFound"],
			[{ code: "face_recognition_persons_delete", input: { id: "x", confirm: true } }, "NotFound"],
		];
		for (const [args, expected] of cases) {
			const result = await call(client, "verifik_run_check", args);
			assert.equal(result.isError, true, JSON.stringify(args));
			assert.equal(result.error.code, expected, JSON.stringify(args));
		}
		for (const name of ["verifik_create_webhook", "colombia_api_identity_lookup", "verifik_account_status"]) {
			assert.equal((await call(client, name)).error.code, "NotFound", name);
		}
		assert.equal(upstream.length, 0);
	});

	it("accepts input sent as JSON text", async () => {
		const run = await call(await connect(), "verifik_run_check", {
			code: "colombia_api_identity_lookup",
			input: '{"documentType":"CC","documentNumber":"123456789"}',
		});
		assert.equal(run.isError, false);
	});

	it("passes on an upstream refusal such as missing credits", async () => {
		upstreamReply = () => jsonResponse({ message: "Insufficient credits" }, 402);
		const run = await call(await connect(), "verifik_run_check", {
			code: "colombia_api_identity_lookup",
			input: { documentType: "CC", documentNumber: "123456789" },
		});
		assert.equal(run.isError, true);
		assert.equal(run.httpStatus, 402);
	});

	it("applies the country filter in the address", async () => {
		const client = await connect("/mcp/lite?country=MX");
		const all = await call(client, "verifik_list_catalog");
		assert.ok(all.total > 0);
		assert.ok(all.features.every((feature) => feature.country === "Mexico"));
		const run = await call(client, "verifik_run_check", {
			code: "colombia_api_identity_lookup",
			input: { documentType: "CC", documentNumber: "123456789" },
		});
		assert.equal(run.error.code, "NotFound");
	});

	it("limits an OAuth sign-in with only mcp:read to lookups", async () => {
		const { access_token: accessToken } = oauthStore.mintTokenPair({
			clientId: "c",
			scopes: ["mcp:read"],
			verifikToken: TOKEN,
		});
		const client = await connect("/mcp/lite", accessToken);
		const { tools } = await client.listTools();
		assert.deepEqual(tools.map((tool) => tool.name), LITE_TOOLS);
		assert.equal(tools[2].annotations.readOnlyHint, true);

		const write = await call(client, "verifik_run_check", {
			code: "face_recognition_collections",
			input: { name: "x" },
		});
		assert.equal(write.error.code, "ReadOnlyMode");
		const listed = await call(client, "verifik_list_catalog", { query: "face" });
		assert.equal(listed.features.some((feature) => feature.code === "face_recognition_collections"), false);
		assert.equal(upstream.length, 0);

		const read = await call(client, "verifik_run_check", {
			code: "colombia_api_identity_lookup",
			input: { documentType: "CC", documentNumber: "123456789" },
		});
		assert.equal(read.isError, false);
		assert.equal(upstream[0].authorization, `Bearer ${TOKEN}`, "the account's own token pays");
	});

	it("starts OAuth sign-in with metadata that names the lite address", async () => {
		const res = await realFetch(`${started.url}/mcp/lite`, { method: "POST", body: "{}" });
		assert.equal(res.status, 401);
		const metadataUrl = res.headers.get("www-authenticate").match(/resource_metadata="([^"]+)"/)[1];
		const metadata = await (await realFetch(metadataUrl)).json();
		assert.equal(metadata.resource, `${started.url}/mcp/lite`);

		const full = await (await realFetch(`${started.url}/.well-known/oauth-protected-resource/mcp`)).json();
		assert.equal(full.resource, `${started.url}/mcp`);
	});
});
