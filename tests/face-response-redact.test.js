"use strict";

const { describe, it } = require("node:test");
const assert = require("node:assert/strict");

const { redactCollectionScopedResponse } = require("../lib/face-response-redact");
const { formatProxyResult } = require("../lib/proxy");

describe("face-response-redact", () => {
	it("strips matched-person arrays when collection_id is missing", () => {
		const input = {
			liveness: { score: 0.9, passed: true, status: "passed" },
			persons: [{ id: "p1", name: "Jane Doe", thumbnail: "abc", date_of_birth: "1990-01-01" }],
			search: [{ id: "p2", name: "John Doe", notes: "secret" }],
		};

		const redacted = redactCollectionScopedResponse(
			"face_recognition_search_active_user",
			input,
			{}
		);

		assert.deepEqual(redacted.persons, []);
		assert.deepEqual(redacted.search, []);
		assert.equal(redacted.liveness.passed, true);
	});

	it("keeps matched-person details when collection_id is provided", () => {
		const input = {
			persons: [{ id: "p1", name: "Jane Doe" }],
		};

		const redacted = redactCollectionScopedResponse(
			"face_recognition_search_active_user",
			input,
			{ collection_id: "my-collection" }
		);

		assert.equal(redacted.persons[0].name, "Jane Doe");
	});

	it("redacts detect faces for detect_face even without collection_id field", () => {
		const input = {
			face_count: 1,
			faces: [{ score: 0.91, bbox: [1, 2, 3, 4], name: "Other Client", thumbnail: "x" }],
		};

		const redacted = redactCollectionScopedResponse("face_recognition_detect_face", input, {});

		assert.equal(redacted.face_count, 1);
		assert.equal(redacted.faces[0].score, 0.91);
		assert.equal(redacted.faces[0].name, undefined);
		assert.equal(redacted.faces[0].thumbnail, undefined);
	});

	it("formats local image download errors without Verifik httpStatus", () => {
		const formatted = formatProxyResult({
			ok: false,
			clientError: true,
			error: {
				code: "InvalidParameter",
				message: "image: http:// URLs are not allowed; use https://.",
			},
		});

		assert.equal(formatted.structuredContent.ok, false);
		assert.equal(formatted.structuredContent.error.code, "InvalidParameter");
		assert.equal(formatted.structuredContent.httpStatus, undefined);
	});
});
