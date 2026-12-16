"use strict";

const { describe, it } = require("node:test");
const assert = require("node:assert/strict");

const {
	interpolatePathParams,
	buildFeatureRequestUrl,
	splitRequestPayload,
	sanitizeRequestParams,
} = require("../lib/url-builder");
const { appendQueryParams, invokeFeature } = require("../lib/proxy");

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

	it("interpolates :param and @monitor.<param> placeholders and removes consumed keys", async () => {
		const byId = interpolatePathParams("v2/face-recognition/persons/@monitor.personId", {
			id: "person/42",
			extra: "keep",
		});
		assert.equal(byId.url, "v2/face-recognition/persons/person%2F42");
		assert.deepEqual(byId.remainingParams, { extra: "keep" });
		assert.deepEqual(byId.consumedKeys, ["id"]);

		const byColon = interpolatePathParams("v3/projects/:id/flows/:flowId", {
			id: "p1",
			flowId: "f2",
			status: "active",
		});
		assert.equal(byColon.url, "v3/projects/p1/flows/f2");
		assert.deepEqual(byColon.remainingParams, { status: "active" });

		// End-to-end via invokeFeature for face_recognition_persons_delete
		const originalFetch = global.fetch;
		let capturedUrl = "";
		global.fetch = async (url) => {
			capturedUrl = String(url);
			return {
				ok: true,
				status: 200,
				statusText: "OK",
				headers: { get: () => "application/json" },
				json: async () => ({ data: { deleted: true } }),
			};
		};
		try {
			await invokeFeature(
				{
					code: "face_recognition_persons_delete",
					url: "v2/face-recognition/persons/@monitor.personId",
					method: "DELETE",
				},
				{ id: "person-99" },
				{ apiBase: "https://api.verifik.co", token: "tok", requestTimeoutMs: 5000 }
			);
			assert.equal(capturedUrl, "https://api.verifik.co/v2/face-recognition/persons/person-99?includeCost=true");
		} finally {
			global.fetch = originalFetch;
		}
	});
});
