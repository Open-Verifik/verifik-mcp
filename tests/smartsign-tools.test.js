"use strict";

const { describe, it, beforeEach, afterEach } = require("node:test");
const assert = require("node:assert/strict");

const {
	SMARTSIGN_TOOL_DEFINITIONS,
	SMARTSIGN_TOOL_NAMES,
	getVisibleSmartSignTools,
	handleSmartSignToolCall,
} = require("../lib/smartsign-tools");

const jsonResponse = (body, status = 200) => ({
	ok: status >= 200 && status < 300,
	status,
	statusText: status === 200 ? "OK" : "Error",
	headers: { get: () => "application/json" },
	json: async () => body,
	text: async () => JSON.stringify(body),
});

describe("smartsign-tools", { concurrency: false }, () => {
	let originalFetch;

	beforeEach(() => {
		originalFetch = global.fetch;
	});

	afterEach(() => {
		global.fetch = originalFetch;
	});

	it("defines 30 annotated sign_* tools", () => {
		assert.equal(SMARTSIGN_TOOL_DEFINITIONS.length, 30);
		assert.equal(SMARTSIGN_TOOL_NAMES.size, 30);
		for (const tool of SMARTSIGN_TOOL_DEFINITIONS) {
			assert.match(tool.name, /^sign_/);
			assert.ok(tool.description.length >= 100, `${tool.name} description too short (${tool.description.length})`);
			assert.equal(typeof tool.annotations.readOnlyHint, "boolean");
			assert.equal(typeof tool.annotations.destructiveHint, "boolean");
			assert.equal(typeof tool.annotations.idempotentHint, "boolean");
			assert.equal(typeof tool.annotations.openWorldHint, "boolean");
		}
		assert.equal(getVisibleSmartSignTools({ codeAllowlist: ["sign_list_envelopes"] }).length, 1);
	});

	it("blocks writes in read-only mode", async () => {
		const res = await handleSmartSignToolCall(
			"sign_send_envelope",
			{ envelopeId: "env_1", permittedUseConfirmed: true },
			{ apiBase: "https://api.verifik.co", token: "tok", readOnly: true }
		);
		const body = JSON.parse(res.content[0].text);
		assert.equal(res.isError, true);
		assert.equal(body.error.code, "ReadOnlyMode");
	});

	it("requires confirm: true on sign_void_envelope and sign_delete_template", async () => {
		const resVoid = await handleSmartSignToolCall(
			"sign_void_envelope",
			{ envelopeId: "env_1", reason: "Expired" },
			{ apiBase: "https://api.verifik.co", token: "tok" }
		);
		const bodyVoid = JSON.parse(resVoid.content[0].text);
		assert.equal(resVoid.isError, true);
		assert.equal(bodyVoid.error.code, "ValidationError");

		const resDel = await handleSmartSignToolCall(
			"sign_delete_template",
			{ templateId: "tpl_1" },
			{ apiBase: "https://api.verifik.co", token: "tok" }
		);
		const bodyDel = JSON.parse(resDel.content[0].text);
		assert.equal(resDel.isError, true);
		assert.equal(bodyDel.error.code, "ValidationError");
	});

	it("routes templates, bulk-send dryRun, ID verification, signer links, download URL, and public HumanID preview accurately", async () => {
		const calls = [];
		global.fetch = async (url, init) => {
			calls.push({ url: String(url), method: init.method, body: init.body, headers: init.headers });
			if (String(url).endsWith("/envelopes/env_1")) {
				return jsonResponse({ data: { title: "NDA", status: "completed" } });
			}
			return jsonResponse({ data: { ok: true, source: "official source" } });
		};

		const cfg = { apiBase: "https://api.verifik.co", token: "tok" };
		await handleSmartSignToolCall(
			"sign_bulk_send_template",
			{ templateId: "tpl_1", csv: "name,email\nAna,ana@example.com", dryRun: true },
			cfg
		);
		await handleSmartSignToolCall(
			"sign_get_signer_id_verification",
			{ envelopeId: "env_1", signerId: "sig_2" },
			cfg
		);
		await handleSmartSignToolCall(
			"sign_create_signer_link",
			{ envelopeId: "env_1", signerId: "sig_2", linkType: "embed", origin: "https://app.example.com" },
			cfg
		);
		const dlRes = await handleSmartSignToolCall(
			"sign_get_download_url",
			{ envelopeId: "env_1", type: "certificate" },
			cfg
		);
		const dlBody = JSON.parse(dlRes.content[0].text);
		await handleSmartSignToolCall(
			"sign_preview_human_id",
			{ humanId: "humanid_1234567890" },
			{ apiBase: "https://api.verifik.co" }
		);

		assert.equal(calls[0].url, "https://api.verifik.co/v3/smart-sign/templates/tpl_1/bulk-send");
		assert.deepEqual(JSON.parse(calls[0].body), {
			csv: "name,email\nAna,ana@example.com",
			dryRun: true,
		});
		assert.equal(calls[1].url, "https://api.verifik.co/v3/smart-sign/envelopes/env_1/signers/sig_2/id-verification");
		assert.equal(calls[1].method, "GET");
		assert.equal(calls[2].url, "https://api.verifik.co/v3/smart-sign/envelopes/env_1/signers/sig_2/embed-link");
		assert.deepEqual(JSON.parse(calls[2].body), { origin: "https://app.example.com" });
		assert.equal(dlBody.data.fileType, "evidence");
		assert.equal(dlBody.data.downloadUrl, "https://api.verifik.co/v3/smart-sign/envelopes/env_1/download?type=evidence");
		assert.equal(calls[4].url, "https://api.verifik.co/v3/smart-sign/public/verify/human-id/preview");
		assert.equal(calls[4].headers.Authorization, undefined);
	});

	it("routes pricing, registry catalog, and ID review to exact /v3/smart-sign endpoints", async () => {
		const calls = [];
		global.fetch = async (url, init) => {
			calls.push({ url: String(url), method: init.method, body: init.body });
			return jsonResponse({ data: { ok: true, source: "official source" } });
		};

		const cfg = { apiBase: "https://api.verifik.co", token: "tok" };
		await handleSmartSignToolCall("sign_get_account_and_pricing", {}, cfg);
		await handleSmartSignToolCall("sign_list_registry_catalog", { country: "CO", region: "latam" }, cfg);
		await handleSmartSignToolCall(
			"sign_review_id_verification",
			{ envelopeId: "env 1", signerId: "sig_2", decision: "approve", note: "Looks clear" },
			cfg
		);

		assert.equal(calls[0].url, "https://api.verifik.co/v3/smart-sign/pricing");
		assert.equal(calls[0].method, "GET");
		assert.equal(calls[1].url, "https://api.verifik.co/v3/smart-sign/registry/catalog?country=CO&region=latam");
		assert.equal(
			calls[2].url,
			"https://api.verifik.co/v3/smart-sign/envelopes/env%201/signers/sig_2/id-verification/review"
		);
		assert.equal(calls[2].method, "POST");
		assert.deepEqual(JSON.parse(calls[2].body), { decision: "approve", note: "Looks clear" });
	});
});
