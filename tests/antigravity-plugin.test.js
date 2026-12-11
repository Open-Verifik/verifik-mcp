"use strict";

const { describe, it } = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");

const { RESTRICTED_SOURCE_PATTERNS } = require("../lib/confidentiality");

const PLUGIN_ROOT = path.join(__dirname, "../antigravity-plugin");
const ALLOWED_MANIFEST_KEYS = new Set([
	"name",
	"displayName",
	"version",
	"description",
	"logo",
	"suggestedPrompts",
	"author",
	"homepage",
	"repository",
	"disabled",
]);

describe("Antigravity plugin bundle", () => {
	it("ships a spec-compliant plugin.json with only supported top-level keys", () => {
		const manifest = JSON.parse(fs.readFileSync(path.join(PLUGIN_ROOT, "plugin.json"), "utf8"));
		for (const key of Object.keys(manifest)) {
			assert.ok(ALLOWED_MANIFEST_KEYS.has(key), `Unexpected top-level key in plugin.json: ${key}`);
		}
		assert.equal(manifest.name, "verifik");
		assert.equal(manifest.displayName, "Verifik");
		assert.ok(typeof manifest.description === "string" && manifest.description.length > 20);
		assert.equal(manifest.logo, "assets/logo.svg");
		assert.ok(Array.isArray(manifest.suggestedPrompts));
		assert.equal(manifest.suggestedPrompts.length, 3);
		for (const prompt of manifest.suggestedPrompts) {
			assert.ok(typeof prompt === "string" && prompt.trim().length > 10);
		}
		assert.match(manifest.homepage, /^https:\/\//);
		assert.match(manifest.repository, /^https:\/\//);
	});

	it("ships mcp_config.json pointing to https://mcp.verifik.co/mcp", () => {
		const mcpConfig = JSON.parse(fs.readFileSync(path.join(PLUGIN_ROOT, "mcp_config.json"), "utf8"));
		assert.equal(mcpConfig.mcpServers?.verifik?.serverUrl, "https://mcp.verifik.co/mcp");
	});

	it("ships a square transparent >=128x128 logo SVG", () => {
		const svg = fs.readFileSync(path.join(PLUGIN_ROOT, "assets/logo.svg"), "utf8");
		assert.match(svg, /width="256"\s+height="256"/);
		assert.match(svg, /viewBox="0 0 256 256"/);
		assert.equal(svg.includes("<rect"), false, "Logo SVG should have a transparent background without an opaque rect");
	});

	it("ships rules/AGENTS.md and all 3 skills with valid frontmatter and zero restricted source leaks", () => {
		const rules = fs.readFileSync(path.join(PLUGIN_ROOT, "rules/AGENTS.md"), "utf8");
		assert.equal(rules.startsWith("---"), false, "rules/AGENTS.md should be plain markdown without frontmatter");

		const skillDirs = ["best-practices", "kyc-screening", "sdk-integration"];
		for (const skillName of skillDirs) {
			const content = fs.readFileSync(path.join(PLUGIN_ROOT, "skills", skillName, "SKILL.md"), "utf8");
			assert.match(content, new RegExp(`^---\\nname: ${skillName}\\ndescription: `));
			for (const pattern of RESTRICTED_SOURCE_PATTERNS) {
				assert.equal(pattern.test(content), false, `Restricted source leaked in skill ${skillName}: ${pattern}`);
			}
		}

		for (const pattern of RESTRICTED_SOURCE_PATTERNS) {
			assert.equal(pattern.test(rules), false, `Restricted source leaked in rules/AGENTS.md: ${pattern}`);
		}
	});
});
