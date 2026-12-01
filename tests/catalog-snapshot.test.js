"use strict";

const { describe, it } = require("node:test");
const assert = require("node:assert/strict");
const path = require("node:path");

const snapshot = require(path.join(__dirname, "..", "data", "catalog-snapshot.json"));
const { filterFeatures } = require("../lib/filters");
const { buildToolRegistry, buildInputSchema, toMcpToolDefinition } = require("../lib/tool-schema");
const { normalizeToolName } = require("../lib/tool-naming");
const {
	buildFeatureRequestUrl,
	normalizeHttpMethod,
	splitRequestPayload,
} = require("../lib/url-builder");
const { resolveFeatureRequest } = require("../lib/proxy");

const baseConfig = {
	smartCheckOnly: false,
	countryFilter: [],
	baseCategoryFilter: [],
	codeAllowlist: [],
};

const nonLegacyFeatures = snapshot.features.filter((f) => !f.legacy && f.url);

describe("catalog snapshot tool generation", () => {
	it("generates valid tools for every non-legacy feature with a url", () => {
		const filtered = filterFeatures(nonLegacyFeatures, baseConfig, null);
		const registry = buildToolRegistry(filtered);

		const countryCounts = {};

		for (const feature of filtered) {
			const toolName = registry.featureCodeToToolName.get(feature.code);

			assert.ok(toolName, `expected tool for ${feature.code}`);

			const tool = toMcpToolDefinition(feature, toolName);

			assert.ok(tool.name, `tool name missing for ${feature.code}`);
			assert.match(tool.name, /^[a-z][a-z0-9_]{0,127}$/, `invalid tool name for ${feature.code}`);
			assert.ok(tool.description, `description missing for ${feature.code}`);
			assert.equal(typeof tool.title, "string", `title missing for ${feature.code}`);
			assert.equal(tool.annotations.openWorldHint, true, `openWorldHint for ${feature.code}`);
			assert.equal(typeof tool.annotations.readOnlyHint, "boolean");
			assert.equal(typeof tool.annotations.destructiveHint, "boolean");
			assert.equal(typeof tool.annotations.idempotentHint, "boolean");
			const httpMethod = String(feature.method || "GET").toUpperCase();
			if (httpMethod === "GET") {
				assert.equal(tool.annotations.readOnlyHint, true, feature.code);
				assert.equal(tool.annotations.destructiveHint, false, feature.code);
				assert.equal(tool.annotations.idempotentHint, true, feature.code);
			}
			if (httpMethod === "POST") {
				assert.equal(tool.annotations.readOnlyHint, false, feature.code);
				assert.equal(tool.annotations.destructiveHint, false, feature.code);
			}
			if (httpMethod === "DELETE") {
				assert.equal(tool.annotations.destructiveHint, true, feature.code);
				assert.equal(tool.annotations.readOnlyHint, false, feature.code);
				assert.equal(tool.inputSchema.properties.confirm.type, "boolean");
				assert.ok(tool.inputSchema.required.includes("confirm"));
			}
			assert.equal(tool.inputSchema.type, "object", `input schema for ${feature.code}`);

			const requestMeta = resolveFeatureRequest(feature);
			const method = normalizeHttpMethod(requestMeta.method || feature.method);
			assert.ok(["GET", "POST", "PUT", "PATCH", "DELETE"].includes(method), `method for ${feature.code}`);

			const url = buildFeatureRequestUrl("https://api.verifik.co", requestMeta.url || feature.url);
			assert.match(url, /^https:\/\/api\.verifik\.co\//, `url for ${feature.code}`);

			const { query, body } = splitRequestPayload(method, { sample: "value" });
			if (method === "GET" || method === "DELETE") {
				assert.ok(query, `GET query for ${feature.code}`);
				assert.equal(body, undefined);
			} else {
				assert.ok(body, `POST body for ${feature.code}`);
			}

			const country = feature.country || "unknown";
			countryCounts[country] = (countryCounts[country] || 0) + 1;
		}

		assert.equal(registry.toolNameToFeature.size, 183);
		assert.equal(countryCounts.Colombia, 70);
		assert.equal(countryCounts.world, 33);
	});

	it("reports per-country tool counts with and without smartCheckOnly", () => {
		const allFiltered = filterFeatures(nonLegacyFeatures, baseConfig, null);
		const allRegistry = buildToolRegistry(allFiltered);

		const smartCheckConfig = { ...baseConfig, smartCheckOnly: true };
		const scFiltered = filterFeatures(nonLegacyFeatures, smartCheckConfig, null);
		const scRegistry = buildToolRegistry(scFiltered);

		const countByCountry = (registry) => {
			const counts = {};
			for (const feature of registry.toolNameToFeature.values()) {
				const country = feature.country || "unknown";
				counts[country] = (counts[country] || 0) + 1;
			}
			return counts;
		};

		const allCounts = countByCountry(allRegistry);
		const scCounts = countByCountry(scRegistry);

		assert.equal(allRegistry.toolNameToFeature.size, 183);
		assert.equal(scRegistry.toolNameToFeature.size, 46);
		assert.equal(allCounts.Colombia, 70);
		assert.equal(scCounts.Colombia, 21);
	});

	it("excludes legacy features from filtering", () => {
		const legacy = snapshot.features.filter((f) => f.legacy);
		assert.ok(legacy.length >= 2);

		const filtered = filterFeatures(legacy, baseConfig, null);
		assert.equal(filtered.length, 0);
	});

	it("prefers clientHasAccess from catalog over client-features grant", () => {
		const features = [
			{
				code: "granted_in_catalog",
				url: "v2/a",
				clientHasAccess: true,
				requiresClientFeature: true,
			},
			{
				code: "denied_in_catalog",
				url: "v2/b",
				clientHasAccess: false,
				requiresClientFeature: true,
			},
			{
				code: "fallback_grant",
				url: "v2/c",
				requiresClientFeature: true,
			},
			{
				code: "fallback_denied",
				url: "v2/d",
				requiresClientFeature: true,
			},
		];

		const granted = new Set(["fallback_grant"]);
		const filtered = filterFeatures(features, baseConfig, granted);

		assert.deepEqual(
			filtered.map((f) => f.code).sort(),
			["fallback_grant", "granted_in_catalog"]
		);
	});

	it("has no duplicate tool names in the full catalog", () => {
		const registry = buildToolRegistry(filterFeatures(nonLegacyFeatures, baseConfig, null));
		const names = [...registry.toolNameToFeature.keys()];
		assert.equal(new Set(names).size, names.length);
	});

	it("builds input schemas for representative dependency shapes", () => {
		const samples = [
			"colombia_api_identity_lookup",
			"world_api_dea",
			"document-liveness",
			"colombia_api_simit_subpoenas_details",
			"face_recognition_liveness",
			"face_recognition_detect_face",
			"ocr_scan_gpt",
			"ocr_scan_studio",
		];

		for (const code of samples) {
			const feature = nonLegacyFeatures.find((f) => f.code === code);
			if (!feature) continue;

			const schema = buildInputSchema(feature);
			assert.equal(schema.type, "object", code);
		}
	});
});
