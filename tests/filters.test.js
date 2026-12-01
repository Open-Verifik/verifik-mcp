"use strict";

const { describe, it } = require("node:test");
const assert = require("node:assert/strict");

const {
	filterFeatures,
	isEligibleFeature,
	matchesCountryFilter,
	normalizeCountryKey,
	resolveFilterCountryKey,
	roundCreditPrice,
	toFeatureSummary,
	CATALOG_COUNTRY_NAMES,
	COUNTRY_ISO_ALIASES,
} = require("../lib/filters");

const baseConfig = {
	apiBase: "https://api.verifik.co",
	token: "token",
	smartCheckOnly: true,
	countryFilter: [],
	baseCategoryFilter: [],
	codeAllowlist: [],
	catalogRefreshMs: 0,
};

describe("filters", () => {
	it("filters by smartCheckEnabled when smartCheckOnly is true", () => {
		const features = [
			{ code: "enabled", url: "v2/a", smartCheckEnabled: true, country: "world" },
			{ code: "disabled", url: "v2/b", smartCheckEnabled: false, country: "world" },
		];

		const filtered = filterFeatures(features, baseConfig);
		assert.deepEqual(filtered.map((feature) => feature.code), ["enabled"]);
	});

	it("applies country and code allowlists", () => {
		const features = [
			{ code: "co_a", url: "v2/a", smartCheckEnabled: true, country: "Colombia" },
			{ code: "world_b", url: "v2/b", smartCheckEnabled: true, country: "world" },
		];

		const filtered = filterFeatures(features, {
			...baseConfig,
			countryFilter: ["Colombia"],
			codeAllowlist: ["co_a"],
		});

		assert.deepEqual(filtered.map((feature) => feature.code), ["co_a"]);
		assert.equal(isEligibleFeature({ code: "x", url: "v2/x" }, baseConfig), false);
	});

	it("excludes legacy features", () => {
		const features = [
			{ code: "current", url: "v2/a", legacy: false, country: "world" },
			{ code: "old", url: "v2/b", legacy: true, country: "world" },
		];

		const filtered = filterFeatures(features, { ...baseConfig, smartCheckOnly: false });
		assert.deepEqual(filtered.map((feature) => feature.code), ["current"]);
	});

	it("matches country filters case- and accent-insensitively", () => {
		const features = [
			{ code: "co", url: "v2/co/a", smartCheckEnabled: true, country: "Colombia" },
			{ code: "do", url: "v2/do/a", smartCheckEnabled: true, country: "República Dominicana" },
			{ code: "world", url: "v2/dea", smartCheckEnabled: true, country: "world" },
		];

		const colombiaVariants = filterFeatures(features, {
			...baseConfig,
			countryFilter: ["colombia"],
		});
		assert.deepEqual(colombiaVariants.map((f) => f.code), ["co"]);

		const dominicanVariants = filterFeatures(features, {
			...baseConfig,
			countryFilter: ["republica dominicana"],
		});
		assert.deepEqual(dominicanVariants.map((f) => f.code), ["do"]);

		const worldVariants = filterFeatures(features, {
			...baseConfig,
			countryFilter: ["WORLD"],
		});
		assert.deepEqual(worldVariants.map((f) => f.code), ["world"]);
	});

	it("accepts ISO 3166-1 alpha-2 country codes as filter aliases", () => {
		const features = [
			{ code: "co", url: "v2/co/a", smartCheckEnabled: true, country: "Colombia" },
			{ code: "mx", url: "v2/mx/a", smartCheckEnabled: true, country: "Mexico" },
			{ code: "us", url: "v2/usa/a", smartCheckEnabled: true, country: "United States" },
		];

		const filtered = filterFeatures(features, {
			...baseConfig,
			countryFilter: ["CO", "MX"],
		});

		assert.deepEqual(filtered.map((f) => f.code).sort(), ["co", "mx"]);
	});

	it("normalizes country keys for comparison", () => {
		assert.equal(normalizeCountryKey("República Dominicana"), "republica dominicana");
		assert.equal(resolveFilterCountryKey("DO"), "republica dominicana");
		assert.equal(resolveFilterCountryKey("co"), "colombia");
		assert.ok(matchesCountryFilter("Colombia", ["CO"]));
		assert.ok(matchesCountryFilter("República Dominicana", ["republica dominicana"]));
		assert.ok(!matchesCountryFilter("Colombia", ["MX"]));
	});

	it("documents all catalog country names and ISO aliases", () => {
		assert.equal(CATALOG_COUNTRY_NAMES.length, 22);
		assert.equal(Object.keys(COUNTRY_ISO_ALIASES).length, 21);
		assert.equal(COUNTRY_ISO_ALIASES.DO, "República Dominicana");
	});

	it("filters requiresClientFeature tools without a client grant", () => {
		const features = [
			{
				code: "restricted",
				url: "v2/restricted",
				smartCheckEnabled: true,
				requiresClientFeature: true,
			},
			{
				code: "open",
				url: "v2/open",
				smartCheckEnabled: true,
				requiresClientFeature: false,
			},
		];

		const granted = new Set(["open"]);
		const filtered = filterFeatures(features, baseConfig, granted);

		assert.deepEqual(filtered.map((feature) => feature.code), ["open"]);
	});

	it("rounds float noise in catalog prices to 2 decimals", () => {
		assert.equal(roundCreditPrice(0.09999999999999998), 0.1);
		assert.equal(roundCreditPrice(0.3), 0.3);
		assert.equal(roundCreditPrice(1), 1);
		assert.equal(roundCreditPrice(0.00001), 0.00001);

		const summary = toFeatureSummary({
			code: "colombia_api_identity_lookup",
			name: "Cedula",
			country: "Colombia",
			url: "v2/co/cedula",
			price: 0.09999999999999998,
			smartCheckPrice: 0.09999999999999998,
		});

		assert.equal(summary.price, 0.1);
		assert.equal(summary.smartCheckPrice, 0.1);
	});
});
