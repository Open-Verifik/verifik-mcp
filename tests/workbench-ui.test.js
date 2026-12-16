"use strict";

const { describe, it, beforeEach, afterEach } = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");

const { Client } = require("@modelcontextprotocol/sdk/client/index.js");
const { InMemoryTransport } = require("@modelcontextprotocol/sdk/inMemory.js");

const { createApp } = require("../server");
const { startHttpServer } = require("../http");
const { loadConfig } = require("../lib/config");
const {
	WORKBENCH_UI_RESOURCE_URI,
	WORKBENCH_UI_MIME_TYPE,
	WORKBENCH_PANE_META,
} = require("../lib/workbench-app");
const { RESTRICTED_SOURCE_PATTERNS } = require("../lib/confidentiality");

const ENV_KEYS = [
	"VERIFIK_API_TOKEN",
	"VERIFIK_API_BASE",
	"VERIFIK_MCP_READ_ONLY",
	"VERIFIK_MCP_CODES",
	"VERIFIK_MCP_WORKBENCH_APP_HTML",
];

const jsonResponse = (body, status = 200) => ({
	ok: status >= 200 && status < 300,
	status,
	statusText: status === 200 ? "OK" : "Error",
	headers: { get: () => "application/json" },
	json: async () => body,
	text: async () => JSON.stringify(body),
});

const connectClient = async (server) => {
	const client = new Client({ name: "verifik-workbench-test", version: "1.0.0" });
	const [clientTransport, serverTransport] = InMemoryTransport.createLinkedPair();
	await Promise.all([server.connect(serverTransport), client.connect(clientTransport)]);
	return client;
};

describe("Verifik Workbench MCP App UI", { concurrency: false }, () => {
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
		saved.clear();
	});

	it("serves ui://verifik/workbench.html via resources/list and resources/read as self-contained themed HTML", async () => {
		const { server } = await createApp({ log: () => {} });
		const client = await connectClient(server);

		const listRes = await client.listResources();
		const wbResource = listRes.resources.find((r) => r.uri === WORKBENCH_UI_RESOURCE_URI);
		assert.ok(wbResource, "resources/list must include ui://verifik/workbench.html");
		assert.equal(wbResource.mimeType, WORKBENCH_UI_MIME_TYPE);
		assert.equal(wbResource._meta?.ui?.prefersBorder, false);

		const readRes = await client.readResource({ uri: WORKBENCH_UI_RESOURCE_URI });
		assert.equal(readRes.contents.length, 1);
		const content = readRes.contents[0];
		assert.equal(content.uri, WORKBENCH_UI_RESOURCE_URI);
		assert.equal(content.mimeType, WORKBENCH_UI_MIME_TYPE);
		assert.equal(content._meta?.ui?.prefersBorder, false);

		const bytes = Buffer.byteLength(content.text, "utf8");
		assert.ok(bytes > 5_000, "bundled workbench HTML should contain app code");
		assert.ok(bytes <= 500 * 1024, `bundled workbench HTML should be under 500 KiB (got ${bytes})`);
		assert.ok(bytes <= 10 * 1024 * 1024, "bundled workbench HTML must be under 10 MiB limit");

		assert.match(content.text, /<style>[\s\S]*<\/style>/);
		assert.match(content.text, /<script>[\s\S]*<\/script>/);
		assert.match(content.text, /ui\/initialize/);
		assert.match(content.text, /--color-background-primary/);
		assert.match(content.text, /--color-text-primary/);
		assert.match(content.text, /--color-border-primary/);
		assert.match(content.text, /--font-sans/);
		assert.match(content.text, /data-theme/);
		assert.equal(/<(?:script|link)\b[^>]+(?:src|href)\s*=\s*["']https?:\/\//i.test(content.text), false);
		assert.equal(/\blocalStorage\b|\bindexedDB\b|document\.cookie/i.test(content.text), false);

		const uiSource =
			fs.readFileSync(path.join(__dirname, "..", "ui-src", "workbench.js"), "utf8") +
			"\n" +
			fs.readFileSync(path.join(__dirname, "..", "ui-src", "workbench.css"), "utf8");
		for (const pattern of RESTRICTED_SOURCE_PATTERNS) {
			pattern.lastIndex = 0;
			assert.equal(pattern.test(uiSource), false, `workbench UI source must not contain restricted pattern ${pattern}`);
		}

		const tmpFile = path.join(os.tmpdir(), `verifik-workbench-override-${Date.now()}.html`);
		fs.writeFileSync(tmpFile, "<!DOCTYPE html><html><body>workbench-override</body></html>", "utf8");
		process.env.VERIFIK_MCP_WORKBENCH_APP_HTML = tmpFile;
		try {
			const overrideRead = await client.readResource({ uri: WORKBENCH_UI_RESOURCE_URI });
			assert.match(overrideRead.contents[0].text, /workbench-override/);
		} finally {
			fs.unlinkSync(tmpFile);
		}

		await client.close();
	});

	it("registers verifik_open_workbench with aux_pane/global entrypoints and attaches inline UI meta to curated tools", async () => {
		global.fetch = async (url) => {
			if (String(url).includes("/v2/client-features")) return jsonResponse({ data: [], page: 1, pages: 1 });
			return jsonResponse({ data: [], page: 1, pages: 1, total: 0 });
		};

		process.env.VERIFIK_API_TOKEN = "valid-token";
		const { server } = await createApp({ log: () => {} });
		const client = await connectClient(server);

		const listed = await client.listTools();
		const byName = new Map(listed.tools.map((t) => [t.name, t]));

		const workbenchTool = byName.get("verifik_open_workbench");
		assert.ok(workbenchTool, "verifik_open_workbench must be listed");
		assert.equal(workbenchTool.annotations.readOnlyHint, true);
		assert.equal(workbenchTool.annotations.destructiveHint, false);
		assert.equal(workbenchTool.inputSchema.required, undefined);
		assert.equal(workbenchTool._meta?.ui?.resourceUri, WORKBENCH_UI_RESOURCE_URI);
		assert.deepEqual(
			workbenchTool._meta?.["com.google.antigravity/ui"]?.entrypoints,
			WORKBENCH_PANE_META["com.google.antigravity/ui"].entrypoints
		);

		const inlineCuratedTools = [
			"verifik_account_status",
			"verifik_document_liveness",
			"verifik_adverse_media",
			"verifik_compliance_brief",
			"verifik_smart_report_summary",
		];
		for (const toolName of inlineCuratedTools) {
			const tool = byName.get(toolName);
			assert.ok(tool, `expected curated tool ${toolName}`);
			assert.equal(tool._meta?.ui?.resourceUri, WORKBENCH_UI_RESOURCE_URI, `${toolName} must point to workbench UI`);
		}

		await client.close();
	});

	it("handles verifik_open_workbench with {} in both unauthenticated and authenticated modes", async () => {
		let networkCalls = 0;
		global.fetch = async () => {
			networkCalls += 1;
			throw new Error("should not make network calls when unauthenticated");
		};

		// Unauthenticated / degraded auth -> exempt, returns helpful overview + snapshot catalog
		const unauthApp = await createApp({ log: () => {} });
		const unauthClient = await connectClient(unauthApp.server);
		const unauthRes = await unauthClient.callTool({ name: "verifik_open_workbench", arguments: {} });
		assert.equal(unauthRes.isError, undefined);
		assert.equal(networkCalls, 0);
		assert.equal(unauthRes.structuredContent.ok, true);
		assert.equal(unauthRes.structuredContent.workbench, true);
		assert.equal(unauthRes.structuredContent.authenticated, false);
		assert.equal(typeof unauthRes.structuredContent.guidance, "string");
		assert.ok(unauthRes.structuredContent.catalogSummary.total > 0);
		await unauthClient.close();

		// Authenticated -> fetches /v2/clients?populates[]=clientSettings and scrubs catalog names
		const seenUrls = [];
		global.fetch = async (url) => {
			const target = String(url);
			seenUrls.push(target);
			if (target.includes("/v2/client-features")) return jsonResponse({ data: [], page: 1, pages: 1 });
			if (target.includes("/v2/app-features")) {
				return jsonResponse({
					data: [
						{
							code: "colombia_api_identity_lookup",
							name: "Colombia Identity Lookup",
							description: "Verify citizen record via RNEC",
							url: "v2/co/cedula",
							method: "GET",
							smartCheckEnabled: true,
							country: "Colombia",
							baseCategory: "identity",
							price: 0.15,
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
						credits: 250,
						extraCredits: 15,
						clientSettings: { sandboxMode: true },
					},
				});
			}
			throw new Error(`unexpected URL ${target}`);
		};

		process.env.VERIFIK_API_TOKEN = "live-workbench-token";
		const authApp = await createApp({ log: () => {} });
		const authClient = await connectClient(authApp.server);
		const authRes = await authClient.callTool({ name: "verifik_open_workbench", arguments: {} });
		assert.equal(authRes.isError, undefined);
		assert.equal(authRes.structuredContent.ok, true);
		assert.equal(authRes.structuredContent.authenticated, true);
		assert.equal(authRes.structuredContent.mode, "sandbox");
		assert.equal(authRes.structuredContent.credits, 250);
		assert.equal(authRes.structuredContent.extraCredits, 15);
		assert.equal(authRes.structuredContent.loadedServices, 1);
		assert.ok(seenUrls.some((u) => u.includes("/v2/clients?populates[]=clientSettings")));
		assert.doesNotMatch(JSON.stringify(authRes.structuredContent), /\bRNEC\b/);
		await authClient.close();
	});

	it("exposes Workbench resource and tool over Streamable HTTP (/mcp)", async () => {
		let started = null;
		global.fetch = async (url, init) => {
			const target = String(url);
			if (started && target.startsWith(started.url)) return originalFetch(url, init);
			if (target.includes("/v2/client-features")) return jsonResponse({ data: [], page: 1, pages: 1 });
			if (target.includes("/v2/app-features")) return jsonResponse({ data: [], page: 1, pages: 1, total: 0 });
			if (target.includes("/v2/clients?populates[]=clientSettings")) {
				return jsonResponse({ data: { credits: 50, extraCredits: 0, clientSettings: { sandboxMode: false } } });
			}
			throw new Error(`unexpected URL ${target}`);
		};

		try {
			started = await startHttpServer({
				config: { ...loadConfig({ omitToken: true }), apiBase: "https://api.verifik.test" },
				log: () => {},
			});

			const callRpc = async (id, method, params = {}) => {
				const res = await originalFetch(`${started.url}/mcp`, {
					method: "POST",
					headers: {
						"content-type": "application/json",
						accept: "application/json, text/event-stream",
						authorization: "Bearer http-workbench-token",
					},
					body: JSON.stringify({ jsonrpc: "2.0", id, method, params }),
				});
				return { status: res.status, json: JSON.parse(await res.text()) };
			};

			const resList = await callRpc(1, "resources/list");
			assert.equal(resList.status, 200);
			assert.ok(resList.json.result.resources.some((r) => r.uri === WORKBENCH_UI_RESOURCE_URI));

			const resRead = await callRpc(2, "resources/read", { uri: WORKBENCH_UI_RESOURCE_URI });
			assert.equal(resRead.status, 200);
			assert.equal(resRead.json.result.contents[0].mimeType, WORKBENCH_UI_MIME_TYPE);

			const openCall = await callRpc(3, "tools/call", { name: "verifik_open_workbench", arguments: {} });
			assert.equal(openCall.status, 200);
			assert.equal(openCall.json.result.structuredContent.ok, true);
			assert.equal(openCall.json.result.structuredContent.credits, 50);
			assert.equal(openCall.json.result.structuredContent.mode, "live");
		} finally {
			if (started) await started.close();
		}
	});
});
