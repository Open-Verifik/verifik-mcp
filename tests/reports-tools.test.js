"use strict";

const { describe, it, beforeEach, afterEach } = require("node:test");
const assert = require("node:assert/strict");
const crypto = require("node:crypto");
const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");

const { Client } = require("@modelcontextprotocol/sdk/client/index.js");
const { InMemoryTransport } = require("@modelcontextprotocol/sdk/inMemory.js");

const { createApp } = require("../server");
const { startHttpServer } = require("../http");
const { loadConfig } = require("../lib/config");
const {
	REPORTS_UI_RESOURCE_URI,
	REPORTS_UI_MIME_TYPE,
	REPORTS_TOOL_DEFINITIONS,
	REPORTS_APP_TOOL_DEFINITIONS,
	hasLeadingZeroBits,
	solvePreviewPow,
	stripComposedReportData,
	buildCompactedToolResult,
	handleReportsToolCall,
} = require("../lib/reports-tools");

const ENV_KEYS = [
	"VERIFIK_API_TOKEN",
	"VERIFIK_API_BASE",
	"VERIFIK_MCP_READ_ONLY",
	"VERIFIK_MCP_COUNTRY",
	"VERIFIK_MCP_BASE_CATEGORY",
	"VERIFIK_MCP_CODES",
	"VERIFIK_MCP_SMARTCHECK_ONLY",
	"VERIFIK_MCP_REPORTS_APP_HTML",
];

const jsonResponse = (body, status = 200) => ({
	ok: status >= 200 && status < 300,
	status,
	statusText: status === 200 ? "OK" : status === 202 ? "Accepted" : "Error",
	headers: { get: () => "application/json" },
	json: async () => body,
	text: async () => JSON.stringify(body),
});

const connectClient = async (server) => {
	const client = new Client({ name: "verifik-reports-test", version: "1.0.0" });
	const [clientTransport, serverTransport] = InMemoryTransport.createLinkedPair();
	await Promise.all([server.connect(serverTransport), client.connect(clientTransport)]);
	return client;
};

const sampleComposedReport = (extraRows = 0) => {
	const tableRows = [];
	for (let i = 0; i < extraRows; i += 1) {
		tableRows.push({
			citation: `SIM-${1000 + i}`,
			status: "PENDIENTE",
			amount: "$450.000",
			notes: "x".repeat(120),
		});
	}
	return {
		reportType: "colombia_vehicle",
		meta: { plate: "SIM100", lang: "en", generatedAt: "2026-12-02T04:00:00.000Z" },
		summary: {
			vehicleTitle: "MAZDA CX-5 2023",
			healthScore: 92,
			healthLabel: "Excellent",
			categories: [
				{ id: "legal", label: "Legal & Liens Status", status: "ok", note: "No liens" },
				{ id: "docs", label: "SOAT & Technical Inspection", status: "ok", note: "Up to date" },
				{ id: "fines", label: "Fines & Taxes", status: "ok", note: "No fines" },
				{ id: "history", label: "Claims & Accidents", status: "ok", note: "Clean" },
			],
			soatVigente: true,
			rtmVigente: true,
			tieneGravamenes: false,
			comparendoCount: 0,
			sinisterCount: 0,
			ownerCount: 1,
		},
		blockOrder: ["runt_vehicle_by_plate", "simit_fines_by_plate"],
		blocks: {
			runt_vehicle_by_plate: {
				featureCode: "colombia_api_vehicle_complete_by_plate",
				title: "RUNT — Vehicle",
				status: "ok",
				data: { rawHugePayload: "RUNT_RAW_".repeat(500) },
				displayRows: [{ label: "Plate", value: "SIM100" }],
				tables: [],
			},
			simit_fines_by_plate: {
				featureCode: "colombia_api_simit_plate",
				title: "SIMIT — Fines by Plate",
				status: extraRows > 0 ? "ok" : "empty",
				data: { rawSimitRecords: Array.from({ length: 50 }, (_, idx) => ({ idx, raw: "RAW".repeat(50) })) },
				displayRows: [{ label: "Unpaid fines", value: String(extraRows) }],
				tables: extraRows > 0
					? [
							{
								id: "fines",
								title: "Citations",
								columns: [
									{ key: "citation", label: "Citation" },
									{ key: "status", label: "Status" },
									{ key: "amount", label: "Amount" },
									{ key: "notes", label: "Notes" },
								],
								rows: tableRows,
							},
						]
					: [],
			},
		},
		auditTrail: [
			{
				sequence: 1,
				blockId: "runt_vehicle_by_plate",
				featureCode: "colombia_api_vehicle_complete_by_plate",
				sourceName: "RUNT",
				endpoint: "/v2/co/runt/vehicle-by-plate",
				status: "ok",
				statusLabel: "Verified",
				durationMs: 210,
			},
		],
		verificationHash: "SANDBOX-AABBCC11",
	};
};

describe("Reports B2C tools and MCP App UI", { concurrency: false }, () => {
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

	it("registers all 15 model tools and 4 app-only tools with _meta.ui even when catalog is empty", async () => {
		global.fetch = async (url) => {
			if (String(url).includes("/v2/client-features")) return jsonResponse({ data: [], page: 1, pages: 1 });
			return jsonResponse({ data: [], page: 1, pages: 1, total: 0 });
		};

		process.env.VERIFIK_API_TOKEN = "valid-token";
		const { server } = await createApp({ log: () => {} });
		const client = await connectClient(server);

		const caps = client.getServerCapabilities();
		assert.ok(caps.resources, "server must declare resources capability");

		const listed = await client.listTools();
		const byName = new Map(listed.tools.map((t) => [t.name, t]));

		assert.equal(REPORTS_TOOL_DEFINITIONS.length, 15);
		assert.equal(REPORTS_APP_TOOL_DEFINITIONS.length, 4);

		for (const def of [...REPORTS_TOOL_DEFINITIONS, ...REPORTS_APP_TOOL_DEFINITIONS]) {
			const tool = byName.get(def.name);
			assert.ok(tool, `expected tool ${def.name} in tools/list`);
			assert.equal(tool.inputSchema.additionalProperties, false, def.name);
			assert.equal(typeof tool.annotations.readOnlyHint, "boolean", def.name);
			assert.equal(typeof tool.annotations.destructiveHint, "boolean", def.name);
			assert.equal(typeof tool.annotations.idempotentHint, "boolean", def.name);
			assert.equal(typeof tool.annotations.openWorldHint, "boolean", def.name);
			assert.equal(tool._meta["anthropic/maxResultSizeChars"], 45_000, def.name);
		}

		for (const uiToolName of ["reports_get_sandbox_report", "reports_generate_vehicle_report", "reports_get_order"]) {
			assert.equal(byName.get(uiToolName)._meta?.ui?.resourceUri, REPORTS_UI_RESOURCE_URI);
		}

		for (const appToolName of [
			"reports_app_get_order",
			"reports_app_get_sandbox_report",
			"reports_app_export_pdf",
			"reports_app_create_share_link",
		]) {
			assert.deepEqual(byName.get(appToolName)._meta?.ui?.visibility, ["app"]);
		}

		await client.close();
	});

	it("serves ui://reports/vehicle-report.html via resources/list and resources/read with strict self-contained HTML", async () => {
		const { server } = await createApp({ log: () => {} });
		const client = await connectClient(server);

		const listRes = await client.listResources();
		assert.equal(listRes.resources.length, 1);
		assert.equal(listRes.resources[0].uri, REPORTS_UI_RESOURCE_URI);
		assert.equal(listRes.resources[0].mimeType, REPORTS_UI_MIME_TYPE);
		assert.equal(listRes.resources[0]._meta?.ui?.prefersBorder, false);

		const readRes = await client.readResource({ uri: REPORTS_UI_RESOURCE_URI });
		assert.equal(readRes.contents.length, 1);
		const content = readRes.contents[0];
		assert.equal(content.uri, REPORTS_UI_RESOURCE_URI);
		assert.equal(content.mimeType, REPORTS_UI_MIME_TYPE);
		assert.equal(content._meta?.ui?.prefersBorder, false);
		assert.ok(content.text.length > 5_000);
		assert.ok(Buffer.byteLength(content.text, "utf8") <= 10 * 1024 * 1024);
		assert.match(content.text, /<style>[\s\S]*<\/style>/);
		assert.match(content.text, /<script>[\s\S]*<\/script>/);
		assert.match(content.text, /ui\/initialize/);
		assert.equal(/<(?:script|link)\b[^>]+(?:src|href)\s*=\s*["']https?:\/\//i.test(content.text), false);
		assert.equal(/\blocalStorage\b|\bindexedDB\b|document\.cookie/i.test(content.text), false);

		await assert.rejects(() => client.readResource({ uri: "ui://reports/does-not-exist.html" }));

		const tmpFile = path.join(os.tmpdir(), `verifik-ui-override-${Date.now()}.html`);
		fs.writeFileSync(tmpFile, "<!DOCTYPE html><html><body>override</body></html>", "utf8");
		process.env.VERIFIK_MCP_REPORTS_APP_HTML = tmpFile;
		try {
			const overrideRead = await client.readResource({ uri: REPORTS_UI_RESOURCE_URI });
			assert.match(overrideRead.contents[0].text, /override/);
		} finally {
			fs.unlinkSync(tmpFile);
		}

		await client.close();
	});

	it("solves SHA-256 Hashcash PoW challenges matching backend leading zero bit rules", () => {
		const salt = "test-salt-123";
		const plate = "ABC123";
		const difficulty = 14;
		const nonce = solvePreviewPow({ salt, plate, difficulty });
		const digest = crypto.createHash("sha256").update(`${salt}:${plate}:${nonce}`, "utf8").digest();
		assert.equal(hasLeadingZeroBits(digest, difficulty), true);
		assert.equal(hasLeadingZeroBits(Buffer.from([0x00, 0x0f]), 12), true);
		assert.equal(hasLeadingZeroBits(Buffer.from([0x00, 0x10]), 12), false);
	});

	it("allows public Reports tools over stdio without VERIFIK_API_TOKEN while rejecting auth tools with AuthError", async () => {
		const requests = [];
		global.fetch = async (url, init) => {
			const target = String(url);
			requests.push({ url: target, method: init?.method || "GET", headers: init?.headers || {}, body: init?.body });

			if (target.endsWith("/v3/reports-b2c/products?country=CO&lang=en")) {
				return jsonResponse({ data: [{ code: "co_vehicle_full", priceCop: 25000 }] });
			}
			if (target.endsWith("/v3/reports-b2c/packs?productCode=co_vehicle_full")) {
				return jsonResponse({ data: [{ code: "pack_full_10", totalCreditsGranted: 11 }] });
			}
			if (target.endsWith("/v3/reports-b2c/public/preview/challenge")) {
				return jsonResponse({
					data: {
						token: "chal.salt.10.9999999999999.sig",
						salt: "pow-salt",
						plate: "ABC123",
						difficulty: 10,
						expiresAt: Date.now() + 45_000,
					},
				});
			}
			if (target.includes("/v3/reports-b2c/public/preview?plate=ABC123")) {
				return jsonResponse({
					data: {
						plate: "ABC123",
						found: true,
						availability: "available",
						vehicleSummary: { marca: "MAZDA", modelo: "2023" },
					},
				});
			}
			if (target.includes("/v3/reports-b2c/public/sandbox-report")) {
				return jsonResponse({
					data: {
						id: "sandbox-preview",
						isSandbox: true,
						status: "completed",
						input: { plate: "SIM100" },
						composedReport: sampleComposedReport(),
					},
				});
			}
			throw new Error(`Unexpected upstream call: ${target}`);
		};

		process.env.VERIFIK_API_BASE = "https://api.verifik.test";
		const { server } = await createApp({ log: () => {} });
		const client = await connectClient(server);

		const products = await client.callTool({
			name: "reports_list_products",
			arguments: { country: "CO", lang: "en" },
		});
		assert.equal(products.isError, undefined);
		assert.equal(products.structuredContent.data[0].code, "co_vehicle_full");

		const packs = await client.callTool({
			name: "reports_list_packs",
			arguments: { productCode: "co_vehicle_full" },
		});
		assert.equal(packs.structuredContent.data[0].code, "pack_full_10");

		const preview = await client.callTool({
			name: "reports_preview_plate",
			arguments: { plate: "abc-123" },
		});
		assert.equal(preview.structuredContent.data.plate, "ABC123");
		const previewReq = requests.find((r) => r.url.includes("/v3/reports-b2c/public/preview?"));
		assert.equal(previewReq.headers["x-preview-token"], "chal.salt.10.9999999999999.sig");
		const nonce = previewReq.headers["x-preview-nonce"];
		const digest = crypto.createHash("sha256").update(`pow-salt:ABC123:${nonce}`, "utf8").digest();
		assert.equal(hasLeadingZeroBits(digest, 10), true);

		const sandbox = await client.callTool({
			name: "reports_get_sandbox_report",
			arguments: { plate: "SIM100", lang: "en" },
		});
		assert.equal(sandbox.structuredContent.data.composedReport.blocks.runt_vehicle_by_plate.data, undefined);
		assert.equal(sandbox.structuredContent.data.composedReport.blocks.runt_vehicle_by_plate.displayRows[0].value, "SIM100");
		assert.match(sandbox.content[0].text, /Health Score: 92\/100/);

		// Auth tool without token returns AuthError without hitting upstream
		const authDenied = await client.callTool({
			name: "reports_list_orders",
			arguments: {},
		});
		assert.equal(authDenied.isError, true);
		assert.equal(authDenied.structuredContent.error.code, "AuthError");

		await client.close();
	});

	it("injects createdByChannel='mcp', calls all authenticated endpoints, and enforces compact CallToolResult bounds", async () => {
		const seenCalls = [];
		global.fetch = async (url, init) => {
			const target = String(url);
			const method = init?.method || "GET";
			const parsedBody = init?.body ? JSON.parse(init.body) : null;
			seenCalls.push({ target, method, parsedBody, headers: init?.headers || {} });

			if (target.includes("/v2/client-features")) return jsonResponse({ data: [], page: 1, pages: 1 });
			if (target.includes("/v2/app-features")) return jsonResponse({ data: [], page: 1, pages: 1, total: 0 });

			if (target.endsWith("/v3/reports-b2c/generate")) {
				return jsonResponse({
					data: {
						orderId: "675000000000000000000001",
						status: "completed",
						isSandbox: false,
						plate: "XYZ789",
						createdByChannel: parsedBody.createdByChannel,
						composedReport: sampleComposedReport(450),
					},
				});
			}
			if (target.includes("/v3/reports-b2c/orders/675000000000000000000001/pdf-url")) {
				return jsonResponse({ data: { orderId: "675000000000000000000001", pdfUrl: "https://cdn.verifik.test/r.pdf" } });
			}
			if (target.includes("/v3/reports-b2c/orders/675000000000000000000001/share-link")) {
				return jsonResponse({ data: { orderId: "675000000000000000000001", shareUrl: "https://reports.verifik.co/r/abc" } });
			}
			if (target.includes("/v3/reports-b2c/orders/675000000000000000000001")) {
				return jsonResponse({
					data: {
						id: "675000000000000000000001",
						status: "completed",
						composedReport: sampleComposedReport(0),
					},
				});
			}
			if (target.includes("/v3/reports-b2c/orders?limit=10&offset=5")) {
				return jsonResponse({ data: { orders: [], total: 0, limit: 10, offset: 5 } });
			}
			if (target.includes("/v3/reports-b2c/vouchers?limit=15")) {
				return jsonResponse({ data: { balances: { co_vehicle_full: 3 }, ledger: [] } });
			}
			if (target.endsWith("/v3/reports-b2c/webhooks")) {
				return jsonResponse({ data: { webhooks: [], total: 0 } });
			}
			throw new Error(`Unexpected URL: ${target}`);
		};

		process.env.VERIFIK_API_BASE = "https://api.verifik.test";
		process.env.VERIFIK_API_TOKEN = "secret-bearer-token";
		const { server } = await createApp({ log: () => {} });
		const client = await connectClient(server);

		const gen = await client.callTool({
			name: "reports_generate_vehicle_report",
			arguments: { plate: "xyz-789", productCode: "co_vehicle_full", lang: "en" },
		});
		assert.equal(gen.isError, undefined);
		const genCall = seenCalls.find((c) => c.target.endsWith("/v3/reports-b2c/generate"));
		assert.equal(genCall.parsedBody.createdByChannel, "mcp");
		assert.equal(genCall.parsedBody.plate, "XYZ789");
		assert.equal(genCall.headers.Authorization, "Bearer secret-bearer-token");
		assert.equal(gen.structuredContent.truncated, undefined, "structuredContent must never be dropped");
		assert.ok(JSON.stringify(gen.structuredContent).length <= 45_000);
		assert.ok(Buffer.byteLength(JSON.stringify(gen), "utf8") < 900 * 1024);

		const gotOrder = await client.callTool({
			name: "reports_get_order",
			arguments: { id: "675000000000000000000001", lang: "es" },
		});
		assert.equal(gotOrder.structuredContent.data.id, "675000000000000000000001");
		assert.ok(seenCalls.some((c) => c.target.endsWith("/v3/reports-b2c/orders/675000000000000000000001?lang=es")));

		const appOrder = await client.callTool({
			name: "reports_app_get_order",
			arguments: { id: "675000000000000000000001", lang: "en" },
		});
		assert.equal(appOrder.structuredContent.data.id, "675000000000000000000001");

		const ordersList = await client.callTool({
			name: "reports_list_orders",
			arguments: { limit: 10, offset: 5 },
		});
		assert.equal(ordersList.structuredContent.data.total, 0);

		const pdfRes = await client.callTool({
			name: "reports_export_pdf_url",
			arguments: { id: "675000000000000000000001", lang: "en", forceRegenerate: true },
		});
		assert.equal(pdfRes.structuredContent.data.pdfUrl, "https://cdn.verifik.test/r.pdf");

		const appPdfRes = await client.callTool({
			name: "reports_app_export_pdf",
			arguments: { id: "675000000000000000000001", lang: "en" },
		});
		assert.equal(appPdfRes.structuredContent.data.pdfUrl, "https://cdn.verifik.test/r.pdf");

		const shareRes = await client.callTool({
			name: "reports_create_share_link",
			arguments: { id: "675000000000000000000001", includeBranding: true },
		});
		assert.equal(shareRes.structuredContent.data.shareUrl, "https://reports.verifik.co/r/abc");

		const appShareRes = await client.callTool({
			name: "reports_app_create_share_link",
			arguments: { id: "675000000000000000000001", regenerate: true },
		});
		assert.equal(appShareRes.structuredContent.data.shareUrl, "https://reports.verifik.co/r/abc");

		const vouchers = await client.callTool({
			name: "reports_list_vouchers",
			arguments: { limit: 15 },
		});
		assert.equal(vouchers.structuredContent.data.balances.co_vehicle_full, 3);

		const webhooks = await client.callTool({
			name: "reports_list_webhooks",
			arguments: {},
		});
		assert.equal(webhooks.structuredContent.data.total, 0);

		// Local validation catches invalid id and unknown args
		const badId = await client.callTool({
			name: "reports_get_order",
			arguments: { id: "../bad" },
		});
		assert.equal(badId.isError, true);
		assert.equal(badId.structuredContent.error.code, "ValidationError");

		const extraProp = await client.callTool({
			name: "reports_list_products",
			arguments: { unexpected: "nope" },
		});
		assert.equal(extraProp.isError, true);
		assert.equal(extraProp.structuredContent.error.code, "ValidationError");

		await client.close();
	});

	it("enforces readOnly, countryFilter, baseCategoryFilter, codeAllowlist, and smartCheckOnly", async () => {
		global.fetch = async (url) => {
			if (String(url).includes("/v2/client-features")) return jsonResponse({ data: [], page: 1, pages: 1 });
			return jsonResponse({ data: [], page: 1, pages: 1, total: 0 });
		};

		process.env.VERIFIK_API_TOKEN = "token-ro";
		process.env.VERIFIK_MCP_READ_ONLY = "true";
		const { server } = await createApp({ log: () => {} });
		const client = await connectClient(server);

		const names = (await client.listTools()).tools.map((t) => t.name);
		assert.ok(names.includes("reports_list_products"));
		assert.ok(names.includes("reports_get_order"));
		assert.equal(names.includes("reports_generate_vehicle_report"), false);
		assert.equal(names.includes("reports_export_pdf_url"), false);
		assert.equal(names.includes("reports_create_share_link"), false);
		assert.equal(names.includes("reports_app_export_pdf"), false);
		assert.equal(names.includes("reports_app_create_share_link"), false);

		const blocked = await client.callTool({
			name: "reports_generate_vehicle_report",
			arguments: { plate: "ABC123" },
		});
		assert.equal(blocked.isError, true);
		assert.equal(blocked.structuredContent.error.code, "ReadOnlyMode");
		await client.close();

		// Country filter excluding Colombia hides Reports tools
		process.env.VERIFIK_MCP_READ_ONLY = "false";
		process.env.VERIFIK_MCP_COUNTRY = "Mexico";
		const mxApp = await createApp({ log: () => {} });
		const mxClient = await connectClient(mxApp.server);
		const mxNames = (await mxClient.listTools()).tools.map((t) => t.name);
		assert.equal(mxNames.some((n) => n.startsWith("reports_")), false);
		await mxClient.close();

		// SmartCheck-only hides Reports tools
		delete process.env.VERIFIK_MCP_COUNTRY;
		process.env.VERIFIK_MCP_SMARTCHECK_ONLY = "true";
		const scApp = await createApp({ log: () => {} });
		const scClient = await connectClient(scApp.server);
		const scNames = (await scClient.listTools()).tools.map((t) => t.name);
		assert.equal(scNames.some((n) => n.startsWith("reports_")), false);
		await scClient.close();

		// Code allowlist keeps matched Reports tool + paired app tool
		delete process.env.VERIFIK_MCP_SMARTCHECK_ONLY;
		process.env.VERIFIK_MCP_CODES = "reports_get_sandbox_report";
		const allowApp = await createApp({ log: () => {} });
		const allowClient = await connectClient(allowApp.server);
		const allowNames = (await allowClient.listTools()).tools.map((t) => t.name);
		assert.ok(allowNames.includes("reports_get_sandbox_report"));
		assert.ok(allowNames.includes("reports_app_get_sandbox_report"));
		assert.equal(allowNames.includes("reports_list_orders"), false);
		await allowClient.close();
	});

	it("exposes Reports tools, resources/list, resources/read, and landing page over Streamable HTTP (/mcp)", async () => {
		let started = null;
		global.fetch = async (url, init) => {
			const target = String(url);
			if (started && target.startsWith(started.url)) return originalFetch(url, init);
			if (target.includes("/v2/client-features")) return jsonResponse({ data: [], page: 1, pages: 1 });
			if (target.includes("/v2/app-features")) return jsonResponse({ data: [], page: 1, pages: 1, total: 0 });
			if (target.includes("/v3/reports-b2c/public/sandbox-report")) {
				return jsonResponse({
					data: {
						id: "sandbox-preview",
						isSandbox: true,
						status: "completed",
						input: { plate: "SIM100" },
						composedReport: sampleComposedReport(0),
					},
				});
			}
			throw new Error(`Unexpected upstream: ${target}`);
		};

		try {
			started = await startHttpServer({
				config: { ...loadConfig({ omitToken: true }), apiBase: "https://api.verifik.test" },
				log: () => {},
			});

			const landing = await originalFetch(`${started.url}/`);
			const landingHtml = await landing.text();
			assert.equal(landing.status, 200);
			assert.match(landingHtml, /Vehicle Reports \(B2C\)/);
			assert.match(landingHtml, /reports_generate_vehicle_report/);
			assert.match(landingHtml, /reports_preview_plate/);

			const callRpc = async (id, method, params = {}) => {
				const res = await originalFetch(`${started.url}/mcp`, {
					method: "POST",
					headers: {
						"content-type": "application/json",
						accept: "application/json, text/event-stream",
						authorization: "Bearer http-test-token",
					},
					body: JSON.stringify({ jsonrpc: "2.0", id, method, params }),
				});
				const text = await res.text();
				return { status: res.status, json: JSON.parse(text) };
			};

			const init = await callRpc(1, "initialize", {
				protocolVersion: "2025-03-26",
				capabilities: {},
				clientInfo: { name: "http-reports-test", version: "1.0.0" },
			});
			assert.equal(init.status, 200);
			assert.ok(init.json.result.capabilities.resources);

			const tools = await callRpc(2, "tools/list");
			assert.equal(tools.status, 200);
			assert.ok(tools.json.result.tools.some((t) => t.name === "reports_get_sandbox_report"));

			const resList = await callRpc(3, "resources/list");
			assert.equal(resList.status, 200);
			assert.equal(resList.json.result.resources[0].uri, REPORTS_UI_RESOURCE_URI);

			const resRead = await callRpc(4, "resources/read", { uri: REPORTS_UI_RESOURCE_URI });
			assert.equal(resRead.status, 200);
			assert.equal(resRead.json.result.contents[0].mimeType, REPORTS_UI_MIME_TYPE);

			const toolCall = await callRpc(5, "tools/call", {
				name: "reports_get_sandbox_report",
				arguments: { plate: "SIM100", lang: "en" },
			});
			assert.equal(toolCall.status, 200);
			assert.equal(toolCall.json.result.structuredContent.data.isSandbox, true);
		} finally {
			if (started) await started.close();
		}
	});

	it("strips raw block.data and compacts extreme payloads strictly below maxResultChars", () => {
		const stripped = stripComposedReportData({ composedReport: sampleComposedReport(2) });
		assert.equal(stripped.composedReport.blocks.runt_vehicle_by_plate.data, undefined);
		assert.equal(stripped.composedReport.blocks.simit_fines_by_plate.data, undefined);

		const compacted = buildCompactedToolResult(
			{ ok: true, httpStatus: 200, data: { plate: "SIM100", composedReport: sampleComposedReport(500) } },
			true,
			45_000
		);
		assert.ok(JSON.stringify(compacted.structuredContent).length <= 45_000);
		assert.ok(compacted.content[0].text.length <= 45_000);
	});

	it("handles public/auth Mini-RAG QA and creates or escalates support tickets via MCP", async () => {
		const calls = [];
		global.fetch = async (url, init = {}) => {
			const target = String(url);
			calls.push({ url: target, method: init.method || "GET", body: init.body ? JSON.parse(init.body) : null });
			if (target.includes("/v3/reports-b2c/public/support/ask")) {
				return jsonResponse({
					data: {
						query: "multas simit",
						answer: "SIMIT muestra comparendos pendientes.",
						supportEmail: "support@mg.verifik.co",
					},
				});
			}
			if (target.includes("/v3/reports-b2c/support/tickets/") && target.endsWith("/escalate")) {
				return jsonResponse({
					data: {
						id: "tkt_123",
						number: 4512,
						priority: "critical",
						status: "pending",
					},
				});
			}
			if (target.endsWith("/v3/reports-b2c/support/tickets") && init.method === "POST") {
				return jsonResponse({
					data: {
						id: "tkt_123",
						number: 4512,
						priority: "critical",
						originApp: "reports_b2c",
					},
				});
			}
			if (target.includes("/v2/")) {
				return jsonResponse({ data: [], page: 1, pages: 1, total: 0 });
			}
			throw new Error(`Unexpected URL: ${target}`);
		};

		const publicQa = await handleReportsToolCall(
			"reports_ask_support_qa",
			{ query: "multas simit", lang: "es" },
			{ apiBase: "https://api.verifik.test", omitToken: true }
		);
		assert.equal(publicQa.isError, undefined);
		assert.equal(publicQa.structuredContent.data.supportEmail, "support@mg.verifik.co");

		const created = await handleReportsToolCall(
			"reports_create_support_ticket",
			{
				title: "Pago PSE no reflejado",
				message: "Pagué hace 10 minutos para placa ABC123",
				linkType: "billing",
				plate: "abc-123",
				urgent: true,
			},
			{ apiBase: "https://api.verifik.test", token: "tok_test" }
		);
		assert.equal(created.structuredContent.data.number, 4512);
		const postCall = calls.find((c) => c.url.endsWith("/v3/reports-b2c/support/tickets") && c.method === "POST");
		assert.equal(postCall.body.channel, "mcp");
		assert.equal(postCall.body.plate, "ABC123");

		const escalated = await handleReportsToolCall(
			"reports_update_support_ticket",
			{ ticketId: "tkt_123", action: "escalate", reason: "Customer blocked" },
			{ apiBase: "https://api.verifik.test", token: "tok_test" }
		);
		assert.equal(escalated.structuredContent.data.priority, "critical");
	});
});
