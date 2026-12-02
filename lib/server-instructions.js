"use strict";

/**
 * @param {{ degraded?: { code?: string } | null, state?: { source?: string } | null }} catalogCache
 * @param {{ readOnly?: boolean }} [config]
 */
const buildServerInstructions = (catalogCache, config = {}) => {
	const parts = [
		"Verifik MCP exposes Latin American identity, vehicle, business, and background checks.",
		"Call verifik_list_catalog and verifik_get_feature before a lookup. Both are free and do not charge credits.",
		"Vehicle Reports B2C tools (reports_*) expose public catalog/preview/sandbox demos (reports_list_products, reports_list_packs, reports_preview_plate, reports_get_sandbox_report — free, no token required in stdio) and authenticated report orders (reports_generate_vehicle_report, reports_get_order, reports_list_orders, reports_export_pdf_url, reports_create_share_link, reports_list_vouchers, reports_list_webhooks) with interactive MCP App rendering (ui://reports/vehicle-report.html).",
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
