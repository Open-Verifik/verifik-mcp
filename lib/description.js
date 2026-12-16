"use strict";

const path = require("node:path");

const { getDescriptionNote } = require("./field-enrichment");
const { scrubConfidentialText } = require("./confidentiality");

/** @type {Record<string, string>} */
const descriptionOverrides = require(path.join(__dirname, "..", "data", "descriptions.json"));

const ROUTE_PATTERN = /\b(?:GET|POST|PUT|PATCH|DELETE)\s+\/v?\d*\/[^\s.]+\b/gi;
const ALIAS_PATTERN = /\bAlias:\s*[^\n.]+\.?/gi;
const INTERNAL_JARGON = /\bNo name sources\.?\b/gi;

/**
 * @param {string} text
 */
const stripCountryPrefix = (text) => {
	return String(text || "")
		.replace(/^[A-Za-zÀ-ÿ\s]+?\s*[-—]\s*/u, "")
		.trim();
};

/**
 * @param {string} text
 */
const stripParentheticalCountry = (text) => {
	return String(text || "").replace(/\s*\([A-Za-zÀ-ÿ\s]+\)\s*/gu, " ").trim();
};

/**
 * @param {string} text
 */
const cleanDescriptionText = (text) => {
	return String(text || "")
		.replace(ROUTE_PATTERN, "")
		.replace(ALIAS_PATTERN, "")
		.replace(INTERNAL_JARGON, "")
		.replace(/\s+/g, " ")
		.trim();
};

/**
 * @param {number | null | undefined} price
 */
const formatPrice = (price) => {
	const value = Number(price);
	if (!Number.isFinite(value)) return null;
	return value.toFixed(value % 1 === 0 ? 0 : 2);
};

/**
 * @param {import("./types").AppFeature} feature
 */
const priceSentence = (price) => `Costs ${price} credit${price === "1" ? "" : "s"} per successful call.`;

const buildToolDescription = (feature) => {
	const price = formatPrice(feature.smartCheckPrice ?? feature.price);
	const override = descriptionOverrides[feature.code];
	const descriptionNote = getDescriptionNote(feature.code);

	if (typeof override === "string" && override.trim()) {
		const parts = [override.trim()];
		if (price != null && !/\bcredits?\b/i.test(override)) parts.push(priceSentence(price));
		if (descriptionNote && !override.includes(descriptionNote)) parts.push(descriptionNote);
		return scrubConfidentialText(parts.join(" "));
	}

	const rawDescription = cleanDescriptionText(feature.description || "");
	const rawName = cleanDescriptionText(feature.name || feature.code || "Verifik feature");
	const withoutCountryInName = stripParentheticalCountry(stripCountryPrefix(rawName));
	const descriptionBody = rawDescription || withoutCountryInName;

	const parts = [descriptionBody];

	if (price != null) parts.push(priceSentence(price));
	if (descriptionNote) parts.push(descriptionNote);

	return scrubConfidentialText(parts.join(" "));
};

/**
 * @param {import("./types").AppFeature} feature
 */
const buildToolTitle = (feature) => {
	const rawName = scrubConfidentialText(cleanDescriptionText(feature.name || feature.code || "Verifik feature"));
	const price = formatPrice(feature.smartCheckPrice ?? feature.price);
	if (price == null) return rawName;
	return `${rawName} (${price} credits)`;
};

module.exports = {
	cleanDescriptionText,
	buildToolDescription,
	buildToolTitle,
	formatPrice,
	descriptionOverrides,
};
