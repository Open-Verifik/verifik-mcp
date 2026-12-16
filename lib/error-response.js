"use strict";

const { scrubConfidentialText } = require("./confidentiality");

const SERVICE_UNAVAILABLE_MESSAGE =
	"The data source is temporarily unavailable; try again later.";

const FEATURE_NOT_ENABLED_MESSAGE =
	"This feature is not enabled on your Verifik account. Contact support to request access.";

const FEATURE_UNAVAILABLE_MESSAGE =
	"This feature is currently unavailable; contact support.";

const NOT_FOUND_MESSAGE = "No record was found for the provided data.";

const AUTH_ERROR_MESSAGE =
	"The API token was rejected. Create a new token in Smart-Agent → Settings → API Tokens (https://ai.verifik.co) and set VERIFIK_API_TOKEN.";

const RATE_LIMITED_MESSAGE = "Verifik rate limited this request. Wait and retry.";

const INSUFFICIENT_CREDITS_MESSAGE = "This account does not have enough credits for the call.";

/**
 * @param {unknown} body
 */
const isHtmlBody = (body) => {
	if (typeof body !== "string") return false;
	const trimmed = body.trim().toLowerCase();
	return trimmed.startsWith("<!doctype") || trimmed.startsWith("<html");
};

/**
 * @param {unknown} body
 */
const isVerifikJsonBody = (body) => {
	if (!body || typeof body !== "object" || Array.isArray(body)) return false;
	return typeof body.code === "string" || typeof body.message === "string";
};

/**
 * Verifik API error envelope (code + message, often with id).
 * @param {unknown} body
 */
const isVerifikBusinessErrorBody = (body) => {
	if (!body || typeof body !== "object" || Array.isArray(body)) return false;
	return typeof body.code === "string" && typeof body.message === "string";
};

/**
 * @param {unknown} code
 * @param {unknown} message
 */
const isEndpointOutOfService = (code, message) => {
	const haystack = `${String(code || "")} ${String(message || "")}`.toLowerCase();
	return haystack.includes("endpoint_out_of_service") || haystack.includes("endpoint out of service");
};

/**
 * @param {unknown} body
 */
const extractRequestId = (body) => {
	if (!body || typeof body !== "object") return undefined;
	if (typeof body.id === "string" && body.id) return body.id;
	return undefined;
};

/**
 * @param {unknown} body
 */
const extractCreditsCharged = (body) => {
	if (!body || typeof body !== "object") return null;

	const creditsCharged = body.creditsCharged;

	if (typeof creditsCharged === "number" && Number.isFinite(creditsCharged)) {
		return creditsCharged;
	}

	return null;
};

/**
 * @param {unknown} message
 */
const isUpstreamGatewayMessage = (message) => {
	if (typeof message !== "string") return false;
	return /request failed with status code 50[234]/i.test(message) || /gateway timeout/i.test(message);
};

/**
 * @param {number} status
 * @param {unknown} body
 */
/**
 * @param {unknown} code
 * @param {unknown} message
 */
const isInsufficientCredits = (code, message) => {
	const haystack = `${String(code || "")} ${String(message || "")}`.toLowerCase();
	return /insufficient[_\s-]*credits|not enough credits|payment required/.test(haystack);
};

const classifyUpstreamError = (status, body) => {
	const isJsonObject = isVerifikJsonBody(body);
	const errorBody = isJsonObject ? body : {};
	const apiCode = typeof errorBody.code === "string" ? errorBody.code : "";
	const apiMessage = typeof errorBody.message === "string" ? errorBody.message : "";
	const plainText = typeof body === "string" ? body.trim() : "";

	if (status === 401) {
		return {
			code: "AuthError",
			message: AUTH_ERROR_MESSAGE,
			retryable: false,
		};
	}

	if (status === 429) {
		return {
			code: "RateLimited",
			message: RATE_LIMITED_MESSAGE,
			retryable: true,
		};
	}

	if (status === 402 || isInsufficientCredits(apiCode, apiMessage) || isInsufficientCredits("", plainText)) {
		return {
			code: "InsufficientCredits",
			message: INSUFFICIENT_CREDITS_MESSAGE,
			retryable: false,
		};
	}

	if (status === 403 && apiMessage.toLowerCase().includes("no access to this feature")) {
		return {
			code: "FeatureNotEnabled",
			message: FEATURE_NOT_ENABLED_MESSAGE,
			retryable: false,
		};
	}

	if (
		isEndpointOutOfService(apiCode, apiMessage) ||
		isEndpointOutOfService("", plainText)
	) {
		return {
			code: "ServiceUnavailable",
			message: SERVICE_UNAVAILABLE_MESSAGE,
			retryable: true,
		};
	}

	if (
		status === 502 ||
		status === 503 ||
		status === 504 ||
		status >= 500 ||
		isUpstreamGatewayMessage(apiMessage) ||
		isUpstreamGatewayMessage(plainText) ||
		isHtmlBody(body)
	) {
		return {
			code: "ServiceUnavailable",
			message: SERVICE_UNAVAILABLE_MESSAGE,
			retryable: true,
		};
	}

	if (status === 404) {
		if (isVerifikBusinessErrorBody(body)) {
			return {
				code: "NotFound",
				message: NOT_FOUND_MESSAGE,
				retryable: false,
			};
		}

		return {
			code: "FeatureUnavailable",
			message: FEATURE_UNAVAILABLE_MESSAGE,
			retryable: false,
		};
	}

	if (apiCode || apiMessage) {
		return {
			code: apiCode || "RequestFailed",
			message: scrubConfidentialText(apiMessage) || "Request failed",
			retryable: false,
		};
	}

	if (plainText) {
		return {
			code: "RequestFailed",
			message: scrubConfidentialText(plainText),
			retryable: false,
		};
	}

	return {
		code: "RequestFailed",
		message: "Request failed",
		retryable: false,
	};
};

/**
 * @param {{ status: number, statusText?: string, body: unknown, durationMs?: number }} result
 */
const buildProxyErrorPayload = (result) => {
	const requestId = extractRequestId(result.body);
	const classified = classifyUpstreamError(result.status, result.body);

	const payload = {
		ok: false,
		httpStatus: result.status,
		statusText: result.statusText,
		durationMs: result.durationMs,
		error: classified,
	};

	if (requestId) payload.requestId = requestId;

	return payload;
};

/**
 * @param {unknown} body
 */
const sanitizeResponseData = (body) => {
	if (isHtmlBody(body)) return null;
	if (!body || typeof body !== "object") return body;
	if ("data" in body) return body.data;
	return body;
};

module.exports = {
	SERVICE_UNAVAILABLE_MESSAGE,
	FEATURE_NOT_ENABLED_MESSAGE,
	FEATURE_UNAVAILABLE_MESSAGE,
	NOT_FOUND_MESSAGE,
	AUTH_ERROR_MESSAGE,
	RATE_LIMITED_MESSAGE,
	INSUFFICIENT_CREDITS_MESSAGE,
	isHtmlBody,
	isVerifikJsonBody,
	isVerifikBusinessErrorBody,
	isEndpointOutOfService,
	extractRequestId,
	extractCreditsCharged,
	classifyUpstreamError,
	buildProxyErrorPayload,
	sanitizeResponseData,
};
