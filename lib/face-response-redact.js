"use strict";

const COLLECTION_SCOPED_FEATURES = new Set([
	"face_recognition_detect",
	"face_recognition_detect_face",
	"face_recognition_search_live_face",
	"face_recognition_search_active_user",
]);

const COLLECTION_ID_REQUIRED_FEATURES = new Set([
	"face_recognition_detect",
	"face_recognition_search_live_face",
	"face_recognition_search_active_user",
]);

const MATCHED_PERSON_ARRAY_KEYS = new Set(["persons", "search", "matches", "hits", "results"]);

const SENSITIVE_SCALAR_KEYS = new Set([
	"name",
	"names",
	"firstName",
	"lastName",
	"fullName",
	"primerNombre",
	"primerApellido",
	"segundoNombre",
	"segundoApellido",
	"date_of_birth",
	"dateOfBirth",
	"dob",
	"notes",
	"note",
	"thumbnail",
	"thumbnails",
	"image",
	"images",
	"photo",
	"selfie",
	"gallery",
	"probe",
	"nationality",
	"gender",
	"collections",
]);

/**
 * @param {string} featureCode
 */
const requiresCollectionId = (featureCode) => COLLECTION_ID_REQUIRED_FEATURES.has(featureCode);

/**
 * @param {string} featureCode
 */
const isCollectionScopedFeature = (featureCode) => COLLECTION_SCOPED_FEATURES.has(featureCode);

/**
 * @param {unknown} value
 */
const hasCollectionId = (value) => {
	if (value === undefined || value === null) return false;
	return String(value).trim() !== "";
};

/**
 * @param {unknown} value
 * @param {string} [parentKey]
 */
const redactSensitiveValue = (value, parentKey = "") => {
	if (Array.isArray(value)) {
		if (MATCHED_PERSON_ARRAY_KEYS.has(parentKey)) return [];
		return value.map((entry) => redactSensitiveValue(entry, parentKey));
	}

	if (!value || typeof value !== "object") return value;

	const redacted = {};

	for (const [key, entry] of Object.entries(value)) {
		if (MATCHED_PERSON_ARRAY_KEYS.has(key)) {
			redacted[key] = [];
			continue;
		}

		if (SENSITIVE_SCALAR_KEYS.has(key)) continue;

		redacted[key] = redactSensitiveValue(entry, key);
	}

	return redacted;
};

/**
 * @param {string} featureCode
 * @param {unknown} data
 * @param {Record<string, unknown>} [requestArgs]
 */
const redactCollectionScopedResponse = (featureCode, data, requestArgs = {}) => {
	if (!isCollectionScopedFeature(featureCode)) return data;
	if (hasCollectionId(requestArgs.collection_id)) return data;

	return redactSensitiveValue(data);
};

module.exports = {
	COLLECTION_SCOPED_FEATURES,
	COLLECTION_ID_REQUIRED_FEATURES,
	MATCHED_PERSON_ARRAY_KEYS,
	SENSITIVE_SCALAR_KEYS,
	requiresCollectionId,
	isCollectionScopedFeature,
	hasCollectionId,
	redactCollectionScopedResponse,
	redactSensitiveValue,
};
