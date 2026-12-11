import {
	App,
	applyDocumentTheme,
	applyHostStyleVariables,
} from "@modelcontextprotocol/ext-apps";

const LIVENESS_CHECKS = [
	{
		key: "screenReplay",
		aliases: ["screenReplay", "screen_replay", "screenReplayCheck", "sreenReplay"],
		label: "Screen Replay",
		desc: "Detects photos captured off a phone, tablet, or monitor screen.",
	},
	{
		key: "printedCopy",
		aliases: ["printedCopy", "printed_copy", "printedCopyCheck"],
		label: "Printed Copy",
		desc: "Detects photocopies, laser prints, and paper reproductions.",
	},
	{
		key: "portraitSubstitution",
		aliases: ["portraitSubstitution", "portrait_substitution", "portraitSubstitutionCheck"],
		label: "Portrait Substitution",
		desc: "Detects pasted, swapped, or overlaid ID portrait photographs.",
	},
	{
		key: "digitalManipulation",
		aliases: ["digitalManipulation", "digital_manipulation", "digitalManipulationCheck"],
		label: "Digital Manipulation",
		desc: "Detects edited typography, layout splicing, or synthetic alterations.",
	},
];

const QUICK_PROMPTS = [
	{
		id: "citizen",
		label: "Verify Citizen",
		prompt: "Help me verify a citizen identity using Verifik.",
	},
	{
		id: "liveness",
		label: "Document Liveness",
		prompt: "Help me run a Verifik document liveness check on an ID document image.",
	},
	{
		id: "adverse",
		label: "Adverse Media",
		prompt: "Help me run a Verifik adverse media screening on an individual or company.",
	},
	{
		id: "compliance",
		label: "Compliance Brief",
		prompt: "Help me generate a Verifik compliance brief and verification score.",
	},
];

const state = {
	activeView: "overview",
	views: {
		overview: null,
		liveness: null,
		adverse_media: null,
		compliance: null,
		smart_reports: null,
	},
	pendingInput: null,
	loading: true,
	busyAction: null,
	notice: null,
	errorMessage: null,
	cancelled: false,
	hostCaps: {},
};

const app = new App({ name: "Verifik Workbench", version: "1.0.0" }, {});

const rootEl = () => document.getElementById("app");

const scrubDisplayText = (value) => {
	let text = String(value ?? "");
	if (/^data:image\/[a-z0-9.+-]+;base64,/i.test(text.trim())) {
		return "[image omitted]";
	}
	text = text.replace(/data:image\/[a-z0-9.+-]+;base64,[A-Za-z0-9+/=]+/gi, "[image omitted]");
	return text;
};

const escapeHtml = (value) =>
	scrubDisplayText(value)
		.replace(/&/g, "&amp;")
		.replace(/</g, "&lt;")
		.replace(/>/g, "&gt;")
		.replace(/"/g, "&quot;")
		.replace(/'/g, "&#39;");

const safeHttpUrl = (value) => {
	if (typeof value !== "string") return "";
	const trimmed = value.trim();
	return /^https?:\/\//i.test(trimmed) ? trimmed : "";
};

const formatDateTime = (iso) => {
	if (!iso) return "";
	const date = new Date(iso);
	if (Number.isNaN(date.getTime())) return String(iso);
	try {
		return new Intl.DateTimeFormat("en-US", {
			dateStyle: "medium",
			timeStyle: "short",
		}).format(date);
	} catch {
		return date.toISOString();
	}
};

const toPercent = (value) => {
	const num = Number(value);
	if (!Number.isFinite(num)) return null;
	if (num >= 0 && num <= 1) return Math.round(num * 100);
	return Math.max(0, Math.min(100, Math.round(num)));
};

const extractPayload = (result) => {
	if (!result || typeof result !== "object") return null;
	if (result.structuredContent && typeof result.structuredContent === "object") {
		return result.structuredContent;
	}
	const text = result.content?.[0]?.text;
	if (typeof text === "string" && text.trim().startsWith("{")) {
		try {
			return JSON.parse(text);
		} catch {
			return null;
		}
	}
	return null;
};

const unwrapData = (payload) => {
	if (!payload || typeof payload !== "object") return {};
	if (payload.data && typeof payload.data === "object" && !Array.isArray(payload.data)) {
		return payload.data;
	}
	return payload;
};

const detectView = (payload) => {
	if (!payload || typeof payload !== "object") return "overview";
	if (payload.workbench === true) return "overview";
	if ("authenticated" in payload && "mode" in payload && "loadedServices" in payload) {
		return "overview";
	}

	const inner = unwrapData(payload);

	if (
		"isLive" in inner ||
		"aggregatedScore" in inner ||
		"screenReplay" in inner ||
		"printedCopy" in inner ||
		"portraitSubstitution" in inner ||
		"digitalManipulation" in inner ||
		"forensicReport" in inner ||
		"forensicAnalysis" in inner ||
		inner?.validations?.screenReplay !== undefined
	) {
		return "liveness";
	}

	if (
		"riskLevel" in inner ||
		"riskScore" in inner ||
		"falsePositivesFiltered" in inner ||
		"filteredFalsePositives" in inner ||
		Array.isArray(inner.articles) ||
		Array.isArray(inner.findings) ||
		"adverseMedia" in inner
	) {
		return "adverse_media";
	}

	if (
		"briefAvailable" in payload ||
		"recommendation" in inner ||
		"decision" in inner ||
		"verificationScore" in inner ||
		"riskHighlights" in inner ||
		"positiveSignals" in inner ||
		"nextSteps" in inner ||
		"executiveBrief" in inner ||
		"interactionId" in inner ||
		"answer" in inner ||
		typeof inner.score === "number"
	) {
		return "compliance";
	}

	if (
		Array.isArray(payload.data) ||
		Array.isArray(inner.reports) ||
		Array.isArray(inner.items) ||
		Array.isArray(inner.docs) ||
		"totalRows" in inner ||
		"completedRows" in inner ||
		"verificationScoreSummary" in inner ||
		"pageCount" in inner
	) {
		return "smart_reports";
	}

	return "overview";
};

const ingestResult = (result, forcedView = null) => {
	state.loading = false;
	state.cancelled = false;
	const payload = extractPayload(result);
	if (result?.isError || payload?.ok === false) {
		state.errorMessage =
			payload?.error?.message ||
			(typeof result?.content?.[0]?.text === "string" ? result.content[0].text : "Tool request failed.");
		render();
		return;
	}
	if (!payload) return;

	state.errorMessage = null;
	const view = forcedView || detectView(payload);
	state.views[view] = payload;
	state.activeView = view;
	render();
};

const callToolIntoView = async (toolName, args, targetView, actionKey) => {
	if (!state.hostCaps?.serverTools) {
		state.notice = { tone: "warning", text: "Server tool actions are not available on this surface." };
		render();
		return;
	}
	state.busyAction = actionKey;
	state.notice = null;
	render();
	try {
		const res = await app.callServerTool({ name: toolName, arguments: args || {} });
		const payload = extractPayload(res);
		if (res?.isError || payload?.ok === false) {
			state.notice = {
				tone: "danger",
				text: payload?.error?.message || `Could not run ${toolName}.`,
			};
		} else if (payload) {
			const resolvedView = targetView || detectView(payload);
			if (resolvedView === "overview" && state.views.overview?.catalogSummary && !payload.catalogSummary) {
				state.views.overview = {
					...state.views.overview,
					...payload,
				};
			} else {
				state.views[resolvedView] = payload;
			}
			state.activeView = resolvedView;
			state.errorMessage = null;
		}
	} catch (err) {
		state.notice = { tone: "danger", text: err?.message || `Failed calling ${toolName}.` };
	} finally {
		state.busyAction = null;
		render();
	}
};

const sendChatPrompt = async (promptText) => {
	if (!state.hostCaps?.message) return;
	state.busyAction = "message";
	render();
	try {
		await app.sendMessage({
			role: "user",
			content: [{ type: "text", text: promptText }],
		});
		state.notice = { tone: "info", text: "Prompt sent to the conversation." };
	} catch (err) {
		state.notice = { tone: "danger", text: err?.message || "Could not send message." };
	} finally {
		state.busyAction = null;
		render();
	}
};

const openExternalUrl = async (url) => {
	const safe = safeHttpUrl(url);
	if (!safe) return;
	if (state.hostCaps?.openLinks) {
		try {
			await app.openLink({ url: safe });
			return;
		} catch {
			// Fall through to inline notice
		}
	}
	state.notice = { tone: "info", text: `External link: ${safe}` };
	render();
};

const renderViewTabs = () => {
	const labels = [
		{ id: "overview", label: "Overview" },
		{ id: "liveness", label: "Document Liveness" },
		{ id: "adverse_media", label: "Adverse Media" },
		{ id: "compliance", label: "Compliance Brief" },
		{ id: "smart_reports", label: "SmartReports" },
	];
	const populated = labels.filter((tab) => state.views[tab.id] !== null || tab.id === state.activeView);
	if (populated.length <= 1) return "";
	return `
		<nav class="wb-nav" role="tablist" aria-label="Workbench views">
			${populated
				.map(
					(tab) =>
						`<button type="button" class="wb-nav-btn" role="tab" data-view="${escapeHtml(tab.id)}" aria-selected="${tab.id === state.activeView ? "true" : "false"}">${escapeHtml(tab.label)}</button>`
				)
				.join("")}
		</nav>`;
};

const renderOverview = (data) => {
	const d = data || {};
	const mode = String(d.mode || "live").toLowerCase();
	const isSandbox = mode === "sandbox";
	const authenticated = d.authenticated !== false;
	const credits = typeof d.credits === "number" ? d.credits.toLocaleString("en-US") : "—";
	const extraCredits = typeof d.extraCredits === "number" && d.extraCredits > 0 ? `+${d.extraCredits} extra` : "";
	const scopes = Array.isArray(d.scopes) ? d.scopes : [];
	const catalog = d.catalogSummary || null;
	const loadedServices = typeof d.loadedServices === "number" ? d.loadedServices : catalog?.total ?? 0;
	const catalogSource = d.catalogSource || catalog?.source || "live";
	const canServerTools = Boolean(state.hostCaps?.serverTools);
	const canMessage = Boolean(state.hostCaps?.message);

	return `
		${
			d.guidance
				? `<div class="wb-banner ${authenticated ? "wb-banner-warning" : "wb-banner-info"}" role="status">${escapeHtml(d.guidance)}</div>`
				: ""
		}
		<section class="wb-kpi-grid" aria-label="Account summary">
			<div class="wb-kpi">
				<p class="wb-kpi-label">Environment Mode</p>
				<p class="wb-kpi-val ${isSandbox ? "tone-warning" : "tone-success"}">${isSandbox ? "SANDBOX" : "LIVE"}</p>
				<p class="wb-kpi-sub">${d.readOnly ? "Read-only session" : isSandbox ? "Free simulated calls" : "Production billing"}</p>
			</div>
			<div class="wb-kpi">
				<p class="wb-kpi-label">Credit Balance</p>
				<p class="wb-kpi-val">${escapeHtml(credits)}</p>
				<p class="wb-kpi-sub">${escapeHtml(extraCredits || (authenticated ? "Available credits" : "Sign in to view"))}</p>
			</div>
			<div class="wb-kpi">
				<p class="wb-kpi-label">Loaded Services</p>
				<p class="wb-kpi-val">${escapeHtml(String(loadedServices))}</p>
				<p class="wb-kpi-sub">Source: ${escapeHtml(catalogSource)}</p>
			</div>
			<div class="wb-kpi">
				<p class="wb-kpi-label">Authentication</p>
				<p class="wb-kpi-val ${authenticated ? "tone-success" : "tone-warning"}">${authenticated ? "Active" : "Guest"}</p>
				<p class="wb-kpi-sub">${escapeHtml(d.authType || "none")}${scopes.length ? ` · ${scopes.length} scopes` : ""}</p>
			</div>
		</section>

		${
			scopes.length
				? `<section class="wb-card">
						<div class="wb-card-head">
							<h2 class="wb-card-title">Active OAuth Scopes</h2>
						</div>
						<div class="wb-card-body">
							<div class="wb-badges">
								${scopes.map((scope) => `<span class="wb-pill wb-pill-info">${escapeHtml(scope)}</span>`).join("")}
							</div>
						</div>
					</section>`
				: ""
		}

		<section class="wb-card">
			<div class="wb-card-head">
				<h2 class="wb-card-title">Quick Actions</h2>
				<span class="wb-eyebrow">${canServerTools ? "LIVE TOOLS READY" : "READ-ONLY VIEW"}</span>
			</div>
			<div class="wb-card-body">
				<div class="wb-actions">
					${
						canServerTools
							? `<button type="button" class="wb-btn wb-btn-primary" data-action="refresh-account" ${state.busyAction ? "disabled" : ""}>${state.busyAction === "account" ? "Refreshing…" : "Refresh Account Status"}</button>
								<button type="button" class="wb-btn" data-action="load-smart-reports" ${state.busyAction ? "disabled" : ""}>${state.busyAction === "smart_reports" ? "Loading…" : "View SmartReports"}</button>`
							: `<p class="wb-empty">Run Verifik tools from chat to inspect live results in this Workbench.</p>`
					}
				</div>
				${
					canMessage
						? `<div class="wb-actions">
								${QUICK_PROMPTS.map(
									(item) =>
										`<button type="button" class="wb-btn" data-prompt="${escapeHtml(item.prompt)}" ${state.busyAction ? "disabled" : ""}>${escapeHtml(item.label)}</button>`
								).join("")}
							</div>`
						: ""
				}
			</div>
		</section>

		${
			catalog
				? `<section class="wb-card">
						<div class="wb-card-head">
							<h2 class="wb-card-title">Service Catalog Summary</h2>
							<span class="wb-pill">${escapeHtml(`${catalog.matched ?? catalog.total ?? 0} services`)}</span>
						</div>
						<div class="wb-card-body">
							${
								Array.isArray(catalog.categories) && catalog.categories.length
									? `<div class="wb-badges">
											${catalog.categories
												.map((c) => `<span class="wb-pill">${escapeHtml(`${c.category} (${c.count})`)}</span>`)
												.join("")}
										</div>`
									: ""
							}
							${
								Array.isArray(catalog.featuredServices) && catalog.featuredServices.length
									? `<div class="wb-table-wrap">
											<table class="wb-table">
												<thead>
													<tr>
														<th>Service</th>
														<th>Country</th>
														<th>Category</th>
														<th>Credits</th>
													</tr>
												</thead>
												<tbody>
													${catalog.featuredServices
														.map(
															(svc) => `
														<tr>
															<td>
																<strong>${escapeHtml(svc.name || svc.code)}</strong>
																<div class="wb-mono" style="font-size:11px;color:var(--wb-fg-muted);">${escapeHtml(svc.code)}</div>
															</td>
															<td>${escapeHtml(svc.country || "global")}</td>
															<td>${escapeHtml(svc.baseCategory || "general")}</td>
															<td class="wb-mono">${typeof svc.price === "number" ? escapeHtml(svc.price.toFixed(2)) : "—"}</td>
														</tr>`
														)
														.join("")}
												</tbody>
											</table>
										</div>`
									: `<p class="wb-empty">No matching catalog services loaded yet.</p>`
							}
						</div>
					</section>`
				: ""
		}`;
};

const findLivenessCheck = (inner, checkDef) => {
	const sources = [inner, inner?.validations, inner?.checks, inner?.results];
	for (const src of sources) {
		if (!src || typeof src !== "object") continue;
		for (const alias of checkDef.aliases) {
			if (src[alias] !== undefined) return src[alias];
		}
	}
	return null;
};

const normalizeLivenessCheck = (raw, checkDef) => {
	if (raw == null) {
		return {
			label: checkDef.label,
			desc: checkDef.desc,
			status: "skipped",
			scorePct: null,
			calibration: "",
			warnings: [],
		};
	}
	if (typeof raw === "boolean") {
		return {
			label: checkDef.label,
			desc: checkDef.desc,
			status: raw ? "pass" : "fail",
			scorePct: raw ? 100 : 0,
			calibration: "",
			warnings: [],
		};
	}
	if (typeof raw === "number") {
		const pct = toPercent(raw);
		return {
			label: checkDef.label,
			desc: checkDef.desc,
			status: pct != null && pct >= 50 ? "pass" : "fail",
			scorePct: pct,
			calibration: "",
			warnings: [],
		};
	}
	if (typeof raw === "object") {
		const scoreVal = raw.score ?? raw.confidence ?? raw.probability ?? raw.value;
		const scorePct = scoreVal != null ? toPercent(scoreVal) : null;
		const passed =
			raw.isLive === true ||
			raw.passed === true ||
			raw.valid === true ||
			raw.spoof === false ||
			raw.detected === false ||
			String(raw.status || raw.result || "").toLowerCase() === "pass" ||
			String(raw.status || raw.result || "").toLowerCase() === "live";
		const failed =
			raw.isLive === false ||
			raw.passed === false ||
			raw.valid === false ||
			raw.spoof === true ||
			raw.detected === true ||
			String(raw.status || raw.result || "").toLowerCase() === "fail" ||
			String(raw.status || raw.result || "").toLowerCase() === "spoof";

		const warnings = [];
		if (Array.isArray(raw.warnings)) warnings.push(...raw.warnings);
		if (Array.isArray(raw.reasons)) warnings.push(...raw.reasons);
		if (typeof raw.warning === "string" && raw.warning) warnings.push(raw.warning);
		if (typeof raw.message === "string" && raw.message && failed) warnings.push(raw.message);

		return {
			label: checkDef.label,
			desc: checkDef.desc,
			status: failed ? "fail" : passed ? "pass" : scorePct != null ? (scorePct >= 50 ? "pass" : "fail") : "skipped",
			scorePct,
			calibration: String(raw.calibration || raw.level || "").toUpperCase(),
			warnings: warnings.map((w) => (typeof w === "string" ? w : w?.message || w?.description || JSON.stringify(w))),
		};
	}
	return {
		label: checkDef.label,
		desc: checkDef.desc,
		status: "skipped",
		scorePct: null,
		calibration: "",
		warnings: [],
	};
};

const renderDocumentLiveness = (payload) => {
	const inner = unwrapData(payload);
	const scorePct = toPercent(inner.aggregatedScore ?? inner.score ?? inner.livenessScore);
	const isLive =
		inner.isLive === true ||
		inner.passed === true ||
		String(inner.verdict || inner.status || "").toLowerCase() === "live";
	const isSpoof =
		inner.isLive === false ||
		inner.passed === false ||
		String(inner.verdict || inner.status || "").toLowerCase() === "spoof";

	const verdictPill = isLive
		? { cls: "wb-pill-success", text: "LIVE DOCUMENT", bar: "wb-bar-success", tone: "tone-success" }
		: isSpoof
			? { cls: "wb-pill-danger", text: "SPOOF DETECTED", bar: "wb-bar-danger", tone: "tone-danger" }
			: { cls: "wb-pill-warning", text: "NEEDS REVIEW", bar: "wb-bar-warning", tone: "tone-warning" };

	const checks = LIVENESS_CHECKS.map((def) => normalizeLivenessCheck(findLivenessCheck(inner, def), def));
	const forensic = inner.forensicReport || inner.forensicAnalysis || inner.forensics || null;
	const forensicIndicators = Array.isArray(forensic?.indicators)
		? forensic.indicators
		: Array.isArray(forensic?.anomalies)
			? forensic.anomalies
			: Array.isArray(inner.forensicIndicators)
				? inner.forensicIndicators
				: Array.isArray(inner.anomalies)
					? inner.anomalies
					: [];
	const globalWarnings = Array.isArray(inner.warnings) ? inner.warnings : [];

	return `
		<section class="wb-card" aria-label="Document Liveness Result">
			<div class="wb-card-head">
				<h2 class="wb-card-title">Document Liveness &amp; Authenticity</h2>
				<span class="wb-pill ${verdictPill.cls}">${escapeHtml(verdictPill.text)}</span>
			</div>
			<div class="wb-card-body">
				<div class="wb-score-hero">
					<div>
						<p class="wb-kpi-label">Aggregated Liveness Score</p>
						<div>
							<span class="wb-score-num ${verdictPill.tone}">${scorePct != null ? escapeHtml(`${scorePct}%`) : "—"}</span>
							${inner.calibration ? `<span class="wb-pill" style="margin-left:8px;">Calibration: ${escapeHtml(String(inner.calibration).toUpperCase())}</span>` : ""}
						</div>
					</div>
					<div class="wb-badges">
						${payload?.creditsCharged != null ? `<span class="wb-pill">${escapeHtml(`${payload.creditsCharged} credits`)}</span>` : ""}
						${payload?.durationMs != null ? `<span class="wb-pill">${escapeHtml(`${payload.durationMs} ms`)}</span>` : ""}
					</div>
				</div>
				${
					scorePct != null
						? `<div class="wb-bar-track" role="progressbar" aria-valuenow="${scorePct}" aria-valuemin="0" aria-valuemax="100">
								<div class="wb-bar-fill ${verdictPill.bar}" style="width:${scorePct}%"></div>
							</div>`
						: ""
				}
				${
					globalWarnings.length
						? `<div class="wb-banner wb-banner-warning">
								<strong>Warnings:</strong> ${escapeHtml(globalWarnings.join(" · "))}
							</div>`
						: ""
				}
			</div>
		</section>

		<section class="wb-two-col" aria-label="Per-check liveness breakdown">
			${checks
				.map((chk) => {
					const pill =
						chk.status === "pass"
							? { cls: "wb-pill-success", text: "LIVE / PASS", bar: "wb-bar-success" }
							: chk.status === "fail"
								? { cls: "wb-pill-danger", text: "SPOOF / ALERT", bar: "wb-bar-danger" }
								: { cls: "wb-pill", text: "NOT RUN", bar: "wb-bar-info" };
					return `
						<article class="wb-subcard">
							<div class="wb-subcard-head">
								<h3 class="wb-subcard-title">${escapeHtml(chk.label)}</h3>
								<span class="wb-pill ${pill.cls}">${escapeHtml(pill.text)}</span>
							</div>
							<p class="wb-subcard-meta">${escapeHtml(chk.desc)}</p>
							${
								chk.scorePct != null
									? `<div style="display:flex;justify-content:space-between;font-size:11.5px;">
											<span class="wb-mono">Score: ${escapeHtml(`${chk.scorePct}%`)}</span>
											${chk.calibration ? `<span class="wb-mono">${escapeHtml(chk.calibration)}</span>` : ""}
										</div>
										<div class="wb-bar-track">
											<div class="wb-bar-fill ${pill.bar}" style="width:${chk.scorePct}%"></div>
										</div>`
									: ""
							}
							${
								chk.warnings.length
									? `<ul class="wb-list">${chk.warnings.map((w) => `<li>${escapeHtml(w)}</li>`).join("")}</ul>`
									: ""
							}
						</article>`;
				})
				.join("")}
		</section>

		${
			forensic || forensicIndicators.length
				? `<section class="wb-card" aria-label="Forensic Analysis Indicators">
						<div class="wb-card-head">
							<h2 class="wb-card-title">Forensic Analysis Indicators</h2>
							${forensic?.riskLevel ? `<span class="wb-pill wb-pill-warning">${escapeHtml(forensic.riskLevel)}</span>` : ""}
						</div>
						<div class="wb-card-body">
							${forensic?.summary ? `<p class="wb-empty" style="color:var(--wb-fg);">${escapeHtml(forensic.summary)}</p>` : ""}
							${
								forensicIndicators.length
									? `<ul class="wb-list-plain">
											${forensicIndicators
												.map((ind) => {
													if (typeof ind === "string") {
														return `<li class="wb-subcard"><p class="wb-subcard-meta" style="color:var(--wb-fg);">${escapeHtml(ind)}</p></li>`;
													}
													const sev = String(ind.severity || ind.level || "info").toLowerCase();
													const sevCls =
														sev === "high" || sev === "critical"
															? "wb-pill-danger"
															: sev === "medium" || sev === "warn" || sev === "warning"
																? "wb-pill-warning"
																: "wb-pill-info";
													return `
														<li class="wb-subcard">
															<div class="wb-subcard-head">
																<span class="wb-subcard-title">${escapeHtml(ind.name || ind.type || ind.code || "Indicator")}</span>
																<span class="wb-pill ${sevCls}">${escapeHtml(String(ind.severity || ind.status || "INFO").toUpperCase())}</span>
															</div>
															${ind.description || ind.detail || ind.message ? `<p class="wb-subcard-meta">${escapeHtml(ind.description || ind.detail || ind.message)}</p>` : ""}
														</li>`;
												})
												.join("")}
										</ul>`
									: `<p class="wb-empty">No forensic anomalies reported.</p>`
							}
						</div>
					</section>`
				: ""
		}`;
};

const renderAdverseMedia = (payload) => {
	const inner = unwrapData(payload);
	const rawLevel = String(inner.riskLevel || inner.risk || "NONE").toUpperCase();
	const levelMeta =
		rawLevel === "HIGH" || rawLevel === "CRITICAL"
			? { cls: "wb-pill-danger", bar: "wb-bar-danger", tone: "tone-danger" }
			: rawLevel === "MEDIUM" || rawLevel === "MODERATE"
				? { cls: "wb-pill-warning", bar: "wb-bar-warning", tone: "tone-warning" }
				: { cls: "wb-pill-success", bar: "wb-bar-success", tone: "tone-success" };

	const riskScorePct = toPercent(inner.riskScore ?? inner.score ?? 0) ?? 0;
	const items = Array.isArray(inner.findings)
		? inner.findings
		: Array.isArray(inner.articles)
			? inner.articles
			: Array.isArray(inner.matches)
				? inner.matches
				: [];
	const falsePositives =
		inner.falsePositivesFiltered ??
		inner.filteredFalsePositives ??
		inner.disambiguatedCount ??
		inner.filteredOut ??
		inner.discardedCount ??
		0;
	const summaryText =
		typeof inner.aiSummary === "string"
			? inner.aiSummary
			: typeof inner.executiveSummary === "string"
				? inner.executiveSummary
				: typeof inner.summary === "string"
					? inner.summary
					: "";
	const subjectName = inner.fullName || inner.subject || inner.query || state.pendingInput?.fullName || "";

	return `
		<section class="wb-card" aria-label="Adverse Media Screening">
			<div class="wb-card-head">
				<div>
					<h2 class="wb-card-title">Adverse Media Screening${subjectName ? ` · ${escapeHtml(subjectName)}` : ""}</h2>
				</div>
				<span class="wb-pill ${levelMeta.cls}">RISK: ${escapeHtml(rawLevel)}</span>
			</div>
			<div class="wb-card-body">
				<div class="wb-score-hero">
					<div>
						<p class="wb-kpi-label">Risk Score</p>
						<div>
							<span class="wb-score-num ${levelMeta.tone}">${escapeHtml(String(riskScorePct))}</span>
							<span class="wb-score-denom">/100</span>
						</div>
					</div>
					<div class="wb-badges">
						<span class="wb-pill">${escapeHtml(`${items.length} findings`)}</span>
						<span class="wb-pill wb-pill-info">${escapeHtml(`${falsePositives} false positives filtered`)}</span>
						${payload?.creditsCharged != null ? `<span class="wb-pill">${escapeHtml(`${payload.creditsCharged} credits`)}</span>` : ""}
					</div>
				</div>
				<div class="wb-bar-track" role="progressbar" aria-valuenow="${riskScorePct}" aria-valuemin="0" aria-valuemax="100">
					<div class="wb-bar-fill ${levelMeta.bar}" style="width:${riskScorePct}%"></div>
				</div>
				${summaryText ? `<div class="wb-banner wb-banner-info">${escapeHtml(summaryText)}</div>` : ""}
			</div>
		</section>

		<section class="wb-card" aria-label="Adverse media findings">
			<div class="wb-card-head">
				<h2 class="wb-card-title">Matched Findings &amp; Articles</h2>
				<span class="wb-pill">${escapeHtml(String(items.length))}</span>
			</div>
			<div class="wb-card-body">
				${
					items.length
						? `<ul class="wb-list-plain">
								${items
									.map((art) => {
										const sev = String(art.riskLevel || art.severity || art.category || "").toUpperCase();
										const sevCls =
											sev === "HIGH" || sev === "CRITICAL"
												? "wb-pill-danger"
												: sev === "MEDIUM" || sev === "MODERATE"
													? "wb-pill-warning"
													: "wb-pill";
										const link = safeHttpUrl(art.url || art.link);
										const published = formatDateTime(art.publishedAt || art.pubDate || art.date);
										return `
											<li class="wb-subcard">
												<div class="wb-subcard-head">
													<h3 class="wb-subcard-title">${escapeHtml(art.title || art.headline || "Untitled finding")}</h3>
													${sev ? `<span class="wb-pill ${sevCls}">${escapeHtml(sev)}</span>` : ""}
												</div>
												${art.summary || art.snippet || art.description ? `<p class="wb-subcard-meta" style="color:var(--wb-fg);">${escapeHtml(art.summary || art.snippet || art.description)}</p>` : ""}
												<div class="wb-subcard-head">
													<p class="wb-subcard-meta">
														${published ? escapeHtml(published) : ""}
														${art.confidence != null ? ` · Match ${escapeHtml(`${toPercent(art.confidence)}%`)}` : ""}
													</p>
													${
														link && state.hostCaps?.openLinks
															? `<button type="button" class="wb-btn" data-open-url="${escapeHtml(link)}">Open Article</button>`
															: ""
													}
												</div>
											</li>`;
									})
									.join("")}
							</ul>`
						: `<p class="wb-empty">No adverse media findings matched this subject.</p>`
				}
			</div>
		</section>`;
};

const renderComplianceBrief = (payload) => {
	const inner = unwrapData(payload);
	const brief = inner.brief || inner.executiveBrief || inner;
	const rawScore = inner.score ?? inner.verificationScore ?? inner.overallScore ?? brief?.score;
	const scorePct = rawScore != null ? toPercent(rawScore) : null;
	const recommendation = String(
		brief?.recommendation || inner.recommendation || inner.decision || (inner.answer ? "Q&A RESPONSE" : "REVIEW")
	).toUpperCase();

	const recMeta =
		recommendation.includes("APPROVE") || recommendation.includes("PASS") || recommendation.includes("CLEAR")
			? { cls: "wb-pill-success", bar: "wb-bar-success", tone: "tone-success" }
			: recommendation.includes("REJECT") || recommendation.includes("DECLINE") || recommendation.includes("DENY") || recommendation.includes("HIGH")
				? { cls: "wb-pill-danger", bar: "wb-bar-danger", tone: "tone-danger" }
				: { cls: "wb-pill-warning", bar: "wb-bar-warning", tone: "tone-warning" };

	const summaryText = brief?.summary || inner.executiveSummary || inner.summary || inner.answer || "";
	const risks = Array.isArray(brief?.riskHighlights)
		? brief.riskHighlights
		: Array.isArray(inner.riskHighlights)
			? inner.riskHighlights
			: Array.isArray(inner.risks)
				? inner.risks
				: Array.isArray(inner.redFlags)
					? inner.redFlags
					: [];
	const positives = Array.isArray(brief?.positiveSignals)
		? brief.positiveSignals
		: Array.isArray(inner.positiveSignals)
			? inner.positiveSignals
			: Array.isArray(inner.positives)
				? inner.positives
				: [];
	const nextSteps = Array.isArray(brief?.nextSteps)
		? brief.nextSteps
		: Array.isArray(inner.nextSteps)
			? inner.nextSteps
			: Array.isArray(inner.recommendations)
				? inner.recommendations
				: [];
	const interactionId = inner.interactionId || brief?.interactionId || "";

	const formatItem = (item) =>
		typeof item === "string" ? item : item?.title || item?.label || item?.message || item?.description || JSON.stringify(item);

	return `
		${payload?.note ? `<div class="wb-banner wb-banner-info">${escapeHtml(payload.note)}</div>` : ""}
		<section class="wb-card" aria-label="Compliance Brief & VerificationScore">
			<div class="wb-card-head">
				<h2 class="wb-card-title">Compliance Brief &amp; VerificationScore</h2>
				<span class="wb-pill ${recMeta.cls}">${escapeHtml(recommendation)}</span>
			</div>
			<div class="wb-card-body">
				${
					scorePct != null
						? `<div class="wb-score-hero">
								<div>
									<p class="wb-kpi-label">VerificationScore</p>
									<div>
										<span class="wb-score-num ${recMeta.tone}">${escapeHtml(String(scorePct))}</span>
										<span class="wb-score-denom">/100</span>
									</div>
								</div>
								<div class="wb-badges">
									${inner.profile ? `<span class="wb-pill">Profile: ${escapeHtml(inner.profile)}</span>` : ""}
									${interactionId ? `<span class="wb-pill wb-mono">ID: ${escapeHtml(String(interactionId).slice(0, 16))}</span>` : ""}
								</div>
							</div>
							<div class="wb-bar-track" role="progressbar" aria-valuenow="${scorePct}" aria-valuemin="0" aria-valuemax="100">
								<div class="wb-bar-fill ${recMeta.bar}" style="width:${scorePct}%"></div>
							</div>`
						: ""
				}
				${summaryText ? `<p style="margin:0;font-size:13.5px;color:var(--wb-fg);">${escapeHtml(summaryText)}</p>` : ""}
				${
					interactionId && state.hostCaps?.message
						? `<div class="wb-actions">
								<button type="button" class="wb-btn" data-prompt="${escapeHtml(`Ask a compliance follow-up question for interactionId ${interactionId}: `)}">Ask Follow-up Question</button>
							</div>`
						: ""
				}
			</div>
		</section>

		<section class="wb-three-col" aria-label="Compliance signals and next steps">
			<article class="wb-card">
				<div class="wb-card-head">
					<h3 class="wb-card-title">Risk Highlights</h3>
					<span class="wb-pill ${risks.length ? "wb-pill-danger" : "wb-pill-success"}">${escapeHtml(String(risks.length))}</span>
				</div>
				<div class="wb-card-body">
					${
						risks.length
							? `<ul class="wb-list">${risks.map((item) => `<li>${escapeHtml(formatItem(item))}</li>`).join("")}</ul>`
							: `<p class="wb-empty">No major risk highlights identified.</p>`
					}
				</div>
			</article>

			<article class="wb-card">
				<div class="wb-card-head">
					<h3 class="wb-card-title">Positive Signals</h3>
					<span class="wb-pill wb-pill-success">${escapeHtml(String(positives.length))}</span>
				</div>
				<div class="wb-card-body">
					${
						positives.length
							? `<ul class="wb-list">${positives.map((item) => `<li>${escapeHtml(formatItem(item))}</li>`).join("")}</ul>`
							: `<p class="wb-empty">No positive signals listed.</p>`
					}
				</div>
			</article>

			<article class="wb-card">
				<div class="wb-card-head">
					<h3 class="wb-card-title">Next Steps</h3>
					<span class="wb-pill wb-pill-info">${escapeHtml(String(nextSteps.length))}</span>
				</div>
				<div class="wb-card-body">
					${
						nextSteps.length
							? `<ol class="wb-list">${nextSteps.map((item) => `<li>${escapeHtml(formatItem(item))}</li>`).join("")}</ol>`
							: `<p class="wb-empty">No additional actions required.</p>`
					}
				</div>
			</article>
		</section>`;
};

const renderSmartReports = (payload) => {
	const raw = payload?.data !== undefined ? payload.data : payload;
	const list = Array.isArray(raw)
		? raw
		: Array.isArray(raw?.reports)
			? raw.reports
			: Array.isArray(raw?.items)
				? raw.items
				: Array.isArray(raw?.docs)
					? raw.docs
					: null;
	const canServerTools = Boolean(state.hostCaps?.serverTools);
	const canMessage = Boolean(state.hostCaps?.message);

	const statusPill = (status) => {
		const s = String(status || "unknown").toLowerCase();
		if (s === "completed" || s === "complete" || s === "done") return { cls: "wb-pill-success", text: s.toUpperCase() };
		if (s === "failed" || s === "error") return { cls: "wb-pill-danger", text: s.toUpperCase() };
		return { cls: "wb-pill-warning", text: s.toUpperCase() };
	};

	if (!list && raw && typeof raw === "object") {
		const pill = statusPill(raw.status);
		const totalRows = Number(raw.totalRows ?? raw.rowCount ?? raw.pageCount ?? 0);
		const completedRows = Number(raw.completedRows ?? raw.processedRows ?? totalRows);
		const pct = totalRows > 0 ? Math.min(100, Math.round((completedRows / totalRows) * 100)) : 100;
		const reportId = raw._id || raw.id || "";
		const scoreSummary = raw.verificationScoreSummary || null;
		const pdfUrl = safeHttpUrl(raw.pdfUrl);
		return `
			<section class="wb-card" aria-label="SmartReport Detail">
				<div class="wb-card-head">
					<h2 class="wb-card-title">${escapeHtml(raw.name || raw.title || `SmartReport ${reportId}`)}</h2>
					<span class="wb-pill ${pill.cls}">${escapeHtml(pill.text)}</span>
				</div>
				<div class="wb-card-body">
					<div class="wb-kpi-grid">
						<div class="wb-kpi">
							<p class="wb-kpi-label">Report ID</p>
							<p class="wb-kpi-val" style="font-size:14px;">${escapeHtml(String(reportId || "—"))}</p>
						</div>
						<div class="wb-kpi">
							<p class="wb-kpi-label">${raw.pageCount != null && raw.totalRows == null ? "Pages" : "Rows"}</p>
							<p class="wb-kpi-val">${escapeHtml(raw.pageCount != null && raw.totalRows == null ? String(raw.pageCount) : `${completedRows}/${totalRows}`)}</p>
						</div>
						<div class="wb-kpi">
							<p class="wb-kpi-label">${scoreSummary?.score != null ? "VerificationScore" : "Progress"}</p>
							<p class="wb-kpi-val">${escapeHtml(scoreSummary?.score != null ? `${scoreSummary.score}/100` : `${pct}%`)}</p>
							${scoreSummary?.verdict ? `<p class="wb-kpi-sub">${escapeHtml(scoreSummary.verdict)}</p>` : ""}
						</div>
						<div class="wb-kpi">
							<p class="wb-kpi-label">Generated</p>
							<p class="wb-kpi-val" style="font-size:13px;">${escapeHtml(formatDateTime(raw.generatedAt || raw.createdAt) || "—")}</p>
						</div>
					</div>
					<div class="wb-actions">
						${
							canServerTools
								? `<button type="button" class="wb-btn" data-action="load-smart-reports" ${state.busyAction ? "disabled" : ""}>Back to SmartReports</button>`
								: ""
						}
						${
							pdfUrl && state.hostCaps?.openLinks
								? `<button type="button" class="wb-btn" data-open-url="${escapeHtml(pdfUrl)}">Open PDF</button>`
								: ""
						}
						${
							canMessage && reportId
								? `<button type="button" class="wb-btn wb-btn-primary" data-prompt="${escapeHtml(`Generate a Verifik compliance brief for SmartReport ${reportId}.`)}">Generate Compliance Brief</button>`
								: ""
						}
					</div>
				</div>
			</section>`;
	}

	const reports = list || [];
	const completedCount = reports.filter((r) => String(r.status || "").toLowerCase() === "completed").length;
	const totalRows = reports.reduce((sum, r) => sum + (Number(r.totalRows ?? r.rowCount) || 0), 0);
	const totalBadge = typeof payload?.total === "number" ? `${reports.length} of ${payload.total} reports` : `${reports.length} reports`;
	const pageBadge =
		typeof payload?.page === "number" && typeof payload?.pages === "number"
			? `Page ${payload.page}/${payload.pages}`
			: "";

	return `
		<section class="wb-card" aria-label="SmartReport Summary List">
			<div class="wb-card-head">
				<h2 class="wb-card-title">SmartReport &amp; SmartBatch Runs</h2>
				<div class="wb-badges">
					<span class="wb-pill">${escapeHtml(totalBadge)}</span>
					${pageBadge ? `<span class="wb-pill">${escapeHtml(pageBadge)}</span>` : ""}
					<span class="wb-pill wb-pill-success">${escapeHtml(`${completedCount} completed`)}</span>
					<span class="wb-pill">${escapeHtml(`${totalRows} total rows`)}</span>
					${
						canServerTools
							? `<button type="button" class="wb-btn" data-action="load-smart-reports" ${state.busyAction ? "disabled" : ""}>${state.busyAction === "smart_reports" ? "Refreshing…" : "Refresh"}</button>`
							: ""
					}
				</div>
			</div>
			<div class="wb-card-body">
				${
					reports.length
						? `<div class="wb-table-wrap">
								<table class="wb-table">
									<thead>
										<tr>
											<th>Report</th>
											<th>Status</th>
											<th>Rows</th>
											<th>Updated</th>
											${canServerTools || canMessage ? "<th>Actions</th>" : ""}
										</tr>
									</thead>
									<tbody>
										${reports
											.map((rep) => {
												const id = rep._id || rep.id || "";
												const pill = statusPill(rep.status);
												const rowsText =
													rep.completedRows != null && rep.totalRows != null
														? `${rep.completedRows}/${rep.totalRows}`
														: String(rep.totalRows ?? rep.rowCount ?? "—");
												return `
													<tr>
														<td>
															<strong>${escapeHtml(rep.name || rep.title || id || "SmartReport")}</strong>
															${id ? `<div class="wb-mono" style="font-size:11px;color:var(--wb-fg-muted);">${escapeHtml(id)}</div>` : ""}
														</td>
														<td><span class="wb-pill ${pill.cls}">${escapeHtml(pill.text)}</span></td>
														<td class="wb-mono">${escapeHtml(rowsText)}</td>
														<td>${escapeHtml(formatDateTime(rep.updatedAt || rep.createdAt) || "—")}</td>
														${
															canServerTools || canMessage
																? `<td>
																		<div class="wb-actions">
																			${canServerTools && id ? `<button type="button" class="wb-btn" data-inspect-report="${escapeHtml(id)}" ${state.busyAction ? "disabled" : ""}>Inspect</button>` : ""}
																			${canMessage && id ? `<button type="button" class="wb-btn" data-prompt="${escapeHtml(`Generate a Verifik compliance brief for SmartReport ${id}.`)}">Brief</button>` : ""}
																		</div>
																	</td>`
																: ""
														}
													</tr>`;
											})
											.join("")}
									</tbody>
								</table>
							</div>`
						: `<p class="wb-empty">No SmartReports found for this account yet.</p>`
				}
			</div>
		</section>`;
};

const render = () => {
	const root = rootEl();
	if (!root) return;

	const overview = state.views.overview;
	const modeBadge = overview?.mode
		? `<span class="wb-pill ${overview.mode === "sandbox" ? "wb-pill-warning" : "wb-pill-success"}">${escapeHtml(String(overview.mode).toUpperCase())}</span>`
		: "";

	const headerHtml = `
		<header class="wb-header">
			<div class="wb-brand">
				<div class="wb-mark" aria-hidden="true">V</div>
				<div>
					<p class="wb-eyebrow">VERIFIK · IDENTITY &amp; COMPLIANCE</p>
					<h1 class="wb-title">Verifik Workbench</h1>
				</div>
			</div>
			<div class="wb-badges">
				${modeBadge}
				${renderViewTabs()}
			</div>
		</header>`;

	if (state.cancelled) {
		root.innerHTML = `${headerHtml}<div class="wb-card"><div class="wb-card-body"><p class="wb-empty">Request was cancelled.</p></div></div>`;
		return;
	}

	if (state.errorMessage) {
		root.innerHTML = `${headerHtml}<div class="wb-banner wb-banner-danger" role="alert"><strong>Error:</strong> ${escapeHtml(state.errorMessage)}</div>`;
		return;
	}

	const currentData = state.views[state.activeView];
	if (state.loading && !currentData) {
		root.innerHTML = `
			${headerHtml}
			<section class="wb-card">
				<div class="wb-card-body">
					<p class="wb-eyebrow">LOADING VERIFIK DATA…</p>
					<div class="wb-skeleton"></div>
					<div class="wb-skeleton short"></div>
				</div>
			</section>`;
		return;
	}

	let bodyHtml = "";
	if (state.activeView === "liveness") bodyHtml = renderDocumentLiveness(currentData);
	else if (state.activeView === "adverse_media") bodyHtml = renderAdverseMedia(currentData);
	else if (state.activeView === "compliance") bodyHtml = renderComplianceBrief(currentData);
	else if (state.activeView === "smart_reports") bodyHtml = renderSmartReports(currentData);
	else bodyHtml = renderOverview(currentData);

	const noticeHtml = state.notice
		? `<div class="wb-banner wb-banner-${escapeHtml(state.notice.tone || "info")}" role="status">${escapeHtml(state.notice.text)}</div>`
		: "";

	root.innerHTML = `${headerHtml}${noticeHtml}${bodyHtml}`;
};

const bindEvents = () => {
	const root = rootEl();
	if (!root) return;

	root.addEventListener("click", (event) => {
		const button = event.target.closest("button");
		if (!button) return;

		if (button.dataset.view) {
			state.activeView = button.dataset.view;
			render();
			return;
		}
		if (button.dataset.action === "refresh-account") {
			void callToolIntoView("verifik_account_status", {}, "overview", "account");
			return;
		}
		if (button.dataset.action === "load-smart-reports") {
			void callToolIntoView("verifik_smart_report_summary", { page: 1, limit: 10 }, "smart_reports", "smart_reports");
			return;
		}
		if (button.dataset.inspectReport) {
			void callToolIntoView(
				"verifik_smart_report_summary",
				{ reportId: button.dataset.inspectReport },
				"smart_reports",
				"smart_reports"
			);
			return;
		}
		if (button.dataset.prompt) {
			void sendChatPrompt(button.dataset.prompt);
			return;
		}
		if (button.dataset.openUrl) {
			void openExternalUrl(button.dataset.openUrl);
		}
	});
};

const applyHostContext = (ctx) => {
	if (!ctx || typeof ctx !== "object") return;
	if (ctx.theme) applyDocumentTheme(ctx.theme);
	if (ctx.styles?.variables) applyHostStyleVariables(ctx.styles.variables);
};

// Register all handlers BEFORE calling app.connect() per SEP-1865 lifecycle.
app.ontoolinput = (params) => {
	state.pendingInput = params?.arguments || null;
	state.errorMessage = null;
	state.cancelled = false;
	if (!state.views[state.activeView]) {
		state.loading = true;
		render();
	}
};

app.ontoolresult = (result) => {
	ingestResult(result);
};

app.ontoolcancelled = () => {
	state.cancelled = true;
	state.loading = false;
	render();
};

app.onhostcontextchanged = (ctx) => {
	applyHostContext(ctx);
};

bindEvents();
render();

app
	.connect()
	.then(() => {
		const ctx = app.getHostContext();
		state.hostCaps = app.getHostCapabilities() || {};
		applyHostContext(ctx);
		render();
	})
	.catch(() => {
		// Standalone preview fallback when opened outside an MCP Apps host.
		state.loading = false;
		if (!state.views.overview) {
			state.views.overview = {
				ok: true,
				authenticated: false,
				mode: "sandbox",
				credits: null,
				loadedServices: 0,
				catalogSource: "snapshot",
				guidance: "Open Verifik Workbench from Antigravity or an MCP Apps host to inspect live account data.",
			};
		}
		render();
	});
