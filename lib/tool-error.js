"use strict";

/** @type {Record<string, boolean>} */
const DEFAULT_RETRYABLE = {
	ValidationError: false,
	AuthError: false,
	NotFound: false,
	UpstreamError: true,
	Timeout: true,
	RateLimited: true,
	InsufficientCredits: false,
	InvalidParameter: false,
	FeatureNotEnabled: false,
	FeatureUnavailable: false,
	ServiceUnavailable: true,
};

/**
 * @param {string} code
 * @param {string} message
 * @param {{ retryable?: boolean }} [options]
 */
const formatToolError = (code, message, options = {}) => {
	const retryable = options.retryable ?? DEFAULT_RETRYABLE[code] ?? false;
	const payload = {
		ok: false,
		error: {
			code,
			message,
			retryable,
		},
	};

	return {
		text: JSON.stringify(payload, null, 2),
		structuredContent: payload,
	};
};

/**
 * @param {unknown} error
 */
const classifyThrownToolError = (error) => {
	if (error && typeof error === "object" && typeof error.toolErrorCode === "string") {
		return {
			code: error.toolErrorCode,
			message: error.message || "Request failed",
			retryable: DEFAULT_RETRYABLE[error.toolErrorCode] ?? false,
		};
	}

	if (error?.name === "TimeoutError" || error?.name === "AbortError") {
		return {
			code: "Timeout",
			message: "The Verifik request timed out. Try again.",
			retryable: true,
		};
	}

	const message = error instanceof Error ? error.message : String(error);

	if (message.startsWith("feature_not_found:")) {
		const code = message.slice("feature_not_found:".length);
		return {
			code: "NotFound",
			message: `No catalog feature with code "${code}". Call verifik_list_catalog to see what is loaded.`,
			retryable: false,
		};
	}

	if (/fetch failed|network|ECONNREFUSED|ENOTFOUND|EAI_AGAIN|getaddrinfo|socket/i.test(message)) {
		return {
			code: "UpstreamError",
			message: "The Verifik API could not be reached. Try again.",
			retryable: true,
		};
	}

	return {
		code: "UpstreamError",
		message: message || "Request failed",
		retryable: true,
	};
};

module.exports = {
	DEFAULT_RETRYABLE,
	formatToolError,
	classifyThrownToolError,
};
