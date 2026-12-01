"use strict";

const { describe, it } = require("node:test");
const assert = require("node:assert/strict");

const { buildToolDescription } = require("../lib/description");

describe("description", () => {
	it("includes credit price in tool descriptions", () => {
		const description = buildToolDescription({
			code: "colombia_api_identity_lookup",
			name: "Colombia - Colombian Citizen",
			description: "Verify a Colombian national ID (CC, CE, PPT, NIT, or PEP).",
			price: 0.3,
		});

		assert.match(description, /0\.30 credits per successful call/i);
		assert.doesNotMatch(description, /Charges Verifik credits via the REST API/i);
		assert.ok(description.length >= 100);
	});
});

describe("catalog description length", () => {
	it("keeps every bundled tool description at 100 characters or more", () => {
		const { buildToolRegistry, toMcpToolDefinition } = require("../lib/tool-schema");
		const snapshot = require("../data/catalog-snapshot.json");
		const registry = buildToolRegistry(snapshot.features);
		const descriptions = require("../data/descriptions.json");

		assert.ok(registry.toolNameToFeature.size >= 180);

		for (const [toolName, feature] of registry.toolNameToFeature) {
			assert.equal(typeof descriptions[feature.code], "string", feature.code);
			const tool = toMcpToolDefinition(feature, toolName);
			assert.ok(tool.description.length >= 100, `${feature.code} is ${tool.description.length} characters`);
			assert.ok(tool.description.length <= 450, `${feature.code} is ${tool.description.length} characters`);
			assert.doesNotMatch(tool.description, /\b(captcha|scrap(?:e|ing)?)\b/i);
			assert.equal(tool.inputSchema.anyOf, undefined, feature.code);
			assert.equal(tool.inputSchema.oneOf, undefined, feature.code);
		}
	});
});
