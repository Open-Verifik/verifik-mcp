import {
	App,
	applyDocumentTheme,
	applyHostStyleVariables,
} from "@modelcontextprotocol/ext-apps";

const STRINGS = {
	en: {
		eyebrowOfficial: "OFFICIAL REPORT · VERIFIK REPORTS",
		eyebrowSandbox: "SANDBOX PREVIEW · VERIFIK REPORTS",
		sandboxBannerTitle: "Simulated report (Sandbox)",
		sandboxBannerBody: "This report uses deterministic test data for previewing the layout and scoring without charging credits.",
		partialBannerTitle: "Partial report — background retries active",
		partialBannerBody: "Some sources experienced temporary intermittency and are being retried automatically.",
		processingTitle: "Generating live vehicle report…",
		processingBody: "Polling order status automatically. This view updates as soon as verification completes.",
		loadingTitle: "Loading vehicle report…",
		loadingSubtitle: "Connecting to Verifik Reports",
		cancelledTitle: "Report request cancelled",
		errorTitle: "Could not load report",
		diagnosticEyebrow: "VEHICLE DIAGNOSTIC SUMMARY",
		scoreLabel: "VEHICLE SCORE",
		verdictHeading: "EXECUTIVE VEHICLE VERDICT",
		titleForPlate: "Vehicle history for",
		statusComplete: "COMPLETE",
		statusPartial: "PARTIAL",
		statusProcessing: "PROCESSING",
		statusRefunded: "REFUNDED",
		statusFailed: "FAILED",
		diagOk: "OK",
		diagWarn: "Caution",
		diagAlert: "Alert",
		blockOk: "VERIFIED",
		blockEmpty: "CLEAN / NO RECORD",
		blockError: "UNAVAILABLE",
		blockRetrying: "RETRYING",
		blockSkipped: "SKIPPED",
		tabAll: "All sections",
		soat: "SOAT",
		rtm: "Tech inspection",
		liens: "Liens / holds",
		simit: "SIMIT fines",
		claims: "Claims",
		owners: "Owners",
		value: "Guide value",
		noRecord: "No record",
		exportPdf: "Export PDF",
		openPdf: "Open PDF",
		exportingPdf: "Exporting…",
		shareLink: "Share link",
		sharingLink: "Creating link…",
		openLink: "Open link",
		copyLink: "Copy",
		copied: "Copied",
		auditTitle: "Source Audit Trail",
		shaLabel: "SHA CODE",
		colSource: "# · Source",
		colEndpoint: "Endpoint / Code",
		colOutcome: "Outcome",
		colLatency: "Latency",
		truncatedRowsNotice: "additional rows omitted to fit response limit",
		emptyBlock: "No records returned for this source.",
		yes: "Yes",
		no: "No",
		active: "Active",
		expired: "Expired",
	},
	es: {
		eyebrowOfficial: "REPORTE OFICIAL · VERIFIK REPORTS",
		eyebrowSandbox: "VISTA PREVIA SANDBOX · VERIFIK REPORTS",
		sandboxBannerTitle: "Reporte simulado (Sandbox)",
		sandboxBannerBody: "Este reporte usa datos deterministas de prueba sin consumir créditos.",
		partialBannerTitle: "Reporte parcial — reintentos en curso",
		partialBannerBody: "Algunas fuentes presentaron intermitencia temporal y se están reintentando automáticamente.",
		processingTitle: "Generando reporte vehicular en vivo…",
		processingBody: "Consultando el estado de la orden automáticamente. La vista se actualizará al completar.",
		loadingTitle: "Cargando reporte vehicular…",
		loadingSubtitle: "Conectando con Verifik Reports",
		cancelledTitle: "Solicitud de reporte cancelada",
		errorTitle: "No se pudo cargar el reporte",
		diagnosticEyebrow: "DIAGNÓSTICO GENERAL DEL VEHÍCULO",
		scoreLabel: "PUNTAJE DEL VEHÍCULO",
		verdictHeading: "DICTAMEN RÁPIDO DEL VEHÍCULO",
		titleForPlate: "Historial vehicular de",
		statusComplete: "COMPLETO",
		statusPartial: "PARCIAL",
		statusProcessing: "PROCESANDO",
		statusRefunded: "REEMBOLSADO",
		statusFailed: "FALLIDO",
		diagOk: "En regla",
		diagWarn: "Precaución",
		diagAlert: "Alerta",
		blockOk: "VERIFICADO",
		blockEmpty: "SIN NOVEDAD / VACÍO",
		blockError: "INTERMITENCIA",
		blockRetrying: "REINTENTANDO",
		blockSkipped: "OMITIDO",
		tabAll: "Todo el reporte",
		soat: "SOAT",
		rtm: "Técnico-Mecánica",
		liens: "Gravámenes / Prendas",
		simit: "Comparendos SIMIT",
		claims: "Siniestros",
		owners: "Propietarios",
		value: "Valor guía",
		noRecord: "Sin dato",
		exportPdf: "Exportar PDF",
		openPdf: "Abrir PDF",
		exportingPdf: "Exportando…",
		shareLink: "Compartir enlace",
		sharingLink: "Creando enlace…",
		openLink: "Abrir enlace",
		copyLink: "Copiar",
		copied: "Copiado",
		auditTitle: "Bitácora de fuentes consultadas",
		shaLabel: "CÓDIGO SHA",
		colSource: "# · Fuente",
		colEndpoint: "Endpoint / Código",
		colOutcome: "Resultado",
		colLatency: "Latencia",
		truncatedRowsNotice: "filas adicionales omitidas por límite de tamaño",
		emptyBlock: "Sin registros reportados por esta fuente.",
		yes: "Sí",
		no: "No",
		active: "Vigente",
		expired: "Vencido",
	},
};

const BLOCK_TITLE_TRANSLATIONS = {
	owner_history: { es: "RUNT — Historial de propietarios", en: "RUNT — Ownership History" },
	runt_vehicle_by_plate: { es: "RUNT — Vehículo", en: "RUNT — Vehicle" },
	simit_fines_by_plate: { es: "SIMIT — Multas por placa", en: "SIMIT — Fines by Plate" },
	simit_owner_fines: { es: "SIMIT — Multas del propietario", en: "SIMIT — Owner Fines" },
	simit_agreements: { es: "SIMIT — Acuerdos de pago", en: "SIMIT — Payment Agreements" },
	simit_resolutions: { es: "SIMIT — Resoluciones sancionatorias", en: "SIMIT — Sanction Resolutions" },
	bogota_accidentality: { es: "Movilidad Bogotá — Historial de accidentalidad", en: "Bogotá Mobility — Accident History" },
	bogota_fines: { es: "Movilidad Bogotá — Comparendos locales", en: "Bogotá Mobility — Local Fines" },
	bogota_tax: { es: "Hacienda Bogotá — Impuesto vehicular", en: "Bogotá Treasury — Vehicle Tax" },
	medellin_fines: { es: "Movilidad Medellín — Comparendos locales", en: "Medellín Mobility — Local Fines" },
	fasecolda_sinister: { es: "Fasecolda — Historial de siniestros", en: "Fasecolda — Claims History" },
	fasecolda_values: { es: "Fasecolda — Valores", en: "Fasecolda — Valuations" },
	sibga_valuation: { es: "MinTransporte SIBGA — Avalúo comercial oficial", en: "MinTransporte SIBGA — Official Commercial Valuation" },
};

const CATEGORY_LABEL_TRANSLATIONS = {
	legal: { es: "Estado legal y cautelar", en: "Legal & Liens Status" },
	docs: { es: "SOAT y Técnico-Mecánica", en: "SOAT & Technical Inspection" },
	fines: { es: "Comparendos e impuestos", en: "Fines & Taxes" },
	history: { es: "Siniestros y accidentalidad", en: "Claims & Accidents" },
};

const HEALTH_LABEL_MAP = {
	Excelente: { en: "Excellent", es: "Excelente" },
	Excellent: { en: "Excellent", es: "Excelente" },
	"Precaución": { en: "Caution", es: "Precaución" },
	Caution: { en: "Caution", es: "Precaución" },
	"Alto Riesgo": { en: "High Risk", es: "Alto Riesgo" },
	"High Risk": { en: "High Risk", es: "Alto Riesgo" },
};

const state = {
	lang: "en",
	activeTab: "all",
	report: null,
	pendingInput: null,
	errorMessage: null,
	cancelled: false,
	actionBusy: null,
	actionNotice: null,
	pollTimer: null,
	pollAttempts: 0,
	hostCaps: {},
	hostLocale: "",
};

const app = new App({ name: "Verifik Vehicle Report", version: "1.0.0" }, {});

const rootEl = () => document.getElementById("app");

const escapeHtml = (value) =>
	String(value ?? "")
		.replace(/&/g, "&amp;")
		.replace(/</g, "&lt;")
		.replace(/>/g, "&gt;")
		.replace(/"/g, "&quot;")
		.replace(/'/g, "&#39;");

const safeHttpUrl = (value) => {
	if (typeof value !== "string") return "";
	const trimmed = value.trim();
	if (/^https?:\/\//i.test(trimmed)) return trimmed;
	return "";
};

const safeHexColor = (value) => {
	if (typeof value !== "string") return "";
	const trimmed = value.trim();
	return /^#[0-9a-fA-F]{3,8}$/.test(trimmed) ? trimmed : "";
};

const t = (key) => (STRINGS[state.lang] || STRINGS.en)[key] || STRINGS.en[key] || key;

const formatCop = (value) => {
	const num = Number(value);
	if (!Number.isFinite(num)) return String(value ?? "");
	return `$${Math.round(num).toLocaleString("es-CO")} COP`;
};

const formatDateTime = (iso) => {
	if (!iso) return "";
	const d = new Date(iso);
	if (Number.isNaN(d.getTime())) return String(iso);
	try {
		return new Intl.DateTimeFormat(state.lang === "es" ? "es-CO" : "en-US", {
			dateStyle: "medium",
			timeStyle: "short",
		}).format(d);
	} catch {
		return d.toISOString();
	}
};

const extractReportData = (result) => {
	if (!result || typeof result !== "object") return null;
	const sc = result.structuredContent;
	if (sc && typeof sc === "object") {
		if (sc.data && typeof sc.data === "object") return sc.data;
		if (sc.composedReport || sc.orderId || sc.id || sc.plate) return sc;
	}
	const text = result.content?.[0]?.text;
	if (typeof text === "string" && text.trim().startsWith("{")) {
		try {
			const parsed = JSON.parse(text);
			return parsed?.data || parsed;
		} catch {
			return null;
		}
	}
	return null;
};

const detectInitialLang = (data) => {
	const explicit = data?.lang || data?.composedReport?.meta?.lang;
	if (explicit === "en" || explicit === "es") return explicit;
	if (state.hostLocale.toLowerCase().startsWith("es")) return "es";
	if (state.hostLocale.toLowerCase().startsWith("en")) return "en";
	return "en";
};

const resolveOrderId = (data) => {
	if (!data || typeof data !== "object") return "";
	const raw = data.orderId || data.id || "";
	if (!raw || raw === "sandbox-preview") return "";
	return String(raw);
};

const resolvePlate = (data) =>
	String(
		data?.plate ||
			data?.input?.plate ||
			data?.composedReport?.meta?.plate ||
			state.pendingInput?.plate ||
			state.pendingInput?.input?.plate ||
			"---"
	)
		.trim()
		.toUpperCase();

const stopPolling = () => {
	if (state.pollTimer) {
		clearTimeout(state.pollTimer);
		state.pollTimer = null;
	}
};

const schedulePollIfNeeded = (data) => {
	stopPolling();
	const orderId = resolveOrderId(data);
	const status = String(data?.status || "").toLowerCase();
	const shouldPoll =
		Boolean(orderId) &&
		(data?.async === true || status === "paid" || status === "running" || status === "partial");
	if (!shouldPoll || !state.hostCaps?.serverTools || state.pollAttempts >= 24) return;

	const delayMs = status === "partial" ? 5000 : 2500;
	state.pollTimer = setTimeout(async () => {
		state.pollAttempts += 1;
		try {
			const res = await app.callServerTool({
				name: "reports_app_get_order",
				arguments: { id: orderId, lang: state.lang },
			});
			const nextData = extractReportData(res);
			if (nextData && !res.isError) {
				state.report = nextData;
				render();
				schedulePollIfNeeded(nextData);
			}
		} catch {
			// Ignore transient poll errors; next user action or render continues cleanly
		}
	}, delayMs);
};

const switchLanguage = async (nextLang) => {
	if (nextLang !== "en" && nextLang !== "es") return;
	if (state.lang === nextLang) return;
	state.lang = nextLang;
	render();

	if (!state.hostCaps?.serverTools || !state.report) return;
	const orderId = resolveOrderId(state.report);
	try {
		if (orderId) {
			const res = await app.callServerTool({
				name: "reports_app_get_order",
				arguments: { id: orderId, lang: nextLang },
			});
			const nextData = extractReportData(res);
			if (nextData && !res.isError) {
				state.report = nextData;
				render();
			}
		} else if (state.report.isSandbox || state.report.id === "sandbox-preview") {
			const plate = resolvePlate(state.report);
			const res = await app.callServerTool({
				name: "reports_app_get_sandbox_report",
				arguments: {
					plate: plate !== "---" ? plate : "SIM100",
					productCode: state.report.productCode || "co_vehicle_full",
					scenario: state.report.sandboxScenario || "auto",
					lang: nextLang,
				},
			});
			const nextData = extractReportData(res);
			if (nextData && !res.isError) {
				state.report = nextData;
				render();
			}
		}
	} catch {
		// Fall back to client-side localized labels already rendered
	}
};

const openExternalOrShowNotice = async (url, label) => {
	const safe = safeHttpUrl(url);
	if (!safe) return;
	if (state.hostCaps?.openLinks) {
		try {
			await app.openLink({ url: safe });
			return;
		} catch {
			// Fall through to inline link notice
		}
	}
	state.actionNotice = { label, url: safe };
	render();
};

const handleExportPdf = async () => {
	if (!state.report) return;
	const existing = safeHttpUrl(state.report.pdfUrl);
	if (existing) {
		await openExternalOrShowNotice(existing, t("openPdf"));
		return;
	}
	const orderId = resolveOrderId(state.report);
	if (!orderId || !state.hostCaps?.serverTools) return;

	state.actionBusy = "pdf";
	render();
	try {
		const res = await app.callServerTool({
			name: "reports_app_export_pdf",
			arguments: { id: orderId, lang: state.lang },
		});
		const payload = extractReportData(res);
		const url = safeHttpUrl(payload?.pdfUrl);
		if (url) {
			state.report.pdfUrl = url;
			await openExternalOrShowNotice(url, t("openPdf"));
		} else if (res.isError) {
			state.actionNotice = { label: t("errorTitle"), message: payload?.error?.message || "PDF export unavailable" };
		}
	} catch (err) {
		state.actionNotice = { label: t("errorTitle"), message: err?.message || "PDF export failed" };
	} finally {
		state.actionBusy = null;
		render();
	}
};

const handleShareLink = async () => {
	if (!state.report) return;
	const existing = safeHttpUrl(state.report.shareUrl);
	if (existing) {
		state.actionNotice = { label: t("shareLink"), url: existing };
		render();
		return;
	}
	const orderId = resolveOrderId(state.report);
	if (!orderId || !state.hostCaps?.serverTools) return;

	state.actionBusy = "share";
	render();
	try {
		const res = await app.callServerTool({
			name: "reports_app_create_share_link",
			arguments: { id: orderId, includeBranding: true },
		});
		const payload = extractReportData(res);
		const url = safeHttpUrl(payload?.shareUrl);
		if (url) {
			state.report.shareUrl = url;
			state.actionNotice = { label: t("shareLink"), url };
		} else if (res.isError) {
			state.actionNotice = { label: t("errorTitle"), message: payload?.error?.message || "Share link unavailable" };
		}
	} catch (err) {
		state.actionNotice = { label: t("errorTitle"), message: err?.message || "Share link failed" };
	} finally {
		state.actionBusy = null;
		render();
	}
};

const getScoreTone = (score) => {
	if (score >= 85) return { textClass: "tone-success", pillClass: "pill-success" };
	if (score >= 60) return { textClass: "tone-warning", pillClass: "pill-warning" };
	return { textClass: "tone-danger", pillClass: "pill-danger" };
};

const getCategoryStamp = (status) => {
	if (status === "alert") return { pillClass: "pill-danger", text: t("diagAlert") };
	if (status === "warn") return { pillClass: "pill-warning", text: t("diagWarn") };
	return { pillClass: "pill-success", text: t("diagOk") };
};

const getBlockStatusMeta = (status) => {
	if (status === "ok") return { pillClass: "pill-success", label: t("blockOk") };
	if (status === "pending_retry") return { pillClass: "pill-warning", label: t("blockRetrying") };
	if (status === "error") return { pillClass: "pill-danger", label: t("blockError") };
	if (status === "skipped") return { pillClass: "pill-neutral", label: t("blockSkipped") };
	return { pillClass: "pill-neutral", label: t("blockEmpty") };
};

const renderDiagnosticSummary = (data, plate) => {
	const summary = data?.composedReport?.summary || data?.summary;
	if (!summary) return "";
	const hasScore = typeof summary.healthScore === "number" && Number.isFinite(summary.healthScore);
	const categories = Array.isArray(summary.categories) ? summary.categories : [];
	if (!hasScore && !categories.length) return "";

	const scoreTone = hasScore ? getScoreTone(summary.healthScore) : null;
	const rawHealthLabel = summary.healthLabel || "";
	const localizedHealth = HEALTH_LABEL_MAP[rawHealthLabel]?.[state.lang] || rawHealthLabel;
	const vehicleTitle = (summary.vehicleTitle && String(summary.vehicleTitle).trim()) || `${t("titleForPlate")} ${plate}`;
	const colsClass = `cols-${Math.min(4, Math.max(1, categories.length))}`;

	return `
		<section class="vr-diagnostic" aria-label="${escapeHtml(t("diagnosticEyebrow"))}">
			<div class="vr-diagnostic-top${hasScore ? " has-score" : ""}${categories.length ? " has-categories" : ""}">
				<div class="vr-diagnostic-left">
					<p class="vr-eyebrow">${escapeHtml(t("diagnosticEyebrow"))}</p>
					<h2 class="vr-diagnostic-vehicle">${escapeHtml(vehicleTitle)}</h2>
				</div>
				${
					hasScore && scoreTone
						? `<div class="vr-score-pane">
								<div>
									<span class="vr-score-label">${escapeHtml(t("scoreLabel"))}</span>
									<p class="vr-score-value-row">
										<span class="vr-score-number ${scoreTone.textClass}">${escapeHtml(summary.healthScore)}</span>
										<span class="vr-score-max">/100</span>
									</p>
								</div>
								${localizedHealth ? `<span class="pill ${scoreTone.pillClass}">${escapeHtml(localizedHealth)}</span>` : ""}
							</div>`
						: ""
				}
			</div>
			${
				categories.length
					? `<div class="vr-cat-grid ${colsClass}">
							${categories
								.map((cat, idx) => {
									const stamp = getCategoryStamp(cat.status);
									const label = CATEGORY_LABEL_TRANSLATIONS[cat.id]?.[state.lang] || cat.label || cat.id;
									return `
										<div class="vr-cat-cell">
											<div class="vr-cat-head">
												<span class="vr-cat-index">${String(idx + 1).padStart(2, "0")}</span>
												<span class="pill ${stamp.pillClass}">${escapeHtml(stamp.text)}</span>
											</div>
											<div>
												<h3 class="vr-cat-label">${escapeHtml(label)}</h3>
												${cat.note ? `<p class="vr-cat-note">${escapeHtml(cat.note)}</p>` : ""}
											</div>
										</div>`;
								})
								.join("")}
						</div>`
					: ""
			}
		</section>`;
};

const renderVerdictStrip = (data) => {
	const summary = data?.composedReport?.summary || data?.summary;
	if (!summary) return "";

	const boolText = (val, pos = t("active"), neg = t("expired")) =>
		val === true ? pos : val === false ? neg : t("noRecord");

	const soatTone = summary.soatVigente === true ? "tone-success" : summary.soatVigente === false ? "tone-danger" : "tone-neutral";
	const rtmTone = summary.rtmVigente === true ? "tone-success" : summary.rtmVigente === false ? "tone-danger" : "tone-neutral";
	const liensTone = summary.tieneGravamenes === false ? "tone-success" : summary.tieneGravamenes === true ? "tone-danger" : "tone-neutral";
	const simitCount = typeof summary.comparendoCount === "number" ? summary.comparendoCount : null;
	const simitTone = simitCount === 0 ? "tone-success" : simitCount > 0 ? "tone-danger" : "tone-neutral";
	const claimsCount = typeof summary.sinisterCount === "number" ? summary.sinisterCount : null;
	const claimsTone = claimsCount === 0 ? "tone-success" : claimsCount > 0 ? "tone-danger" : "tone-neutral";

	const commercialValue = summary.sibgaCommercialValue != null ? formatCop(summary.sibgaCommercialValue) : "";
	const hasOwners = typeof summary.ownerCount === "number";

	const cards = [
		{
			label: t("soat"),
			value: boolText(summary.soatVigente),
			sub: summary.soatVencimiento || "",
			tone: soatTone,
		},
		{
			label: t("rtm"),
			value: boolText(summary.rtmVigente),
			sub: summary.rtmVencimiento || "",
			tone: rtmTone,
		},
		{
			label: t("liens"),
			value: summary.tieneGravamenes === true ? t("yes") : summary.tieneGravamenes === false ? t("no") : t("noRecord"),
			sub: "",
			tone: liensTone,
		},
		{
			label: t("simit"),
			value: simitCount !== null ? String(simitCount) : t("noRecord"),
			sub: summary.simitTotalGeneral != null ? formatCop(summary.simitTotalGeneral) : "",
			tone: simitTone,
		},
		{
			label: t("claims"),
			value: claimsCount !== null ? String(claimsCount) : t("noRecord"),
			sub: "",
			tone: claimsTone,
		},
		{
			label: hasOwners ? t("owners") : t("value"),
			value: hasOwners ? String(summary.ownerCount) : commercialValue || t("noRecord"),
			sub: hasOwners && commercialValue ? commercialValue : "",
			tone: "tone-neutral",
		},
	];

	return `
		<section aria-label="${escapeHtml(t("verdictHeading"))}">
			<p class="vr-section-label">${escapeHtml(t("verdictHeading"))}</p>
			<div class="vr-verdict-grid">
				${cards
					.map(
						(c) => `
					<div class="vr-verdict-card">
						<p class="vr-verdict-card-label">${escapeHtml(c.label)}</p>
						<p class="vr-verdict-card-val ${c.tone}">${escapeHtml(c.value)}</p>
						${c.sub ? `<p class="vr-verdict-card-sub" title="${escapeHtml(c.sub)}">${escapeHtml(c.sub)}</p>` : ""}
					</div>`
					)
					.join("")}
			</div>
		</section>`;
};

const getOrderedBlocks = (data) => {
	const composed = data?.composedReport;
	const rawBlocks = composed?.blocks;
	if (!rawBlocks || typeof rawBlocks !== "object") return [];

	const order = Array.isArray(composed.blockOrder) && composed.blockOrder.length
		? composed.blockOrder
		: Array.isArray(composed.order) && composed.order.length
			? composed.order
			: Object.keys(rawBlocks);

	const seen = new Set();
	const list = [];
	for (const id of [...order, ...Object.keys(rawBlocks)]) {
		if (seen.has(id) || !rawBlocks[id]) continue;
		seen.add(id);
		list.push({ blockId: id, ...rawBlocks[id] });
	}
	return list;
};

const renderBlockTable = (table) => {
	const cols = Array.isArray(table?.columns) ? table.columns : [];
	const rows = Array.isArray(table?.rows) ? table.rows : [];
	if (!cols.length || !rows.length) return "";

	return `
		<div class="vr-table-wrap">
			${table.title ? `<p class="vr-table-title">${escapeHtml(table.title)}</p>` : ""}
			<table class="vr-table">
				<thead>
					<tr>${cols.map((col) => `<th>${escapeHtml(col.label || col.key)}</th>`).join("")}</tr>
				</thead>
				<tbody>
					${rows
						.map(
							(row) => `<tr>${cols.map((col) => `<td>${escapeHtml(row?.[col.key] ?? "—")}</td>`).join("")}</tr>`
						)
						.join("")}
				</tbody>
			</table>
			${
				table._truncatedRows > 0
					? `<p class="vr-table-note">+${escapeHtml(table._truncatedRows)} ${escapeHtml(t("truncatedRowsNotice"))}</p>`
					: ""
			}
		</div>`;
};

const renderBlocksAndTabs = (data) => {
	const blocks = getOrderedBlocks(data);
	if (!blocks.length) return "";

	const tabs = [
		{ id: "all", label: t("tabAll") },
		...blocks.map((b) => ({
			id: b.blockId,
			label: BLOCK_TITLE_TRANSLATIONS[b.blockId]?.[state.lang] || b.title || b.blockId,
		})),
	];

	const activeTab = tabs.some((tab) => tab.id === state.activeTab) ? state.activeTab : "all";
	const visibleBlocks = activeTab === "all" ? blocks : blocks.filter((b) => b.blockId === activeTab);

	return `
		<section>
			<div class="vr-tablist" role="tablist" aria-label="Report sections">
				${tabs
					.map(
						(tab) =>
							`<button type="button" class="vr-tab" role="tab" data-tab-id="${escapeHtml(tab.id)}" aria-selected="${tab.id === activeTab ? "true" : "false"}">${escapeHtml(tab.label)}</button>`
					)
					.join("")}
			</div>
			<div class="vr-blocks-stack" style="margin-top: 14px;">
				${visibleBlocks
					.map((block) => {
						const title = BLOCK_TITLE_TRANSLATIONS[block.blockId]?.[state.lang] || block.title || block.blockId;
						const statusMeta = getBlockStatusMeta(block.status);
						const displayRows = Array.isArray(block.displayRows) ? block.displayRows : [];
						const tables = Array.isArray(block.tables) ? block.tables : [];
						return `
							<article class="vr-block-card" id="panel-${escapeHtml(block.blockId)}">
								<header class="vr-block-header">
									<h3 class="vr-block-title">${escapeHtml(title)}</h3>
									<span class="pill ${statusMeta.pillClass}">${escapeHtml(statusMeta.label)}</span>
								</header>
								<div class="vr-block-body">
									${
										displayRows.length
											? `<dl class="vr-kv-grid">
													${displayRows
														.map(
															(row) => `
														<div class="vr-kv-row">
															<dt>${escapeHtml(row.label)}</dt>
															<dd>${escapeHtml(row.value)}</dd>
														</div>`
														)
														.join("")}
												</dl>`
											: ""
									}
									${tables.map(renderBlockTable).join("")}
									${
										!displayRows.length && !tables.length
											? `<p class="vr-empty-msg">${escapeHtml(block.errorMessage || block.skipMessage || t("emptyBlock"))}</p>`
											: ""
									}
								</div>
							</article>`;
					})
					.join("")}
			</div>
		</section>`;
};

const renderAuditTrail = (data) => {
	const trail = Array.isArray(data?.composedReport?.auditTrail) ? data.composedReport.auditTrail : [];
	const hash = data?.verificationHash || data?.composedReport?.verificationHash || "";
	if (!trail.length && !hash) return "";

	return `
		<section class="vr-audit-card">
			<header class="vr-audit-header">
				<h3 class="vr-block-title">${escapeHtml(t("auditTitle"))}</h3>
				${hash ? `<span class="pill pill-neutral">${escapeHtml(t("shaLabel"))}: ${escapeHtml(hash)}</span>` : ""}
			</header>
			${
				trail.length
					? `<div class="vr-table-wrap" style="border: 0; border-radius: 0;">
							<table class="vr-table">
								<thead>
									<tr>
										<th>${escapeHtml(t("colSource"))}</th>
										<th>${escapeHtml(t("colEndpoint"))}</th>
										<th>${escapeHtml(t("colOutcome"))}</th>
										<th>${escapeHtml(t("colLatency"))}</th>
									</tr>
								</thead>
								<tbody>
									${trail
										.map(
											(entry) => `
										<tr>
											<td>${escapeHtml(`${entry.sequence ?? ""} · ${entry.sourceName || entry.blockId || ""}`)}</td>
											<td class="vr-mono">${escapeHtml(entry.endpoint || entry.featureCode || "")}</td>
											<td>${escapeHtml(entry.statusLabel || entry.status || "")}</td>
											<td class="vr-mono">${entry.durationMs != null ? `${escapeHtml(entry.durationMs)} ms` : "—"}</td>
										</tr>`
										)
										.join("")}
								</tbody>
							</table>
						</div>`
					: ""
			}
		</section>`;
};

const render = () => {
	const root = rootEl();
	if (!root) return;

	if (state.errorMessage) {
		root.innerHTML = `
			<div class="vr-banner vr-banner-sandbox">
				<div>
					<p class="vr-banner-title">${escapeHtml(t("errorTitle"))}</p>
					<p class="vr-banner-body">${escapeHtml(state.errorMessage)}</p>
				</div>
			</div>`;
		return;
	}

	if (state.cancelled) {
		root.innerHTML = `
			<div class="vr-loading-card">
				<p class="vr-eyebrow">VERIFIK REPORTS</p>
				<h2 class="vr-title">${escapeHtml(t("cancelledTitle"))}</h2>
			</div>`;
		return;
	}

	if (!state.report) {
		const plate = resolvePlate(null);
		root.innerHTML = `
			<div class="vr-loading-card">
				<p class="vr-eyebrow">${escapeHtml(t("loadingSubtitle"))}${plate !== "---" ? ` · ${escapeHtml(plate)}` : ""}</p>
				<h2 class="vr-title">${escapeHtml(t("loadingTitle"))}</h2>
				<div class="vr-skeleton-line"></div>
				<div class="vr-skeleton-line short"></div>
			</div>`;
		return;
	}

	const data = state.report;
	const plate = resolvePlate(data);
	const isSandbox = Boolean(data.isSandbox || data.id === "sandbox-preview");
	const status = String(data.status || "completed").toLowerCase();
	const isPartial = status === "partial";
	const isProcessing = data.async === true || status === "paid" || status === "running";
	const orderId = resolveOrderId(data);
	const canPdf = Boolean(safeHttpUrl(data.pdfUrl) || (orderId && state.hostCaps?.serverTools && !isProcessing));
	const canShare = Boolean(safeHttpUrl(data.shareUrl) || (orderId && state.hostCaps?.serverTools && !isProcessing));

	const branding = data.brandingOverride || data.branding || null;
	const brandColor = safeHexColor(branding?.brandColor);
	const eyebrowText = branding?.businessName
		? `${branding.businessName} · VERIFIK REPORTS`
		: isSandbox
			? t("eyebrowSandbox")
			: t("eyebrowOfficial");

	const statusBadge =
		status === "completed"
			? { cls: "pill-success", text: t("statusComplete") }
			: status === "partial"
				? { cls: "pill-warning", text: t("statusPartial") }
				: isProcessing
					? { cls: "pill-accent", text: t("statusProcessing") }
					: status.includes("refund")
						? { cls: "pill-accent", text: t("statusRefunded") }
						: { cls: "pill-danger", text: t("statusFailed") };

	const timestamp = formatDateTime(data.completedAt || data.createdAt || data.composedReport?.meta?.generatedAt);

	root.innerHTML = `
		${
			isSandbox
				? `<div class="vr-banner vr-banner-sandbox" role="status">
						<div>
							<p class="vr-banner-title">${escapeHtml(t("sandboxBannerTitle"))}</p>
							<p class="vr-banner-body">${escapeHtml(t("sandboxBannerBody"))}</p>
						</div>
					</div>`
				: ""
		}
		${
			isPartial
				? `<div class="vr-banner vr-banner-partial" role="status">
						<div>
							<p class="vr-banner-title">${escapeHtml(t("partialBannerTitle"))}</p>
							<p class="vr-banner-body">${escapeHtml(t("partialBannerBody"))}</p>
						</div>
					</div>`
				: ""
		}
		${
			isProcessing
				? `<div class="vr-banner vr-banner-partial" role="status">
						<div>
							<p class="vr-banner-title">${escapeHtml(t("processingTitle"))}</p>
							<p class="vr-banner-body">${escapeHtml(t("processingBody"))}</p>
						</div>
					</div>`
				: ""
		}
		<header class="vr-header" ${brandColor ? `style="border-top: 3px solid ${escapeHtml(brandColor)};"` : ""}>
			<div class="vr-identity">
				<div class="vr-plate-badge" aria-label="Plate ${escapeHtml(plate)}">
					<span class="vr-plate-country">COLOMBIA</span>
					<span class="vr-plate-value">${escapeHtml(plate)}</span>
				</div>
				<div>
					<p class="vr-eyebrow">${escapeHtml(eyebrowText)}</p>
					<h1 class="vr-title">${escapeHtml(`${t("titleForPlate")} ${plate}`)}</h1>
					<div class="vr-meta-row">
						<span class="pill ${statusBadge.cls}">${escapeHtml(statusBadge.text)}</span>
						${orderId ? `<span class="vr-mono">#${escapeHtml(orderId.slice(-8))}</span>` : ""}
						${timestamp ? `<span>${escapeHtml(timestamp)}</span>` : ""}
					</div>
				</div>
			</div>
			<div class="vr-toolbar">
				<div class="vr-lang-switch" role="group" aria-label="Language">
					<button type="button" class="vr-lang-btn" data-lang="en" aria-pressed="${state.lang === "en" ? "true" : "false"}">EN</button>
					<button type="button" class="vr-lang-btn" data-lang="es" aria-pressed="${state.lang === "es" ? "true" : "false"}">ES</button>
				</div>
				${
					canPdf
						? `<button type="button" class="vr-btn vr-btn-primary" data-action="pdf" ${state.actionBusy === "pdf" ? "disabled" : ""}>${escapeHtml(state.actionBusy === "pdf" ? t("exportingPdf") : data.pdfUrl ? t("openPdf") : t("exportPdf"))}</button>`
						: ""
				}
				${
					canShare
						? `<button type="button" class="vr-btn" data-action="share" ${state.actionBusy === "share" ? "disabled" : ""}>${escapeHtml(state.actionBusy === "share" ? t("sharingLink") : t("shareLink"))}</button>`
						: ""
				}
			</div>
		</header>
		${
			state.actionNotice
				? `<div class="vr-action-notice">
						<div>
							<strong>${escapeHtml(state.actionNotice.label)}:</strong>
							${
								state.actionNotice.url
									? ` <span class="vr-action-url">${escapeHtml(state.actionNotice.url)}</span>`
									: ` <span>${escapeHtml(state.actionNotice.message || "")}</span>`
							}
						</div>
						${
							state.actionNotice.url
								? `<div style="display:flex;gap:6px;">
										<button type="button" class="vr-btn" data-action="copy-url">${escapeHtml(t("copyLink"))}</button>
										${
											state.hostCaps?.openLinks
												? `<button type="button" class="vr-btn" data-action="open-notice-url">${escapeHtml(t("openLink"))}</button>`
												: ""
										}
									</div>`
								: ""
						}
					</div>`
				: ""
		}
		${renderDiagnosticSummary(data, plate)}
		${renderVerdictStrip(data)}
		${renderBlocksAndTabs(data)}
		${renderAuditTrail(data)}
	`;
};

const bindEvents = () => {
	const root = rootEl();
	if (!root) return;

	root.addEventListener("click", (event) => {
		const target = event.target.closest("button");
		if (!target) return;

		if (target.dataset.lang) {
			void switchLanguage(target.dataset.lang);
			return;
		}
		if (target.dataset.tabId) {
			state.activeTab = target.dataset.tabId;
			render();
			return;
		}
		if (target.dataset.action === "pdf") {
			void handleExportPdf();
			return;
		}
		if (target.dataset.action === "share") {
			void handleShareLink();
			return;
		}
		if (target.dataset.action === "open-notice-url" && state.actionNotice?.url) {
			void openExternalOrShowNotice(state.actionNotice.url, state.actionNotice.label);
			return;
		}
		if (target.dataset.action === "copy-url" && state.actionNotice?.url) {
			if (navigator.clipboard?.writeText) {
				void navigator.clipboard.writeText(state.actionNotice.url).then(() => {
					target.textContent = t("copied");
				});
			}
		}
	});

	root.addEventListener("keydown", (event) => {
		const target = event.target.closest('[role="tab"]');
		if (!target) return;
		const tabs = [...root.querySelectorAll('[role="tab"]')];
		const idx = tabs.indexOf(target);
		if (idx < 0) return;

		let nextIdx = -1;
		if (event.key === "ArrowRight") nextIdx = (idx + 1) % tabs.length;
		else if (event.key === "ArrowLeft") nextIdx = (idx - 1 + tabs.length) % tabs.length;
		else if (event.key === "Home") nextIdx = 0;
		else if (event.key === "End") nextIdx = tabs.length - 1;
		if (nextIdx < 0) return;

		event.preventDefault();
		const nextTab = tabs[nextIdx];
		state.activeTab = nextTab.dataset.tabId || "all";
		render();
		const refocused = root.querySelector(`[data-tab-id="${CSS.escape(state.activeTab)}"]`);
		refocused?.focus();
	});
};

const applyHostContext = (ctx) => {
	if (!ctx || typeof ctx !== "object") return;
	if (ctx.theme) applyDocumentTheme(ctx.theme);
	if (ctx.styles?.variables) applyHostStyleVariables(ctx.styles.variables);
	if (typeof ctx.locale === "string" && ctx.locale) {
		state.hostLocale = ctx.locale;
	}
};

// Register all handlers BEFORE calling app.connect() per MCP App lifecycle spec.
app.ontoolinput = (params) => {
	state.pendingInput = params?.arguments || null;
	state.errorMessage = null;
	state.cancelled = false;
	if (!state.report) render();
};

app.ontoolresult = (result) => {
	state.cancelled = false;
	if (result?.isError) {
		const payload = extractReportData(result);
		state.errorMessage = payload?.error?.message || result.content?.[0]?.text || "Tool call failed";
		render();
		return;
	}
	const data = extractReportData(result);
	if (data) {
		state.errorMessage = null;
		state.report = data;
		state.lang = detectInitialLang(data);
		state.pollAttempts = 0;
		render();
		schedulePollIfNeeded(data);
	}
};

app.ontoolcancelled = () => {
	stopPolling();
	state.cancelled = true;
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
		if (!state.report && state.hostLocale.toLowerCase().startsWith("es")) {
			state.lang = "es";
			render();
		}
	})
	.catch(() => {
		// Standalone preview fallback if opened outside an MCP host
	});
