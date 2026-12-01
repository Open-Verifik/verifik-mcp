"use strict";

const { createHash } = require("node:crypto");
const { getToolNameOverride } = require("./field-enrichment");

const TOOL_NAME_REGEX = /^[a-z][a-z0-9_]{0,127}$/;

/**
 * Normalize a catalog feature code into a stable MCP tool name.
 * @param {string} code
 */
const normalizeToolName = (code) => {
	const override = getToolNameOverride(code);
	if (override) return override;

	const raw = String(code || "")
		.trim()
		.toLowerCase()
		.replace(/-/g, "_")
		.replace(/[^a-z0-9_]+/g, "_")
		.replace(/_+/g, "_")
		.replace(/^_+|_+$/g, "");

	if (!raw) return "verifik_feature";

	if (raw.length <= 128 && TOOL_NAME_REGEX.test(raw)) return raw;

	const hash = createHash("sha1").update(String(code)).digest("hex").slice(0, 8);
	const prefix = raw.slice(0, 119).replace(/_+$/g, "");
	return `${prefix}_${hash}`;
};

/**
 * @param {import("./types").AppFeature[]} features
 */
const buildToolNameMapping = (features) => {
	const mapping = new Map();

	for (const feature of features) {
		if (!feature?.code) continue;
		mapping.set(feature.code, normalizeToolName(feature.code));
	}

	return mapping;
};

module.exports = {
	normalizeToolName,
	buildToolNameMapping,
	TOOL_NAME_REGEX,
};
