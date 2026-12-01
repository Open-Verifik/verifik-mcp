"use strict";

const { describe, it, mock } = require("node:test");
const assert = require("node:assert/strict");

const { invokeFeature, formatProxyResult } = require("../lib/proxy");

const TINY_PNG_BASE64 =
	"iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==";

describe("image proxy", () => {
	it("posts face_recognition_liveness with JSON base64 image body", async () => {
		const originalFetch = global.fetch;
		let capturedInit = null;

		global.fetch = mock.fn(async (_url, init) => {
			capturedInit = init;
			return {
				ok: true,
				status: 200,
				statusText: "OK",
				headers: { get: () => "application/json" },
				json: async () => ({ data: { passed: true }, creditsCharged: 0.4 }),
			};
		});

		await invokeFeature(
			{
				code: "face_recognition_liveness",
				url: "v2/face-recognition/liveness",
				method: "POST",
				dependencies: [
					{ field: "image", type: "String", required: true },
					{ field: "os", type: "String", required: true },
				],
			},
			{
				image: `data:image/png;base64,${TINY_PNG_BASE64}`,
				os: "DESKTOP",
			},
			{ apiBase: "https://api.verifik.co", token: "secret-token", requestTimeoutMs: 90000 }
		);

		assert.equal(capturedInit.method, "POST");
		assert.equal(capturedInit.headers["Content-Type"], "application/json");
		assert.deepEqual(JSON.parse(capturedInit.body), {
			image: TINY_PNG_BASE64,
			os: "DESKTOP",
			includeCost: true,
		});

		global.fetch = originalFetch;
	});

	it("downloads image URLs before posting ocr_scan_gpt JSON body", async () => {
		const originalFetch = global.fetch;
		let capturedBody = null;
		const pngBytes = Buffer.from(TINY_PNG_BASE64, "base64");

		global.fetch = mock.fn(async (url, init) => {
			if (String(url).startsWith("https://cdn.example.com")) {
				return {
					ok: true,
					status: 200,
					headers: { get: () => "image/png" },
					arrayBuffer: async () =>
						pngBytes.buffer.slice(pngBytes.byteOffset, pngBytes.byteOffset + pngBytes.byteLength),
				};
			}

			capturedBody = JSON.parse(init.body);
			return {
				ok: true,
				status: 200,
				statusText: "OK",
				headers: { get: () => "application/json" },
				json: async () => ({ data: { status: "ok" }, creditsCharged: 0.07 }),
			};
		});

		await invokeFeature(
			{
				code: "ocr_scan_gpt",
				url: "v2/ocr/scan-gpt",
				method: "POST",
				dependencies: [
					{ field: "documentType", type: "String", required: true },
					{ field: "image", type: "String", required: false },
				],
			},
			{
				documentType: "CC",
				image: "https://cdn.example.com/id-front.png",
			},
			{ apiBase: "https://api.verifik.co", token: "secret-token", requestTimeoutMs: 90000 }
		);

		assert.equal(capturedBody.image, TINY_PNG_BASE64);
		assert.equal(capturedBody.documentType, "CC");
		assert.equal(capturedBody.includeCost, true);

		global.fetch = originalFetch;
	});

	it("returns local InvalidParameter errors when image URL download fails", async () => {
		const originalFetch = global.fetch;

		global.fetch = mock.fn(async (url) => {
			if (String(url).startsWith("https://cdn.example.com")) {
				return {
					ok: false,
					status: 429,
					headers: { get: () => "text/plain" },
					arrayBuffer: async () => new ArrayBuffer(0),
				};
			}

			throw new Error("unexpected fetch");
		});

		const result = await invokeFeature(
			{
				code: "ocr_scan_gpt",
				url: "v2/ocr/scan-gpt",
				method: "POST",
				dependencies: [
					{ field: "documentType", type: "String", required: true },
					{ field: "image", type: "String", required: true },
				],
			},
			{
				documentType: "CC",
				image: "https://cdn.example.com/id-front.png",
			},
			{ apiBase: "https://api.verifik.co", token: "secret-token", requestTimeoutMs: 90000 }
		);

		assert.equal(result.clientError, true);
		assert.equal(result.error.code, "InvalidParameter");
		assert.match(result.error.message, /image URL returned HTTP 429/);

		const formatted = formatProxyResult(result);
		assert.equal(formatted.structuredContent.error.code, "InvalidParameter");
		assert.equal(formatted.structuredContent.httpStatus, undefined);

		global.fetch = originalFetch;
	});
});
