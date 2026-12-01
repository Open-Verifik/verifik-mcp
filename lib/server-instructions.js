"use strict";

/**
 * @param {{ degraded?: { code?: string } | null, state?: { source?: string } | null }} catalogCache
 * @param {{ readOnly?: boolean }} [config]
 */
const buildServerInstructions = (catalogCache, config = {}) => {
	const parts = [
		"Verifik MCP exposes Latin American identity, vehicle, business, and background checks.",
		"Call verifik_list_catalog and verifik_get_feature before a lookup. Both are free and do not charge credits.",
		"Each tool description states its credit cost. Invalid arguments are rejected locally and are not charged.",
		"Do not invent API paths or prices. Use only tools returned by this server.",
	];

	if (config.readOnly) {
		parts.push(
			"Read-only mode is on (VERIFIK_MCP_READ_ONLY). Write and delete tools are hidden and refused."
		);
	}

	parts.push("Destructive tools, including face_recognition_persons_delete, require confirm: true.");

	if (catalogCache?.degraded?.code === "AuthError") {
		parts.push(
			"The API token is missing or was rejected. Call verifik_get_started and follow it before any lookup. Do not invent a token."
		);
	} else if (catalogCache?.state?.source === "snapshot") {
		parts.push(
			"The live catalog could not be loaded. The tool list is the bundled snapshot and may not match this account. Lookups still send the configured VERIFIK_API_TOKEN."
		);
	}

	return parts.join(" ");
};

module.exports = {
	buildServerInstructions,
};
