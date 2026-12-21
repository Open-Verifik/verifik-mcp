#!/usr/bin/env node
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import * as esbuild from "esbuild";
import { dropUnusedZodLocalesPlugin } from "./esbuild-zod-locales.mjs";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const rootDir = path.resolve(__dirname, "..");
const entryJs = path.join(rootDir, "ui-src", "vehicle-report.js");
const entryCss = path.join(rootDir, "ui-src", "vehicle-report.css");
const outDir = path.join(rootDir, "lib", "ui");
const outHtml = path.join(outDir, "vehicle-report.html");

const MAX_BYTES = 10 * 1024 * 1024;

async function build() {
	const jsResult = await esbuild.build({
		entryPoints: [entryJs],
		bundle: true,
		write: false,
		format: "iife",
		platform: "browser",
		target: ["es2020"],
		minify: true,
		legalComments: "none",
		plugins: [dropUnusedZodLocalesPlugin],
	});

	if (!jsResult.outputFiles || jsResult.outputFiles.length === 0) {
		throw new Error("esbuild produced no JavaScript output");
	}

	const rawCss = fs.readFileSync(entryCss, "utf8");
	const cssResult = await esbuild.transform(rawCss, {
		loader: "css",
		minify: true,
	});

	const bundledJs = jsResult.outputFiles[0].text.replace(/<\/script/gi, "<\\/script");
	const minifiedCss = cssResult.code.replace(/<\/style/gi, "<\\/style");

	const html = [
		"<!DOCTYPE html>",
		'<html lang="en">',
		"<head>",
		'<meta charset="utf-8" />',
		'<meta name="viewport" content="width=device-width, initial-scale=1.0" />',
		"<title>Verifik Vehicle Report</title>",
		`<style>${minifiedCss}</style>`,
		"</head>",
		"<body>",
		'<div id="app" class="vr-root"></div>',
		`<script>${bundledJs}</script>`,
		"</body>",
		"</html>",
		"",
	].join("\n");

	const byteLength = Buffer.byteLength(html, "utf8");
	if (byteLength > MAX_BYTES) {
		throw new Error(`Bundled UI exceeds 10 MiB limit (${byteLength} bytes)`);
	}

	fs.mkdirSync(outDir, { recursive: true });
	fs.writeFileSync(outHtml, html, "utf8");

	const kib = (byteLength / 1024).toFixed(1);
	console.log(`Built ${path.relative(rootDir, outHtml)} (${kib} KiB / ${byteLength} bytes)`);
}

build().catch((err) => {
	console.error(err);
	process.exit(1);
});
