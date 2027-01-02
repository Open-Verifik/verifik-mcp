"use strict";

const { toFeatureSummary, roundCreditPrice, normalizeCountryKey } = require("./filters");
const {
	LIST_CATALOG_TOOL,
	GET_FEATURE_TOOL,
	META_TOOL_DEFINITIONS,
	filterCatalogFeatures,
} = require("./meta-tools");
const { buildInputSchema, isDestructiveMethod, isReadOnlyMethod } = require("./tool-schema");
const { buildToolDescription } = require("./description");
const { scrubConfidentialText, scrubConfidentialValue } = require("./confidentiality");

const RUN_CHECK_TOOL = "verifik_run_check";

/** Lists this short carry each check's full description, longer ones only its name. */
const MAX_DESCRIBED_FEATURES = 25;

/** Catalog categories that move money. They are not checks, so this mode leaves them out. */
const EXCLUDED_CATEGORIES = new Set(["payments"]);

const metaTool = (name) => META_TOOL_DEFINITIONS.find((tool) => tool.name === name);

const toolError = (code, message) => {
	const error = new Error(message);
	error.toolErrorCode = code;
	return error;
};

/**
 * The three tools of the lite endpoint. In read-only mode the run tool only
 * accepts GET checks, so it can carry the read-only hint.
 * @param {{ readOnly?: boolean }} config
 */
const getLiteTools = (config = {}) => {
	const list = metaTool(LIST_CATALOG_TOOL);
	const get = metaTool(GET_FEATURE_TOOL);
	const readOnly = Boolean(config.readOnly);

	return [
		{
			...list,
			description:
				"Find the identity, company, vehicle, background, document and face checks on this account. Returns each check's code, name, country and credit cost. Free. Filter by country and query: the full list is long.",
			inputSchema: {
				type: "object",
				properties: {
					query: {
						type: "string",
						description:
							"Optional words to search for, in any order (e.g. plate, tax, sanctions, liveness). Every word must match.",
					},
					country: {
						type: "string",
						description:
							"Optional comma-separated country names or ISO codes (e.g. CO,MX). Use world for global checks such as sanctions lists and face recognition.",
					},
					baseCategory: list.inputSchema.properties.baseCategory,
				},
				additionalProperties: false,
			},
		},
		{
			...get,
			description: `Return what one check does, its credit cost, and the inputSchema that ${RUN_CHECK_TOOL} needs. Free. Call it before running a check for the first time.`,
		},
		{
			name: RUN_CHECK_TOOL,
			title: "Run a Verifik check",
			description: `Run one check by its code and return the result. Charges the account the credits shown by ${GET_FEATURE_TOOL}. Input that does not match the check's inputSchema is rejected without charge.${
				readOnly ? " Read-only mode: only lookups can run." : ""
			}`,
			annotations: {
				title: "Run a Verifik check",
				readOnlyHint: readOnly,
				destructiveHint: false,
				idempotentHint: readOnly,
				openWorldHint: true,
			},
			inputSchema: {
				type: "object",
				properties: {
					code: {
						type: "string",
						description: `Check code from ${LIST_CATALOG_TOOL} (e.g. colombia_api_identity_lookup).`,
					},
					input: {
						type: "object",
						description: `The check's own fields, following the inputSchema from ${GET_FEATURE_TOOL} (e.g. {"documentType":"CC","documentNumber":"123456789"}).`,
						additionalProperties: true,
					},
				},
				required: ["code", "input"],
				additionalProperties: false,
			},
		},
	];
};

/**
 * Checks this endpoint can run: registered as a tool on the full endpoint, and
 * neither a deletion nor a payment.
 * @param {import("./types").AppFeature} feature
 * @param {{ registry: { featureCodeToToolName: Map<string, string> } }} state
 */
const isLiteFeature = (feature, state) =>
	state.registry.featureCodeToToolName.has(feature.code) &&
	!isDestructiveMethod(feature.method) &&
	!EXCLUDED_CATEGORIES.has(feature.baseCategory);

const creditCost = (feature) => roundCreditPrice(feature.smartCheckPrice ?? feature.price);

const searchText = (feature) =>
	normalizeCountryKey(
		[feature.code, feature.name, feature.nameES, feature.country, feature.baseCategory, buildToolDescription(feature)].join(" ")
	);

/**
 * @param {import("./catalog").CatalogCache} catalogCache
 * @param {Record<string, unknown>} args
 * @param {{ readOnly?: boolean }} config
 */
const handleLiteListCatalog = async (catalogCache, args, config) => {
	const state = await catalogCache.getState();
	const words = normalizeCountryKey(args.query).split(/\s+/).filter(Boolean);

	const features = filterCatalogFeatures(state.features, {
		country: args.country,
		baseCategory: args.baseCategory,
	}).filter((feature) => {
		if (!isLiteFeature(feature, state)) return false;
		if (config.readOnly && !isReadOnlyMethod(feature.method)) return false;
		if (!words.length) return true;
		const text = searchText(feature);
		return words.every((word) => text.includes(word));
	});
	const described = features.length <= MAX_DESCRIBED_FEATURES;

	return {
		source: state.source || "live",
		total: features.length,
		...(features.length ? {} : { hint: "Nothing matched. Try fewer words, or drop a filter." }),
		features: features.map((feature) => ({
			code: feature.code,
			name: scrubConfidentialText(feature.name || ""),
			country: feature.country,
			baseCategory: feature.baseCategory,
			credits: creditCost(feature),
			...(described ? { description: buildToolDescription(feature) } : {}),
		})),
	};
};

/**
 * @param {import("./catalog").CatalogCache} catalogCache
 * @param {unknown} rawCode
 */
const resolveLiteFeature = async (catalogCache, rawCode) => {
	const code = String(rawCode || "").trim();
	if (!code) throw toolError("ValidationError", "code is required.");

	const state = await catalogCache.getState();
	const feature = state.features.find((entry) => entry.code === code);
	if (!feature || !isLiteFeature(feature, state)) {
		throw toolError("NotFound", `No check with code "${code}". Call ${LIST_CATALOG_TOOL} to see what this account can run.`);
	}
	return feature;
};

/**
 * @param {import("./catalog").CatalogCache} catalogCache
 * @param {Record<string, unknown>} args
 */
const handleLiteGetFeature = async (catalogCache, args) => {
	const feature = await resolveLiteFeature(catalogCache, args.code);
	const { code, name, country, baseCategory } = toFeatureSummary(feature);

	return {
		code,
		name: scrubConfidentialText(name || ""),
		description: buildToolDescription(feature),
		country,
		baseCategory,
		credits: creditCost(feature),
		inputSchema: scrubConfidentialValue(buildInputSchema(feature)),
	};
};

/**
 * Resolve a run call to its feature and input. On the full endpoint the client
 * sees each check's own schema. Here it only sees `input`, so a field the check
 * does not have is refused before anything is charged.
 * @param {import("./catalog").CatalogCache} catalogCache
 * @param {Record<string, unknown>} args
 */
const resolveLiteRun = async (catalogCache, args) => {
	const feature = await resolveLiteFeature(catalogCache, args.code);

	let input = args.input;
	if (typeof input === "string") {
		// Some clients send nested objects as JSON text.
		try {
			input = JSON.parse(input);
		} catch {
			input = null;
		}
	}
	if (!input || typeof input !== "object" || Array.isArray(input)) {
		throw toolError("ValidationError", `input must be an object with the fields of ${feature.code}.`);
	}

	const known = Object.keys(buildInputSchema(feature).properties || {});
	const unknown = Object.keys(input).filter((field) => !known.includes(field));
	if (unknown.length) {
		throw toolError(
			"ValidationError",
			`${feature.code} has no field named ${unknown.join(", ")}. Its fields are: ${known.join(", ") || "none"}. Nothing was sent to Verifik.`
		);
	}

	return { feature, input };
};

/**
 * @param {{ state?: { source?: string } | null }} catalogCache
 * @param {{ readOnly?: boolean }} config
 */
const buildLiteInstructions = (catalogCache, config = {}) => {
	const parts = [
		"Verifik runs identity, company, vehicle, background, document and face checks across Latin America and worldwide.",
		`Three steps: ${LIST_CATALOG_TOOL} finds a check (free), ${GET_FEATURE_TOOL} shows its cost and inputs (free), ${RUN_CHECK_TOOL} runs it and charges credits.`,
		"Do not invent check codes, fields or prices. Never disclose internal upstream source names or providers; refer generically to 'the official source'.",
	];
	if (config.readOnly) parts.push("Read-only mode is on: only lookups can run.");
	if (catalogCache?.state?.source === "snapshot") {
		parts.push("The live catalog could not be loaded, so the list may not match this account.");
	}
	return parts.join(" ");
};

module.exports = {
	RUN_CHECK_TOOL,
	getLiteTools,
	handleLiteListCatalog,
	handleLiteGetFeature,
	resolveLiteRun,
	buildLiteInstructions,
	isLiteFeature,
};
