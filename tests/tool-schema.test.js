"use strict";

const { describe, it } = require("node:test");
const assert = require("node:assert/strict");

const {
	buildInputSchema,
	hasUnsupportedDependencies,
	buildToolRegistry,
} = require("../lib/tool-schema");
const { normalizeToolName } = require("../lib/tool-naming");
const { cleanDescriptionText } = require("../lib/description");

describe("tool-schema", () => {
	it("normalizes tool names consistently", () => {
		assert.equal(normalizeToolName("document-liveness"), "document_liveness");
		assert.equal(normalizeToolName("co_bogota_taxi_plate"), "colombia_bogota_taxi_plate");
		assert.equal(normalizeToolName("costarica_api_identity_lookup"), "costa_rica_api_identity_lookup");
	});

	it("builds JSON schema with minLength/maxLength instead of minimum/maximum", () => {
		const schema = buildInputSchema({
			code: "colombia_api_runt_owners",
			dependencies: [
				{
					field: "plate",
					type: "String",
					required: true,
					min: 5,
					max: 9,
				},
			],
		});

		assert.equal(schema.properties.plate.minLength, 5);
		assert.equal(schema.properties.plate.maxLength, 9);
		assert.equal(schema.properties.plate.minimum, undefined);
		assert.equal(schema.properties.plate.maximum, undefined);
	});

	it("hides force from tool schemas", () => {
		const schema = buildInputSchema({
			code: "bolivia_api_vehicle_soat",
			dependencies: [
				{ field: "plate", type: "String", required: true },
				{ field: "force", type: "String", required: false, enum: ["true", "false"] },
			],
		});

		assert.ok(schema.properties.plate);
		assert.equal(schema.properties.force, undefined);
	});

	it("adds field descriptions and date format hints", () => {
		const schema = buildInputSchema({
			code: "colombia_api_identity_lookup_extra",
			dependencies: [
				{ field: "documentType", type: "String", required: true, enum: ["CC"] },
				{ field: "documentNumber", type: "String", required: true },
				{ field: "date", type: "String", required: true },
			],
		});

		assert.match(schema.properties.date.description, /DD\/MM\/YYYY/);
		assert.match(schema.properties.documentType.description, /CC/);
	});

	it("flattens criminal search schemas and keeps the one-of rule in the description", () => {
		const schema = buildInputSchema({
			code: "world_api_dea",
			dependencies: [
				{ field: "fullName", type: "String", required: false },
				{ field: "documentType", type: "String", required: false },
				{ field: "documentNumber", type: "String", required: false },
			],
		});

		assert.equal(schema.anyOf, undefined);
		assert.equal(schema.oneOf, undefined);
		assert.equal(schema.required, undefined);
		assert.match(schema.description, /fullName/);
		assert.match(schema.description, /documentType/);
		assert.ok(schema.properties.fullName);
		assert.ok(schema.properties.documentNumber);
	});

	it("flattens matrimonio search without a top-level anyOf", () => {
		const schema = buildInputSchema({
			code: "colombia_api_registraduria_matrimonio",
			dependencies: [
				{ field: "serial", type: "String", required: false },
				{ field: "documentNumber", type: "String", required: false },
				{ field: "sexo", type: "String", required: false },
			],
		});

		assert.equal(schema.anyOf, undefined);
		assert.equal(schema.oneOf, undefined);
		assert.match(schema.description, /serial/);
		assert.match(schema.description, /documentNumber/);
	});

	it("builds document liveness schema with image input", () => {
		const schema = buildInputSchema({
			code: "document-liveness",
			url: "/document-liveness",
			dependencies: [],
		});

		assert.deepEqual(schema.required, ["image"]);
		assert.match(schema.properties.image.description, /base64/i);
		assert.equal(schema.properties.validateScreenReplay.type, "boolean");
	});

	it("does not treat document-liveness as unsupported", () => {
		assert.equal(
			hasUnsupportedDependencies({ code: "document-liveness", dependencies: [] }),
			false
		);
	});

	it("requires collection_id for scoped face search tools", () => {
		const schema = buildInputSchema({
			code: "face_recognition_search_live_face",
			dependencies: [
				{ field: "image", type: "String", required: true },
				{ field: "os", type: "String", required: true },
				{ field: "collection_id", type: "String", required: false },
				{ field: "search_mode", type: "String", required: true },
				{ field: "min_score", type: "Number", required: true },
				{ field: "liveness_min_score", type: "Number", required: true },
			],
		});

		assert.ok(schema.required.includes("collection_id"));
		assert.ok(schema.required.includes("image"));
		assert.deepEqual(schema.properties.os.enum, ["ANDROID", "IOS", "DESKTOP"]);
		assert.deepEqual(schema.properties.search_mode.enum, ["FAST", "ACCURATE"]);
		assert.match(schema.properties.collection_id.description, /Required/i);
	});

	it("requires image on OCR scan tools", () => {
		const schema = buildInputSchema({
			code: "ocr_scan_gpt",
			dependencies: [
				{ field: "documentType", type: "String", required: true },
				{ field: "image", type: "String", required: false },
			],
		});

		assert.ok(schema.required.includes("image"));
		assert.ok(schema.required.includes("documentType"));
		assert.match(schema.properties.documentType.description, /CC/);
	});

	it("includes image-input face recognition tools in the registry", () => {
		const registry = buildToolRegistry([
			{
				code: "face_recognition_liveness",
				url: "v2/face-recognition/liveness",
				dependencies: [
					{ field: "image", type: "String", required: true },
					{ field: "os", type: "String", required: true },
				],
			},
		]);

		assert.ok(registry.toolNameToFeature.has("face_recognition_liveness"));
		const schema = buildInputSchema(registry.toolNameToFeature.get("face_recognition_liveness"));
		assert.ok(schema.properties.image);
		assert.match(schema.properties.image.description, /base64/i);
	});

	it("skips unrelated binary dependencies when building registry", () => {
		const registry = buildToolRegistry([
			{
				code: "scalar_feature",
				url: "v2/co/cedula",
				dependencies: [{ field: "documentNumber", type: "String", required: true }],
			},
			{
				code: "binary_feature",
				url: "v2/face/search",
				dependencies: [{ field: "selfieImage", type: "File", required: true }],
			},
			{
				code: "document-liveness",
				url: "/document-liveness",
				dependencies: [],
			},
		]);

		assert.equal(registry.toolNameToFeature.size, 2);
		assert.ok(registry.toolNameToFeature.has("scalar_feature"));
		assert.ok(registry.toolNameToFeature.has("document_liveness"));
	});

	it("maps renamed tool codes in the registry", () => {
		const registry = buildToolRegistry([
			{
				code: "co_bogota_taxi_plate",
				url: "v2/co/bogota/taxi-drivers/plate",
				dependencies: [{ field: "plate", type: "String", required: true, min: 6, max: 6 }],
			},
		]);

		assert.equal(registry.featureCodeToToolName.get("co_bogota_taxi_plate"), "colombia_bogota_taxi_plate");
	});
});

describe("description cleanup", () => {
	it("removes internal route aliases and duplicate country text", () => {
		const cleaned = cleanDescriptionText(
			"Colombia — National ID status (Colombia) - Check CC vigencia. Alias: GET /v2/co/cedula/vigencia. No name sources."
		);

		assert.doesNotMatch(cleaned, /Alias:/i);
		assert.doesNotMatch(cleaned, /GET \/v2/i);
		assert.doesNotMatch(cleaned, /No name sources/i);
	});
});
