"use strict";

const { describe, it } = require("node:test");
const assert = require("node:assert/strict");

const { validateToolArgs } = require("../lib/validate-args");
const { buildInputSchema } = require("../lib/tool-schema");

describe("validate-args", () => {
	it("rejects missing required enum fields before proxying", () => {
		const feature = {
			code: "colombia_api_identity_lookup",
			dependencies: [
				{ field: "documentType", type: "String", required: true, enum: ["CC", "CE"] },
				{ field: "documentNumber", type: "String", required: true },
			],
		};
		const schema = buildInputSchema(feature);

		const error = validateToolArgs({ documentType: "CC" }, feature, schema);
		assert.match(error, /documentNumber is required/);
	});

	it("rejects invalid enum values locally", () => {
		const feature = {
			code: "colombia_api_identity_lookup",
			dependencies: [
				{ field: "documentType", type: "String", required: true, enum: ["CC", "CE"] },
				{ field: "documentNumber", type: "String", required: true },
			],
		};
		const schema = buildInputSchema(feature);

		const error = validateToolArgs(
			{ documentType: "INVALID", documentNumber: "12345" },
			feature,
			schema
		);
		assert.match(error, /documentType must be one of/);
	});

	it("validates criminal search anyOf rules", () => {
		const feature = { code: "world_api_dea", dependencies: [] };
		const schema = buildInputSchema(feature);

		assert.match(validateToolArgs({}, feature, schema), /fullName, or both documentType/);
		assert.equal(
			validateToolArgs({ fullName: "Jane Doe" }, feature, schema),
			null
		);
		assert.match(
			validateToolArgs({ documentType: "CC" }, feature, schema),
			/documentNumber/
		);
	});

	it("requires dateOfBirth for criminal document types that need it", () => {
		const feature = { code: "world_api_fbi", dependencies: [] };
		const schema = buildInputSchema(feature);

		const error = validateToolArgs(
			{ documentType: "CPF", documentNumber: "123" },
			feature,
			schema
		);
		assert.match(error, /dateOfBirth is required/);
	});

	it("validates matrimonio search modes", () => {
		const feature = {
			code: "colombia_api_registraduria_matrimonio",
			dependencies: [
				{ field: "serial", type: "String", required: false },
				{ field: "documentNumber", type: "String", required: false },
				{ field: "primerNombre", type: "String", required: false },
				{ field: "primerApellido", type: "String", required: false },
				{ field: "sexo", type: "String", required: false },
				{ field: "fecha", type: "String", required: false },
			],
		};
		const schema = buildInputSchema(feature);

		assert.match(validateToolArgs({}, feature, schema), /Provide serial/);
		assert.equal(validateToolArgs({ serial: "ABC123" }, feature, schema), null);
		assert.match(
			validateToolArgs({ documentNumber: "123" }, feature, schema),
			/sexo is required/
		);
	});

	it("requires collection_id for scoped face search tools", () => {
		const feature = {
			code: "face_recognition_detect",
			url: "v2/face-recognition/detect",
			dependencies: [
				{ field: "image", type: "String", required: true },
				{ field: "collection_id", type: "String", required: false },
				{ field: "min_score", type: "Number", required: true },
				{ field: "search_mode", type: "String", required: true },
			],
		};
		const schema = buildInputSchema(feature);

		assert.match(
			validateToolArgs(
				{
					image: "abc",
					min_score: 0.7,
					search_mode: "FAST",
				},
				feature,
				schema
			),
			/collection_id is required/
		);
	});

	it("validates face liveness image input and rejects http URLs", () => {
		const feature = {
			code: "face_recognition_liveness",
			url: "v2/face-recognition/liveness",
			dependencies: [
				{ field: "image", type: "String", required: true },
				{ field: "os", type: "String", required: true },
			],
		};
		const schema = buildInputSchema(feature);

		assert.match(validateToolArgs({}, feature, schema), /image is required/);
		assert.match(
			validateToolArgs({ image: "http://example.com/a.jpg", os: "DESKTOP" }, feature, schema),
			/http:\/\/ URLs are not allowed/
		);
	});

	it("validates document liveness image and validation flags", () => {
		const feature = { code: "document-liveness", url: "v2/document-liveness", dependencies: [] };
		const schema = buildInputSchema(feature);

		assert.match(validateToolArgs({}, feature, schema), /image is required/);
		assert.match(
			validateToolArgs({ image: "abc" }, feature, schema),
			/Enable at least one validation/
		);
		assert.equal(
			validateToolArgs(
				{ image: "abc", validateScreenReplay: true },
				feature,
				schema
			),
			null
		);
	});

	it("rejects invalid DD/MM/YYYY dates", () => {
		const feature = {
			code: "colombia_api_identity_lookup_extra",
			dependencies: [
				{ field: "documentType", type: "String", required: true, enum: ["CC"] },
				{ field: "documentNumber", type: "String", required: true },
				{ field: "date", type: "String", required: true },
			],
		};
		const schema = buildInputSchema(feature);

		const error = validateToolArgs(
			{ documentType: "CC", documentNumber: "12345", date: "2020-01-01" },
			feature,
			schema
		);
		assert.match(error, /date has an invalid format.*DD\/MM\/YYYY/);
	});
});
