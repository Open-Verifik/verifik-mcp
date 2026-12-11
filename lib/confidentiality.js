"use strict";

/**
 * Confidentiality scrubbing helpers.
 * Never disclose internal upstream source names, scraper mechanisms, or internal
 * model/provider labels in client-facing MCP tool descriptions, errors, or outputs.
 */

const RESTRICTED_SOURCE_PATTERNS = [
	/\bregistradur[ií]a\b/gi,
	/\brnec\b/gi,
	/\bsimit\b/gi,
	/\bprocuradur[ií]a\b/gi,
	/\bcontralor[ií]a\b/gi,
	/\brues\b/gi,
	/\bsisben\b/gi,
	/\bolimpia\b/gi,
	/\bsimo\b/gi,
	/\bcnsc\b/gi,
	/\brunt\b/gi,
	/\bfasecolda\b/gi,
	/\bsibga\b/gi,
	/\bsecop\b/gi,
	/\binpec\b/gi,
	/\badres\b/gi,
	/\bnexcar\b/gi,
	/\bgoogle\s+news\s+rss\b/gi,
	/\bgoogle\s+rss\b/gi,
	/\bocr_scan_gpt\b/gi,
];

const INTERNAL_KEY_NAMES = new Set([
	"provider",
	"upstreamProvider",
	"rawProvider",
	"internalProvider",
	"upstreamSource",
	"scraperName",
]);

const PRESERVED_IDENTIFIER_KEYS = new Set([
	"code",
	"toolName",
	"resolvedService",
	"featureCode",
]);

/**
 * Scrub restricted internal source/provider identifiers from text.
 * @param {unknown} text
 * @param {string} [replacement]
 * @returns {string}
 */
const scrubConfidentialText = (text, replacement = "the official source") => {
	if (typeof text !== "string") return "";
	let out = text;
	for (const pattern of RESTRICTED_SOURCE_PATTERNS) {
		out = out.replace(pattern, replacement);
	}
	return out;
};

/**
 * Recursively scrub strings and strip internal vendor/provider keys from a JSON-like value.
 * @param {unknown} value
 * @param {Set<unknown>} [seen]
 * @returns {unknown}
 */
const scrubConfidentialValue = (value, seen = new Set()) => {
	if (typeof value === "string") return scrubConfidentialText(value);
	if (value == null || typeof value !== "object") return value;
	if (seen.has(value)) return null;
	seen.add(value);

	if (Array.isArray(value)) {
		return value.map((item) => scrubConfidentialValue(item, seen));
	}

	/** @type {Record<string, unknown>} */
	const out = {};
	for (const [key, entry] of Object.entries(value)) {
		if (INTERNAL_KEY_NAMES.has(key)) continue;
		if (PRESERVED_IDENTIFIER_KEYS.has(key) && typeof entry === "string") {
			out[key] = entry;
			continue;
		}
		out[key] = scrubConfidentialValue(entry, seen);
	}
	return out;
};

module.exports = {
	RESTRICTED_SOURCE_PATTERNS,
	INTERNAL_KEY_NAMES,
	PRESERVED_IDENTIFIER_KEYS,
	scrubConfidentialText,
	scrubConfidentialValue,
};
