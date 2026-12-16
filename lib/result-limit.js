"use strict";

const { redactSecrets } = require("./request-context");

const DEFAULT_MAX_RESULT_CHARS = 45_000;
const BASE64_MIN_CHARS = 2_048;
const DATA_IMAGE_PREFIX = /^data:image\/[a-z0-9.+-]+;base64,/i;
const COMPACT_BASE64 = /^[A-Za-z0-9+/]+={0,2}$/;
const LONG_BASE64_RUN = /(?:data:image\/[a-z0-9.+-]+;base64,)?[A-Za-z0-9+/]{2048,}={0,2}/gi;

/**
 * Replace a large base64 image with a short note so the rest of the payload
 * still fits in the client result window.
 * @param {string} value
 */
const shrinkBase64String = (value) => {
	if (typeof value !== "string" || value.length < BASE64_MIN_CHARS) return value;

	const trimmed = value.trim();
	if (DATA_IMAGE_PREFIX.test(trimmed)) {
		return `[base64 image omitted, ${value.length} characters]`;
	}

	const compact = trimmed.replace(/\s+/g, "");
	if (compact.length >= BASE64_MIN_CHARS && COMPACT_BASE64.test(compact)) {
		return `[base64 image omitted, ${value.length} characters]`;
	}

	return value;
};

/**
 * @param {unknown} value
 * @returns {unknown}
 */
const shrinkBase64Value = (value) => {
	if (typeof value === "string") return shrinkBase64String(value);
	if (Array.isArray(value)) return value.map((entry) => shrinkBase64Value(entry));
	if (!value || typeof value !== "object") return value;

	const next = {};
	for (const [key, entry] of Object.entries(value)) {
		next[key] = shrinkBase64Value(entry);
	}
	return next;
};

/**
 * Keep a JSON catalog/list response valid JSON under the character limit:
 * first try compact JSON, then slice `features` or `events` from the end
 * instead of cutting text mid-string.
 * @param {string} text
 * @param {number} limit
 */
const fitJsonText = (text, limit) => {
	let value;
	try {
		value = JSON.parse(text);
	} catch {
		return null;
	}

	if (!value || typeof value !== "object" || Array.isArray(value)) return null;

	const compact = JSON.stringify(value);
	if (compact.length <= limit) return compact;

	const listKey = Array.isArray(value.features) ? "features" : Array.isArray(value.events) ? "events" : null;
	if (!listKey) return null;

	const omittedKey = listKey === "features" ? "omittedFeatures" : "omittedEvents";
	const sourceList = value[listKey];

	let low = 0;
	let high = sourceList.length;
	let best = null;

	while (low <= high) {
		const mid = Math.floor((low + high) / 2);
		const candidate = {
			...value,
			[listKey]: sourceList.slice(0, mid),
			truncated: mid < sourceList.length,
			[omittedKey]: sourceList.length - mid,
		};
		const rendered = JSON.stringify(candidate, null, 2);
		if (rendered.length <= limit) {
			best = rendered;
			low = mid + 1;
		} else {
			high = mid - 1;
		}
	}

	return best;
};

/**
 * @param {string} text
 */
const shrinkBase64Text = (text) => {
	const trimmed = text.trim();
	if (trimmed.startsWith("{") || trimmed.startsWith("[")) {
		try {
			return JSON.stringify(shrinkBase64Value(JSON.parse(text)), null, 2);
		} catch {
			// Fall through to a textual replacement when the body is not JSON.
		}
	}

	return text.replace(LONG_BASE64_RUN, (match) => `[base64 image omitted, ${match.length} characters]`);
};

/**
 * @param {string} text
 * @param {string} token
 * @param {number} limit
 */
const fitText = (text, token, limit) => {
	const redacted = redactSecrets(text, [token]);
	if (redacted.length <= limit) return redacted;
	return fitJsonText(redacted, limit) || boundText(redacted, limit);
};

/**
 * @param {string} text
 * @param {number} limit
 */
const boundText = (text, limit) => {
	if (text.length <= limit) return text;
	const note = `\n… truncated to stay within the ${limit} character result limit.`;
	const keep = Math.max(0, limit - note.length);
	return text.slice(0, keep) + note;
};

/**
 * @param {unknown} value
 * @param {string} token
 * @param {number} limit
 */
const scrubStructured = (value, token, limit) => {
	let serialized;
	try {
		serialized = JSON.stringify(value);
	} catch {
		return {
			truncated: true,
			message: "The tool result could not be serialized.",
		};
	}

	if (typeof serialized !== "string") {
		return {
			truncated: true,
			message: "The tool result could not be serialized.",
		};
	}

	serialized = redactSecrets(serialized, [token]);
	if (serialized.length > limit) {
		return {
			truncated: true,
			message: `The tool result exceeded ${limit} characters and the structured payload was omitted.`,
		};
	}

	try {
		return JSON.parse(serialized);
	} catch {
		return {
			truncated: true,
			message: "The tool result was redacted and could not be parsed.",
		};
	}
};

/**
 * Keep tool payloads under the client result limit and strip the active token.
 * @param {{ content?: { type?: string, text?: string }[], structuredContent?: unknown, isError?: boolean }} result
 * @param {string} token
 * @param {number} [maxChars]
 */
const limitToolResult = (result, token, maxChars = DEFAULT_MAX_RESULT_CHARS) => {
	const limit = Number.isFinite(maxChars) && maxChars > 0 ? maxChars : DEFAULT_MAX_RESULT_CHARS;
	const content = Array.isArray(result.content)
		? result.content.map((item) => {
				if (!item || item.type !== "text" || typeof item.text !== "string") return item;
				const shrunk = shrinkBase64Text(item.text);
				return { ...item, text: fitText(shrunk, token, limit) };
			})
		: result.content;

	const structuredSource =
		result.structuredContent === undefined ? undefined : shrinkBase64Value(result.structuredContent);
	let structuredContent = structuredSource;
	if (structuredSource !== undefined) {
		let probe;
		try {
			probe = JSON.stringify(structuredSource);
		} catch {
			probe = "";
		}
		if (
			probe &&
			probe.length > limit &&
			(Array.isArray(structuredSource.features) || Array.isArray(structuredSource.events))
		) {
			const fitted = fitJsonText(JSON.stringify(structuredSource), limit);
			structuredContent = fitted ? JSON.parse(fitted) : structuredSource;
		}
	}
	if (structuredContent !== undefined) structuredContent = scrubStructured(structuredContent, token, limit);

	return {
		...result,
		content,
		structuredContent,
	};
};

module.exports = {
	DEFAULT_MAX_RESULT_CHARS,
	BASE64_MIN_CHARS,
	shrinkBase64Value,
	limitToolResult,
};
