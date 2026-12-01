"use strict";

const { describe, it, mock } = require("node:test");
const assert = require("node:assert/strict");

const { loadCatalogState } = require("../lib/catalog");
const { isEligibleFeature } = require("../lib/filters");

describe("client feature access filtering", () => {
	it("excludes requiresClientFeature tools without a client grant", () => {
		const granted = new Set(["colombia_api_identity_lookup"]);

		assert.equal(
			isEligibleFeature(
				{
					code: "colombia_api_runt_vehicle_by_plate_only",
					url: "v2/co/runt/vehicle-by-plate-only",
					requiresClientFeature: true,
					smartCheckEnabled: true,
				},
				{ smartCheckOnly: true, countryFilter: [], baseCategoryFilter: [], codeAllowlist: [] },
				granted
			),
			false
		);

		assert.equal(
			isEligibleFeature(
				{
					code: "colombia_api_identity_lookup",
					url: "v2/co/cedula",
					requiresClientFeature: false,
					smartCheckEnabled: true,
				},
				{ smartCheckOnly: true, countryFilter: [], baseCategoryFilter: [], codeAllowlist: [] },
				granted
			),
			true
		);
	});

	it("loads catalog without requiresClientFeature tools when client grants are known", async () => {
		const originalFetch = global.fetch;

		global.fetch = mock.fn(async (url) => {
			const target = String(url);

			if (target.includes("/v2/app-features/my-list")) {
				return {
					ok: true,
					headers: { get: () => "application/json" },
					json: async () => ({
						data: [
							{
								code: "colombia_api_runt_vehicle_by_plate_only",
								url: "v2/co/runt/vehicle-by-plate-only",
								method: "GET",
								smartCheckEnabled: true,
								requiresClientFeature: true,
								dependencies: [{ field: "plate", type: "String", required: true }],
							},
							{
								code: "colombia_api_identity_lookup",
								url: "v2/co/cedula",
								method: "GET",
								smartCheckEnabled: true,
								requiresClientFeature: false,
								dependencies: [
									{ field: "documentType", type: "String", required: true },
									{ field: "documentNumber", type: "String", required: true },
								],
							},
						],
						page: 1,
						pages: 1,
						total: 2,
					}),
				};
			}

			if (target.includes("/v2/client-features")) {
				return {
					ok: true,
					headers: { get: () => "application/json" },
					json: async () => ({
						data: [{ code: "colombia_api_identity_lookup" }],
						page: 1,
						pages: 1,
						total: 1,
					}),
				};
			}

			throw new Error(`unexpected fetch: ${target}`);
		});

		const state = await loadCatalogState({
			apiBase: "https://api.verifik.co",
			token: "test-token",
			smartCheckOnly: true,
			countryFilter: [],
			baseCategoryFilter: [],
			codeAllowlist: [],
			catalogRefreshMs: 0,
			requestTimeoutMs: 90000,
		});

		assert.equal(state.tools.length, 1);
		assert.equal(state.tools[0].name, "colombia_api_identity_lookup");

		global.fetch = originalFetch;
	});

	it("fetches client-feature pages with bounded concurrency", async () => {
		const originalFetch = global.fetch;
		let inFlight = 0;
		let maxInFlight = 0;
		const seen = [];

		global.fetch = async (url) => {
			const page = Number(new URL(String(url)).searchParams.get("page") || "1");
			inFlight += 1;
			maxInFlight = Math.max(maxInFlight, inFlight);
			await new Promise((resolve) => setTimeout(resolve, 20));
			inFlight -= 1;
			seen.push(page);
			return {
				ok: true,
				headers: { get: () => "application/json" },
				json: async () => ({
					data: [{ code: `code_${page}` }],
					page,
					pages: 11,
				}),
			};
		};

		const { fetchGrantedFeatureCodes } = require("../lib/client-features");
		const codes = await fetchGrantedFeatureCodes({
			apiBase: "https://api.verifik.co",
			token: "test-token",
			catalogPageConcurrency: 5,
			catalogTimeoutMs: 5000,
			catalogRetryDelayMs: 0,
		});

		assert.equal(codes.size, 11);
		assert.ok(maxInFlight <= 5, `peaked at ${maxInFlight}`);
		assert.ok(maxInFlight >= 2);
		assert.deepEqual(seen.filter((page) => page > 1).sort((a, b) => a - b), [2, 3, 4, 5, 6, 7, 8, 9, 10, 11]);
		global.fetch = originalFetch;
	});
});
