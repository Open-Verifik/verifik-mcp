"use strict";

const { describe, it } = require("node:test");
const assert = require("node:assert/strict");

const { fetchWithDeadline, HttpRequestError } = require("../lib/http-retry");

const ok = (status = 200) => ({
	ok: status >= 200 && status < 300,
	status,
	headers: { get: () => "application/json" },
	json: async () => ({ ok: true }),
});

describe("fetchWithDeadline", () => {
	it("retries a fast network failure once inside the deadline", async () => {
		let calls = 0;
		const response = await fetchWithDeadline(
			"https://api.verifik.co/v2/app-features/my-list",
			{ method: "GET" },
			{
				timeoutMs: 1000,
				retryDelayMs: 0,
				fetchImpl: async () => {
					calls += 1;
					if (calls === 1) throw new Error("fetch failed");
					return ok();
				},
			}
		);

		assert.equal(response.status, 200);
		assert.equal(calls, 2);
	});

	it("retries an HTTP 500 once", async () => {
		let calls = 0;
		const response = await fetchWithDeadline(
			"https://api.verifik.co/v2/app-features/my-list",
			{ method: "GET" },
			{
				timeoutMs: 1000,
				retryDelayMs: 0,
				fetchImpl: async () => {
					calls += 1;
					return ok(calls === 1 ? 500 : 200);
				},
			}
		);

		assert.equal(response.status, 200);
		assert.equal(calls, 2);
	});

	it("does not block longer than the timeout when the peer never answers", async () => {
		let calls = 0;
		const started = Date.now();

		await assert.rejects(
			() =>
				fetchWithDeadline(
					"https://api.verifik.co/v2/app-features/my-list",
					{ method: "GET" },
					{
						timeoutMs: 120,
						retryDelayMs: 0,
						fetchImpl: (_url, init) =>
							new Promise((resolve, reject) => {
								calls += 1;
								const timer = setTimeout(() => resolve(ok()), 5_000);
								init.signal.addEventListener("abort", () => {
									clearTimeout(timer);
									const error = new Error("The operation was aborted due to timeout");
									error.name = "TimeoutError";
									reject(error);
								});
							}),
					}
				),
			(error) => error instanceof HttpRequestError && error.code === "Timeout"
		);

		const elapsed = Date.now() - started;
		assert.ok(elapsed < 500, `blocked for ${elapsed}ms`);
		assert.equal(calls, 1);
	});
});
