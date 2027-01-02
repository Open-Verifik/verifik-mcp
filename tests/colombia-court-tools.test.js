"use strict";

const { describe, it } = require("node:test");
const assert = require("node:assert/strict");

const snapshot = require("../data/catalog-snapshot.json");
const { buildInputSchema, toMcpToolDefinition, buildToolRegistry } = require("../lib/tool-schema");
const { validateToolArgs } = require("../lib/validate-args");
const { resolveFeatureRequest, invokeFeature } = require("../lib/proxy");
const { filterFeatures } = require("../lib/filters");
const { isLiteFeature } = require("../lib/lite-mode");
const {
	COURT_MONITORING_TOOL_DEFINITIONS,
	validateMonitoringItem,
} = require("../lib/court-monitoring-tools");
const { containsRestrictedSource } = require("../lib/confidentiality");

const NEW_CODES = [
	"colombia_api_judicial_radicado",
	"colombia_api_samai_corporaciones",
	"colombia_api_samai_procesos",
	"colombia_api_judicial_publicaciones",
	"colombia_api_judicial_audiencias",
	"colombia_api_judicial_audiencias_agenda",
	"colombia_api_fiscalia_caso",
	"colombia_api_tyba_procesos",
];

const featureByCode = (code) => snapshot.features.find((feature) => feature.code === code);

describe("Colombia court catalog tools", () => {
	it("registers the new lookup features and keeps force hidden", () => {
		const filtered = filterFeatures(snapshot.features, {
			smartCheckOnly: false,
			countryFilter: [],
			baseCategoryFilter: [],
			codeAllowlist: [],
		});
		const registry = buildToolRegistry(filtered);

		for (const code of NEW_CODES) {
			assert.ok(registry.featureCodeToToolName.has(code), code);
			const feature = featureByCode(code);
			const schema = buildInputSchema(feature);
			assert.equal(schema.properties.force, undefined, code);
			const tool = toMcpToolDefinition(feature, code);
			assert.equal(containsRestrictedSource(tool.description), false, code);
			assert.doesNotMatch(tool.description, /\b(captcha|scrap(?:e|ing)?|CPNU|Anti-Captcha)\b/i);
			assert.equal(tool.inputSchema.anyOf, undefined);
			assert.equal(tool.inputSchema.oneOf, undefined);
		}

		assert.equal(
			filtered.some((feature) => feature.code === "court_monitoring_case_month"),
			false
		);
	});

	it("sends process details as a path parameter for idProceso or radicado", async () => {
		const feature = featureByCode("colombia_api_judicial_process_details");
		const request = resolveFeatureRequest(feature);
		assert.equal(request.url, "v2/co/rama/proceso/:processNumber");

		const schema = buildInputSchema(feature);
		assert.equal(validateToolArgs({ processNumber: "50446473" }, feature, schema), null);
		assert.equal(validateToolArgs({ processNumber: "11001310500320170077300" }, feature, schema), null);
		assert.match(validateToolArgs({ processNumber: "12ab" }, feature, schema), /invalid format/);

		const originalFetch = global.fetch;
		let requestedUrl = "";
		global.fetch = async (url) => {
			requestedUrl = String(url);
			return {
				ok: true,
				status: 200,
				statusText: "OK",
				headers: { get: () => "application/json" },
				json: async () => ({ data: { ok: true } }),
				text: async () => "{}",
			};
		};

		try {
			await invokeFeature(
				feature,
				{ processNumber: "11001310500320170077300" },
				{ apiBase: "https://api.verifik.co", token: "t", requestTimeoutMs: 5000 }
			);
		} finally {
			global.fetch = originalFetch;
		}

		assert.match(requestedUrl, /\/v2\/co\/rama\/proceso\/11001310500320170077300/);
		assert.doesNotMatch(requestedUrl, /processNumber=/);
	});

	it("models judicial process search as mutually exclusive groups", () => {
		const feature = featureByCode("colombia_api_judicial_processes");
		const schema = buildInputSchema(feature);

		assert.equal(schema.required, undefined);
		assert.match(schema.description, /documentType/);
		assert.match(schema.description, /personType/);
		assert.equal(schema.anyOf, undefined);

		assert.equal(
			validateToolArgs({ documentType: "CC", documentNumber: "123456789" }, feature, schema),
			null
		);
		assert.equal(validateToolArgs({ name: "maria fernanda lopez", personType: "nat" }, feature, schema), null);
		assert.match(validateToolArgs({}, feature, schema), /documentType and documentNumber, or name and personType/);
		assert.match(
			validateToolArgs(
				{ documentType: "CC", documentNumber: "123", name: "maria", personType: "nat" },
				feature,
				schema
			),
			/Do not mix/
		);
		assert.match(validateToolArgs({ name: "maria fernanda" }, feature, schema), /personType/);
	});

	it("requires a radicado when TYBA detail is requested", () => {
		const feature = featureByCode("colombia_api_tyba_procesos");
		const schema = buildInputSchema(feature);
		assert.equal(
			validateToolArgs({ documentType: "CC", documentNumber: "123456789" }, feature, schema),
			null
		);
		assert.match(
			validateToolArgs(
				{ documentType: "CC", documentNumber: "123456789", includeDetail: "true" },
				feature,
				schema
			),
			/radicado is required/
		);
	});

	it("lets lite run the new GET lookups from the catalog registry", () => {
		const filtered = filterFeatures(snapshot.features, {
			smartCheckOnly: false,
			countryFilter: [],
			baseCategoryFilter: [],
			codeAllowlist: [],
		});
		const registry = buildToolRegistry(filtered);
		const state = { registry };

		for (const code of NEW_CODES) {
			assert.equal(isLiteFeature(featureByCode(code), state), true, code);
		}
	});
});

describe("court monitoring tools", () => {
	it("exposes portfolio, case, change, and sweep tools on the full server only", () => {
		assert.equal(COURT_MONITORING_TOOL_DEFINITIONS.length, 6);
		const names = COURT_MONITORING_TOOL_DEFINITIONS.map((tool) => tool.name);
		assert.ok(names.includes("verifik_court_monitoring_list_portfolios"));
		assert.ok(names.includes("verifik_court_monitoring_add_items"));
		assert.ok(names.includes("verifik_court_monitoring_list_changes"));
		assert.ok(names.includes("verifik_court_monitoring_sweep"));
	});

	it("rejects mixed radicado and subject groups on a monitored case", () => {
		assert.equal(validateMonitoringItem({ type: "radicado", radicado: "11001310500320170077300" }, 0), null);
		assert.equal(
			validateMonitoringItem({ type: "subject", documentType: "CC", documentNumber: "123456789" }, 0),
			null
		);
		assert.match(
			validateMonitoringItem(
				{ type: "radicado", radicado: "11001310500320170077300", documentNumber: "123" },
				0
			),
			/Do not mix/
		);
	});
});
