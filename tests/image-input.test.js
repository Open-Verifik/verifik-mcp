"use strict";

const { describe, it, mock } = require("node:test");
const assert = require("node:assert/strict");

const {
	stripDataUrlPrefix,
	normalizeBase64Image,
	fetchImageFromUrl,
	resolveImageInput,
	validateImageInputShape,
	IMAGE_DOWNLOAD_USER_AGENT,
} = require("../lib/image-input");

// Minimal valid 1x1 PNG
const TINY_PNG_BASE64 =
	"iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==";

describe("image-input", { concurrency: false }, () => {
	it("strips data URL prefixes from base64 image strings", () => {
		const prefixed = `data:image/png;base64,${TINY_PNG_BASE64}`;
		assert.equal(stripDataUrlPrefix(prefixed), TINY_PNG_BASE64);
		assert.equal(stripDataUrlPrefix(TINY_PNG_BASE64), TINY_PNG_BASE64);
	});

	it("normalizes valid base64 image payloads", () => {
		const normalized = normalizeBase64Image("image", `data:image/png;base64,${TINY_PNG_BASE64}`);
		assert.equal(normalized, TINY_PNG_BASE64);
	});

	it("rejects http URLs during shape validation", () => {
		const error = validateImageInputShape("image", "http://example.com/face.jpg");
		assert.equal(error.code, "InvalidParameter");
		assert.match(error.message, /http:\/\/ URLs are not allowed/);
	});

	it("uses InvalidParameter for failed URL downloads", async () => {
		const originalFetch = global.fetch;

		global.fetch = mock.fn(async () => ({
			ok: false,
			status: 429,
			headers: { get: () => "text/plain" },
			arrayBuffer: async () => new ArrayBuffer(0),
		}));

		await assert.rejects(
			() => fetchImageFromUrl("image", "https://example.com/face.jpg", { timeoutMs: 5000 }),
			(err) => err.code === "InvalidParameter" && /HTTP 429/.test(err.message)
		);

		global.fetch = originalFetch;
	});

	it("rejects non-image base64 payloads", () => {
		assert.throws(
			() => normalizeBase64Image("image", Buffer.from("not-an-image").toString("base64")),
			/error.*not a supported image/i
		);
	});

	it("downloads https image URLs with a descriptive User-Agent", async () => {
		const originalFetch = global.fetch;
		const pngBytes = Buffer.from(TINY_PNG_BASE64, "base64");
		let capturedHeaders = null;

		global.fetch = mock.fn(async (_url, init) => {
			capturedHeaders = init.headers;
			return {
				ok: true,
				status: 200,
				headers: { get: () => "image/png" },
				arrayBuffer: async () =>
					pngBytes.buffer.slice(pngBytes.byteOffset, pngBytes.byteOffset + pngBytes.byteLength),
			};
		});

		await fetchImageFromUrl("image", "https://example.com/face.png", { timeoutMs: 5000 });

		assert.match(capturedHeaders["User-Agent"], /verifik-mcp\//);
		assert.match(capturedHeaders["User-Agent"], /verifik\.co/);
		assert.equal(capturedHeaders["User-Agent"], IMAGE_DOWNLOAD_USER_AGENT);

		global.fetch = originalFetch;
	});

	it("downloads https image URLs and returns base64", async () => {
		const originalFetch = global.fetch;
		const pngBytes = Buffer.from(TINY_PNG_BASE64, "base64");

		global.fetch = mock.fn(async () => ({
			ok: true,
			status: 200,
			headers: { get: () => "image/png" },
			arrayBuffer: async () => pngBytes.buffer.slice(pngBytes.byteOffset, pngBytes.byteOffset + pngBytes.byteLength),
		}));

		const result = await fetchImageFromUrl("image", "https://example.com/face.png", { timeoutMs: 5000 });
		assert.equal(result, TINY_PNG_BASE64);

		global.fetch = originalFetch;
	});

	it("rejects non-image content types from URL downloads", async () => {
		const originalFetch = global.fetch;

		global.fetch = mock.fn(async () => ({
			ok: true,
			status: 200,
			headers: { get: () => "application/json" },
			arrayBuffer: async () => new ArrayBuffer(8),
		}));

		await assert.rejects(
			() => fetchImageFromUrl("image", "https://example.com/data.json", { timeoutMs: 5000 }),
			/not a supported image type/i
		);

		global.fetch = originalFetch;
	});

	it("rejects redirects to http and to private or metadata addresses", async () => {
		const lookupImpl = async () => [{ address: "93.184.216.34", family: 4 }];
		const calls = [];

		const redirect = (location) => ({
			status: 302,
			headers: {
				get: (name) => (String(name).toLowerCase() === "location" ? location : null),
			},
			body: { getReader: () => ({ read: async () => ({ done: true }), cancel: async () => {} }) },
		});

		await assert.rejects(
			() =>
				fetchImageFromUrl("image", "https://cdn.example.com/a.png", {
					timeoutMs: 1000,
					lookupImpl,
					fetchImpl: async (url) => {
						calls.push(String(url));
						return redirect("http://cdn.example.com/a.png");
					},
				}),
			/http:\/\/ URLs are not allowed/
		);
		assert.equal(calls.length, 1);

		await assert.rejects(
			() =>
				fetchImageFromUrl("image", "https://cdn.example.com/a.png", {
					timeoutMs: 1000,
					lookupImpl,
					fetchImpl: async () => redirect("https://169.254.169.254/latest/meta-data"),
				}),
			/private, loopback, link-local, or metadata/
		);

		await assert.rejects(
			() =>
				fetchImageFromUrl("image", "https://10.0.0.8/a.png", {
					timeoutMs: 1000,
					lookupImpl,
					fetchImpl: async () => {
						throw new Error("fetch should not run");
					},
				}),
			/private, loopback, link-local, or metadata/
		);

		await assert.rejects(
			() =>
				fetchImageFromUrl("image", "https://[::1]/a.png", {
					timeoutMs: 1000,
					lookupImpl,
					fetchImpl: async () => {
						throw new Error("fetch should not run");
					},
				}),
			/private, loopback, link-local, or metadata/
		);

		await assert.rejects(
			() =>
				fetchImageFromUrl("image", "https://example.com/a.png", {
					timeoutMs: 1000,
					lookupImpl: async () => [
						{ address: "93.184.216.34", family: 4 },
						{ address: "127.0.0.1", family: 4 },
					],
					fetchImpl: async () => {
						throw new Error("fetch should not run");
					},
				}),
			/private, loopback, link-local, or metadata/
		);
	});

	it("rejects a non-image content type and a body over 8 MB while streaming", async () => {
		const lookupImpl = async () => [{ address: "93.184.216.34", family: 4 }];
		let cancelled = false;

		await assert.rejects(
			() =>
				fetchImageFromUrl("image", "https://example.com/file.txt", {
					timeoutMs: 1000,
					lookupImpl,
					fetchImpl: async () => ({
						status: 200,
						headers: { get: () => "text/html" },
						arrayBuffer: async () => new ArrayBuffer(8),
					}),
				}),
			/not a supported image type/
		);

		await assert.rejects(
			() =>
				fetchImageFromUrl("image", "https://example.com/huge.png", {
					timeoutMs: 1000,
					lookupImpl,
					fetchImpl: async () => ({
						status: 200,
						headers: { get: () => "image/png" },
						body: {
							getReader: () => ({
								async read() {
									return { done: false, value: new Uint8Array(5 * 1024 * 1024) };
								},
								async cancel() {
									cancelled = true;
								},
							}),
						},
					}),
				}),
			/size limit/
		);
		assert.equal(cancelled, true);
	});

	it("stops after three redirects", async () => {
		const lookupImpl = async () => [{ address: "93.184.216.34", family: 4 }];
		let hops = 0;

		await assert.rejects(
			() =>
				fetchImageFromUrl("image", "https://example.com/start.png", {
					timeoutMs: 1000,
					lookupImpl,
					fetchImpl: async () => {
						hops += 1;
						return {
							status: 302,
							headers: {
								get: (name) =>
									String(name).toLowerCase() === "location" ? `https://example.com/r${hops}.png` : null,
							},
							body: { getReader: () => ({ read: async () => ({ done: true }), cancel: async () => {} }) },
						};
					},
				}),
			/redirected more than 3 times/
		);
		assert.equal(hops, 4);
	});

	it("follows an https redirect and pins the connection to the resolved address", async () => {
		const pngBytes = Buffer.from(TINY_PNG_BASE64, "base64");
		const lookupImpl = async () => [{ address: "93.184.216.34", family: 4 }];
		const seen = [];

		const result = await fetchImageFromUrl("image", "https://example.com/start.png", {
			timeoutMs: 1000,
			lookupImpl,
			fetchImpl: async (url) => {
				seen.push(String(url));
				if (seen.length === 1) {
					return {
						status: 302,
						headers: { get: (name) => (String(name).toLowerCase() === "location" ? "https://example.com/final.png" : null) },
						body: { getReader: () => ({ read: async () => ({ done: true }), cancel: async () => {} }) },
					};
				}
				return {
					status: 200,
					headers: { get: () => "image/png" },
					arrayBuffer: async () => pngBytes.buffer.slice(pngBytes.byteOffset, pngBytes.byteOffset + pngBytes.byteLength),
				};
			},
		});

		assert.equal(result, TINY_PNG_BASE64);
		assert.equal(seen.length, 2);

		const { EventEmitter } = require("node:events");
		let pinned = [];
		const requestImpl = (requestOptions, callback) => {
			const res = new EventEmitter();
			res.statusCode = 200;
			res.headers = { "content-type": "image/png" };
			const req = new EventEmitter();
			req.destroy = () => {};
			req.end = () => {
				requestOptions.lookup("example.com", { all: true }, (_error, addresses) => {
					pinned = addresses;
					callback(res);
					res.emit("data", pngBytes);
					res.emit("end");
				});
			};
			return req;
		};

		const pinnedResult = await fetchImageFromUrl("image", "https://example.com/face.png", {
			timeoutMs: 1000,
			lookupImpl,
			requestImpl,
		});
		assert.equal(pinnedResult, TINY_PNG_BASE64);
		assert.equal(pinned[0].address, "93.184.216.34");
	});

	it("resolves https URLs through resolveImageInput", async () => {
		const originalFetch = global.fetch;
		const pngBytes = Buffer.from(TINY_PNG_BASE64, "base64");

		global.fetch = mock.fn(async () => ({
			ok: true,
			status: 200,
			headers: { get: () => "image/png" },
			arrayBuffer: async () => pngBytes.buffer.slice(pngBytes.byteOffset, pngBytes.byteOffset + pngBytes.byteLength),
		}));

		const result = await resolveImageInput("image", "https://cdn.example.com/selfie.png", { timeoutMs: 5000 });
		assert.equal(result, TINY_PNG_BASE64);

		global.fetch = originalFetch;
	});
});
