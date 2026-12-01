"use strict";

const { describe, it } = require("node:test");
const assert = require("node:assert/strict");

const {
	buildFeatureRequestUrl,
	splitRequestPayload,
	sanitizeRequestParams,
} = require("../lib/url-builder");
const { appendQueryParams } = require("../lib/proxy");

describe("url-builder", () => {
	it("normalizes AppFeature URLs against the API base", () => {
		assert.equal(
			buildFeatureRequestUrl("https://api.verifik.co", "v2/co/cedula"),
			"https://api.verifik.co/v2/co/cedula"
		);
		assert.equal(
			buildFeatureRequestUrl("https://api.verifik.co/", "/v2/dea"),
			"https://api.verifik.co/v2/dea"
		);
	});

	it("maps GET params to query string and POST params to body", () => {
		const params = sanitizeRequestParams({
			documentType: "CC",
			documentNumber: "1234567890",
			empty: "",
			missing: null,
		});

		assert.deepEqual(splitRequestPayload("GET", params), {
			query: {
				documentType: "CC",
				documentNumber: "1234567890",
			},
			body: undefined,
		});

		assert.deepEqual(splitRequestPayload("POST", params), {
			query: undefined,
			body: {
				documentType: "CC",
				documentNumber: "1234567890",
			},
		});
	});

	it("appends query params to request URLs", () => {
		const url = appendQueryParams("https://api.verifik.co/v2/co/cedula", {
			documentType: "CC",
			documentNumber: "1234567890",
		});

		assert.equal(
			url,
			"https://api.verifik.co/v2/co/cedula?documentType=CC&documentNumber=1234567890"
		);
	});
});
