"use strict";

/** Canonical catalog country names (as stored on AppFeature.country). */
const CATALOG_COUNTRY_NAMES = [
	"Argentina",
	"Bolivia",
	"Brazil",
	"Canada",
	"Chile",
	"Colombia",
	"Costa Rica",
	"Ecuador",
	"El Salvador",
	"Guatemala",
	"Honduras",
	"India",
	"Mexico",
	"Panama",
	"Paraguay",
	"Peru",
	"República Dominicana",
	"Spain",
	"United States",
	"Uruguay",
	"Venezuela",
	"world",
];

/** ISO 3166-1 alpha-2 codes accepted as aliases for catalog country names. */
const COUNTRY_ISO_ALIASES = {
	AR: "Argentina",
	BO: "Bolivia",
	BR: "Brazil",
	CA: "Canada",
	CL: "Chile",
	CO: "Colombia",
	CR: "Costa Rica",
	DO: "República Dominicana",
	EC: "Ecuador",
	ES: "Spain",
	GT: "Guatemala",
	HN: "Honduras",
	IN: "India",
	MX: "Mexico",
	PA: "Panama",
	PE: "Peru",
	PY: "Paraguay",
	SV: "El Salvador",
	US: "United States",
	UY: "Uruguay",
	VE: "Venezuela",
};

/**
 * Normalize a country label for case- and accent-insensitive comparison.
 * @param {string} value
 */
const normalizeCountryKey = (value) =>
	String(value || "")
		.normalize("NFD")
		.replace(/[\u0300-\u036f]/g, "")
		.toLowerCase()
		.trim();

/**
 * Resolve one filter token (catalog name or ISO code) to a normalized country key.
 * @param {string} filterValue
 */
const resolveFilterCountryKey = (filterValue) => {
	const trimmed = String(filterValue || "").trim();
	if (!trimmed) return null;

	const upper = trimmed.toUpperCase();
	if (upper === "WORLD") return "world";

	const isoAlias = COUNTRY_ISO_ALIASES[upper];
	if (isoAlias) return normalizeCountryKey(isoAlias);

	return normalizeCountryKey(trimmed);
};

/**
 * @param {string} featureCountry
 * @param {string[]} countryFilter
 */
const matchesCountryFilter = (featureCountry, countryFilter) => {
	if (!countryFilter.length) return true;

	const featureKey = normalizeCountryKey(featureCountry);
	return countryFilter.some((filter) => resolveFilterCountryKey(filter) === featureKey);
};

/** Billing SKUs that are not callable checks. Court monitoring is exposed as built-in tools. */
const NON_TOOL_FEATURE_CODES = new Set(["court_monitoring_case_month"]);

/**
 * @param {import("./types").AppFeature} feature
 * @param {import("./types").McpConfig} config
 * @param {Set<string>|null} grantedFeatureCodes
 */
const isEligibleFeature = (feature, config, grantedFeatureCodes = null) => {
	if (!feature?.code || !feature?.url) return false;
	if (NON_TOOL_FEATURE_CODES.has(feature.code)) return false;
	if (feature.legacy) return false;
	if (config.smartCheckOnly && !feature.smartCheckEnabled) return false;
	if (config.codeAllowlist.length && !config.codeAllowlist.includes(feature.code)) return false;
	if (!matchesCountryFilter(feature.country, config.countryFilter)) return false;
	if (config.baseCategoryFilter.length && !config.baseCategoryFilter.includes(feature.baseCategory)) return false;

	if (feature.clientHasAccess === false) return false;

	if (
		feature.clientHasAccess !== true &&
		feature.requiresClientFeature &&
		grantedFeatureCodes &&
		!grantedFeatureCodes.has(feature.code)
	) {
		return false;
	}

	return true;
};

/**
 * @param {import("./types").AppFeature[]} features
 * @param {import("./types").McpConfig} config
 * @param {Set<string>|null} [grantedFeatureCodes]
 */
const filterFeatures = (features, config, grantedFeatureCodes = null) => {
	if (!Array.isArray(features)) return [];
	return features.filter((feature) => isEligibleFeature(feature, config, grantedFeatureCodes));
};

/**
 * Round credit prices so binary float noise (0.09999999999999998) does not leak.
 * Values under one cent keep up to 5 decimal places so a tiny non-zero price
 * does not collapse to 0.
 * @param {unknown} price
 */
const roundCreditPrice = (price) => {
	if (price == null || price === "") return price ?? null;
	const value = Number(price);
	if (!Number.isFinite(value)) return price;
	const decimals = value !== 0 && Math.abs(value) < 0.01 ? 5 : 2;
	const factor = 10 ** decimals;
	return Math.round((value + Number.EPSILON) * factor) / factor;
};

/**
 * @param {import("./types").AppFeature} feature
 */
const toFeatureSummary = (feature) => ({
	code: feature.code,
	name: feature.name,
	description: feature.description,
	country: feature.country,
	baseCategory: feature.baseCategory,
	url: feature.url,
	method: feature.method || "GET",
	smartCheckEnabled: Boolean(feature.smartCheckEnabled),
	price: roundCreditPrice(feature.price),
	smartCheckPrice: roundCreditPrice(feature.smartCheckPrice),
	dependencyCount: Array.isArray(feature.dependencies) ? feature.dependencies.length : 0,
});

module.exports = {
	CATALOG_COUNTRY_NAMES,
	COUNTRY_ISO_ALIASES,
	normalizeCountryKey,
	resolveFilterCountryKey,
	matchesCountryFilter,
	NON_TOOL_FEATURE_CODES,
	isEligibleFeature,
	filterFeatures,
	roundCreditPrice,
	toFeatureSummary,
};
