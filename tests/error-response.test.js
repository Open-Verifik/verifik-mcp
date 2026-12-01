"use strict";

const { describe, it } = require("node:test");
const assert = require("node:assert/strict");

const {
	classifyUpstreamError,
	buildProxyErrorPayload,
	sanitizeResponseData,
	isHtmlBody,
} = require("../lib/error-response");
const { formatProxyResult } = require("../lib/proxy");

describe("error-response", () => {
	it("detects HTML error bodies", () => {
		assert.equal(isHtmlBody("<html><body>504 Gateway Time-out</body></html>"), true);
		assert.equal(isHtmlBody('{"code":"MissingParameter"}'), false);
	});

	it("maps gateway and out-of-service failures to ServiceUnavailable", () => {
		assert.deepEqual(classifyUpstreamError(504, "<html></html>"), {
			code: "ServiceUnavailable",
			message: "The data source is temporarily unavailable; try again later.",
			retryable: true,
		});

		assert.deepEqual(classifyUpstreamError(409, { code: "Endpoint_out_of_service", message: "down" }), {
			code: "ServiceUnavailable",
			message: "The data source is temporarily unavailable; try again later.",
			retryable: true,
		});

		assert.deepEqual(
			classifyUpstreamError(500, { message: "Request failed with status code 502" }),
			{
				code: "ServiceUnavailable",
				message: "The data source is temporarily unavailable; try again later.",
				retryable: true,
			}
		);
	});

	it("maps production Endpoint_out_of_service Conflict body to ServiceUnavailable", () => {
		const body = { code: "Conflict", message: "Endpoint_out_of_service", id: "R0Q8P" };

		assert.deepEqual(classifyUpstreamError(409, body), {
			code: "ServiceUnavailable",
			message: "The data source is temporarily unavailable; try again later.",
			retryable: true,
		});

		const formatted = formatProxyResult({
			ok: false,
			status: 409,
			statusText: "Conflict",
			body,
			durationMs: 800,
		});

		assert.equal(formatted.structuredContent.error.code, "ServiceUnavailable");
		assert.equal(formatted.structuredContent.error.retryable, true);
		assert.equal(formatted.structuredContent.requestId, "R0Q8P");
	});

	it("maps 401 to AuthError and 429 to RateLimited", () => {
		assert.equal(classifyUpstreamError(401, { code: "Unauthorized", message: "invalid token" }).code, "AuthError");
		assert.equal(classifyUpstreamError(401, { code: "Unauthorized", message: "invalid token" }).retryable, false);
		assert.match(classifyUpstreamError(401, "nope").message, /API Tokens/);

		assert.deepEqual(classifyUpstreamError(429, { message: "slow down" }), {
			code: "RateLimited",
			message: "Verifik rate limited this request. Wait and retry.",
			retryable: true,
		});
	});

	it("maps insufficient credits to InsufficientCredits", () => {
		assert.equal(
			classifyUpstreamError(402, { code: "PaymentRequired", message: "insufficient_credits" }).code,
			"InsufficientCredits"
		);
		assert.equal(
			classifyUpstreamError(409, { code: "Conflict", message: "Not enough credits" }).retryable,
			false
		);
	});

	it("maps feature access 403 to FeatureNotEnabled", () => {
		assert.deepEqual(
			classifyUpstreamError(403, {
				code: "FORBIDDEN",
				message: "Your account has no access to this feature. Please contact support",
			}),
			{
				code: "FeatureNotEnabled",
				message:
					"This feature is not enabled on your Verifik account. Contact support to request access.",
				retryable: false,
			}
		);
	});

	it("distinguishes Verifik JSON 404 from non-JSON route 404", () => {
		const ruiBody = { code: "NotFound", message: "not_found", id: "QZE2B" };
		const matrimonioBody = { code: "NotFound", message: "Not_Found", id: "HR22F" };

		for (const body of [ruiBody, matrimonioBody]) {
			assert.deepEqual(classifyUpstreamError(404, body), {
				code: "NotFound",
				message: "No record was found for the provided data.",
				retryable: false,
			});

			const formatted = formatProxyResult({
				ok: false,
				status: 404,
				statusText: "Not Found",
				body,
				durationMs: 400,
			});

			assert.equal(formatted.structuredContent.error.code, "NotFound");
			assert.equal(formatted.structuredContent.requestId, body.id);
		}

		assert.deepEqual(classifyUpstreamError(404, "Not Found"), {
			code: "FeatureUnavailable",
			message: "This feature is currently unavailable; contact support.",
			retryable: false,
		});
	});

	it("labels a client-side timeout as Timeout", () => {
		const formatted = formatProxyResult({
			ok: false,
			status: 504,
			statusText: "Gateway Timeout",
			body: null,
			durationMs: 90000,
			timedOut: true,
		});

		assert.equal(formatted.structuredContent.error.code, "Timeout");
		assert.equal(formatted.structuredContent.error.retryable, true);
	});

	it("never returns raw HTML in successful data extraction", () => {
		assert.equal(sanitizeResponseData("<html>bad</html>"), null);
	});

	it("formats proxy errors with request id and without HTML data", () => {
		const formatted = formatProxyResult({
			ok: false,
			status: 504,
			statusText: "Gateway Timeout",
			body: "<html><body>504 Gateway Time-out</body></html>",
			durationMs: 60001,
		});

		assert.equal(formatted.structuredContent.error.code, "ServiceUnavailable");
		assert.equal(formatted.structuredContent.error.retryable, true);
		assert.equal(formatted.structuredContent.data, undefined);
	});

	it("keeps Verifik request id on upstream errors", () => {
		const payload = buildProxyErrorPayload({
			status: 409,
			statusText: "Conflict",
			body: { code: "Endpoint_out_of_service", message: "down", id: "abc12" },
			durationMs: 1200,
		});

		assert.equal(payload.requestId, "abc12");
		assert.equal(payload.error.code, "ServiceUnavailable");
	});
});
