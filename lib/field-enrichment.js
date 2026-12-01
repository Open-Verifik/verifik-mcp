"use strict";

const path = require("node:path");

/** @type {import("./field-enrichment.types")} */
const enrichmentData = require(path.join(__dirname, "..", "data", "field-enrichment.json"));

/**
 * @param {string} featureCode
 */
const getFeatureEnrichment = (featureCode) => {
	return enrichmentData.features[featureCode] || {};
};

/**
 * @param {string} fieldName
 */
const getDefaultFieldEnrichment = (fieldName) => {
	return enrichmentData.defaultFields[fieldName] || {};
};

/**
 * @param {string} featureCode
 * @param {string} fieldName
 */
const resolveFieldEnrichment = (featureCode, fieldName) => {
	const featureFields = getFeatureEnrichment(featureCode).fields || {};
	const featureField = featureFields[fieldName] || {};
	const defaultField = getDefaultFieldEnrichment(fieldName);

	return {
		...defaultField,
		...featureField,
	};
};

/**
 * @param {string} featureCode
 */
const getToolNameOverride = (featureCode) => {
	return enrichmentData.toolNameOverrides[featureCode] || null;
};

/**
 * @param {string} featureCode
 */
const getRequestOverride = (featureCode) => {
	return enrichmentData.requestOverrides[featureCode] || null;
};

/**
 * @param {string} featureCode
 */
const getParameterAliases = (featureCode) => {
	return enrichmentData.parameterAliases[featureCode] || {};
};

/**
 * @param {string} fieldName
 */
const isHiddenField = (fieldName) => {
	return enrichmentData.hiddenFields.includes(fieldName);
};

/**
 * @param {string} featureCode
 */
const getValidationRule = (featureCode) => {
	const feature = getFeatureEnrichment(featureCode);
	return feature.validation || null;
};

/**
 * @param {string} fieldMeta
 */
const buildFieldDescription = (fieldMeta) => {
	if (!fieldMeta?.description) return undefined;

	const parts = [fieldMeta.description];

	if (fieldMeta.format) {
		parts.push(`Format: ${fieldMeta.format}.`);
	}

	if (fieldMeta.example) {
		parts.push(`Example: ${fieldMeta.example}.`);
	}

	if (Array.isArray(fieldMeta.enum) && fieldMeta.enum.length) {
		parts.push(`Allowed values: ${fieldMeta.enum.join(", ")}.`);
	}

	return parts.join(" ");
};

/**
 * @param {string} featureCode
 */
const getDescriptionNote = (featureCode) => {
	const feature = getFeatureEnrichment(featureCode);
	return feature.descriptionNote || null;
};

/**
 * @param {string} featureCode
 */
const getRequiredFieldOverrides = (featureCode) => {
	const feature = getFeatureEnrichment(featureCode);
	return Array.isArray(feature.requiredFields) ? feature.requiredFields : [];
};

module.exports = {
	enrichmentData,
	getFeatureEnrichment,
	getDefaultFieldEnrichment,
	resolveFieldEnrichment,
	getToolNameOverride,
	getRequestOverride,
	getParameterAliases,
	isHiddenField,
	getValidationRule,
	buildFieldDescription,
	getDescriptionNote,
	getRequiredFieldOverrides,
};
