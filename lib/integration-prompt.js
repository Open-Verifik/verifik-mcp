"use strict";

const fs = require("node:fs");
const path = require("node:path");
const { createHash } = require("node:crypto");

const PROMPT_PATH = path.join(__dirname, "../docs/integration-prompt.md");
const PROMPT_NAME = "integrate_verifik";

/**
 * The hash covers the markdown after the closing frontmatter fence, including
 * the trailing newline and both the English and Spanish sections.
 */
const loadIntegrationPrompt = () => {
	const raw = fs.readFileSync(PROMPT_PATH, "utf8");
	const match = raw.match(/^---\n([\s\S]*?)\n---\n([\s\S]*)$/);
	if (!match) {
		throw new Error("docs/integration-prompt.md is missing frontmatter");
	}

	const meta = {};
	for (const line of match[1].split("\n")) {
		const separator = line.indexOf(":");
		if (separator === -1) continue;
		const value = line.slice(separator + 1).trim().replace(/^["']|["']$/g, "");
		meta[line.slice(0, separator).trim()] = value;
	}

	const body = match[2].replace(/^\n/, "");
	const sha256 = createHash("sha256").update(body).digest("hex");

	if (meta.sha256 && meta.sha256 !== sha256) {
		throw new Error("docs/integration-prompt.md sha256 does not match its body");
	}

	return {
		name: meta.name || PROMPT_NAME,
		version: meta.version || "1",
		sha256,
		body,
	};
};

module.exports = {
	PROMPT_NAME,
	PROMPT_PATH,
	loadIntegrationPrompt,
};
