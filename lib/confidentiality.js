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
	/\bgoogle[-_]rss\b/gi,
	/\bocr_scan_gpt\b/gi,
	/\bopencv\b/gi,
	/\bsccrc\b/gi,
	/(?<![/.~])\bgemini\b(?![/])/gi,
	/\bopenai\b/gi,
	/(?<!_)\bgpt(?:-[0-9a-z.]+)?\b(?!_)/gi,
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

const SAFE_STORAGE_PROVIDERS = new Set(["ipfs", "cloud", "none"]);

/**
 * Check whether a string contains any restricted internal source/provider pattern.
 * @param {unknown} text
 * @returns {boolean}
 */
const containsRestrictedSource = (text) => {
	if (typeof text !== "string" || !text) return false;
	for (const pattern of RESTRICTED_SOURCE_PATTERNS) {
		pattern.lastIndex = 0;
		if (pattern.test(text)) {
			pattern.lastIndex = 0;
			return true;
		}
	}
	return false;
};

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
		pattern.lastIndex = 0;
		out = out.replace(pattern, replacement);
	}
	return out;
};

/**
 * Recursively scrub strings and strip internal vendor/provider keys from a JSON-like value.
 * @param {unknown} value
 * @param {Set<unknown>} [seen]
 * @param {string} [parentKey]
 * @returns {unknown}
 */
const scrubConfidentialValue = (value, seen = new Set(), parentKey = "") => {
	if (typeof value === "string") return scrubConfidentialText(value);
	if (value == null || typeof value !== "object") return value;
	if (seen.has(value)) return null;
	seen.add(value);

	if (Array.isArray(value)) {
		return value.map((item) => scrubConfidentialValue(item, seen, parentKey));
	}

	/** @type {Record<string, unknown>} */
	const out = {};
	for (const [key, entry] of Object.entries(value)) {
		if (INTERNAL_KEY_NAMES.has(key)) {
			if (
				key === "provider" &&
				parentKey === "storage" &&
				typeof entry === "string" &&
				SAFE_STORAGE_PROVIDERS.has(entry.toLowerCase())
			) {
				out[key] = entry;
			}
			continue;
		}
		if (PRESERVED_IDENTIFIER_KEYS.has(key) && typeof entry === "string") {
			out[key] = entry;
			continue;
		}
		out[key] = scrubConfidentialValue(entry, seen, key);
	}
	return out;
};

module.exports = {
	RESTRICTED_SOURCE_PATTERNS,
	INTERNAL_KEY_NAMES,
	PRESERVED_IDENTIFIER_KEYS,
	containsRestrictedSource,
	scrubConfidentialText,
	scrubConfidentialValue,
};
