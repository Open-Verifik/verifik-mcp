"use strict";

const {
	getValidationRule,
	resolveFieldEnrichment,
	buildFieldDescription,
} = require("./field-enrichment");
const { valueForLengthCheck } = require("./field-normalize");
const { getImageFieldsForFeature, supportsImageInput } = require("./image-fields");
const { validateImageInputShape } = require("./image-input");
const { requiresCollectionId } = require("./face-response-redact");

const DD_MM_YYYY = /^(0[1-9]|[12][0-9]|3[01])\/(0[1-9]|1[0-2])\/\d{4}$/;

const CRIMINAL_DOB_TYPES = new Set(["CCPA", "CI", "CPF", "DUI", "CCUY"]);
const CRIMINAL_EXPEDITION_TYPES = new Set(["CE", "PPT", "PEP"]);

/**
 * @param {unknown} value
 */
const hasValue = (value) => value !== undefined && value !== null && value !== "";

/**
 * @param {unknown} value
 */
const isTruthyBoolean = (value) => value === true || value === "true";

/**
 * @param {Record<string, unknown>} args
 * @param {string} field
 * @param {Record<string, unknown>} meta
 */
const validateStringField = (args, field, meta) => {
	const value = args[field];

	if (!hasValue(value)) return null;

	const text = String(value);
	const measured = valueForLengthCheck(field, text);

	if (meta.minLength != null && measured.length < Number(meta.minLength)) {
		return `${field} must be at least ${meta.minLength} characters (punctuation such as dots or dashes is ignored).`;
	}

	if (meta.maxLength != null && measured.length > Number(meta.maxLength)) {
		return `${field} must be at most ${meta.maxLength} characters (punctuation such as dots or dashes is ignored).`;
	}

	if (meta.pattern) {
		const regex = new RegExp(meta.pattern);
		if (!regex.test(text)) {
			const formatHint = meta.format ? ` Expected format: ${meta.format}.` : "";
			return `${field} has an invalid format.${formatHint}`;
		}
	}

	if (meta.format === "DD/MM/YYYY" && !DD_MM_YYYY.test(text)) {
		return `${field} must be DD/MM/YYYY (example: 01/01/1990).`;
	}

	return null;
};

/**
 * @param {Record<string, unknown>} args
 * @param {import("./types").AppFeature} feature
 * @param {object} inputSchema
 */
const validateRequiredFields = (args, feature, inputSchema) => {
	const required = Array.isArray(inputSchema.required) ? inputSchema.required : [];

	for (const field of required) {
		if (!hasValue(args[field])) {
			const meta = resolveFieldEnrichment(feature.code, field);
			const hint = buildFieldDescription(meta);
			return hint ? `${field} is required. ${hint}` : `${field} is required.`;
		}
	}

	return null;
};

/**
 * @param {Record<string, unknown>} args
 * @param {import("./types").AppFeature} feature
 * @param {object} inputSchema
 */
const validateFieldConstraints = (args, feature, inputSchema) => {
	const properties = inputSchema.properties || {};

	for (const [field, schema] of Object.entries(properties)) {
		if (!hasValue(args[field])) continue;

		if (schema.enum && !schema.enum.includes(args[field])) {
			return `${field} must be one of: ${schema.enum.join(", ")}.`;
		}

		if (schema.type === "number" && Number.isNaN(Number(args[field]))) {
			return `${field} must be a number.`;
		}

		if (schema.type === "boolean" && typeof args[field] !== "boolean") {
			return `${field} must be true or false.`;
		}

		if (schema.type === "string") {
			const meta = resolveFieldEnrichment(feature.code, field);
			const error = validateStringField(args, field, { ...meta, ...schema });
			if (error) return error;
		}
	}

	return null;
};

/**
 * @param {Record<string, unknown>} args
 */
const validateCriminalSearch = (args) => {
	const fullName = hasValue(args.fullName);
	const documentType = hasValue(args.documentType);
	const documentNumber = hasValue(args.documentNumber);

	if (!fullName && !(documentType && documentNumber)) {
		return "Provide fullName, or both documentType and documentNumber.";
	}

	if (!fullName) {
		if (!documentType) return "documentType is required when searching by document.";
		if (!documentNumber) return "documentNumber is required when searching by document.";
	}

	if (documentType && CRIMINAL_DOB_TYPES.has(String(args.documentType)) && !hasValue(args.dateOfBirth)) {
		return `dateOfBirth is required for documentType ${args.documentType}. Format: DD/MM/YYYY.`;
	}

	if (
		documentType &&
		CRIMINAL_EXPEDITION_TYPES.has(String(args.documentType)) &&
		!hasValue(args.expirationDate)
	) {
		return `expirationDate is required for documentType ${args.documentType}. Format: DD/MM/YYYY.`;
	}

	if (hasValue(args.dateOfBirth) && !DD_MM_YYYY.test(String(args.dateOfBirth))) {
		return "dateOfBirth must be DD/MM/YYYY (example: 01/01/1990).";
	}

	if (hasValue(args.expirationDate) && !DD_MM_YYYY.test(String(args.expirationDate))) {
		return "expirationDate must be DD/MM/YYYY (example: 01/01/2024).";
	}

	return null;
};

/**
 * @param {Record<string, unknown>} args
 */
const validateMatrimonioSearch = (args) => {
	const hasSerial = hasValue(args.serial);
	const hasDocument = hasValue(args.documentNumber);
	const hasName =
		hasValue(args.primerNombre) &&
		hasValue(args.primerApellido) &&
		hasValue(args.sexo) &&
		hasValue(args.fecha);

	if (!hasSerial && !hasDocument && !hasName) {
		return "Provide serial, or documentNumber with sexo, or primerNombre + primerApellido + sexo + fecha.";
	}

	if (hasDocument && !hasValue(args.sexo)) {
		return "sexo is required when searching by documentNumber.";
	}

	if (hasName && !DD_MM_YYYY.test(String(args.fecha))) {
		return "fecha must be DD/MM/YYYY (example: 15/06/2010).";
	}

	return null;
};

/**
 * @param {Record<string, unknown>} args
 */
const validateJudicialProcessSearch = (args) => {
	const hasDocument = hasValue(args.documentType) || hasValue(args.documentNumber);
	const hasName = hasValue(args.name) || hasValue(args.personType);

	if (hasDocument && hasName) {
		return "Send either documentType and documentNumber, or name and personType. Do not mix the two groups.";
	}

	if (hasName) {
		if (!hasValue(args.name) || !hasValue(args.personType)) {
			return "name and personType are both required when searching by name.";
		}
		return null;
	}

	if (!hasValue(args.documentType) || !hasValue(args.documentNumber)) {
		return "Provide documentType and documentNumber, or name and personType.";
	}

	return null;
};

/**
 * @param {Record<string, unknown>} args
 */
const validateTybaProcessSearch = (args) => {
	const includeDetail = args.includeDetail === true || args.includeDetail === "true";
	if (includeDetail && !hasValue(args.radicado)) {
		return "radicado is required when includeDetail is true.";
	}
	return null;
};

/**
 * @param {Record<string, unknown>} args
 * @param {import("./types").AppFeature} feature
 */
const validateImageInputFields = (args, feature) => {
	if (requiresCollectionId(feature.code) && !hasValue(args.collection_id)) {
		return "collection_id is required to scope face search to your own collection.";
	}

	for (const field of getImageFieldsForFeature(feature)) {
		const value = args[field];
		const isRequired =
			field === "image" ||
			feature.dependencies?.some((dep) => dep.field === field && dep.required);

		if (!hasValue(value)) {
			if (isRequired) {
				return `${field} is required. Provide a base64-encoded JPEG/PNG string or a public https:// image URL.`;
			}
			continue;
		}

		const shapeError = validateImageInputShape(field, String(value));
		if (shapeError) return shapeError.message;
	}

	return null;
};

const validateDocumentLiveness = (args) => {
	if (!hasValue(args.image)) {
		return "image is required. Provide a base64-encoded JPEG/PNG string or a public HTTPS URL.";
	}

	const shapeError = validateImageInputShape("image", String(args.image));
	if (shapeError) return shapeError.message;

	const validations = [
		"validateScreenReplay",
		"validatePrintedCopy",
		"validatePortraitSubstitution",
		"validateDigitalManipulation",
	];

	if (!validations.some((field) => isTruthyBoolean(args[field]))) {
		return "Enable at least one validation: validateScreenReplay, validatePrintedCopy, validatePortraitSubstitution, or validateDigitalManipulation.";
	}

	return null;
};

/**
 * @param {Record<string, unknown>} args
 * @param {import("./types").AppFeature} feature
 * @param {object} inputSchema
 */
const validateToolArgs = (args, feature, inputSchema) => {
	const params = args && typeof args === "object" ? args : {};

	const requiredError = validateRequiredFields(params, feature, inputSchema);
	if (requiredError) return requiredError;

	const constraintError = validateFieldConstraints(params, feature, inputSchema);
	if (constraintError) return constraintError;

	const rule = getValidationRule(feature.code);

	if (rule === "criminal_search") return validateCriminalSearch(params);
	if (rule === "matrimonio_search") return validateMatrimonioSearch(params);
	if (rule === "judicial_process_search") return validateJudicialProcessSearch(params);
	if (rule === "tyba_process_search") return validateTybaProcessSearch(params);
	if (rule === "document_liveness") return validateDocumentLiveness(params);
	if (rule === "image_input" || supportsImageInput(feature.code)) return validateImageInputFields(params, feature);

	return null;
};

module.exports = {
	validateToolArgs,
	validateCriminalSearch,
	validateMatrimonioSearch,
	validateJudicialProcessSearch,
	validateTybaProcessSearch,
	validateDocumentLiveness,
	validateImageInputFields,
};
