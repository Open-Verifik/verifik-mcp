"use strict";

const { describe, it, beforeEach, afterEach } = require("node:test");
const assert = require("node:assert/strict");

const { Client } = require("@modelcontextprotocol/sdk/client/index.js");
const { InMemoryTransport } = require("@modelcontextprotocol/sdk/inMemory.js");

const { createApp } = require("../server");
const { classifyUpstreamError } = require("../lib/error-response");
const { scrubConfidentialText, scrubConfidentialValue } = require("../lib/confidentiality");

const jsonResponse = (body, status = 200) => ({
	ok: status >= 200 && status < 300,
	status,
	statusText: status === 200 ? "OK" : "Error",
	headers: { get: () => "application/json" },
	json: async () => body,
	text: async () => JSON.stringify(body),
});

const connectClient = async (server) => {
	const client = new Client({ name: "verifik-curated-test", version: "0.0.0" });
	const [clientTransport, serverTransport] = InMemoryTransport.createLinkedPair();
	await Promise.all([server.connect(serverTransport), client.connect(clientTransport)]);
	return client;
};

const parseTool = (res) => JSON.parse(res.content[0].text);

describe("curated Verifik tools & confidentiality scrubbing", { concurrency: false }, () => {
	let originalFetch;
	let previousToken;

	beforeEach(() => {
		originalFetch = global.fetch;
		previousToken = process.env.VERIFIK_API_TOKEN;
		process.env.VERIFIK_API_TOKEN = "live-test-token-999";
	});

	afterEach(() => {
		global.fetch = originalFetch;
		if (previousToken === undefined) delete process.env.VERIFIK_API_TOKEN;
		else process.env.VERIFIK_API_TOKEN = previousToken;
	});

	it("scrubs internal upstream source names from 4xx errors and nested payloads", () => {
		const err = classifyUpstreamError(400, {
			code: "BadRequest",
			message: "RNEC and Registraduría timeout via Olimpia / Nexcar (SIMIT / RUNT / Google News RSS)",
		});
		assert.equal(err.code, "BadRequest");
		assert.doesNotMatch(err.message, /RNEC|Registradur[ií]a|Olimpia|Nexcar|SIMIT|RUNT|Google News RSS/i);
		assert.match(err.message, /the official source/);

		const scrubbed = scrubConfidentialValue({
			code: "ocr_scan_gpt",
			resolvedService: "colombia_api_identity_lookup",
			provider: "gemini",
			upstreamProvider: "legacy",
			note: "Fetched from RUES and Procuraduría via Fasecolda",
			nested: [{ detail: "Checked in Contraloría and Sisben" }],
		});
		assert.equal(scrubbed.code, "ocr_scan_gpt");
		assert.equal(scrubbed.resolvedService, "colombia_api_identity_lookup");
		assert.equal("provider" in scrubbed, false);
		assert.equal("upstreamProvider" in scrubbed, false);
		assert.doesNotMatch(JSON.stringify(scrubbed), /RUES|Procuradur[ií]a|Fasecolda|Contralor[ií]a|Sisben/i);
		assert.equal(scrubConfidentialText("SIBGA check"), "the official source check");
	});

	it("executes all curated verifik_* tools and strips internal vendor fields", async () => {
		const requests = [];
		global.fetch = async (url, init) => {
			const target = String(url);
			requests.push({ url: target, method: init?.method || "GET", body: init?.body });

			if (target.includes("/v2/client-features")) return jsonResponse({ data: [], page: 1, pages: 1 });
			if (target.includes("/v2/app-features")) {
				return jsonResponse({
					data: [
						{
							code: "colombia_api_identity_lookup_premium",
							name: "Colombia Identity Lookup Premium",
							description: "Premium citizen lookup",
							url: "v2/co/cedula/premium",
							method: "GET",
							smartCheckEnabled: true,
							country: "Colombia",
							baseCategory: "identity",
							price: 0.3,
							dependencies: [
								{ field: "documentType", type: "String", required: true },
								{ field: "documentNumber", type: "String", required: true },
							],
						},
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
							dependencies: [
								{ field: "documentType", type: "String", required: true },
								{ field: "documentNumber", type: "String", required: true },
							],
						},
						{
							code: "colombia_api_company_lookup",
							name: "Colombia Company Lookup",
							description: "Verify business via RUES",
							url: "v2/co/company",
							method: "GET",
							smartCheckEnabled: true,
							country: "Colombia",
							baseCategory: "company",
							price: 0.2,
							dependencies: [{ field: "documentNumber", type: "String", required: true }],
						},
					],
					page: 1,
					pages: 1,
					total: 3,
				});
			}
			if (target.includes("/v2/clients?populates[]=clientSettings")) {
				return jsonResponse({
					data: {
						credits: 100,
						extraCredits: 0,
						clientSettings: { sandboxMode: true },
					},
				});
			}
			if (target.includes("/v2/co/cedula")) {
				return jsonResponse({ data: { fullName: "JUAN PEREZ", documentNumber: "123456" }, creditsCharged: 0.15 });
			}
			if (target.includes("/v2/co/company")) {
				return jsonResponse({ data: { legalName: "ACME SAS", nit: "900123456" }, creditsCharged: 0.2 });
			}
			if (target.includes("/v2/document-liveness")) {
				return jsonResponse({
					data: { isLive: true, aggregatedScore: 0.94, provider: "gemini" },
					creditsCharged: 0.25,
				});
			}
			if (target.includes("/v2/co/media/adverse")) {
				return jsonResponse({
					data: { riskLevel: "NONE", riskScore: 0, source: "Google News RSS", articles: [] },
					creditsCharged: 0.1,
				});
			}
			if (target.includes("/v2/score/verification/brief")) {
				return jsonResponse({ message: "Not Found" }, 404);
			}
			if (target.includes("/v2/score/verification/qa")) {
				return jsonResponse({ data: { answer: "Cleared by the official source.", interactionId: "int_2" } });
			}
			if (target.includes("/v2/score/verification")) {
				return jsonResponse({ data: { score: 95, decision: "APPROVE" } });
			}
			if (target.includes("/v2/smart-reports")) {
				return jsonResponse({
					data: [{ _id: "rep_1", status: "completed", totalRows: 10 }],
					total: 1,
					limit: 5,
					page: 1,
					pages: 1,
				});
			}
			throw new Error(`unexpected URL ${target}`);
		};

		const { server } = await createApp({ log: () => {} });
		const client = await connectClient(server);

		// 1. verifik_account_status
		const acct = parseTool(await client.callTool({ name: "verifik_account_status", arguments: {} }));
		assert.equal(acct.ok, true);
		assert.equal(acct.mode, "sandbox");
		assert.equal(acct.credits, 100);

		// 2. verifik_list_services (scrubs RNEC/RUES from descriptions)
		const services = parseTool(await client.callTool({ name: "verifik_list_services", arguments: { country: "CO" } }));
		assert.equal(services.totalMatched, 3);
		assert.doesNotMatch(JSON.stringify(services), /RNEC|RUES/);

		// 3. verifik_verify_citizen
		const citizen = parseTool(
			await client.callTool({
				name: "verifik_verify_citizen",
				arguments: { country: "CO", documentType: "CC", documentNumber: "123456" },
			})
		);
		assert.equal(citizen.ok, true);
		assert.equal(citizen.resolvedService, "colombia_api_identity_lookup");
		assert.equal(citizen.data.fullName, "JUAN PEREZ");

		// 4. verifik_verify_company
		const company = parseTool(
			await client.callTool({
				name: "verifik_verify_company",
				arguments: { country: "CO", documentNumber: "900123456" },
			})
		);
		assert.equal(company.ok, true);
		assert.equal(company.data.legalName, "ACME SAS");

		// 5. verifik_document_liveness (strips internal provider field)
		const liveness = parseTool(
			await client.callTool({
				name: "verifik_document_liveness",
				arguments: { image: "data:image/jpeg;base64,/9j/4AAQSkZJRgABAQAAAQABAAD/", calibration: "HARD" },
			})
		);
		assert.equal(liveness.ok, true);
		assert.equal(liveness.data.isLive, true);
		assert.equal("provider" in liveness.data, false);

		// 6. verifik_adverse_media (scrubs Google News RSS)
		const media = parseTool(
			await client.callTool({
				name: "verifik_adverse_media",
				arguments: { fullName: "Juan Perez", country: "CO", aiTriage: true },
			})
		);
		assert.equal(media.ok, true);
		assert.doesNotMatch(JSON.stringify(media), /Google News RSS/i);

		// 7. verifik_compliance_brief (falls back to /v2/score/verification on 404, plus QA)
		const brief = parseTool(
			await client.callTool({
				name: "verifik_compliance_brief",
				arguments: { checks: [{ featureCode: "colombia_api_identity_lookup", httpStatus: 200, data: {} }] },
			})
		);
		assert.equal(brief.ok, true);
		assert.equal(brief.briefAvailable, false);
		assert.equal(brief.data.score, 95);

		const qa = parseTool(
			await client.callTool({
				name: "verifik_compliance_brief",
				arguments: { interactionId: "int_1", question: "Why was it approved?" },
			})
		);
		assert.equal(qa.ok, true);
		assert.equal(qa.data.interactionId, "int_2");

		// 8. verifik_smart_report_summary (uses limit, maps perPage alias, preserves pagination)
		const reports = parseTool(
			await client.callTool({ name: "verifik_smart_report_summary", arguments: { page: 1, limit: 5 } })
		);
		assert.equal(reports.ok, true);
		assert.equal(reports.data[0]._id, "rep_1");
		assert.equal(reports.total, 1);
		assert.equal(reports.limit, 5);
		assert.equal(reports.page, 1);
		assert.equal(reports.pages, 1);
		const smartReportReq = requests.find((r) => r.url.includes("/v2/smart-reports"));
		assert.ok(smartReportReq);
		assert.match(smartReportReq.url, /limit=5/);
		assert.equal(smartReportReq.url.includes("perPage="), false);

		const reportsViaAlias = parseTool(
			await client.callTool({ name: "verifik_smart_report_summary", arguments: { page: 2, perPage: 7 } })
		);
		assert.equal(reportsViaAlias.ok, true);
		const aliasReq = requests.filter((r) => r.url.includes("/v2/smart-reports")).at(-1);
		assert.match(aliasReq.url, /page=2/);
		assert.match(aliasReq.url, /limit=7/);
		assert.equal(aliasReq.url.includes("perPage="), false);

		await client.close();
	});
});
