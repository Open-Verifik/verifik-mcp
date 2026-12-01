#!/usr/bin/env node
/**
 * Generate docs/endpoints.md from data/catalog-snapshot.json.
 * Run: node scripts/generate-endpoints-doc.mjs
 */

import { readFileSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { createRequire } from "node:module";

const __dirname = dirname(fileURLToPath(import.meta.url));
const root = join(__dirname, "..");
const require = createRequire(import.meta.url);

const { normalizeToolName } = require("../lib/tool-naming");
const { buildToolRegistry, hasUnsupportedDependencies } = require("../lib/tool-schema");

const snapshot = JSON.parse(readFileSync(join(root, "data/catalog-snapshot.json"), "utf8"));

const features = snapshot.features.filter((f) => !f.legacy && f.url);
const registry = buildToolRegistry(features);

const slugify = (country) =>
	String(country)
		.toLowerCase()
		.normalize("NFD")
		.replace(/[\u0300-\u036f]/g, "")
		.replace(/[^a-z0-9]+/g, "-")
		.replace(/^-+|-+$/g, "");

const formatPrice = (price) => {
	if (price == null || price === "") return "—";
	const num = Number(price);
	return Number.isFinite(num) ? `$${num.toFixed(2)}` : String(price);
};

const formatMethodPath = (feature) => {
	const method = String(feature.method || "GET").toUpperCase();
	const path = String(feature.url || "").replace(/^\/+/, "");
	return `\`${method}\` \`${path}\``;
};

const byCountry = new Map();
for (const feature of features) {
	const country = feature.country || "unknown";
	if (!byCountry.has(country)) byCountry.set(country, []);
	byCountry.get(country).push(feature);
}

const sortedCountries = [...byCountry.keys()].sort((a, b) => {
	if (a === "world") return 1;
	if (b === "world") return -1;
	return a.localeCompare(b);
});

const lines = [
	"# Verifik MCP endpoint catalog",
	"",
	`Generated from \`data/catalog-snapshot.json\` (${features.length} non-legacy endpoints).`,
	"Regenerate with:",
	"",
	"```bash",
	"node scripts/generate-endpoints-doc.mjs",
	"```",
	"",
	"Each row is one MCP tool when your account has access. Prices are per successful API call (USD credits).",
	"",
];

for (const country of sortedCountries) {
	const countryFeatures = byCountry.get(country);
	const anchor = slugify(country);
	const displayName = country === "world" ? "Worldwide" : country;

	lines.push(`## ${displayName} {#${anchor}}`);
	lines.push("");
	lines.push(`**${countryFeatures.length}** endpoints.`);
	lines.push("");

	const byCategory = new Map();
	for (const feature of countryFeatures) {
		const category = feature.baseCategory || "other";
		if (!byCategory.has(category)) byCategory.set(category, []);
		byCategory.get(category).push(feature);
	}

	const sortedCategories = [...byCategory.keys()].sort();

	for (const category of sortedCategories) {
		const categoryFeatures = byCategory.get(category).sort((a, b) =>
			String(a.name).localeCompare(String(b.name))
		);

		lines.push(`### ${category.replace(/_/g, " ")}`);
		lines.push("");
		lines.push("| Tool | Description | Method & path | Price |");
		lines.push("| --- | --- | --- | --- |");

		for (const feature of categoryFeatures) {
			const toolName = registry.featureCodeToToolName.get(feature.code) || normalizeToolName(feature.code);
			const supported = !hasUnsupportedDependencies(feature);
			const toolCell = supported ? `\`${toolName}\`` : `~~${toolName}~~ *(binary upload — not exposed via MCP)*`;
			const description = String(feature.name || feature.code).replace(/\|/g, "\\|");
			lines.push(`| ${toolCell} | ${description} | ${formatMethodPath(feature)} | ${formatPrice(feature.price)} |`);
		}

		lines.push("");
	}
}

const outputPath = join(root, "docs/endpoints.md");
writeFileSync(outputPath, lines.join("\n"));
console.log(`Wrote ${outputPath} (${features.length} endpoints across ${sortedCountries.length} countries)`);
