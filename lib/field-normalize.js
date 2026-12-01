"use strict";

/** Fields where common punctuation (dots, dashes, slashes, spaces) may appear but length limits apply to alphanumeric content. */
const PUNCTUATION_TOLERANT_FIELDS = new Set([
	"documentNumber",
	"plate",
	"card",
	"serial",
	"citizenIdentifier",
	"emissionNumber",
]);

/**
 * Remove common formatting characters used in ID numbers and plates.
 * @param {unknown} value
 */
const stripFormatting = (value) => {
	return String(value).replace(/[.\-\s/]/g, "");
};

/**
 * @param {string} fieldName
 */
const isPunctuationTolerantField = (fieldName) => {
	return PUNCTUATION_TOLERANT_FIELDS.has(fieldName);
};

/**
 * Value used for minLength/maxLength validation (punctuation ignored for tolerant fields).
 * @param {string} fieldName
 * @param {unknown} value
 */
const valueForLengthCheck = (fieldName, value) => {
	const text = String(value);
	if (!isPunctuationTolerantField(fieldName)) return text;
	return stripFormatting(text);
};

/**
 * Normalize request params: trim plate whitespace; leave document numbers as entered.
 * @param {Record<string, unknown>} params
 */
const normalizeRequestParams = (params) => {
	if (!params || typeof params !== "object") return {};

	const normalized = { ...params };

	for (const [field, value] of Object.entries(normalized)) {
		if (value == null || value === "") continue;

		if (field === "plate" || field === "card") {
			normalized[field] = String(value).replace(/\s+/g, "").trim();
		}
	}

	return normalized;
};

module.exports = {
	PUNCTUATION_TOLERANT_FIELDS,
	stripFormatting,
	isPunctuationTolerantField,
	valueForLengthCheck,
	normalizeRequestParams,
};
