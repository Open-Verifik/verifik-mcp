"use strict";

const { describe, it } = require("node:test");
const assert = require("node:assert/strict");

const { limitToolResult, DEFAULT_MAX_RESULT_CHARS } = require("../lib/result-limit");

describe("result limit", () => {
	it("defaults below Claude Code's inline result ceiling", () => {
		assert.equal(DEFAULT_MAX_RESULT_CHARS, 45_000);
	});

	it("replaces a large base64 image and keeps the surrounding fields", () => {
		const image = `data:image/jpeg;base64,${"A".repeat(8_000)}`;
		const result = limitToolResult(
			{
				content: [
					{
						type: "text",
						text: JSON.stringify(
							{
								httpStatus: 200,
								body: { data: { fullName: "TEST PERSONA", photo: image } },
							},
							null,
							2
						),
					},
				],
				structuredContent: {
					httpStatus: 200,
					body: { data: { fullName: "TEST PERSONA", photo: image } },
				},
			},
			"secret-token-value"
		);

		const text = result.content[0].text;
		assert.match(text, /TEST PERSONA/);
		assert.match(text, /base64 image omitted/);
		assert.equal(text.includes("AAAA"), false);
		assert.equal(result.structuredContent.body.data.fullName, "TEST PERSONA");
		assert.match(result.structuredContent.body.data.photo, /omitted/);
		assert.ok(text.length < 45_000);
	});
});
