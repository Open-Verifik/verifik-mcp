"use strict";

const { createHash } = require("node:crypto");
const {
	resolveFieldEnrichment,
	isHiddenField,
	getValidationRule,
	buildFieldDescription,
	getFeatureEnrichment,
	getRequiredFieldOverrides,
} = require("./field-enrichment");
const { buildToolDescription, buildToolTitle } = require("./description");

const { normalizeToolName } = require("./tool-naming");
const { supportsImageInput } = require("./image-fields");
const { scrubConfidentialText } = require("./confidentiality");

const BINARY_TYPE_PATTERN = /^(buffer|file|binary|multipart|image|blob|base64)$/i;
const BINARY_FIELD_PATTERN = /^(image|photo|selfie|file|pdf|attachment|biometric)$/i;

/**
 * @param {import("./types").AppFeatureDependency} dependency
 */
const mapDependencyType = (dependency) => {
	const type = String(dependency?.type || "String").trim();

	if (/^(number|integer|float|decimal)$/i.test(type)) return "number";
	if (/^(boolean|bool)$/i.test(type)) return "boolean";
	return "string";
};

/**
 * @param {import("./types").AppFeatureDependency} dependency
 */
const isBinaryDependency = (dependency) => {
	const type = String(dependency?.type || "").trim();
	const field = String(dependency?.field || "").trim();

	if (BINARY_TYPE_PATTERN.test(type)) return true;
	if (BINARY_FIELD_PATTERN.test(field) && !/documentType|documentNumber/i.test(field)) return true;
	return false;
};

/**
 * @param {import("./types").AppFeature} feature
 */
const hasUnsupportedDependencies = (feature) => {
	if (supportsImageInput(feature.code)) return false;

	const dependencies = Array.isArray(feature?.dependencies) ? feature.dependencies : [];
	return dependencies.some((dependency) => isBinaryDependency(dependency));
};

/**
 * @param {string} featureCode
 * @param {import("./types").AppFeatureDependency} dependency
 */
const buildDependencyProperty = (featureCode, dependency) => {
	const meta = resolveFieldEnrichment(featureCode, dependency.field);
	const property = {
		type: meta.type || mapDependencyType(dependency),
	};

	const description = buildFieldDescription(meta) || dependency.description;
	if (description) property.description = scrubConfidentialText(description);

	if (dependency.default != null) property.default = dependency.default;
	if (meta.default != null) property.default = meta.default;
	if (Array.isArray(dependency.enum) && dependency.enum.length) property.enum = dependency.enum;
	if (Array.isArray(meta.enum) && meta.enum.length) property.enum = meta.enum;

	const minLength = meta.minLength ?? parseLength(dependency.min);
	const maxLength = meta.maxLength ?? parseLength(dependency.max);

	if (minLength != null) property.minLength = minLength;
	if (maxLength != null) property.maxLength = maxLength;
	if (meta.pattern) property.pattern = meta.pattern;

	return property;
};

/**
 * @param {unknown} value
 */
const parseLength = (value) => {
	if (value == null || value === "") return undefined;
	const parsed = Number(value);
	return Number.isFinite(parsed) ? parsed : undefined;
};

/**
 * @param {import("./types").AppFeature} feature
 */
const buildDocumentLivenessSchema = (feature) => {
	const fields = getFeatureEnrichment(feature.code).fields || {};
	const properties = {};

	for (const [field, meta] of Object.entries(fields)) {
		const property = {
			type: meta.type || "string",
		};

		const description = buildFieldDescription(meta);
		if (description) property.description = scrubConfidentialText(description);
		if (meta.default != null) property.default = meta.default;
		if (meta.enum) property.enum = meta.enum;

		properties[field] = property;
	}

	return {
		type: "object",
		properties,
		required: ["image"],
		additionalProperties: false,
	};
};

/**
 * @param {import("./types").AppFeature} feature
 */
const buildCriminalSearchSchema = (feature) => {
	const dependencies = Array.isArray(feature?.dependencies) ? feature.dependencies : [];
	const properties = {};

	for (const dependency of dependencies) {
		if (!dependency?.field || isHiddenField(dependency.field)) continue;
		properties[dependency.field] = buildDependencyProperty(feature.code, dependency);
	}

	return {
		type: "object",
		description:
			"Provide one of: fullName, or both documentType and documentNumber. dateOfBirth (DD/MM/YYYY) is required for CCPA, CI, CPF, DUI, and CCUY. expirationDate (DD/MM/YYYY) is required for CE, PPT, and PEP.",
		properties,
		additionalProperties: false,
	};
};

/**
 * @param {import("./types").AppFeature} feature
 */
const buildMatrimonioSearchSchema = (feature) => {
	const dependencies = Array.isArray(feature?.dependencies) ? feature.dependencies : [];
	const properties = {};

	for (const dependency of dependencies) {
		if (!dependency?.field || isHiddenField(dependency.field)) continue;
		properties[dependency.field] = buildDependencyProperty(feature.code, dependency);
	}

	return {
		type: "object",
		properties,
		description:
			"Search by one of: (1) serial alone, (2) documentNumber and sexo, or (3) primerNombre, primerApellido, sexo, and fecha (DD/MM/YYYY).",
		additionalProperties: false,
	};
};

/**
 * Flatten mutually exclusive judicial-process search groups. Claude Code rejects
 * top-level anyOf, so the one-of rule stays in the description and runtime validation.
 * @param {import("./types").AppFeature} feature
 */
const buildJudicialProcessSearchSchema = (feature) => {
	const dependencies = Array.isArray(feature?.dependencies) ? feature.dependencies : [];
	const properties = {};

	for (const dependency of dependencies) {
		if (!dependency?.field || isHiddenField(dependency.field)) continue;
		properties[dependency.field] = buildDependencyProperty(feature.code, dependency);
	}

	return {
		type: "object",
		description:
			"Provide one group only: (1) documentType (CC or NIT) and documentNumber, or (2) name and personType (nat or jur). Do not mix the two groups. Optional for both: courtCode, onlyActive, page, and activeWithinDays.",
		properties,
		additionalProperties: false,
	};
};

/**
 * @param {import("./types").AppFeature} feature
 */
const buildInputSchema = (feature) => {
	const validationRule = getValidationRule(feature.code);

	if (validationRule === "document_liveness") return buildDocumentLivenessSchema(feature);
	if (validationRule === "criminal_search") return buildCriminalSearchSchema(feature);
	if (validationRule === "matrimonio_search") return buildMatrimonioSearchSchema(feature);
	if (validationRule === "judicial_process_search") return buildJudicialProcessSearchSchema(feature);

	const dependencies = Array.isArray(feature?.dependencies) ? feature.dependencies : [];
	const properties = {};
	const required = [];

	for (const dependency of dependencies) {
		if (!dependency?.field || isHiddenField(dependency.field)) continue;
		if (isBinaryDependency(dependency) && !supportsImageInput(feature.code)) continue;

		properties[dependency.field] = buildDependencyProperty(feature.code, dependency);

		if (dependency.required) required.push(dependency.field);
	}

	const extraFields = getFeatureEnrichment(feature.code).extraFields || {};
	for (const [field, meta] of Object.entries(extraFields)) {
		if (!field || isHiddenField(field) || properties[field]) continue;
		const property = { type: meta.type || "string" };
		const description = buildFieldDescription(meta);
		if (description) property.description = scrubConfidentialText(description);
		if (meta.default != null) property.default = meta.default;
		if (Array.isArray(meta.enum) && meta.enum.length) property.enum = meta.enum;
		if (meta.minLength != null) property.minLength = meta.minLength;
		if (meta.maxLength != null) property.maxLength = meta.maxLength;
		if (meta.pattern) property.pattern = meta.pattern;
		properties[field] = property;
	}

	const schema = {
		type: "object",
		properties,
		additionalProperties: false,
	};

	for (const field of getRequiredFieldOverrides(feature.code)) {
		if (properties[field] && !required.includes(field)) required.push(field);
	}

	if (required.length) schema.required = required;

	return schema;
};

/**
 * @param {import("./types").AppFeature[]} features
 */
const buildToolRegistry = (features) => {
	const toolNameToFeature = new Map();
	const featureCodeToToolName = new Map();
	const usedNames = new Set();

	for (const feature of features) {
		if (!feature?.code || !feature?.url || hasUnsupportedDependencies(feature)) continue;

		let toolName = normalizeToolName(feature.code);

		if (usedNames.has(toolName)) {
			const suffix = createHash("sha1").update(feature.code).digest("hex").slice(0, 6);
			toolName = `${toolName.slice(0, 121)}_${suffix}`;
		}

		usedNames.add(toolName);
		toolNameToFeature.set(toolName, feature);
		featureCodeToToolName.set(feature.code, toolName);
	}

	return {
		toolNameToFeature,
		featureCodeToToolName,
	};
};

/**
 * @param {unknown} method
 */
const normalizeToolMethod = (method) => String(method || "GET").trim().toUpperCase();

/**
 * @param {unknown} method
 */
const isReadOnlyMethod = (method) => {
	const normalized = normalizeToolMethod(method);
	return normalized === "GET" || normalized === "HEAD";
};

/**
 * @param {unknown} method
 */
const isDestructiveMethod = (method) => normalizeToolMethod(method) === "DELETE";

/**
 * @param {import("./types").AppFeature} feature
 */
const buildToolAnnotations = (feature) => {
	const method = normalizeToolMethod(feature.method);
	const readOnly = isReadOnlyMethod(method);
	const destructive = isDestructiveMethod(method);

	return {
		title: buildToolTitle(feature),
		readOnlyHint: readOnly,
		destructiveHint: destructive,
		idempotentHint: readOnly || destructive || method === "PUT",
		openWorldHint: true,
	};
};

/**
 * @param {import("./types").AppFeature} feature
 * @param {string} toolName
 */
const toMcpToolDefinition = (feature, toolName) => {
	const annotations = buildToolAnnotations(feature);
	const inputSchema = buildInputSchema(feature);

	if (annotations.destructiveHint) {
		inputSchema.properties = inputSchema.properties || {};
		inputSchema.properties.confirm = {
			type: "boolean",
			description: "Must be true to run this destructive action. The server rejects the call otherwise and does not contact Verifik.",
		};
		inputSchema.required = [...(inputSchema.required || []), "confirm"];
	}

	return {
		name: toolName,
		title: annotations.title,
		description: buildToolDescription(feature),
		inputSchema,
		annotations,
	};
};

module.exports = {
	mapDependencyType,
	isBinaryDependency,
	hasUnsupportedDependencies,
	buildInputSchema,
	buildToolRegistry,
	toMcpToolDefinition,
	buildToolAnnotations,
	isReadOnlyMethod,
	isDestructiveMethod,
	normalizeToolName,
};
