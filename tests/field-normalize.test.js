"use strict";

const { describe, it } = require("node:test");
const assert = require("node:assert/strict");

const {
	stripFormatting,
	valueForLengthCheck,
	normalizeRequestParams,
} = require("../lib/field-normalize");
const { validateToolArgs } = require("../lib/validate-args");
const { buildInputSchema } = require("../lib/tool-schema");

describe("field-normalize", () => {
	it("strips punctuation for length checks on document numbers", () => {
		assert.equal(stripFormatting("123.456.789-09"), "12345678909");
		assert.equal(stripFormatting("12.345.678-9"), "123456789");
		assert.equal(valueForLengthCheck("documentNumber", "123.456.789-09").length, 11);
	});

	it("accepts formatted Brazilian CPF during local validation", () => {
		const feature = {
			code: "brasil_api_identity_lookup",
			dependencies: [
				{ field: "documentType", type: "String", required: true, enum: ["CPF"] },
				{ field: "documentNumber", type: "String", required: true, min: 11, max: 11 },
				{ field: "dateOfBirth", type: "String", required: true },
			],
		};
		const schema = buildInputSchema(feature);

		assert.equal(
			validateToolArgs(
				{
					documentType: "CPF",
					documentNumber: "123.456.789-09",
					dateOfBirth: "03/03/1990",
				},
				feature,
				schema
			),
			null
		);
	});

	it("normalizes plate whitespace before requests", () => {
		assert.deepEqual(normalizeRequestParams({ plate: " ABC123 " }), { plate: "ABC123" });
	});
});
