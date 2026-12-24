"use strict";

const { describe, it, beforeEach, afterEach } = require("node:test");
const assert = require("node:assert/strict");

const { Client } = require("@modelcontextprotocol/sdk/client/index.js");
const { InMemoryTransport } = require("@modelcontextprotocol/sdk/inMemory.js");

const { createApp } = require("../server");

const jsonResponse = (body, status = 200) => ({
	ok: status >= 200 && status < 300,
	status,
	statusText: status === 200 ? "OK" : "Error",
	headers: { get: () => "application/json" },
	json: async () => body,
	text: async () => JSON.stringify(body),
});

const connectClient = async (server) => {
	const client = new Client({ name: "verifik-domain-tools-test", version: "0.0.0" });
	const [clientTransport, serverTransport] = InMemoryTransport.createLinkedPair();
	await Promise.all([server.connect(serverTransport), client.connect(clientTransport)]);
	return client;
};

const parseTool = (res) => JSON.parse(res.content[0].text);

describe("platform domain MCP toolsets (SmartEnroll, SmartScan, Webhooks, Fleet/Plans)", { concurrency: false }, () => {
	let originalFetch;
	const savedEnv = new Map();
	const ENV_KEYS = ["VERIFIK_API_TOKEN", "VERIFIK_MCP_READ_ONLY"];

	beforeEach(() => {
		originalFetch = global.fetch;
		for (const key of ENV_KEYS) {
			savedEnv.set(key, process.env[key]);
			delete process.env[key];
		}
		process.env.VERIFIK_API_TOKEN = "domain-test-token";
	});

	afterEach(() => {
		global.fetch = originalFetch;
		for (const key of ENV_KEYS) {
			const prev = savedEnv.get(key);
			if (prev === undefined) delete process.env[key];
			else process.env[key] = prev;
		}
	});

	it("executes all SmartEnroll, SmartScan, Webhook, and Fleet/Plans tools with proper routes, confirm guards, and scrubbing", async () => {
		const calls = [];
		global.fetch = async (url, init) => {
			const target = String(url);
			const method = (init?.method || "GET").toUpperCase();
			const body = init?.body ? JSON.parse(init.body) : undefined;
			calls.push({ url: target, method, body });

			if (target.includes("/v2/client-features")) return jsonResponse({ data: [], page: 1, pages: 1 });
			if (target.includes("/v2/app-features")) return jsonResponse({ data: [], page: 1, pages: 1, total: 0 });

			if (target.includes("/v3/projects/demo/seed")) return jsonResponse({ data: { _id: "proj_demo", seeded: true } });
			if (target.includes("/v3/projects/proj_1") && method === "PATCH") return jsonResponse({ data: { _id: "proj_1", name: "Renamed" } });
			if (target.includes("/v3/projects/proj_1")) return jsonResponse({ data: { _id: "proj_1", name: "KYC Flow" } });
			if (target.includes("/v3/projects") && method === "POST") return jsonResponse({ data: { _id: "proj_new", name: body.name } });
			if (target.includes("/v3/projects")) return jsonResponse({ data: [{ _id: "proj_1" }], total: 1, page: 1, pages: 1 });

			if (target.includes("/v3/project-flows/pf_1") && method === "PUT") {
				return jsonResponse({ data: { _id: "pf_1", storage: { provider: "ipfs" }, humanAuthn: body.humanAuthn } });
			}
			if (target.includes("/v2/project-flows/pf_1")) {
				return jsonResponse({
					data: { _id: "pf_1", storage: { provider: "cloud" }, provider: "gemini", note: "checked via RNEC" },
				});
			}
			if (target.includes("/v2/project-flows")) return jsonResponse({ data: [{ _id: "pf_1" }], total: 1 });

			if (target.includes("/v2/app-registrations/statistics")) return jsonResponse({ data: { total: 42, completed: 35 } });
			if (target.includes("/v2/app-registrations/reg_1/sync")) return jsonResponse({ data: { _id: "reg_1", status: "COMPLETED" } });
			if (target.includes("/v2/app-registrations/reg_1/resend-link")) return jsonResponse({ data: { sent: true } });
			if (target.includes("/v2/app-registrations/reg_1")) return jsonResponse({ data: { _id: "reg_1", status: "ONGOING" } });
			if (target.includes("/v2/app-registrations")) return jsonResponse({ data: [{ _id: "reg_1" }], total: 1 });

			if (target.includes("/v2/document-validations/summary")) return jsonResponse({ data: { total: 12, live: 10, spoof: 2 } });
			if (target.includes("/v2/document-validations/dv_1/manual-verification")) return jsonResponse({ data: { _id: "dv_1", status: "VALIDATED" } });
			if (target.includes("/v2/document-validations/dv_1/manual-name-review")) return jsonResponse({ data: { _id: "dv_1", namesMatch: true } });
			if (target.includes("/v2/document-validations/dv_1")) return jsonResponse({ data: { _id: "dv_1", documentLiveness: { isLive: true } } });
			if (target.includes("/v2/document-validations")) return jsonResponse({ data: [{ _id: "dv_1" }], total: 1 });

			if (target.includes("/v2/document-liveness/dl_1") && method === "DELETE") return jsonResponse({ data: { deleted: true } });
			if (target.includes("/v2/document-liveness/dl_1")) return jsonResponse({ data: { _id: "dl_1", isLive: true, provider: "gemini" } });
			if (target.includes("/v2/document-liveness")) return jsonResponse({ data: [{ _id: "dl_1" }], total: 1 });

			if (target.includes("/v2/webhooks/test")) return jsonResponse({ data: { statusCode: 200, latencyMs: 42, signed: true } });
			if (target.includes("/v2/webhooks/wh_1/rotate-secret")) {
				return jsonResponse({ data: { _id: "wh_1", signingSecret: "whsec_new_9876543210", signingSecretPreview: "whsec_••••3210" } });
			}
			if (target.includes("/v2/webhooks/wh_1") && method === "DELETE") return jsonResponse({ data: { deleted: true } });
			if (target.includes("/v2/webhooks/wh_1") && method === "PUT") return jsonResponse({ data: { _id: "wh_1", isActive: false } });
			if (target.includes("/v2/webhooks/wh_1")) return jsonResponse({ data: { _id: "wh_1", name: "Prod Hook" } });
			if (target.includes("/v2/webhooks") && method === "POST") {
				return jsonResponse({ data: { _id: "wh_new", name: body.name, signingSecret: "whsec_secret_12345678" } });
			}
			if (target.includes("/v2/webhooks")) return jsonResponse({ data: [{ _id: "wh_1" }], total: 1 });

			if (target.includes("/v2/webhook-events/whe_1/resend")) return jsonResponse({ data: { _id: "whe_1", resent: true } });
			if (target.includes("/v2/webhook-events/whe_1")) return jsonResponse({ data: { _id: "whe_1", attempts: 2 } });
			if (target.includes("/v2/webhook-events")) return jsonResponse({ data: [{ _id: "whe_1" }], total: 1 });

			if (target.includes("/v2/subscription-plans")) return jsonResponse({ data: [{ code: "smart_plus", name: "SmartPlus", price: 299 }] });
			if (target.includes("/v2/client-subscription-plans")) {
				return jsonResponse({ data: [{ _id: "csp_1", status: "active", subscriptionPlan: { name: "SmartBusiness" } }] });
			}
			if (target.includes("/v2/fleet-assets")) return jsonResponse({ data: [{ _id: "fa_1", plate: "ABC123" }] });
			if (target.includes("/v2/fleet-alerts")) return jsonResponse({ data: [{ _id: "fal_1", severity: "critical" }] });
			if (target.includes("/v2/fleet-watch-rules")) return jsonResponse({ data: [{ _id: "fwr_1", isActive: true }] });

			throw new Error(`Unexpected fetch: ${method} ${target}`);
		};

		const { server } = await createApp({ log: () => {} });
		const client = await connectClient(server);

		// --- SmartEnroll (13 tools) ---
		assert.equal(parseTool(await client.callTool({ name: "verifik_list_projects", arguments: { name: "KYC" } })).ok, true);
		assert.equal(parseTool(await client.callTool({ name: "verifik_get_project", arguments: { id: "proj_1" } })).data._id, "proj_1");
		assert.equal(parseTool(await client.callTool({ name: "verifik_create_project", arguments: { name: "New KYC" } })).data._id, "proj_new");
		assert.equal(parseTool(await client.callTool({ name: "verifik_update_project", arguments: { id: "proj_1", name: "Renamed" } })).data.name, "Renamed");
		assert.equal(parseTool(await client.callTool({ name: "verifik_seed_demo_project", arguments: {} })).data.seeded, true);
		assert.equal(parseTool(await client.callTool({ name: "verifik_list_project_flows", arguments: { project: "proj_1" } })).ok, true);

		const pf = parseTool(await client.callTool({ name: "verifik_get_project_flow", arguments: { id: "pf_1" } }));
		assert.equal(pf.ok, true);
		assert.equal(pf.data.storage.provider, "cloud"); // storage.provider preserved!
		assert.equal("provider" in pf.data, false); // top-level internal provider stripped!
		assert.doesNotMatch(JSON.stringify(pf), /RNEC/i);

		const updatedPf = parseTool(
			await client.callTool({
				name: "verifik_update_project_flow",
				arguments: {
					id: "pf_1",
					documents: { documentLiveness: { enabled: true }, attemptLimit: 3 },
					humanAuthn: { enabled: true, outputFormat: "qrCode", tolerance: "REGULAR" },
					storage: { provider: "ipfs" },
					integrations: { webhook: "wh_1" },
				},
			})
		);
		assert.equal(updatedPf.ok, true);
		assert.equal(updatedPf.data.storage.provider, "ipfs");

		assert.equal(parseTool(await client.callTool({ name: "verifik_list_app_registrations", arguments: { status: "COMPLETED" } })).ok, true);
		assert.equal(parseTool(await client.callTool({ name: "verifik_get_app_registration", arguments: { id: "reg_1" } })).data._id, "reg_1");
		assert.equal(parseTool(await client.callTool({ name: "verifik_app_registration_stats", arguments: { project: "proj_1" } })).data.total, 42);
		assert.equal(
			parseTool(
				await client.callTool({
					name: "verifik_sync_app_registration",
					arguments: { id: "reg_1", adminOverride: { status: "COMPLETED", note: "Verified manually" } },
				})
			).data.status,
			"COMPLETED"
		);
		assert.equal(parseTool(await client.callTool({ name: "verifik_resend_enrollment_link", arguments: { id: "reg_1" } })).data.sent, true);

		// --- SmartScan & Document Liveness (8 tools) ---
		assert.equal(
			parseTool(
				await client.callTool({
					name: "verifik_list_document_scans",
					arguments: { search: "123", hasDocumentLiveness: true, livenessStatus: "live" },
				})
			).ok,
			true
		);
		assert.equal(parseTool(await client.callTool({ name: "verifik_document_scans_summary", arguments: {} })).data.live, 10);
		assert.equal(parseTool(await client.callTool({ name: "verifik_get_document_scan", arguments: { id: "dv_1" } })).data._id, "dv_1");
		assert.equal(
			parseTool(await client.callTool({ name: "verifik_manual_verify_scan", arguments: { id: "dv_1", status: "VALIDATED" } })).data.status,
			"VALIDATED"
		);
		assert.equal(
			parseTool(await client.callTool({ name: "verifik_manual_name_review", arguments: { id: "dv_1", namesMatch: true } })).data.namesMatch,
			true
		);
		assert.equal(parseTool(await client.callTool({ name: "verifik_list_document_liveness", arguments: { isLive: true } })).ok, true);
		const dl = parseTool(await client.callTool({ name: "verifik_get_document_liveness", arguments: { id: "dl_1" } }));
		assert.equal(dl.ok, true);
		assert.equal("provider" in dl.data, false);

		const dlDelBlocked = parseTool(await client.callTool({ name: "verifik_delete_document_liveness", arguments: { id: "dl_1" } }));
		assert.equal(dlDelBlocked.ok, false);
		assert.equal(dlDelBlocked.error.code, "ValidationError");
		assert.equal(
			parseTool(await client.callTool({ name: "verifik_delete_document_liveness", arguments: { id: "dl_1", confirm: true } })).data.deleted,
			true
		);

		// --- Core Webhooks (12 tools: 10 API + 2 offline catalog introspection) ---
		assert.equal(parseTool(await client.callTool({ name: "verifik_list_webhooks", arguments: { eventStatistics: 7 } })).ok, true);
		assert.equal(parseTool(await client.callTool({ name: "verifik_get_webhook", arguments: { id: "wh_1" } })).data._id, "wh_1");
		const createdWh = parseTool(
			await client.callTool({
				name: "verifik_create_webhook",
				arguments: { name: "Alerts", url: "https://example.com/hook", events: ["document_liveness_*"], timeoutMs: 10000 },
			})
		);
		assert.equal(createdWh.ok, true);
		assert.ok(createdWh.secretNotice);
		assert.match(createdWh.data.signingSecretPreview, /••••5678/);

		assert.equal(
			parseTool(await client.callTool({ name: "verifik_update_webhook", arguments: { id: "wh_1", isActive: false } })).data.isActive,
			false
		);
		const whDelBlocked = parseTool(await client.callTool({ name: "verifik_delete_webhook", arguments: { id: "wh_1" } }));
		assert.equal(whDelBlocked.error.code, "ValidationError");
		assert.equal(parseTool(await client.callTool({ name: "verifik_delete_webhook", arguments: { id: "wh_1", confirm: true } })).data.deleted, true);

		const rotBlocked = parseTool(await client.callTool({ name: "verifik_rotate_webhook_secret", arguments: { id: "wh_1" } }));
		assert.equal(rotBlocked.error.code, "ValidationError");
		const rotated = parseTool(await client.callTool({ name: "verifik_rotate_webhook_secret", arguments: { id: "wh_1", confirm: true } }));
		assert.equal(rotated.ok, true);
		assert.ok(rotated.secretNotice);

		assert.equal(
			parseTool(
				await client.callTool({
					name: "verifik_test_webhook",
					arguments: { url: "https://example.com/hook", webhookId: "wh_1", type: "onboarding_document_liveness_failed" },
				})
			).data.signed,
			true
		);
		assert.equal(parseTool(await client.callTool({ name: "verifik_list_webhook_events", arguments: { webhook: "wh_1" } })).ok, true);
		assert.equal(parseTool(await client.callTool({ name: "verifik_get_webhook_event", arguments: { id: "whe_1" } })).data.attempts, 2);
		assert.equal(parseTool(await client.callTool({ name: "verifik_resend_webhook_event", arguments: { id: "whe_1" } })).data.resent, true);

		const apiCallsBeforeIntrospection = calls.length;
		const listedTypes = parseTool(await client.callTool({ name: "verifik_list_webhook_event_types", arguments: {} }));
		assert.equal(listedTypes.ok, true);
		assert.equal(listedTypes.count, 90);
		assert.equal(listedTypes.totalCatalogEvents, 90);
		const described = parseTool(
			await client.callTool({
				name: "verifik_describe_webhook_event",
				arguments: { eventType: "onboarding_document_liveness_failed" },
			})
		);
		assert.equal(described.ok, true);
		assert.equal(described.event.fullType, "onboarding_document_liveness_failed");
		assert.equal(calls.length, apiCallsBeforeIntrospection, "Introspection tools must be offline-instant with zero HTTP calls");

		// --- Unified Plans & SmartFleet (5 tools) ---
		assert.equal(parseTool(await client.callTool({ name: "verifik_list_subscription_plans", arguments: {} })).data[0].name, "SmartPlus");
		assert.equal(parseTool(await client.callTool({ name: "verifik_get_my_subscription", arguments: { status: "active" } })).ok, true);
		assert.equal(parseTool(await client.callTool({ name: "verifik_fleet_list_assets", arguments: { country: "co" } })).data[0].plate, "ABC123");
		assert.equal(parseTool(await client.callTool({ name: "verifik_fleet_list_alerts", arguments: { severity: "critical" } })).data[0].severity, "critical");
		assert.equal(parseTool(await client.callTool({ name: "verifik_fleet_list_watch_rules", arguments: { isActive: true } })).data[0].isActive, true);

		await client.close();
	});

	it("hides and refuses write/destructive domain tools when VERIFIK_MCP_READ_ONLY=true", async () => {
		process.env.VERIFIK_MCP_READ_ONLY = "true";
		global.fetch = async (url) => {
			if (String(url).includes("/v2/client-features")) return jsonResponse({ data: [], page: 1, pages: 1 });
			if (String(url).includes("/v2/app-features")) return jsonResponse({ data: [], page: 1, pages: 1, total: 0 });
			throw new Error(`Should not have called upstream: ${url}`);
		};

		const { server } = await createApp({ log: () => {} });
		const client = await connectClient(server);
		const names = (await client.listTools()).tools.map((t) => t.name);

		assert.ok(names.includes("verifik_list_projects"));
		assert.ok(names.includes("verifik_list_document_scans"));
		assert.ok(names.includes("verifik_list_webhooks"));
		assert.ok(names.includes("verifik_list_webhook_event_types"));
		assert.ok(names.includes("verifik_describe_webhook_event"));
		assert.ok(names.includes("verifik_list_subscription_plans"));
		assert.ok(names.includes("verifik_fleet_list_assets"));

		const roTypes = parseTool(
			await client.callTool({ name: "verifik_list_webhook_event_types", arguments: { pipeline: "smart_access_v3" } })
		);
		assert.equal(roTypes.ok, true);
		assert.ok(roTypes.count > 0);
		assert.ok(roTypes.events.every((event) => event.pipeline === "smart_access_v3"));

		assert.equal(names.includes("verifik_create_project"), false);
		assert.equal(names.includes("verifik_update_project_flow"), false);
		assert.equal(names.includes("verifik_delete_document_liveness"), false);
		assert.equal(names.includes("verifik_create_webhook"), false);
		assert.equal(names.includes("verifik_rotate_webhook_secret"), false);

		const refused = parseTool(
			await client.callTool({ name: "verifik_create_webhook", arguments: { name: "X", url: "https://example.com" } })
		);
		assert.equal(refused.error.code, "ReadOnlyMode");

		await client.close();
	});

	it("supports offline webhook event catalog filtering, smart resolution, Spanish localization, and unknown-event suggestions", async () => {
		delete process.env.VERIFIK_API_TOKEN;
		let fetchCalls = 0;
		global.fetch = async (url) => {
			fetchCalls += 1;
			throw new Error(`Offline webhook introspection tools should never fetch: ${url}`);
		};

		const { server } = await createApp({ log: () => {} });
		const client = await connectClient(server);

		// Verify annotations on both introspection tools
		const tools = (await client.listTools()).tools;
		for (const name of ["verifik_list_webhook_event_types", "verifik_describe_webhook_event"]) {
			const tool = tools.find((item) => item.name === name);
			assert.ok(tool, `Expected ${name} to be listed`);
			assert.equal(tool.annotations.readOnlyHint, true);
			assert.equal(tool.annotations.idempotentHint, true);
			assert.equal(tool.annotations.openWorldHint, false);
			assert.equal(tool.annotations.destructiveHint, false);
		}

		// 1. All catalog events
		const all = parseTool(await client.callTool({ name: "verifik_list_webhook_event_types", arguments: {} }));
		assert.equal(all.ok, true);
		assert.equal(all.count, 90);
		assert.equal(all.totalCatalogEvents, 90);

		// 2. Filter by pipeline
		const coreOnly = parseTool(
			await client.callTool({ name: "verifik_list_webhook_event_types", arguments: { pipeline: "core_v2" } })
		);
		const smartAccessOnly = parseTool(
			await client.callTool({ name: "verifik_list_webhook_event_types", arguments: { pipeline: "smart_access_v3" } })
		);
		const reportsB2cOnly = parseTool(
			await client.callTool({ name: "verifik_list_webhook_event_types", arguments: { pipeline: "reports_b2c_v3" } })
		);
		assert.equal(coreOnly.count + smartAccessOnly.count + reportsB2cOnly.count, 90);
		assert.ok(coreOnly.events.every((event) => event.pipeline === "core_v2"));
		assert.ok(smartAccessOnly.events.every((event) => event.pipeline === "smart_access_v3"));
		assert.ok(reportsB2cOnly.events.every((event) => event.pipeline === "reports_b2c_v3"));

		// 3. Friendly "smart_enroll" domain prefix matches all smart_enroll* domains
		const smartEnroll = parseTool(
			await client.callTool({ name: "verifik_list_webhook_event_types", arguments: { domain: "smart_enroll" } })
		);
		const matchedDomains = new Set(smartEnroll.events.map((event) => event.domain));
		assert.ok(smartEnroll.count > 20);
		assert.ok(smartEnroll.events.every((event) => event.domain.startsWith("smart_enroll")));
		assert.ok(matchedDomains.has("smart_enroll_registration"));
		assert.ok(matchedDomains.has("smart_enroll_email"));
		assert.ok(matchedDomains.has("smart_enroll_phone"));
		assert.ok(matchedDomains.has("smart_enroll_documents"));

		// Exact domain filter (smart_fleet and smart_sign)
		const fleet = parseTool(
			await client.callTool({ name: "verifik_list_webhook_event_types", arguments: { domain: "smart_fleet" } })
		);
		assert.equal(fleet.count, 10);
		assert.ok(fleet.events.every((event) => event.domain === "smart_fleet"));

		const smartSign = parseTool(
			await client.callTool({ name: "verifik_list_webhook_event_types", arguments: { domain: "smart_sign" } })
		);
		assert.equal(smartSign.count, 6);
		assert.ok(smartSign.events.every((event) => event.domain === "smart_sign"));

		// 4. terminalOnly filter
		const terminal = parseTool(
			await client.callTool({ name: "verifik_list_webhook_event_types", arguments: { terminalOnly: true } })
		);
		assert.ok(terminal.count > 0 && terminal.count < 90);
		assert.ok(terminal.events.every((event) => event.isTerminal === true));

		// 5. Search filter (matches fields[].path as well as event metadata)
		const byFieldPath = parseTool(
			await client.callTool({
				name: "verifik_list_webhook_event_types",
				arguments: { search: "aggregatedScore" },
			})
		);
		assert.ok(byFieldPath.count >= 2);
		assert.ok(byFieldPath.events.some((event) => event.fullType === "onboarding_document_liveness_failed"));

		// 6. Spanish localization (lang: "es")
		const spanishList = parseTool(
			await client.callTool({
				name: "verifik_list_webhook_event_types",
				arguments: { domain: "document_liveness", lang: "es" },
			})
		);
		assert.equal(spanishList.ok, true);
		assert.equal(spanishList.count, 2);
		assert.match(spanishList.events[0].docsUrl, /^https:\/\/docs\.verifik\.co\/verifik-es\/resources\/webhooks\/eventos\//);

		// 7. verifik_describe_webhook_event smart resolution across all forms & pipelines
		const exactStep2 = parseTool(
			await client.callTool({
				name: "verifik_describe_webhook_event",
				arguments: { eventType: "onboarding_document_liveness_failed" },
			})
		);
		assert.equal(exactStep2.ok, true);
		assert.equal(exactStep2.event.id, "onboarding-document-liveness-failed");
		assert.equal(exactStep2.event.flowPrefixed, true);
		assert.equal(exactStep2.event.pipeline, "core_v2");
		assert.ok(Array.isArray(exactStep2.event.fields) && exactStep2.event.fields.length > 0);
		assert.ok(exactStep2.event.sampleHeaders["X-Verifik-Signature"]);
		assert.equal(exactStep2.event.samplePayload.type, "onboarding_document_liveness_failed");
		assert.equal(typeof exactStep2.event.howDelivered.signing, "string");
		assert.equal(typeof exactStep2.event.howDelivered.retryPolicy, "string");
		assert.match(exactStep2.event.docsUrl, /^https:\/\/docs\.verifik\.co\/resources\/webhooks\/events\/onboarding-document-liveness-failed$/);
		assert.match(exactStep2.event.aiMirrorUrl, /\.md$/);

		const standaloneLiveness = parseTool(
			await client.callTool({
				name: "verifik_describe_webhook_event",
				arguments: { eventType: "document_liveness_failed" },
			})
		);
		assert.equal(standaloneLiveness.ok, true);
		assert.equal(standaloneLiveness.event.id, "document-liveness-failed");
		assert.equal(standaloneLiveness.event.flowPrefixed, false);

		// Suffix resolution
		const bySuffix = parseTool(
			await client.callTool({
				name: "verifik_describe_webhook_event",
				arguments: { eventType: "app_registration_completed" },
			})
		);
		assert.equal(bySuffix.ok, true);
		assert.equal(bySuffix.event.fullType, "onboarding_app_registration_completed");
		assert.equal(bySuffix.event.isTerminal, true);

		// Alternate flow prefix stripping (login_ and smartlink_)
		const byLoginPrefix = parseTool(
			await client.callTool({
				name: "verifik_describe_webhook_event",
				arguments: { eventType: "login_app_registration_completed" },
			})
		);
		assert.equal(byLoginPrefix.ok, true);
		assert.equal(byLoginPrefix.event.fullType, "onboarding_app_registration_completed");

		const bySmartlinkPrefix = parseTool(
			await client.callTool({
				name: "verifik_describe_webhook_event",
				arguments: { eventType: "smartlink_document_liveness_failed" },
			})
		);
		assert.equal(bySmartlinkPrefix.ok, true);
		assert.equal(bySmartlinkPrefix.event.id, "onboarding-document-liveness-failed");

		// SmartFleet, SmartAccess auth.*, and Reports B2C order.*
		const fleetEvent = parseTool(
			await client.callTool({
				name: "verifik_describe_webhook_event",
				arguments: { eventType: "fleet_alert_soat_expired" },
			})
		);
		assert.equal(fleetEvent.ok, true);
		assert.equal(fleetEvent.event.domain, "smart_fleet");

		const smartAccessEvent = parseTool(
			await client.callTool({
				name: "verifik_describe_webhook_event",
				arguments: { eventType: "auth.login.succeeded", lang: "es" },
			})
		);
		assert.equal(smartAccessEvent.ok, true);
		assert.equal(smartAccessEvent.event.pipeline, "smart_access_v3");
		assert.equal(smartAccessEvent.event.fullType, "auth.login.succeeded");
		assert.match(smartAccessEvent.event.docsUrl, /\/verifik-es\/resources\/webhooks\/eventos\//);
		assert.match(smartAccessEvent.event.aiMirrorUrl, /\/verifik-es\/resources\/webhooks\/eventos\/.*\.md$/);

		const reportsB2cEvent = parseTool(
			await client.callTool({
				name: "verifik_describe_webhook_event",
				arguments: { eventType: "order.completed" },
			})
		);
		assert.equal(reportsB2cEvent.ok, true);
		assert.equal(reportsB2cEvent.event.pipeline, "reports_b2c_v3");
		assert.equal(reportsB2cEvent.event.fullType, "order.completed");

		// 7b. 7-locale docsUrl & aiMirrorUrl routing (fr, pt, ko, ja, zh)
		for (const loc of ["fr", "pt", "ko", "ja", "zh"]) {
			const localized = parseTool(
				await client.callTool({
					name: "verifik_describe_webhook_event",
					arguments: { eventType: "onboarding_document_liveness_failed", lang: loc },
				})
			);
			assert.equal(localized.ok, true);
			assert.equal(
				localized.event.docsUrl,
				`https://docs.verifik.co/verifik-${loc}/resources/webhooks/events/onboarding-document-liveness-failed`
			);
			assert.equal(
				localized.event.aiMirrorUrl,
				`https://docs.verifik.co/verifik-${loc}/resources/webhooks/events/onboarding-document-liveness-failed.md`
			);
		}

		// 8. Unknown event returns not_found with top 5 closest suggestions
		const unknown = parseTool(
			await client.callTool({
				name: "verifik_describe_webhook_event",
				arguments: { eventType: "onboarding_document_livness_faild" },
			})
		);
		assert.equal(unknown.ok, false);
		assert.equal(unknown.error.code, "not_found");
		assert.ok(Array.isArray(unknown.suggestions));
		assert.equal(unknown.suggestions.length, 5);
		assert.ok(
			unknown.suggestions.includes("onboarding_document_liveness_failed") ||
				unknown.suggestions.includes("document_liveness_failed")
		);

		assert.equal(fetchCalls, 0, "Expected zero outbound HTTP requests for offline webhook introspection tools");
		await client.close();
	});
});
