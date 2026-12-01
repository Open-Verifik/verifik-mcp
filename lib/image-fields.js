"use strict";

const { getFeatureEnrichment, getValidationRule } = require("./field-enrichment");

const BINARY_TYPE_PATTERN = /^(buffer|file|binary|multipart|image|blob|base64)$/i;
const BINARY_FIELD_PATTERN = /^(image|photo|selfie|file|pdf|attachment|biometric)$/i;

const IMAGE_INPUT_RULES = new Set(["document_liveness", "image_input"]);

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
 * @param {string} featureCode
 */
const supportsImageInput = (featureCode) => IMAGE_INPUT_RULES.has(getValidationRule(featureCode));

/**
 * @param {string} featureCode
 * @param {import("./types").AppFeatureDependency} dependency
 */
const isSupportedImageDependency = (featureCode, dependency) => {
	if (!dependency?.field) return false;

	const meta = getFeatureEnrichment(featureCode).fields?.[dependency.field] || {};
	if (meta.imageInput) return true;

	return supportsImageInput(featureCode) && isBinaryDependency(dependency);
};

/**
 * @param {import("./types").AppFeature} feature
 */
const getImageFieldsForFeature = (feature) => {
	const dependencies = Array.isArray(feature?.dependencies) ? feature.dependencies : [];
	const fields = [];

	for (const dependency of dependencies) {
		if (isSupportedImageDependency(feature.code, dependency)) {
			fields.push(dependency.field);
		}
	}

	const enrichmentFields = getFeatureEnrichment(feature.code).fields || {};
	for (const [field, meta] of Object.entries(enrichmentFields)) {
		if (meta.imageInput && !fields.includes(field)) {
			fields.push(field);
		}
	}

	return fields;
};

module.exports = {
	IMAGE_INPUT_RULES,
	supportsImageInput,
	isSupportedImageDependency,
	getImageFieldsForFeature,
};
