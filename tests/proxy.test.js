"use strict";

const { describe, it, mock } = require("node:test");
const assert = require("node:assert/strict");

const {
	invokeFeature,
	formatProxyResult,
	applyParameterAliases,
	resolveFeatureRequest,
} = require("../lib/proxy");

describe("proxy", () => {
	it("proxies GET feature calls with query params, includeCost, and bearer auth", async () => {
		const originalFetch = global.fetch;
		let capturedUrl = "";
		let capturedInit = null;

		global.fetch = mock.fn(async (url, init) => {
			capturedUrl = String(url);
			capturedInit = init;

			return {
				ok: true,
				status: 200,
				statusText: "OK",
				headers: { get: () => "application/json" },
				json: async () => ({
					data: { fullName: "Jane Doe" },
					creditsCharged: 0.3,
					signature: { message: "Certified by Verifik.co" },
				}),
			};
		});

		const result = await invokeFeature(
			{
				code: "world_api_dea",
				url: "v2/dea",
				method: "GET",
			},
			{ fullName: "Jane Doe" },
			{
				apiBase: "https://api.verifik.co",
				token: "secret-token",
				requestTimeoutMs: 90000,
			}
		);

		assert.equal(result.ok, true);
		assert.equal(result.status, 200);
		assert.match(capturedUrl, /v2\/dea\?fullName=Jane\+Doe/);
		assert.match(capturedUrl, /includeCost=true/);
		assert.equal(capturedInit.headers.Authorization, "Bearer secret-token");

		const formatted = formatProxyResult(result);
		assert.equal(formatted.structuredContent.creditsCharged, 0.3);
		assert.equal(formatted.structuredContent.data.fullName, "Jane Doe");

		global.fetch = originalFetch;
	});

	it("posts document-liveness with JSON body and includeCost", async () => {
		const originalFetch = global.fetch;
		let capturedInit = null;
		const tinyPng =
			"iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==";

		global.fetch = mock.fn(async (_url, init) => {
			capturedInit = init;
			return {
				ok: true,
				status: 200,
				statusText: "OK",
				headers: { get: () => "application/json" },
				json: async () => ({ data: { isLive: true }, creditsCharged: 0.24 }),
			};
		});

		await invokeFeature(
			{
				code: "document-liveness",
				url: "/document-liveness",
				method: null,
				dependencies: [{ field: "image", type: "String", required: true }],
			},
			{ image: tinyPng, validateScreenReplay: true },
			{ apiBase: "https://api.verifik.co", token: "secret-token", requestTimeoutMs: 90000 }
		);

		assert.equal(capturedInit.method, "POST");
		assert.deepEqual(JSON.parse(capturedInit.body), {
			image: tinyPng,
			validateScreenReplay: true,
			includeCost: true,
		});

		global.fetch = originalFetch;
	});

	it("aliases expirationDate to expeditionDate for criminal endpoints", () => {
		const mapped = applyParameterAliases("world_api_dea", {
			fullName: "Jane",
			expirationDate: "01/01/2030",
		});

		assert.equal(mapped.expeditionDate, "01/01/2030");
		assert.equal(mapped.expirationDate, undefined);
	});

	it("resolves document-liveness request overrides", () => {
		const resolved = resolveFeatureRequest({
			code: "document-liveness",
			url: "/document-liveness",
			method: null,
		});

		assert.equal(resolved.method, "POST");
		assert.equal(resolved.url, "v2/document-liveness");
	});

	it("returns short actionable error payloads for non-2xx responses", async () => {
		const originalFetch = global.fetch;

		global.fetch = mock.fn(async () => ({
			ok: false,
			status: 409,
			statusText: "Conflict",
			headers: { get: () => "application/json" },
			json: async () => ({ code: "MissingParameter", message: "documentNumber is required" }),
		}));

		const result = await invokeFeature(
			{ code: "colombia_api_identity_lookup", url: "v2/co/cedula", method: "GET" },
			{ documentType: "CC" },
			{ apiBase: "https://api.verifik.co", token: "secret-token", requestTimeoutMs: 90000 }
		);

		assert.equal(result.ok, false);
		const formatted = formatProxyResult(result);
		assert.equal(formatted.structuredContent.error.code, "MissingParameter");
		assert.match(formatted.structuredContent.error.message, /documentNumber is required/);
		assert.equal(formatted.structuredContent.data, undefined);

		global.fetch = originalFetch;
	});
});
