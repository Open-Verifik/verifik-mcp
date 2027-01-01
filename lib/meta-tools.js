"use strict";

const { toFeatureSummary, matchesCountryFilter } = require("./filters");
const { buildInputSchema } = require("./tool-schema");
const { scrubConfidentialText, scrubConfidentialValue } = require("./confidentiality");

const LIST_CATALOG_TOOL = "verifik_list_catalog";
const GET_FEATURE_TOOL = "verifik_get_feature";

const META_ANNOTATIONS = {
	readOnlyHint: true,
	destructiveHint: false,
	idempotentHint: true,
	openWorldHint: false,
};

const META_TOOL_DEFINITIONS = [
	{
		name: LIST_CATALOG_TOOL,
		title: "List Verifik catalog",
		description:
			"List the identity, vehicle, business, and background-check tools on this account. Free: it does not charge credits. Filter by country, baseCategory, or feature code before calling a paid lookup.",
		annotations: {
			...META_ANNOTATIONS,
			title: "List Verifik catalog",
		},
		inputSchema: {
			type: "object",
			properties: {
				country: {
					type: "string",
					description:
						"Optional comma-separated country filter. Accepts catalog country names (e.g. Colombia), ISO codes (e.g. CO), or world. Matching is case- and accent-insensitive.",
				},
				baseCategory: {
					type: "string",
					description: "Optional comma-separated baseCategory filter.",
				},
				code: {
					type: "string",
					description: "Optional comma-separated feature code allowlist.",
				},
				smartCheckOnly: {
					type: "boolean",
					description: "When true, only return smartCheckEnabled features. Defaults to server config.",
				},
			},
			additionalProperties: false,
		},
	},
	{
		name: GET_FEATURE_TOOL,
		title: "Get Verifik feature",
		description:
			"Return the input schema, country, and credit price for one Verifik feature code. Free: it does not charge credits. Call it before a paid lookup when the tool description is not enough.",
		annotations: {
			...META_ANNOTATIONS,
			title: "Get Verifik feature",
		},
		inputSchema: {
			type: "object",
			properties: {
				code: {
					type: "string",
					description: "AppFeature code (e.g. colombia_api_identity_lookup).",
				},
			},
			required: ["code"],
			additionalProperties: false,
		},
	},
];

const META_TOOL_NAMES = new Set(META_TOOL_DEFINITIONS.map((tool) => tool.name));

const scrubFeatureSummary = (feature) => {
	const summary = toFeatureSummary(feature);
	return {
		...summary,
		name: scrubConfidentialText(summary.name || ""),
		description: scrubConfidentialText(summary.description || ""),
	};
};

/**
 * @param {import("./types").AppFeature[]} features
 * @param {Record<string, unknown>} args
 */
const filterCatalogFeatures = (features, args = {}) => {
	const countryFilter = parseOptionalList(args.country);
	const baseCategoryFilter = parseOptionalList(args.baseCategory);
	const codeFilter = parseOptionalList(args.code);
	const smartCheckOnly =
		args.smartCheckOnly === undefined ? undefined : Boolean(args.smartCheckOnly);

	return features.filter((feature) => {
		if (smartCheckOnly === true && !feature.smartCheckEnabled) return false;
		if (!matchesCountryFilter(feature.country, countryFilter)) return false;
		if (baseCategoryFilter.length && !baseCategoryFilter.includes(feature.baseCategory)) return false;
		if (codeFilter.length && !codeFilter.includes(feature.code)) return false;
		return true;
	});
};

/**
 * @param {import("./catalog").CatalogCache} catalogCache
 * @param {Record<string, unknown>} args
 */
const handleListCatalog = async (catalogCache, args = {}) => {
	const state = await catalogCache.getState();
	const features = filterCatalogFeatures(state.features, args);

	return {
		loadedAt: state.loadedAt,
		source: state.source || "live",
		total: features.length,
		features: features.map(scrubFeatureSummary),
	};
};

/**
 * @param {import("./catalog").CatalogCache} catalogCache
 * @param {Record<string, unknown>} args
 */
const handleGetFeature = async (catalogCache, args = {}) => {
	const code = String(args.code || "").trim();

	if (!code) {
		const error = new Error("code is required.");
		error.toolErrorCode = "ValidationError";
		throw error;
	}

	const feature = catalogCache.findFeatureByCode(code);

	if (!feature) {
		const error = new Error(
			`No catalog feature with code "${code}". Call verifik_list_catalog to see what is loaded.`
		);
		error.toolErrorCode = "NotFound";
		throw error;
	}

	const toolName = catalogCache.state?.registry?.featureCodeToToolName?.get(code) || null;
	const rawDependencies = Array.isArray(feature.dependencies) ? feature.dependencies : [];
	const dependencies = rawDependencies.map((dep) =>
		dep && typeof dep === "object"
			? {
					...dep,
					...(typeof dep.description === "string"
						? { description: scrubConfidentialText(dep.description) }
						: {}),
				}
			: dep
	);

	return {
		...scrubFeatureSummary(feature),
		toolName,
		dependencies,
		inputSchema: scrubConfidentialValue(buildInputSchema(feature)),
	};
};

/**
 * @param {unknown} value
 */
const parseOptionalList = (value) => {
	if (value == null || value === "") return [];
	return String(value)
		.split(",")
		.map((entry) => entry.trim())
		.filter(Boolean);
};

module.exports = {
	LIST_CATALOG_TOOL,
	GET_FEATURE_TOOL,
	META_TOOL_DEFINITIONS,
	META_TOOL_NAMES,
	filterCatalogFeatures,
	handleListCatalog,
	handleGetFeature,
};
