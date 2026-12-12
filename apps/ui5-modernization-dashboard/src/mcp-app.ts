import {
  App,
  applyDocumentTheme,
  applyHostFonts,
  applyHostStyleVariables,
  type McpUiHostContext,
} from "@modelcontextprotocol/ext-apps";
import { marked } from "marked";
import DOMPurify from "dompurify";
import "./mcp-app.css";

// ── UI5 Web Components ─────────────────────────────────────────────────────────
// 🔴 CRITICAL: never import "@ui5/webcomponents*/dist/Assets.js" — it registers ALL
// themes + ALL i18n/CLDR and the single-file build then inlines the lot (~14 MB).
// Instead register ONLY the two needed themes (sap_horizon_dark + sap_horizon), for
// each of the three packages that ship theme parameters, using the raw CSS bundles we
// import directly. This is the minimal registration — two themes, no i18n/CLDR.
// See MIGRATION-UI5-WEBCOMPONENTS.md.
import { registerThemePropertiesLoader } from "@ui5/webcomponents-base/dist/asset-registries/Themes.js";
import { setTheme } from "@ui5/webcomponents-base/dist/config/Theme.js";
import darkThemingParams from "@ui5/webcomponents-theming/dist/generated/themes/sap_horizon_dark/parameters-bundle.css.js";
import darkBaseParams from "@ui5/webcomponents/dist/generated/themes/sap_horizon_dark/parameters-bundle.css.js";
import darkFioriParams from "@ui5/webcomponents-fiori/dist/generated/themes/sap_horizon_dark/parameters-bundle.css.js";
import lightThemingParams from "@ui5/webcomponents-theming/dist/generated/themes/sap_horizon/parameters-bundle.css.js";
import lightBaseParams from "@ui5/webcomponents/dist/generated/themes/sap_horizon/parameters-bundle.css.js";
import lightFioriParams from "@ui5/webcomponents-fiori/dist/generated/themes/sap_horizon/parameters-bundle.css.js";

// The theming package carries the base sap* design tokens on :root; the component
// packages author their tokens (incl. density params like row/list-item height)
// under :host, so they MUST be registered with cssVariablesTarget "host" — otherwise
// those :host vars never resolve and controls collapse (e.g. table rows lose height).
registerThemePropertiesLoader("@ui5/webcomponents-theming", "sap_horizon_dark", async () => darkThemingParams);
registerThemePropertiesLoader("@ui5/webcomponents",         "sap_horizon_dark", async () => darkBaseParams, "host");
registerThemePropertiesLoader("@ui5/webcomponents-fiori",   "sap_horizon_dark", async () => darkFioriParams, "host");
registerThemePropertiesLoader("@ui5/webcomponents-theming", "sap_horizon",      async () => lightThemingParams);
registerThemePropertiesLoader("@ui5/webcomponents",         "sap_horizon",      async () => lightBaseParams, "host");
registerThemePropertiesLoader("@ui5/webcomponents-fiori",   "sap_horizon",      async () => lightFioriParams, "host");

import "@ui5/webcomponents/dist/Card.js";
import "@ui5/webcomponents/dist/CardHeader.js";
import "@ui5/webcomponents/dist/Button.js";
import "@ui5/webcomponents/dist/Tag.js";
import "@ui5/webcomponents/dist/Title.js";
import "@ui5/webcomponents/dist/Icon.js";
import "@ui5/webcomponents/dist/BusyIndicator.js";
import "@ui5/webcomponents/dist/List.js";
import "@ui5/webcomponents/dist/ListItemStandard.js";
import "@ui5/webcomponents/dist/Table.js";
import "@ui5/webcomponents/dist/TableHeaderRow.js";
import "@ui5/webcomponents/dist/TableHeaderCell.js";
import "@ui5/webcomponents/dist/TableRow.js";
import "@ui5/webcomponents/dist/TableCell.js";
import "@ui5/webcomponents/dist/Bar.js";
import "@ui5/webcomponents/dist/Popover.js";
import "@ui5/webcomponents/dist/ProgressIndicator.js";
import "@ui5/webcomponents-fiori/dist/IllustratedMessage.js";
import "@ui5/webcomponents-fiori/dist/illustrations/tnt/Tools.js";
import "@ui5/webcomponents-fiori/dist/illustrations/tnt/Settings.js";
import "@ui5/webcomponents-fiori/dist/illustrations/NoTasks.js";
import "@ui5/webcomponents-fiori/dist/illustrations/BeforeSearch.js";
import "@ui5/webcomponents-fiori/dist/illustrations/Connection.js";
import "@ui5/webcomponents-fiori/dist/illustrations/ReloadScreen.js";
import "@ui5/webcomponents-fiori/dist/illustrations/KeyTask.js";
import "@ui5/webcomponents-fiori/dist/illustrations/NoData.js";
import "@ui5/webcomponents-icons/dist/sys-enter-2.js";
import "@ui5/webcomponents-icons/dist/process.js";
import "@ui5/webcomponents-icons/dist/accept.js";
import "@ui5/webcomponents-icons/dist/alert.js";
import "@ui5/webcomponents-icons/dist/error.js";
import "@ui5/webcomponents-icons/dist/information.js";
import "@ui5/webcomponents-icons/dist/document.js";
import "@ui5/webcomponents-icons/dist/document-text.js";
import "@ui5/webcomponents-icons/dist/task.js";
import "@ui5/webcomponents-icons/dist/history.js";
import "@ui5/webcomponents-icons/dist/trend-up.js";
import "@ui5/webcomponents-icons/dist/source-code.js";
import "@ui5/webcomponents-icons/dist/developer-settings.js";
import "@ui5/webcomponents-icons/dist/download.js";
import "@ui5/webcomponents-icons/dist/combine.js";
import "@ui5/webcomponents-icons/dist/stop.js";
import "@ui5/webcomponents-icons/dist/pause.js";
import "@ui5/webcomponents-icons/dist/play.js";
import "@ui5/webcomponents-icons/dist/detail-view.js";
import "@ui5/webcomponents-icons/dist/quality-issue.js";

// Standalone / fallback default: follow the browser's prefers-color-scheme.
// In Desktop mode handleHostContext overrides this with the host's actual theme.
// Must come AFTER all registerThemePropertiesLoader calls so the theme can resolve.
function resolveStandaloneTheme(): "sap_horizon" | "sap_horizon_dark" {
  return window.matchMedia("(prefers-color-scheme: light)").matches
    ? "sap_horizon"
    : "sap_horizon_dark";
}
setTheme(resolveStandaloneTheme());
window.matchMedia("(prefers-color-scheme: light)").addEventListener("change", () => {
  if (!document.body.classList.contains("desktop")) setTheme(resolveStandaloneTheme());
});

// ── Types ────────────────────────────────────────────────────────────────────

type PhaseStatus = "pending" | "running" | "testing" | "completed" | "failed";
type GateStatus = "idle" | "running" | "passed" | "failed";

interface PhaseState {
  id: number;
  name: string;
  description: string;
  status: PhaseStatus;
  gateStatus: GateStatus;
  gateDurationSeconds: number | null;
  gateTestsPassed: number | null;
  gateTestsTotal: number | null;
  gateNote: string | null;
  findingsBefore: number | null;
  findingsAfter: number | null;
  filesChanged: number | null;
  commit: string | null;
  commitMessage: string | null;
  skills: string[];
  durationSeconds: number | null;
}

// The modernization workflow always has these six phases (five fix phases + a final
// Documentation pass), matching the skill's phases schema. The dashboard renders the
// stepper from the pushed `phases` array; if a push ever carries a short array (e.g.
// only the phases that changed), we reconcile against this template so the stepper
// never shows fewer circles than the run actually has, and the Documentation phase
// is present even before it is pushed. Order matches the id sequence 1..6.
const EXPECTED_PHASES: ReadonlyArray<{ id: number; name: string }> = [
  { id: 1, name: "Mechanical Baseline" },
  { id: 2, name: "Foundation" },
  { id: 3, name: "Module System & Globals" },
  { id: 4, name: "Deprecated APIs" },
  { id: 5, name: "CSP Compliance" },
  { id: 6, name: "Documentation" },
];

// Fill in any missing expected phase as a pending placeholder so the stepper is
// always complete once a run is live. Phases actually present in the state win
// (including ids beyond the template, should they ever appear). Returns the input
// unchanged when there are no phases yet (idle/early screens must stay empty).
function reconcilePhases(phases: PhaseState[]): PhaseState[] {
  if (!Array.isArray(phases) || phases.length === 0) return phases;
  const byId = new Map<number, PhaseState>();
  for (const expected of EXPECTED_PHASES) {
    byId.set(expected.id, {
      id: expected.id,
      name: expected.name,
      description: "",
      status: "pending",
      gateStatus: "idle",
      gateDurationSeconds: null,
      gateTestsPassed: null,
      gateTestsTotal: null,
      gateNote: null,
      findingsBefore: null,
      findingsAfter: null,
      filesChanged: null,
      commit: null,
      commitMessage: null,
      skills: [],
      durationSeconds: null,
    });
  }
  for (const p of phases) byId.set(p.id, p);
  return [...byId.values()].sort((a, b) => a.id - b.id);
}

interface DeferredIssue {
  file: string;
  rule: string;
  message: string;
  reason: string;
}

interface GitCommit {
  hash: string;
  message: string;
  ts: string;
}

interface GitActivity {
  commits: GitCommit[];
  modifiedFiles: string[];
  lastPolledAt: string;
}

interface ModernizationState {
  runId: string;
  status: "idle" | "running" | "completed" | "stopped" | "paused";
  project: string;
  projectPath: string;
  ui5Version: string;
  model: string;
  verificationMode: string;
  buildCommand: string;
  testCommand: string;
  workingTreeStatus: string;
  originalBranch: string | null;
  workBranch: string | null;
  linterBaseline: number;
  totalFindings: number;
  findingsFixed: number;
  findingsRemaining: number;
  currentPhase: number;
  currentActivity: string;
  elapsedSeconds: number;
  overallProgress: number;
  phases: PhaseState[];
  deferredIssues: DeferredIssue[];
  reportPath: string;
  issuesPath: string;
  startedAt: string | null;
  completedAt: string | null;
  stoppedAt: string | null;
  stopReason: string | null;
  stopNote: string | null;
  stopRequested: boolean | null;
  pauseRequested: boolean | null;
  actionAck: "pause" | "stop" | null;
  awaitingInput: "gate" | "phase" | null;
  sessionId: string | null;
  resumeRequested: boolean | null;
  resumeNeedsAttention: boolean | null;
  activityEvent: { text: string; detail?: string[] } | null;
  activityHistory: Array<{ ts: string; text: string; detail?: string[] }> | null;
  phaseStartedAt: string | null;
  gitActivity: GitActivity | null;
  lastGitActivityAt: string | null;
  mergedAt: string | null;
  mergeStatus: "pending" | "merged" | "skipped" | null;
  stage: "started" | "linting" | "analyzed" | null;
  lastOutcome: {
    kind: "reset" | "merged-cleared";
    originalBranch: string | null;
    workBranch: string | null;
    at: string;
  } | null;
  serverBuild: string | null;
}

// Build identity burned in at build time (vite define). Compared against the
// server's `serverBuild` to warn when the Desktop loads a stale runtime copy.
declare const __BUILD_VERSION__: string | undefined;
const UI_BUILD: string = typeof __BUILD_VERSION__ !== "undefined" ? __BUILD_VERSION__ : "dev";

// ── DOM refs ─────────────────────────────────────────────────────────────────

const screenIdle = document.getElementById("screen-idle")!;
const screenDashboard = document.getElementById("screen-dashboard")!;
const screenCompleted = document.getElementById("screen-completed")!;
const stepperEl = document.getElementById("stepper")!;
const mdOverlay = document.getElementById("md-overlay")!;
const mdTitle = document.getElementById("md-title")!;
const mdBody = document.getElementById("md-body")!;
const mdClose = document.getElementById("md-close")!;

mdClose.addEventListener("click", () => mdOverlay.classList.add("hidden"));
mdOverlay.addEventListener("click", (e) => { if (e.target === mdOverlay) mdOverlay.classList.add("hidden"); });

// Activity-history overlay (mirrors the markdown overlay pattern). The feed is held
// in `latestActivityHistory` and rendered lazily — only when the popup is open.
const historyOverlay = document.getElementById("history-overlay")!;
const historyBody = document.getElementById("history-body")!;
const historyClose = document.getElementById("history-close")!;
let latestActivityHistory: Array<{ ts: string; text: string; detail?: string[] }> = [];

historyClose.addEventListener("click", () => historyOverlay.classList.add("hidden"));
historyOverlay.addEventListener("click", (e) => { if (e.target === historyOverlay) historyOverlay.classList.add("hidden"); });
document.getElementById("activity-history-btn")?.addEventListener("click", () => {
  renderHistoryBody();
  historyOverlay.classList.remove("hidden");
});

function renderHistoryBody() {
  if (latestActivityHistory.length === 0) {
    historyBody.innerHTML = `<p class="history-empty">No activity recorded yet.</p>`;
    return;
  }
  historyBody.innerHTML = latestActivityHistory.map((e) => {
    const time = e.ts ? new Date(e.ts).toLocaleTimeString("en-US") : "";
    const bullets = Array.isArray(e.detail) && e.detail.length
      ? `<ul class="history-detail">${e.detail.map(d => `<li>${escapeHtml(d)}</li>`).join("")}</ul>`
      : "";
    return `<div class="history-entry">
      <div class="history-entry-head"><span class="history-ts">${escapeHtml(time)}</span><span class="history-text">${escapeHtml(e.text)}</span></div>
      ${bullets}
    </div>`;
  }).join("");
}

// Preferred inline width for the dashboard. Reported to the host on connect so
// the panel renders a bit wider than the default.
const PREFERRED_WIDTH = 720;

// ── MCP App ──────────────────────────────────────────────────────────────────

const app = new App({ name: "UI5 Modernization", version: "1.0.0" });

function handleHostContext(ctx: McpUiHostContext) {
  setTheme(ctx.theme === "light" ? "sap_horizon" : "sap_horizon_dark");
  if (ctx.theme) applyDocumentTheme(ctx.theme);
  if (ctx.styles?.variables) applyHostStyleVariables(ctx.styles.variables);
  if (ctx.styles?.css?.fonts) applyHostFonts(ctx.styles.css.fonts);
  const modes = (ctx as any).availableDisplayModes as string[] | undefined;
  if (modes) availableDisplayModes = modes;
  const dm = (ctx as any).displayMode as string | undefined;
  if (dm) currentDisplayMode = dm;
  // Host's max iframe height — used to clamp our per-screen height requests.
  const maxH = (ctx as any).maxDimensions?.maxHeight as number | undefined;
  if (typeof maxH === "number" && maxH > 0) hostMaxHeight = maxH;
  syncFullscreenButtons();
}

// ── Fullscreen ──────────────────────────────────────────────────────────────
// Ready to use — add <ui5-button id="btn-fullscreen" icon="full-screen"
// design="Transparent"> to .dashboard-header in mcp-app.html and wire it with
// document.getElementById("btn-fullscreen")?.addEventListener("click", toggleFullscreen).
// Blocked by 3P feature gate 513873720 (epitaxyMcpAppPane) as of 2026-11-03.

let currentDisplayMode = "inline";
let availableDisplayModes: string[] = ["inline"];

function syncFullscreenButtons() {
  const isFullscreen = currentDisplayMode === "fullscreen";
  const icon = isFullscreen ? "exit-full-screen" : "full-screen";
  for (const id of ["btn-fullscreen", "btn-fullscreen-completed"]) {
    const btn = document.getElementById(id);
    if (!btn) continue;
    (btn as any).icon = icon;
  }
}

async function toggleFullscreen() {
  const next = currentDisplayMode === "fullscreen" ? "inline" : "fullscreen";
  try {
    const res = await app.requestDisplayMode({ mode: next });
    currentDisplayMode = (res as any).mode ?? next;
  } catch {
    // host rejected
  }
  syncFullscreenButtons();
}

// Ask the host for a wider inline frame AND a per-screen iframe height. We do NOT
// measure content — the Desktop flex:1 layout fills whatever iframe height the
// host grants, so the job here is simply to request an iframe tall enough for
// each screen. Idle is medium (smaller than running, but not cramped); running
// and completed are generous. Each request is a hint the host may cap — it is
// clamped to the host's reported maxHeight, and the .screen scroll fallback
// (mcp-app.css) covers the case where the host still gives less. Px values are
// starting points, tuned by trying them in the real Desktop widget.
const SCREEN_HEIGHTS: Record<"idle" | "dashboard" | "completed", number> = {
  idle: 430,
  dashboard: 760,
  completed: 760,
};

// Host-reported max iframe height (from HostContext.maxDimensions). 0 = unknown
// (no clamp). Set in handleHostContext.
let hostMaxHeight = 0;

// The screen we last asked the host to size for. showScreen runs on EVERY poll
// (~1.5s), so without this guard we'd re-send an identical sendSizeChanged each
// tick — and the host relayouts on each one, making the panel visibly pulse
// (shrink + grow back). Only request when the screen actually changes.
let lastSizedScreen: "idle" | "dashboard" | "completed" | null = null;

function requestScreenHeight(name: "idle" | "dashboard" | "completed") {
  // Only meaningful in the Desktop MCP bridge; in the browser the window owns the
  // height and sendSizeChanged is a no-op.
  if (standaloneMode) return;
  if (name === lastSizedScreen) return; // no change → don't re-trigger a host relayout
  lastSizedScreen = name;
  let height = SCREEN_HEIGHTS[name];
  if (hostMaxHeight > 0) height = Math.min(height, hostMaxHeight);
  app.sendSizeChanged({ width: PREFERRED_WIDTH, height }).catch(() => {});
}

// ── Render ───────────────────────────────────────────────────────────────────

function showScreen(name: "idle" | "dashboard" | "completed") {
  screenIdle.classList.toggle("hidden", name !== "idle");
  screenDashboard.classList.toggle("hidden", name !== "dashboard");
  screenCompleted.classList.toggle("hidden", name !== "completed");
  // Ask the host for an iframe height that suits this screen (idle smaller than
  // running/completed). No-op in the browser.
  requestScreenHeight(name);
}

function setText(id: string, value: string) {
  const el = document.getElementById(id);
  if (el) el.textContent = value;
}

function formatElapsed(seconds: number): string {
  if (!seconds || isNaN(seconds) || seconds < 0) return "0s";
  const sec = Math.round(seconds);
  if (sec < 60) return `${sec}s`;
  const h = Math.floor(sec / 3600);
  const m = Math.floor((sec % 3600) / 60);
  const s = sec % 60;
  if (h > 0) {
    return `${h}h ${m.toString().padStart(2, "0")}m ${s.toString().padStart(2, "0")}s`;
  }
  return `${m}m ${s.toString().padStart(2, "0")}s`;
}

function buildStepper(phases: PhaseState[]) {
  stepperEl.innerHTML = "";

  // Compute relative speed color for completed phases
  const durations = phases
    .filter((p) => p.status === "completed" && p.durationSeconds != null)
    .map((p) => p.durationSeconds as number);
  const minDur = durations.length ? Math.min(...durations) : 0;
  const maxDur = durations.length ? Math.max(...durations) : 0;
  const range = maxDur - minDur;

  function durationColor(d: number): string {
    if (range === 0) return "var(--sapPositiveColor)";
    const ratio = (d - minDur) / range;
    if (ratio < 0.33) return "var(--sapPositiveColor)";
    if (ratio < 0.67) return "var(--sapCriticalElementColor)";
    return "var(--sapNegativeColor)";
  }

  phases.forEach((phase, i) => {
    const step = document.createElement("div");
    step.className = `step ${phase.status}`;

    const circle = document.createElement("div");
    circle.className = "step-circle";
    if (phase.status === "completed") circle.textContent = "✓";
    else if (phase.status === "failed") circle.textContent = "✗";
    else circle.textContent = String(phase.id);

    const label = document.createElement("div");
    label.className = "step-label";
    label.textContent = phase.name;

    step.appendChild(circle);
    step.appendChild(label);

    if ((phase.status === "completed" || phase.status === "failed") && phase.durationSeconds != null) {
      const dur = document.createElement("div");
      dur.className = "step-duration";
      dur.textContent = formatElapsed(phase.durationSeconds);
      dur.style.color = phase.status === "failed" ? "var(--sapNegativeColor)" : durationColor(phase.durationSeconds);
      step.appendChild(dur);
    }

    stepperEl.appendChild(step);

    if (i < phases.length - 1) {
      // Gate circle: show after a phase if it has a non-idle gate
      const gate = phase.gateStatus;
      if (gate !== "idle") {
        // Short connector before gate
        const connBefore = document.createElement("div");
        const phaseDone = phase.status === "completed";
        const phaseFailed = phase.status === "failed";
        connBefore.className = `step-connector step-connector-short${phaseDone ? " completed" : ""}${phaseFailed ? " failed" : ""}`;
        stepperEl.appendChild(connBefore);

        // Gate node
        const gateStep = document.createElement("div");
        gateStep.className = `step step-gate gate-${gate}`;
        const gateCircle = document.createElement("div");
        gateCircle.className = "step-circle step-gate-circle";
        gateCircle.textContent = gate === "passed" ? "✓" : gate === "failed" ? "✗" : "⚙";
        const gateLabel = document.createElement("div");
        gateLabel.className = "step-label";
        gateLabel.textContent = "Gate";
        gateStep.appendChild(gateCircle);
        gateStep.appendChild(gateLabel);
        stepperEl.appendChild(gateStep);

        // Short connector after gate
        const connAfter = document.createElement("div");
        const gatePassed = gate === "passed";
        const gateFailed = gate === "failed";
        const nextActive = phases[i + 1]?.status === "running";
        connAfter.className = `step-connector step-connector-short${gatePassed ? " completed" : ""}${gateFailed ? " failed" : ""}${nextActive ? " active" : ""}`;
        stepperEl.appendChild(connAfter);
      } else {
        // Normal connector (no gate shown yet)
        const conn = document.createElement("div");
        const prevDone = phase.status === "completed";
        const prevFailed = phase.status === "failed";
        const nextActive = phases[i + 1]?.status === "running";
        conn.className = `step-connector${prevDone ? " completed" : ""}${prevFailed ? " failed" : ""}${nextActive ? " active" : ""}`;
        stepperEl.appendChild(conn);
      }
    }
  });
}

function buildPhaseCommits(phases: PhaseState[], gitActivity: GitActivity | null) {
  const container = document.getElementById("phase-commits")!;
  const completed = phases.filter((p) => (p.status === "completed" || p.status === "testing" || p.status === "failed") && p.commit);

  // Git-activity commits not yet in phases (in-progress work)
  const knownHashes = new Set(phases.map(p => p.commit).filter(Boolean));
  const liveCommits = (gitActivity?.commits ?? []).filter(c => !knownHashes.has(c.hash));

  if (completed.length === 0 && liveCommits.length === 0) {
    container.innerHTML = "";
    return;
  }

  const phaseRows = completed.map((p) => {
    const fixed = p.findingsBefore != null && p.findingsAfter != null
      ? `${p.findingsBefore - p.findingsAfter} fixed`
      : "";
    const dur = p.durationSeconds != null ? formatElapsed(p.durationSeconds) : "";
    return `<div class="commit-row">
      <span class="commit-phase">Phase ${p.id}</span>
      <span class="commit-hash">${p.commit}</span>
      <span class="commit-msg">${escapeHtml(p.commitMessage ?? "")}</span>
      <span class="commit-fixed">${fixed}</span>
      <span class="commit-dur">${dur}</span>
    </div>`;
  });

  const liveRows = liveCommits.map((c) => `<div class="commit-row commit-row-live">
      <span class="commit-phase" style="color:var(--sapInformativeColor)">live</span>
      <span class="commit-hash">${escapeHtml(c.hash)}</span>
      <span class="commit-msg">${escapeHtml(c.message)}</span>
      <span class="commit-fixed"></span>
      <span class="commit-dur"></span>
    </div>`);

  container.innerHTML = [...phaseRows, ...liveRows].join("");
  container.scrollTop = container.scrollHeight;
}

function escapeHtml(s: string): string {
  const d = document.createElement("div");
  d.textContent = s;
  return d.innerHTML;
}

// Render the structured "now" detail (bullets under the current-activity line) and the
// "Show full history" trigger from the server-owned activityHistory. Idempotent via
// data-sig so the fast poll doesn't rebuild the DOM every tick; also refreshes the
// history popup in place when it happens to be open.
function renderActivityDetail(state: ModernizationState) {
  const history = Array.isArray(state.activityHistory) ? state.activityHistory : [];
  latestActivityHistory = history;

  const detailEl = document.getElementById("activity-detail");
  const btn = document.getElementById("activity-history-btn");
  const newest = history[0];
  const detail = newest && Array.isArray(newest.detail) ? newest.detail : [];

  if (detailEl) {
    const sig = JSON.stringify(detail);
    if (detailEl.getAttribute("data-sig") !== sig) {
      detailEl.innerHTML = detail.map(d => `<li>${escapeHtml(d)}</li>`).join("");
      detailEl.setAttribute("data-sig", sig);
    }
  }
  if (btn) btn.style.display = history.length > 0 ? "" : "none";

  // Keep an open popup live without rebuilding it on every poll.
  if (!historyOverlay.classList.contains("hidden")) {
    const sig = String(history.length) + "|" + (newest?.ts ?? "");
    if (historyBody.getAttribute("data-sig") !== sig) {
      renderHistoryBody();
      historyBody.setAttribute("data-sig", sig);
    }
  }
}

// Whether the modified-files list is expanded to show all files (vs. capped at MAX_FILES
// with a "+N more" affordance). Toggled by the click handler below; persists across polls.
let gitFilesExpanded = false;
let gitActivityDelegated = false;
// Cached inputs so the delegated toggle can re-render with the current data.
let lastGitActivity: GitActivity | null = null;
let lastGitPhases: PhaseState[] = [];

function renderGitActivity(gitActivity: GitActivity | null, phases: PhaseState[], force = false) {
  const container = document.getElementById("git-activity")!;
  if (!container) return;
  lastGitActivity = gitActivity;
  lastGitPhases = phases;

  const modFiles = gitActivity?.modifiedFiles ?? [];
  // Filter out files that are already part of committed phases
  const committedPhases = phases.filter(p => p.status === "completed" || p.status === "failed");

  if (modFiles.length === 0) {
    if (container.innerHTML !== "") { container.innerHTML = ""; container.removeAttribute("data-sig"); }
    container.style.display = "none";
    return;
  }

  container.style.display = "";
  const MAX_FILES = 5;
  const extra = modFiles.length - MAX_FILES;

  // Idempotent render: the 0.6s poll must not rebuild (and reset) the list — or an open
  // "show all" would snap back under the user's click. Only rewrite when the file set or
  // the expanded state actually changed. Delegated click handler (bound once) survives it.
  const sig = `${modFiles.length}:${gitFilesExpanded}:${modFiles.join("|")}`;
  if (!force && container.getAttribute("data-sig") === sig) return;

  const visible = gitFilesExpanded ? modFiles : modFiles.slice(0, MAX_FILES);
  const fileList = visible.map(f => {
    const short = f.split("/").slice(-2).join("/");
    return `<span class="git-file">${escapeHtml(short)}</span>`;
  }).join(" ");

  let toggle = "";
  if (gitFilesExpanded && modFiles.length > MAX_FILES) {
    toggle = ` <button type="button" class="git-file-more-btn" data-git-toggle>show less</button>`;
  } else if (extra > 0) {
    toggle = ` <button type="button" class="git-file-more-btn" data-git-toggle>+${extra} more</button>`;
  }

  container.innerHTML = `<span class="git-activity-icon">✏</span> ${fileList}${toggle}`;
  container.classList.toggle("git-activity-expanded", gitFilesExpanded);
  container.setAttribute("data-sig", sig);

  // Bind the toggle once via delegation so it survives the innerHTML rewrites above.
  if (!gitActivityDelegated) {
    container.addEventListener("click", (e) => {
      const target = e.target as HTMLElement;
      if (target && target.closest("[data-git-toggle]")) {
        gitFilesExpanded = !gitFilesExpanded;
        renderGitActivity(lastGitActivity, lastGitPhases, true);
      }
    });
    gitActivityDelegated = true;
  }
}

function renderDashboard(state: ModernizationState) {
  // Preflight
  setText("pf-project", state.project || "—");
  setText("pf-version", state.ui5Version || "—");
  setText("pf-verification", state.verificationMode || "autonomous");
  const worktreeEl = document.getElementById("pf-worktree");
  const worktreeStatus = state.workingTreeStatus || "—";
  if (worktreeEl) {
    worktreeEl.textContent = worktreeStatus;
    const isClean = /clean/i.test(worktreeStatus);
    const isDirty = /dirty|modified|uncommitted/i.test(worktreeStatus);
    worktreeEl.className = `preflight-value ${isClean ? "preflight-clean" : isDirty ? "preflight-warn" : ""}`;
  }
  setText("pf-baseline", `${state.linterBaseline ?? 0} findings`);

  // Stepper — reconcile against the expected 6-phase template so a short phases push
  // can't collapse the stepper and the Documentation phase is always shown.
  const reconciledPhases = reconcilePhases(state.phases);
  buildStepper(reconciledPhases);

  // Current phase info
  const activePhase = state.phases.find((p) => p.status === "running")
    ?? state.phases[state.currentPhase - 1]
    ?? state.phases[0];

  const phaseCount = Math.max(reconciledPhases.length, state.phases.length);
  setText("phase-label", `Phase ${activePhase?.id ?? "—"} of ${phaseCount}`);
  setText("phase-title", activePhase?.name ?? "—");

  // Progress indicator
  const pct = state.overallProgress ?? 0;
  const progressEl = document.getElementById("progress-bar") as any;
  if (progressEl) {
    progressEl.value = pct;
    progressEl.displayValue = `${pct}%`;
  }

  // Status tag
  const isRunning = state.status === "running";
  const isGateRunning = state.phases?.some(p => p.gateStatus === "running");
  const isFailed = state.phases?.some(p => p.status === "failed" || p.gateStatus === "failed");
  const lastActive = state.lastGitActivityAt ? new Date(state.lastGitActivityAt).getTime() : null;
  const silentMs = lastActive !== null ? Date.now() - lastActive : null;
  const isWaiting = isRunning && silentMs !== null && silentMs > 90_000;
  const silentMin = silentMs !== null ? Math.round(silentMs / 60_000) : 0;
  const waitingText = silentMin >= 2 ? `Waiting... · ${silentMin}m ago` : "Waiting...";

  const statusEl = document.getElementById("phase-status");
  const statusText = document.getElementById("status-text");
  const statusBusy = document.getElementById("status-busy") as any;
  if (statusEl && statusText && statusBusy) {
    statusEl.className = "phase-status";
    if (isFailed) {
      statusText.textContent = "Failed";
      statusEl.classList.add("status-failed");
      statusBusy.active = false;
    } else if (isWaiting) {
      statusText.textContent = waitingText;
      statusEl.classList.add("status-waiting");
      statusBusy.active = false;
    } else if (isGateRunning) {
      statusText.textContent = "Gate running";
      statusBusy.active = true;
    } else if (isRunning) {
      statusText.textContent = "Running";
      statusBusy.active = true;
    } else {
      statusText.textContent = activePhase?.status ?? "—";
      statusBusy.active = false;
    }
  }

  syncLiveTimer(0, state.phaseStartedAt ?? null);

  // Derive counters from phases when top-level fields lag behind
  const baseline = state.totalFindings ?? state.linterBaseline ?? 0;
  let fixed = state.findingsFixed ?? 0;
  let remaining = state.findingsRemaining ?? baseline;
  let progress = pct;
  if (baseline > 0 && state.phases?.length) {
    const done = state.phases.filter(
      (p) => p.status === "completed" && typeof p.findingsAfter === "number"
    );
    if (done.length > 0) {
      const lastRemaining = done[done.length - 1].findingsAfter!;
      const derived = baseline - lastRemaining;
      if (derived > fixed) { fixed = derived; remaining = lastRemaining; }
      const derivedPct = Math.round((fixed / baseline) * 100);
      if (derivedPct > progress) progress = derivedPct;
    }
  }

  setText("stat-fixed", String(fixed));
  setText("stat-total", String(baseline));
  setText("stat-progress", `${progress}%`);
  const progressEl2 = document.getElementById("progress-bar") as any;
  if (progressEl2 && progress > pct) {
    progressEl2.value = progress;
    progressEl2.displayValue = `${progress}%`;
  }
  const commits = state.phases.filter((p) => p.commit).length;
  setText("stat-commits", String(commits));

  // Activity + live git file changes
  setText("activity-text", state.currentActivity || "—");
  renderActivityDetail(state);
  renderGitActivity(state.gitActivity ?? null, state.phases);

  // Phase commit list
  buildPhaseCommits(state.phases, state.gitActivity ?? null);

  // Stop button in the header — only while the run is live.
  renderStopButton(state);
  renderPauseButton(state);
}

function renderGateRow(p: PhaseState): string {
  // Only render when a gate actually ran (manual mode leaves gateStatus idle)
  if (p.gateStatus !== "passed" && p.gateStatus !== "failed") return "";

  const hasCounts = p.gateTestsTotal != null && p.gateTestsPassed != null;
  // Three visual states (themed ui5-icon, colored via the ps-gate-* class):
  //  - failed            → red (error icon)
  //  - passed, not all   → amber (alert icon) — gate green-lit, but not all tests passed
  //  - passed, all green  → green (sys-enter-2 icon)
  const partial = p.gateStatus === "passed" && hasCounts
    && (p.gateTestsPassed as number) < (p.gateTestsTotal as number);

  let cls: string, icon: string, label: string;
  if (p.gateStatus === "failed") {
    cls = "ps-gate-fail"; icon = "error";
    label = hasCounts ? `Gate: ${p.gateTestsPassed}/${p.gateTestsTotal} passed` : "Gate failed";
  } else if (partial) {
    cls = "ps-gate-warn"; icon = "alert";
    label = `Gate: ${p.gateTestsPassed}/${p.gateTestsTotal} Tests passed`;
  } else {
    cls = "ps-gate-pass"; icon = "sys-enter-2";
    label = hasCounts ? `Gate: ${p.gateTestsPassed}/${p.gateTestsTotal} Tests passed` : "Gate passed";
  }

  const dur = p.gateDurationSeconds != null ? formatElapsed(p.gateDurationSeconds) : "";
  // The gate note no longer sits inline — it moves into an expandable panel. When a note
  // exists, the gate row becomes expandable and shows a "more…" affordance; a problem-free
  // gate (no note) stays plain and non-expandable.
  const hasNote = !!(p.gateNote && p.gateNote.trim());
  const open = expandedRows.has(`gate:${p.id}`);
  const more = hasNote
    ? ` <span class="ps-more">${open ? "less" : "more…"}</span><span class="ps-chevron${open ? " ps-chevron-open" : ""}" aria-hidden="true">▸</span>`
    : "";
  const rowAttrs = hasNote
    ? ` ps-expandable" data-expand="gate:${p.id}" role="button" tabindex="0" aria-expanded="${open}`
    : "";
  const gateRow = `<ui5-table-row class="ps-gate-row ${cls}${rowAttrs}">
      <ui5-table-cell></ui5-table-cell>
      <ui5-table-cell class="ps-gate-cell"><span class="ps-gate-label">${label} <ui5-icon name="${icon}" class="ps-gate-icon"></ui5-icon></span>${more}</ui5-table-cell>
      <ui5-table-cell class="ps-gate-spacer"></ui5-table-cell>
      <ui5-table-cell class="ps-gate-spacer"></ui5-table-cell>
      <ui5-table-cell></ui5-table-cell>
      <ui5-table-cell><span class="ps-gate-dur">${dur}</span></ui5-table-cell>
    </ui5-table-row>`;
  const gatePanel = (hasNote && open)
    ? panelRow(`<div class="ps-panel-note">${escapeHtml(p.gateNote as string)}</div>`)
    : "";
  return gateRow + gatePanel;
}

// A full-width panel row under a phase/gate row: one content cell + spacer cells so the
// content can breathe across the table width (same shape as the gate row).
function panelRow(innerHtml: string): string {
  return `<ui5-table-row class="ps-panel-row">
      <ui5-table-cell></ui5-table-cell>
      <ui5-table-cell class="ps-panel"><div class="ps-panel-inner">${innerHtml}</div></ui5-table-cell>
      <ui5-table-cell class="ps-gate-spacer"></ui5-table-cell>
      <ui5-table-cell class="ps-gate-spacer"></ui5-table-cell>
      <ui5-table-cell></ui5-table-cell>
      <ui5-table-cell></ui5-table-cell>
    </ui5-table-row>`;
}

// Build the expandable detail panel for a finished phase, entirely from state (no .md).
function buildPhasePanel(p: PhaseState, history: ModernizationState["activityHistory"]): string {
  const parts: string[] = [];
  if (p.description) parts.push(`<div class="ps-panel-desc">${escapeHtml(p.description)}</div>`);

  // Prose-ish summary from the numeric fields (only the parts that exist).
  const bits: string[] = [];
  if (p.findingsBefore != null && p.findingsAfter != null) {
    const resolved = p.findingsBefore - p.findingsAfter;
    bits.push(`${resolved} finding${resolved !== 1 ? "s" : ""} resolved (${p.findingsBefore} → ${p.findingsAfter})`);
  }
  if (p.filesChanged != null) bits.push(`across ${p.filesChanged} file${p.filesChanged !== 1 ? "s" : ""}`);
  if (p.durationSeconds != null) bits.push(`in ${formatElapsed(p.durationSeconds)}`);
  if (bits.length) parts.push(`<div class="ps-panel-summary">${escapeHtml(bits.join(" "))}.</div>`);

  if (Array.isArray(p.skills) && p.skills.length) {
    parts.push(`<div class="ps-panel-skills"><span class="ps-panel-key">Applied:</span> ${p.skills.map(s => `<code>${escapeHtml(s)}</code>`).join(" ")}</div>`);
  }
  if (p.commit) {
    parts.push(`<div class="ps-panel-commit"><span class="ps-panel-key">Commit:</span> <span class="hash">${escapeHtml(p.commit)}</span>${p.commitMessage ? ` — ${escapeHtml(p.commitMessage)}` : ""}</div>`);
  }

  // Activity for this phase (from activityHistory), oldest first, with detail bullets.
  const acts = activityForPhase(history, p.id);
  if (acts.length) {
    const items = acts.map((e) => {
      const detail = Array.isArray(e.detail) && e.detail.length
        ? `<ul class="ps-panel-detail">${e.detail.map(d => `<li>${escapeHtml(d)}</li>`).join("")}</ul>`
        : "";
      return `<li>${escapeHtml(e.text)}${detail}</li>`;
    }).join("");
    parts.push(`<div class="ps-panel-activity"><span class="ps-panel-key">Activity:</span><ul>${items}</ul></div>`);
  }

  return panelRow(parts.join(""));
}


// Completed-screen gimmick: clicking a stat card briefly highlights the matching column
// in the phase-summary table. The highlight state lives here (not just in the DOM) so it
// survives renderCompleted's full re-render on every poll tick; applyStatHighlight() is
// re-run at the end of renderCompleted, and a 3s timer clears it.
let highlightedStatCol: string | null = null;
let statHighlightPhase: "on" | "fading" = "on";
let statHighlightTimer: ReturnType<typeof setTimeout> | null = null;
let statFadeTimer: ReturnType<typeof setTimeout> | null = null;
let statHighlightDelegated = false;

function applyStatHighlight() {
  // Flash the matching column by restyling the slotted value spans inline. The UI5 table
  // defeats `background`/`outline` on slotted content, and clips an OUTSET box-shadow at
  // the cell edge (overflow:clip, 0 padding). An INSET box-shadow with a large spread fills
  // the span from the inside — so it reads as a solid fill exactly span-wide, with nothing
  // extending past the cell to clip. Set inline with !important (stylesheet rules lose here).
  //
  // Driven by phase so it re-applies correctly across the 0.6s poll re-render (which swaps
  // the span elements): "on" = full fill; "fading" = spread collapsed to 0 with a transition,
  // so a re-render mid-fade still lands on the fading styles instead of jumping.
  const fillSpread = statHighlightPhase === "fading" ? "0px" : "999px";
  const FILL = `inset 0 0 0 ${fillSpread} var(--sapCriticalElementColor, #f7bf00)`;
  document.querySelectorAll<HTMLElement>("#completed-phases [data-col]").forEach((span) => {
    if (span.getAttribute("data-col") === highlightedStatCol) {
      span.style.setProperty("box-shadow", FILL, "important");
      span.style.setProperty("color", statHighlightPhase === "fading" ? "transparent" : "var(--sapGroup_ContentBackground, #1d232a)", "important");
      span.style.setProperty("border-radius", "0.25rem", "important");
      span.style.setProperty("font-weight", "900", "important");
      span.style.setProperty("transition", "box-shadow 0.3s ease, color 0.3s ease", "important");
    } else {
      span.style.removeProperty("box-shadow");
      span.style.removeProperty("color");
      span.style.removeProperty("border-radius");
      span.style.removeProperty("font-weight");
      span.style.removeProperty("transition");
    }
  });
}

function flashStatColumn(col: string) {
  highlightedStatCol = col;
  statHighlightPhase = "on";
  if (statHighlightTimer) clearTimeout(statHighlightTimer);
  if (statFadeTimer) clearTimeout(statFadeTimer);
  applyStatHighlight();
  // After the hold, start the fade (fill shrinks + text fades via the transition), then
  // remove the inline styles once the 0.3s transition has visually completed.
  statHighlightTimer = setTimeout(() => {
    statHighlightPhase = "fading";
    applyStatHighlight();
    statFadeTimer = setTimeout(() => {
      highlightedStatCol = null;
      statHighlightTimer = null;
      statFadeTimer = null;
      applyStatHighlight();
    }, 300);
  }, 3000);
}

// Expandable phase/gate rows on the completed screen. Keys: "phase:<id>" / "gate:<id>".
// The Set lives outside the DOM so open panels survive renderCompleted's full rebuild on
// every poll tick (same reapply idea as the stat highlight). Delegated handler bound once.
const expandedRows = new Set<string>();
let phaseExpandDelegated = false;
let lastCompletedState: ModernizationState | null = null;

// Map activityHistory entries to a phase. Primary: the entry text starts with "Phase <N>".
// Fallback: the time window between this phase's first "starting" entry and the next phase's.
// Returns entries oldest-first (natural reading order within the phase).
function activityForPhase(history: ModernizationState["activityHistory"], phaseId: number): Array<{ ts: string; text: string; detail?: string[] }> {
  const list = Array.isArray(history) ? history : [];
  const prefix = new RegExp(`^Phase\\s+${phaseId}\\b`);
  const matched = list.filter((e) => prefix.test(e.text || ""));
  if (matched.length > 0) return matched.slice().reverse();
  // Fallback: window by "Phase N … starting" timestamps.
  const startOf = (n: number) => list.find((e) => new RegExp(`^Phase\\s+${n}\\b`).test(e.text || "") && /start/i.test(e.text || ""))?.ts;
  const thisStart = startOf(phaseId);
  const nextStart = startOf(phaseId + 1);
  if (!thisStart) return [];
  const inWindow = list.filter((e) => e.ts >= thisStart && (!nextStart || e.ts < nextStart));
  return inWindow.slice().reverse();
}

function renderCompleted(state: ModernizationState) {
  lastCompletedState = state;
  const endTime = state.stoppedAt ?? state.completedAt ?? null;
  const elapsedSec = (state.elapsedSeconds && state.elapsedSeconds > 0)
    ? state.elapsedSeconds
    : (state.startedAt && endTime)
      ? Math.round((new Date(endTime).getTime() - new Date(state.startedAt).getTime()) / 1000)
      : (state.startedAt ? Math.round((Date.now() - new Date(state.startedAt).getTime()) / 1000) : 0);
  const elapsed = formatElapsed(elapsedSec);
  const commits = state.phases.filter((p) => p.commit).length;
  const totalFiles = state.phases.reduce((s, p) => s + (p.filesChanged ?? 0), 0);

  const stopped = state.status === "stopped";
  const baseline = state.linterBaseline ?? 0;
  const fixed = state.findingsFixed ?? Math.max(baseline - (state.findingsRemaining ?? baseline), 0);
  const remaining = state.findingsRemaining ?? Math.max(baseline - fixed, 0);

  // Header: switch title/icon/subline between a completed and a user-stopped run.
  setText("completed-title", stopped ? "Modernization Stopped" : "Modernization Complete");
  const headerIcon = document.getElementById("completed-icon");
  if (headerIcon) headerIcon.setAttribute("name", stopped ? "process" : "sys-enter-2");
  if (stopped) {
    const reason = state.stopReason?.trim() || "Stopped by user";
    setText("completed-sub", `${reason} — ${remaining} findings remaining, ${fixed} resolved in ${elapsed}`);
  } else {
    setText("completed-sub", `${baseline} findings resolved across ${commits} commits in ${elapsed}`);
  }

  // Stats
  const statsEl = document.getElementById("completed-stats")!;
  statsEl.innerHTML = `
    <ui5-card class="completed-stat${stopped ? "" : " clickable"}"${stopped ? "" : ` data-stat="fixed" role="button" tabindex="0"`}>
      <div class="completed-stat-inner">
        <ui5-icon name="${stopped ? "quality-issue" : "task"}" class="completed-stat-icon ${stopped && remaining > 0 ? "warning" : stopped ? "" : "positive"}"></ui5-icon>
        <div>
          <div class="completed-stat-value ${stopped && remaining > 0 ? "warning" : stopped ? "" : "positive"}">${stopped ? remaining : baseline}</div>
          <div class="completed-stat-label">${stopped ? "findings remaining" : "findings resolved"}</div>
        </div>
      </div>
    </ui5-card>
    ${stopped ? `<ui5-card class="completed-stat clickable" data-stat="fixed" role="button" tabindex="0">
      <div class="completed-stat-inner">
        <ui5-icon name="accept" class="completed-stat-icon positive"></ui5-icon>
        <div>
          <div class="completed-stat-value positive">${fixed}</div>
          <div class="completed-stat-label">findings resolved</div>
        </div>
      </div>
    </ui5-card>` : ""}
    <ui5-card class="completed-stat clickable" data-stat="files" role="button" tabindex="0">
      <div class="completed-stat-inner">
        <ui5-icon name="document" class="completed-stat-icon"></ui5-icon>
        <div>
          <div class="completed-stat-value">${totalFiles}</div>
          <div class="completed-stat-label">files changed</div>
        </div>
      </div>
    </ui5-card>
    <ui5-card class="completed-stat clickable" data-stat="commits" role="button" tabindex="0">
      <div class="completed-stat-inner">
        <ui5-icon name="source-code" class="completed-stat-icon"></ui5-icon>
        <div>
          <div class="completed-stat-value">${commits}</div>
          <div class="completed-stat-label">commits</div>
        </div>
      </div>
    </ui5-card>`;

  // Phase summary (rows injected into the <ui5-table> declared in the HTML shell;
  // keep the slot="headerRow" child, replace only the body rows)
  const phasesEl = document.getElementById("completed-phases")!;
  phasesEl.querySelectorAll("ui5-table-row").forEach((r) => r.remove());
  // For a stopped run, a phase that was mid-flight has findingsAfter=null.
  // If it's the only running phase and the top-level findingsFixed is known,
  // derive a best-effort fixed count so the row isn't blank.
  const runningPhases = state.phases.filter(p => p.status === "running");
  const topFixed = state.findingsFixed ?? 0;
  const rowsHtml = state.phases.map((p) => {
    let effectiveAfter = p.findingsAfter;
    if (effectiveAfter == null && p.status === "running" && runningPhases.length === 1
        && p.findingsBefore != null && topFixed > 0) {
      effectiveAfter = p.findingsBefore - topFixed;
    }
    const fixed = (p.findingsBefore != null && effectiveAfter != null)
      ? p.findingsBefore - effectiveAfter
      : null;
    const dur = p.durationSeconds != null ? formatElapsed(p.durationSeconds) : "—";
    // A finished phase is expandable (there is always commit/findings/skills to show).
    const expandable = p.status === "completed" || p.status === "failed";
    const open = expandedRows.has(`phase:${p.id}`);
    const chevron = expandable
      ? `<span class="ps-chevron${open ? " ps-chevron-open" : ""}" aria-hidden="true">▸</span> `
      : "";
    const row = `<ui5-table-row class="${expandable ? "ps-expandable" : ""}"${expandable ? ` data-expand="phase:${p.id}" role="button" tabindex="0" aria-expanded="${open}"` : ""}>
      <ui5-table-cell>${p.id}</ui5-table-cell>
      <ui5-table-cell>${chevron}${escapeHtml(p.name)}</ui5-table-cell>
      <ui5-table-cell>${fixed != null && fixed > 0 ? `<span class="fixed" data-col="fixed">${fixed} fixed</span>` : `<span class="muted">—</span>`}</ui5-table-cell>
      <ui5-table-cell>${p.filesChanged != null ? `<span data-col="files">${p.filesChanged} files</span>` : `<span class="muted">—</span>`}</ui5-table-cell>
      <ui5-table-cell>${p.commit ? `<span class="hash" data-col="commits">${escapeHtml(p.commit)}</span>` : `<span class="muted">—</span>`}</ui5-table-cell>
      <ui5-table-cell>${dur}</ui5-table-cell>
    </ui5-table-row>`;
    const phasePanel = (expandable && open) ? buildPhasePanel(p, state.activityHistory) : "";
    return row + phasePanel + renderGateRow(p);
  }).join("");
  phasesEl.insertAdjacentHTML("beforeend", rowsHtml);

  // Stop reason note — shown below phase summary only for stopped runs with a reason
  const stopNoteEl = document.getElementById("stop-reason-note") as HTMLElement;
  const stopNoteTextEl = document.getElementById("stop-reason-text");
  if (stopped && state.stopNote && state.stopNote.trim() && stopNoteEl && stopNoteTextEl) {
    stopNoteTextEl.textContent = state.stopNote.trim();
    stopNoteEl.style.display = "";
  } else if (stopNoteEl) {
    stopNoteEl.style.display = "none";
  }

  // Deferred issues
  const issues = state.deferredIssues ?? [];
  const sectionEl = document.getElementById("section-issues") as HTMLElement;
  if (issues.length > 0) {
    sectionEl.style.display = "";
    setText("issues-count", String(issues.length));
    const issuesEl = document.getElementById("completed-issues")!;
    issuesEl.innerHTML = issues.map((issue) => `
      <div class="issue-row">
        <div class="issue-file"><ui5-icon name="document"></ui5-icon> ${escapeHtml(issue.file)}</div>
        <ui5-tag design="Critical" hide-state-icon>${escapeHtml(issue.rule)}</ui5-tag>
        <div class="issue-desc">${escapeHtml(issue.message)}${issue.reason ? ` <span class="issue-reason">→ ${escapeHtml(issue.reason)}</span>` : ""}</div>
      </div>`).join("");
  } else {
    sectionEl.style.display = "none";
  }

  // Links to report and issues files
  const linksEl = document.getElementById("completed-links")!;

  function linkCard(filePath: string | null | undefined, title: string, icon: string, sub: string) {
    // A stopped/partial run may not have written the report or issues file yet.
    if (!filePath) return "";
    const reportFile = filePath.split("/").pop() ?? "";
    const download = standaloneMode
      ? `http://localhost:3001/files/${encodeURIComponent(reportFile)}`
      : "";
    return `
    <ui5-card class="link-card">
      <div class="link-card-row">
        <button class="link-card-main" data-path="${escapeHtml(filePath)}" data-title="${escapeHtml(title)}">
          <ui5-icon name="${icon}" class="link-card-icon"></ui5-icon>
          <div class="link-card-text">
            <div class="link-card-title">${escapeHtml(title)}</div>
            <div class="link-card-sub">${escapeHtml(sub)}</div>
          </div>
        </button>${download ? `<a class="link-card-download" href="${escapeHtml(download)}" download title="Download"><ui5-icon name="download"></ui5-icon></a>` : ""}
      </div>
    </ui5-card>`;
  }

  linksEl.innerHTML =
    linkCard(state.reportPath, "MODERNIZATION-REPORT.md", "document-text", "Full phase breakdown & statistics") +
    linkCard(state.issuesPath, "MODERNIZATION-ISSUES.md", "alert", `${issues.length} deferred finding${issues.length !== 1 ? "s" : ""} for manual review`);

  linksEl.querySelectorAll<HTMLElement>(".link-card-main[data-path]").forEach((btn) => {
    btn.addEventListener("click", () => {
      const p = btn.dataset.path ?? "";
      const t = btn.dataset.title ?? "File";
      openMarkdown(p, t);
    });
  });

  // Merge: offer to merge the work branch into the original branch.
  renderMergeStatus(state);

  // Reset: only offered when the run recorded a dedicated modernization branch.
  // renderResetButton handles the branch-present guard and inline confirmation.
  renderResetButton(state);

  // Stat-card → column highlight. Bind the delegated handler once (survives re-renders),
  // and re-apply any active highlight so the 0.6s poll re-render doesn't wipe it.
  const statsForClick = document.getElementById("completed-stats");
  if (statsForClick && !statHighlightDelegated) {
    const trigger = (e: Event) => {
      const card = (e.target as HTMLElement)?.closest<HTMLElement>("[data-stat]");
      if (!card) return;
      const col = card.getAttribute("data-stat");
      if (col) flashStatColumn(col);
    };
    statsForClick.addEventListener("click", trigger);
    statsForClick.addEventListener("keydown", (e) => {
      if (e.key === "Enter" || e.key === " ") { e.preventDefault(); trigger(e); }
    });
    statHighlightDelegated = true;
  }

  // Expand/collapse phase & gate rows. One delegated handler on the table (bound once);
  // the open set drives the row rebuild, so open panels survive the 0.6s poll re-render.
  const phasesForExpand = document.getElementById("completed-phases");
  if (phasesForExpand && !phaseExpandDelegated) {
    const toggle = (e: Event) => {
      const rowEl = (e.target as HTMLElement)?.closest<HTMLElement>("[data-expand]");
      if (!rowEl) return;
      const key = rowEl.getAttribute("data-expand")!;
      if (expandedRows.has(key)) expandedRows.delete(key); else expandedRows.add(key);
      renderCompleted(lastCompletedState ?? state);
    };
    phasesForExpand.addEventListener("click", toggle);
    phasesForExpand.addEventListener("keydown", (e) => {
      if (e.key === "Enter" || e.key === " ") { e.preventDefault(); toggle(e); }
    });
    phaseExpandDelegated = true;
  }

  applyStatHighlight();
}

// Render the merge section on the completed screen.
// Three cases: clean (auto-merge ready), deferred (prompt user), gate failed (blocked).
function renderMergeStatus(state: ModernizationState, justMerged = false, force = false) {
  const mergeEl = document.getElementById("completed-merge")!;
  // Don't clobber an open inline-confirm row with a background poll re-render.
  if (!force && !justMerged && mergeEl.querySelector(".confirm-row")) return;
  if (!state.workBranch || !state.originalBranch || state.status === "stopped") {
    if (mergeEl.innerHTML !== "") { mergeEl.innerHTML = ""; mergeEl.removeAttribute("data-sig"); }
    return;
  }

  const phases = state.phases ?? [];
  const anyFailed = phases.some(p => p.status === "failed" || p.gateStatus === "failed");
  const hasDeferred = (state.deferredIssues?.length ?? 0) > 0;

  // Skip re-render when nothing visible changed — otherwise the 1.5s poll rebuilds
  // the merge button and a click landing in that window hits a detached element.
  const merged = state.mergeStatus === "merged" || justMerged;
  const sig = `${merged}|${anyFailed}|${hasDeferred}|${state.deferredIssues?.length ?? 0}|${state.workBranch}|${state.originalBranch}`;
  if (!force && !justMerged && mergeEl.getAttribute("data-sig") === sig) return;

  if (merged) {
    mergeEl.innerHTML = `
      <div class="merge-note merge-note-success">
        <ui5-icon name="combine"></ui5-icon>
        Merged <code>${escapeHtml(state.workBranch)}</code> into <code>${escapeHtml(state.originalBranch)}</code>.
      </div>`;
    mergeEl.setAttribute("data-sig", sig);
    return;
  }

  if (anyFailed) {
    mergeEl.innerHTML = `
      <div class="merge-note merge-note-blocked">
        <ui5-icon name="error"></ui5-icon>
        Auto-merge blocked — one or more verification gates failed. Review the failures first.
      </div>`;
    mergeEl.setAttribute("data-sig", sig);
    return;
  }

  const btnDesign = hasDeferred ? "Default" : "Emphasized";
  const note = hasDeferred
    ? `<div class="merge-note merge-note-warn">
        <ui5-icon name="alert"></ui5-icon>
        ${state.deferredIssues!.length} deferred issue${state.deferredIssues!.length !== 1 ? "s" : ""} — review before merging.
      </div>`
    : `<div class="merge-note merge-note-clean">
        <ui5-icon name="sys-enter-2"></ui5-icon>
        All gates passed — ready to merge.
      </div>`;

  mergeEl.innerHTML = `
    ${note}
    <ui5-button id="btn-merge-app" icon="combine" design="${btnDesign}">Merge into ${escapeHtml(state.originalBranch)}</ui5-button>`;
  mergeEl.setAttribute("data-sig", sig);
  document.getElementById("btn-merge-app")?.addEventListener("click", () => {
    // Only the deferred-issues case needs a confirmation (it merges unresolved work);
    // a clean merge runs straight away, matching the previous no-prompt behavior.
    if (hasDeferred) {
      confirmInline({
        container: mergeEl,
        question: `${state.deferredIssues!.length} unresolved issue${state.deferredIssues!.length !== 1 ? "s" : ""} — `
          + `merge into <code>${escapeHtml(state.originalBranch!)}</code> anyway?`,
        confirmLabel: `Merge anyway`,
        confirmDesign: "Emphasized",
        onConfirm: () => mergeApp(state),
        rewire: () => renderMergeStatus(state, false, true),
      });
    } else {
      mergeApp(state);
    }
  });
}

// Merge the modernization work branch into the original branch.
// Standalone/CLI → REST; Desktop → MCP tool.
// ── Reset / merge actions ─────────────────────────────────────────────────────
// Both buttons talk to the server the same way: REST in standalone/CLI, the MCP
// tool bridge in Desktop. The Desktop bridge can go stale after a server restart
// and then hang silently — so every call is bounded by a client-side timeout and
// every outcome is shown inline in the widget (not only via a dismissable alert).

const ACTION_TIMEOUT_MS = 15000;

// Two-stage click transparency: when the user requests a pause/stop we set the
// request locally (optimistic) AND mark it "ack pending". When a SERVER state
// later arrives still carrying the flag, that is the agent confirming it read the
// request → we show a second "confirmed" message once, then clear the pending
// mark. Keyed on the raw incoming state in applyState, not the locally-mutated
// object (which flips true immediately).
let pauseAckPending = false;
let stopAckPending = false;

// Auto-clear bookkeeping for the action-status label. Some "ok" messages (e.g. the
// resume success line) must not stick until the run ends — they clear after a timer
// AND/OR at the next phase change (whichever comes first). `actionStatusPhase` records
// the phase the current label was set in, so applyState can clear it on a phase change.
let actionStatusTimer: ReturnType<typeof setTimeout> | null = null;
let actionStatusPhase: number | null = null;
// Updated from applyState on every poll, so setActionStatus can tag a label with the
// phase it was shown in without the caller having to pass it.
let currentRenderedPhase: number | null = null;

function clearActionStatus() {
  if (actionStatusTimer) { clearTimeout(actionStatusTimer); actionStatusTimer = null; }
  actionStatusPhase = null;
  for (const id of ["completed-action-status", "dashboard-action-status"]) {
    const el = document.getElementById(id);
    if (!el) continue;
    el.className = id;
    el.textContent = "";
  }
}

function setActionStatus(
  kind: "working" | "ok" | "error",
  text: string,
  opts?: { autoClearMs?: number; clearOnPhaseChange?: boolean },
) {
  // Any new message supersedes a pending auto-clear from the previous one.
  if (actionStatusTimer) { clearTimeout(actionStatusTimer); actionStatusTimer = null; }
  // Tag this label with the current phase only when it should clear on a phase change;
  // otherwise null so applyState's phase-change clear leaves it alone.
  actionStatusPhase = opts?.clearOnPhaseChange ? currentRenderedPhase : null;

  const icon = kind === "working" ? "" : kind === "ok" ? "✓ " : "⚠ ";
  // Write to BOTH the completed-screen and the running-screen status elements.
  // Pause/Stop are clicked on the running screen, where #completed-action-status
  // is hidden; without the dashboard element the feedback was invisible there.
  // The currently hidden one simply isn't seen — no harm in updating both.
  for (const id of ["completed-action-status", "dashboard-action-status"]) {
    const el = document.getElementById(id);
    if (!el) continue;
    el.className = `${id} status-${kind}`;
    el.textContent = `${icon}${text}`;
  }

  if (opts?.autoClearMs && opts.autoClearMs > 0) {
    actionStatusTimer = setTimeout(clearActionStatus, opts.autoClearMs);
  }
}

// Inline confirmation for destructive actions. window.confirm/alert are blocked
// inside the sandboxed Desktop MCP-app iframe (they return false with no dialog),
// which is why the reset/merge buttons appeared dead there. Instead we swap the
// action button for a "<question> [confirm] [Cancel]" row inside its own
// container. Confirm runs onConfirm (which takes over feedback via the action
// status line); Cancel restores the original button by calling rewire().
function confirmInline(opts: {
  container: HTMLElement;
  question: string;        // may contain <code>…</code> for branch names
  confirmLabel: string;
  confirmDesign?: string;  // ui5-button design, e.g. "Negative" | "Emphasized"
  onConfirm: () => void;
  rewire: () => void;      // re-renders the original button + its click handler
}): void {
  const { container, question, confirmLabel, confirmDesign = "Negative", onConfirm, rewire } = opts;
  container.innerHTML = `
    <div class="confirm-row">
      <span class="confirm-q">${question}</span>
      <div class="confirm-actions">
        <ui5-button id="confirm-yes" design="${confirmDesign}">${escapeHtml(confirmLabel)}</ui5-button>
        <ui5-button id="confirm-cancel" design="Transparent">Cancel</ui5-button>
      </div>
    </div>`;
  document.getElementById("confirm-yes")?.addEventListener("click", () => onConfirm());
  document.getElementById("confirm-cancel")?.addEventListener("click", () => rewire());
}

// Render the reset button + its click handler into #completed-reset. Shared by the
// initial completed render, the post-merge re-render, and the inline-confirm cancel
// path so all three produce an identical, correctly-wired button.
function renderResetButton(state: ModernizationState, force = false) {
  const resetEl = document.getElementById("completed-reset");
  if (!resetEl) return;
  // Don't clobber an open inline-confirm row with a background poll re-render —
  // only an explicit rewire (force) or the branch-absent case may replace it.
  if (!force && resetEl.querySelector(".confirm-row")) return;
  if (!(state.workBranch && state.originalBranch)) {
    if (resetEl.innerHTML !== "") { resetEl.innerHTML = ""; resetEl.removeAttribute("data-sig"); }
    return;
  }
  const merged = state.mergeStatus === "merged";
  const resetLabel = merged ? "Clear dashboard" : "Reset app to original state";
  // Skip the re-render when nothing visible changed — rewriting innerHTML on every
  // 1.5s poll destroys and recreates the button, so a click landing in that window
  // hits a detached element and is lost. Keeping the DOM stable fixes that.
  const sig = `${merged}|${state.workBranch}|${state.originalBranch}|${state.projectPath ?? ""}`;
  if (!force && resetEl.getAttribute("data-sig") === sig && resetEl.querySelector("#btn-reset-app")) return;
  const resetNote = merged
    ? `Merged into <code>${escapeHtml(state.originalBranch)}</code>. Clear the dashboard to start fresh.`
    : `Modernization ran on <code>${escapeHtml(state.workBranch)}</code>. `
      + `Reset switches <code>${escapeHtml(state.projectPath?.split("/").pop() ?? "the project")}</code> `
      + `back to <code>${escapeHtml(state.originalBranch)}</code>; your work stays on the branch as a backup.`;
  resetEl.innerHTML = `
    <div class="reset-note">${resetNote}</div>
    <ui5-button id="btn-reset-app" icon="history" design="Transparent">${resetLabel}</ui5-button>`;
  resetEl.setAttribute("data-sig", sig);
  document.getElementById("btn-reset-app")?.addEventListener("click", () => {
    confirmInline({
      container: resetEl,
      question: `Reset the app to its original state? The repository switches back to `
        + `<code>${escapeHtml(state.originalBranch!)}</code>; your work stays as a backup on `
        + `<code>${escapeHtml(state.workBranch!)}</code>.`,
      confirmLabel: resetLabel,
      onConfirm: () => resetApp(state),
      rewire: () => renderResetButton(state, true),
    });
  });
}

// Render the small Stop button in the dashboard header. Only shown while the run is
// live (status "running"). A click opens a confirmation popover anchored to the button
// (window.confirm is blocked in the sandboxed Desktop iframe). Confirming calls
// request-stop — which only sets the stopRequested flag and leaves status "running".
// The agent reads that flag back and stops at the next safe checkpoint, then calls
// stop-status to flip the run to "stopped". So the button does NOT end the run itself.
//
// In phases 3 and 4 the agent runs long parallel fix batches in the FOREGROUND, so it
// cannot see the flag until the current batch returns — the stop can take a while. The
// popover shows a red warning there telling the user they may need to end the run via
// the chat instead.
function renderStopButton(state: ModernizationState, force = false) {
  const stopEl = document.getElementById("header-stop");
  if (!stopEl) return;

  // Nothing to stop unless a run is actively in progress.
  if (state.status !== "running") {
    if (stopEl.innerHTML !== "") { stopEl.innerHTML = ""; stopEl.removeAttribute("data-sig"); }
    return;
  }

  // Once the stop has been requested, the button becomes a non-clickable status chip
  // until the agent acknowledges (which flips status away from "running").
  const requested = state.stopRequested === true;
  const sig = `${requested}`;
  if (!force && stopEl.getAttribute("data-sig") === sig && stopEl.querySelector("#btn-stop, .header-stop-requested")) return;

  if (requested) {
    stopEl.innerHTML = `
      <span class="header-stop-requested" title="The agent will stop at the next safe checkpoint.">
        <ui5-busy-indicator active size="S" delay="0"></ui5-busy-indicator> Stop requested…
      </span>`;
    stopEl.setAttribute("data-sig", sig);
    return;
  }

  // Button + its confirmation popover. The popover lives as a sibling so a background
  // re-render of the button doesn't tear down an open dialog. It is anchored to the
  // button via `opener` and toggled through the `open` property (modern Popover API).
  stopEl.innerHTML = `
    <ui5-button id="btn-stop" icon="stop" design="Transparent" class="header-stop">Stop</ui5-button>
    <ui5-popover id="stop-popover" class="stop-popover" opener="btn-stop" placement="Bottom" header-text="Stop modernization?">
      <div class="stop-popover-body">
        <div id="stop-popover-warning" class="stop-popover-warning" style="display:none"></div>
        <p class="stop-popover-text">The agent finishes the current step and stops at the next safe point — your work stays on the branch.</p>
      </div>
      <div slot="footer" class="stop-popover-footer">
        <ui5-button id="stop-popover-cancel" design="Transparent">Cancel</ui5-button>
        <ui5-button id="stop-popover-confirm" design="Negative" icon="stop">Stop</ui5-button>
      </div>
    </ui5-popover>`;
  stopEl.setAttribute("data-sig", sig);

  const popover = document.getElementById("stop-popover") as any;
  document.getElementById("btn-stop")?.addEventListener("click", () => {
    // Phase 3/4: long foreground batches — warn that the stop may be slow.
    const slowPhase = state.currentPhase === 3 || state.currentPhase === 4;
    const warnEl = document.getElementById("stop-popover-warning");
    if (warnEl) {
      if (slowPhase) {
        warnEl.innerHTML = `<ui5-icon name="alert" class="stop-popover-warning-icon"></ui5-icon>`
          + `<span>Stopping may take a while in this phase — the agent can't react until the current batch finishes. `
          + `If it doesn't stop promptly, end the run through the chat.</span>`;
        warnEl.style.display = "";
      } else {
        warnEl.style.display = "none";
        warnEl.innerHTML = "";
      }
    }
    if (popover) popover.open = true;
  });
  document.getElementById("stop-popover-cancel")?.addEventListener("click", () => {
    if (popover) popover.open = false;
  });
  document.getElementById("stop-popover-confirm")?.addEventListener("click", () => {
    if (popover) popover.open = false;
    requestStop(state);
  });
}

// Ask the agent to stop at the next checkpoint. Sets stopRequested via request-stop
// (MCP primary, REST backup — handled by callAction). Does not end the run itself.
async function requestStop(state: ModernizationState) {
  // Reflect the request immediately so a slow round-trip doesn't leave the confirm row up.
  const stopEl = document.getElementById("header-stop");
  if (stopEl) {
    stopEl.innerHTML = `
      <span class="header-stop-requested" title="The agent will stop at the next safe checkpoint.">
        <ui5-busy-indicator active size="S" delay="0"></ui5-busy-indicator> Stop requested…
      </span>`;
    stopEl.setAttribute("data-sig", "true");
  }
  setActionStatus("working", "Stop requested — the agent will stop at the next checkpoint…");

  const { failed, message } = await callAction("/api/request-stop", "request-stop");
  if (failed) {
    setActionStatus("error", message || "Could not request a stop.");
    // Let the user retry — restore the clickable button.
    renderStopButton(state, true);
    return;
  }
  // Optimistically mark the local state so a poll landing before the server flag
  // propagates doesn't flip the chip back to a button.
  state.stopRequested = true;
  stopAckPending = true; // stage 2 fires when a server state confirms the flag
  setActionStatus("working", message || "Stop requested — sent to the agent…");
}

// Render the small Pause button in the header, next to Stop. Only while the run is
// live. Pause is non-destructive and resumable, so (unlike Stop) it fires directly
// without a confirmation popover. A click sets pauseRequested:true via request-pause;
// the agent reads it back and pauses at the next checkpoint, then calls pause-status
// (status:"paused"). So the button does NOT pause the run itself.
function renderPauseButton(state: ModernizationState, force = false) {
  const pauseEl = document.getElementById("header-pause");
  if (!pauseEl) return;

  if (state.status !== "running") {
    if (pauseEl.innerHTML !== "") { pauseEl.innerHTML = ""; pauseEl.removeAttribute("data-sig"); }
    return;
  }

  const requested = state.pauseRequested === true;
  const sig = `${requested}`;
  if (!force && pauseEl.getAttribute("data-sig") === sig && pauseEl.querySelector("#btn-pause, .header-pause-requested")) return;

  if (requested) {
    pauseEl.innerHTML = `
      <span class="header-pause-requested" title="The agent will pause at the next safe checkpoint.">
        <ui5-busy-indicator active size="S" delay="0"></ui5-busy-indicator> Pausing…
      </span>`;
    pauseEl.setAttribute("data-sig", sig);
    return;
  }

  const pauseTip = "Pausing can take a moment: the agent only pauses at the next safe "
    + "checkpoint — it lets the current step finish instead of cutting it off, so the run "
    + "stays consistent and can be resumed cleanly. During a long step (e.g. the test "
    + "starter or a test gate) that wait can be a while.";
  pauseEl.innerHTML = `<ui5-button id="btn-pause" icon="pause" design="Transparent" class="header-pause" tooltip="${escapeHtml(pauseTip)}" title="${escapeHtml(pauseTip)}">Pause</ui5-button>`;
  pauseEl.setAttribute("data-sig", sig);
  document.getElementById("btn-pause")?.addEventListener("click", () => requestPause(state));
}

// Ask the agent to pause at the next checkpoint. Sets pauseRequested via request-pause
// (MCP primary, REST backup). Does not pause the run itself.
async function requestPause(state: ModernizationState) {
  const pauseEl = document.getElementById("header-pause");
  if (pauseEl) {
    pauseEl.innerHTML = `
      <span class="header-pause-requested" title="The agent will pause at the next safe checkpoint.">
        <ui5-busy-indicator active size="S" delay="0"></ui5-busy-indicator> Pausing…
      </span>`;
    pauseEl.setAttribute("data-sig", "true");
  }
  setActionStatus("working", "Pause requested — the agent will pause at the next checkpoint…");

  const { failed, message } = await callAction("/api/request-pause", "request-pause");
  if (failed) {
    setActionStatus("error", message || "Could not request a pause.");
    renderPauseButton(state, true);
    return;
  }
  state.pauseRequested = true;
  pauseAckPending = true; // stage 2 fires when a server state confirms the flag
  setActionStatus("working", message || "Pause requested — sent to the agent…");
}

// Guards a resume against double-clicks. Each click spawns `claude --resume`, so
// without this a second click before the first round-trip (or after a poll
// rebuilds the button) starts a SECOND competing run. Set synchronously on the
// first click, before any await.
let resumeInFlight = false;

// Desktop-only: once the user has clicked Resume in the sandboxed widget (which can't
// open a terminal), we show a "resume from the chat" hint. The run is still "paused", so
// without a flag the next poll's renderIdle would overwrite it with the normal paused
// screen. renderIdle reads this flag to re-render the hint on every tick; applyState
// clears it when the run leaves the paused state.
let desktopResumeHintShown = false;

// Latest state applyState saw — lets handlers (e.g. resumeRun) re-render through the
// normal renderIdle path instead of a one-shot setIdleMessage that a poll would clobber.
let lastAppliedState: ModernizationState | null = null;

// The Desktop "resume from the chat" hint. Factored out so it can be rendered both on
// the click (resumeRun) and on every subsequent poll (renderIdle), making it survive
// the paused-screen re-render instead of flashing once and being overwritten.
function showDesktopResumeHint() {
  setIdleMessage({
    title: "Resume from the chat",
    subtitle: "Tell the agent to continue the modernization in the chat (e.g. “continue”). "
      + "One-click resume works in the browser dashboard; the desktop widget can't open a terminal.",
    variant: "neutral",
    illustration: "BeforeSearch",
    headerIcon: "play",
    iconBlue: true,
    hint: false,
  });
}

// Resume from the paused screen. In CLI/standalone mode the dashboard server spawns
// `claude --resume <sessionId>` in a terminal (via /api/resume-app), so one click
// continues the SAME session. In the Desktop widget a sandboxed iframe can't open a
// terminal and the server has no interactive target, so we fall back to guidance.
async function resumeRun(state: ModernizationState) {
  if (!standaloneMode) {
    // The run is still "paused", so the next poll would re-render the normal paused
    // screen over this hint. Latch a flag that renderIdle reads to keep showing it.
    desktopResumeHintShown = true;
    showDesktopResumeHint();
    return;
  }
  // Reject re-entry: a second resume would spawn another competing run.
  if (resumeInFlight || state.resumeRequested === true) return;
  resumeInFlight = true;
  // Disable the button synchronously so a fast second click can't get through
  // before the await below, and so the poll rebuild keeps it disabled.
  const resumeBtn = document.getElementById("btn-resume") as any;
  if (resumeBtn) resumeBtn.disabled = true;

  setActionStatus("working", "Resuming the modernization…");
  const { failed, message } = await callAction("/api/resume-app", "resume-app");
  if (failed) {
    resumeInFlight = false;
    if (resumeBtn) resumeBtn.disabled = false;
    setActionStatus("error", message || "Could not resume the run.");
    return;
  }
  setActionStatus("ok", message || "Resumed — the run is continuing in your terminal.",
    { autoClearMs: 10000, clearOnPhaseChange: true });
  state.resumeRequested = true;
}

// Stop from the paused screen — end the run for good via stop-status (preserves
// progress on the end screen, same as the header Stop button's finalize).
async function stopFromPaused(state: ModernizationState) {
  setActionStatus("working", "Stopping the paused run…");
  const { failed, message } = await callAction("/api/stop", "stop-status");
  if (failed) {
    setActionStatus("error", message || "Could not stop the run.");
    return;
  }
  state.status = "stopped";
  setActionStatus("ok", message || "Run stopped.");
}

interface ActionOutcome { failed: boolean; message: string; }

// Returns {failed, message}; never throws. A timeout or dead bridge is reported
// as a failure with an explanatory message rather than a silent hang.
async function callAction(restPath: string, toolName: string): Promise<ActionOutcome> {
  try {
    if (standaloneMode) {
      const res = await fetch(`http://localhost:3001${restPath}`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({}),
        signal: AbortSignal.timeout(ACTION_TIMEOUT_MS),
      });
      const data = await res.json().catch(() => ({}));
      return { failed: !res.ok || data?.ok === false, message: data?.message ?? `HTTP ${res.status}` };
    }
    const result = await app.callServerTool(
      { name: toolName, arguments: {} },
      { signal: AbortSignal.timeout(ACTION_TIMEOUT_MS) },
    ) as any;
    return { failed: result?.isError === true, message: result?.content?.[0]?.text ?? "" };
  } catch (err) {
    const timedOut = err instanceof DOMException && err.name === "TimeoutError";
    return {
      failed: true,
      message: timedOut
        ? "No response from the dashboard server (timed out). The connection may have dropped — "
          + "reopen the dashboard and try again, or ask the agent to run it."
        : `Could not reach the dashboard server: ${String(err)}`,
    };
  }
}

async function mergeApp(state: ModernizationState) {
  const btn = document.getElementById("btn-merge-app") as any;
  if (btn) { btn.disabled = true; }
  setActionStatus("working", `Merging into ${state.originalBranch}…`);

  const { failed, message } = await callAction("/api/merge-app", "merge-app");
  if (failed) {
    // Inline status is the only feedback channel — window.alert is blocked in the
    // sandboxed Desktop iframe. Re-render the merge section (force, since the confirm
    // path replaced the button with the confirm row) so the user can retry.
    setActionStatus("error", message || "Merge not performed.");
    renderMergeStatus(state, false, true);
    return;
  }

  setActionStatus("ok", message || `Merged into ${state.originalBranch}.`);
  // Success: update the merge section in-place (don't switch to idle).
  state.mergeStatus = "merged";
  renderMergeStatus(state, true);
  // Re-render the reset button to reflect post-merge state ("Clear dashboard").
  renderResetButton(state);
}

// Switch the repository back to the original branch, undoing the whole run.
// Work branch is kept as a backup. Confirmation is handled inline by the button
// handler (renderResetButton) before this runs — window.confirm is blocked in the
// sandboxed Desktop iframe.
async function resetApp(state: ModernizationState) {
  const btn = document.getElementById("btn-reset-app") as any;
  if (btn) { btn.disabled = true; }
  setActionStatus("working", `Switching back to ${state.originalBranch}…`);

  const { failed, message } = await callAction("/api/reset-app", "reset-app");
  if (failed) {
    // Inline status is the only feedback channel — window.alert is blocked in the
    // sandboxed Desktop iframe. Re-render the button (force, since the confirm path
    // replaced it with the confirm row) so the user can retry.
    setActionStatus("error", message || "Reset not performed.");
    renderResetButton(state, true);
    return;
  }

  // Success: the server set state to idle AND wrote a persistent lastOutcome, so the
  // confirmation survives a reload / second tab (renderIdle reads it from state). We
  // also set the transient outcome here for immediate feedback before the next poll.
  setActionStatus("ok", message || "Reset complete.");
  setIdleOutcome(outcomeMessage({
    kind: state.mergeStatus === "merged" ? "merged-cleared" : "reset",
    originalBranch: state.originalBranch ?? null,
    workBranch: state.workBranch ?? null,
    at: new Date().toISOString(),
  }));
}

// Override the idle screen's title + subtitle, and style it as a neutral / success
// / error / warning state with an optional action button. Used to repurpose the
// idle screen as a general status/confirmation surface (reset, merge+clear, stale
// run, server unreachable, …). Plain DOM writes — renderIdle decides what to show.
type IdleVariant = "neutral" | "success" | "error" | "warning";
interface IdleMessageOpts {
  title: string;
  subtitle: string;
  variant?: IdleVariant;
  hint?: boolean;
  illustration?: string;   // ui5-illustrated-message name, e.g. "NoTasks", "tnt/Settings"
  headerIcon?: string;     // ui5-icon name shown left of the title
  iconBlue?: boolean;      // force the header icon blue regardless of variant colour
  action?: { label: string; icon?: string; onClick: () => void };
  loading?: "title" | "subtitle"; // animate dots in title or subtitle
  keepAction?: boolean;    // caller fills #idle-action itself (idempotently); don't clear it
}

function setIdleMessage(opts: IdleMessageOpts): void;
function setIdleMessage(title: string, subtitle: string): void; // back-compat overload
function setIdleMessage(a: string | IdleMessageOpts, b?: string): void {
  const opts: IdleMessageOpts = typeof a === "string"
    ? { title: a, subtitle: b ?? "", variant: "success" }
    : a;
  const variant: IdleVariant = opts.variant ?? "neutral";

  const titleEl = document.getElementById("idle-title-text");
  if (titleEl) {
    const titleText = opts.loading === "title"
      ? opts.title.replace(/\.{3}|…$/, "") + '<span class="dot-pulse"><span>.</span><span>.</span><span>.</span></span>'
      : opts.title;
    titleEl.innerHTML = titleText;
  }
  const illus = document.getElementById("idle-illustration");
  if (illus) {
    if (opts.loading === "subtitle") {
      illus.removeAttribute("subtitle-text");
      let subSlot = illus.querySelector<HTMLElement>("[slot='subtitle']");
      if (!subSlot) {
        subSlot = document.createElement("span");
        subSlot.setAttribute("slot", "subtitle");
        illus.appendChild(subSlot);
      }
      subSlot.innerHTML = opts.subtitle.replace(/\.{3}|…$/, "") + '<span class="dot-pulse"><span>.</span><span>.</span><span>.</span></span>';
    } else {
      illus.querySelector("[slot='subtitle']")?.remove();
      illus.setAttribute("subtitle-text", opts.subtitle);
    }
    if (opts.illustration) illus.setAttribute("name", opts.illustration);
  }

  // Variant class drives the accent colour (idle-<variant> on .idle-wrap).
  const wrap = document.getElementById("idle-wrap");
  if (wrap) {
    wrap.classList.remove("idle-neutral", "idle-success", "idle-error", "idle-warning");
    wrap.classList.add(`idle-${variant}`);
  }

  // Header icon left of the title — per-state glyph, coloured by the variant (or
  // forced blue when the spec pins a neutral-blue icon on a coloured screen).
  const hIcon = document.getElementById("idle-header-icon") as any;
  if (hIcon && opts.headerIcon) {
    hIcon.setAttribute("name", opts.headerIcon);
    hIcon.classList.toggle("icon-blue", !!opts.iconBlue);
  }

  // Hint line: shown by default only for neutral, unless explicitly overridden.
  const hint = document.getElementById("idle-hint");
  if (hint) hint.style.display = (opts.hint ?? variant === "neutral") ? "" : "none";

  // Optional action button (e.g. "Reset to main"). Skipped entirely when the
  // caller manages #idle-action itself (keepAction) — otherwise this would wipe
  // the caller's own buttons/popover on every poll (the paused screen's resume +
  // stop-confirm popover relied on that and lost its open state each tick).
  const actionEl = document.getElementById("idle-action");
  if (actionEl && !opts.keepAction) {
    actionEl.innerHTML = "";
    if (opts.action) {
      const btn = document.createElement("ui5-button") as any;
      btn.textContent = opts.action.label;
      if (opts.action.icon) btn.setAttribute("icon", opts.action.icon);
      btn.setAttribute("design", variant === "error" || variant === "warning" ? "Emphasized" : "Default");
      btn.addEventListener("click", opts.action.onClick);
      actionEl.appendChild(btn);
      actionEl.classList.remove("hidden");
    } else {
      actionEl.classList.add("hidden");
    }
  }
}

// Reset the idle screen to the plain "no modernization running" state (state 0:
// idle, no run active). Illustration NoTasks, blue detail-view icon, no button.
function resetIdleToReady(): void {
  setIdleMessage({
    title: "No modernization running",
    subtitle: "No modernization is currently running. Start one from a coding agent with /modernize-ui5-app.",
    variant: "neutral",
    illustration: "NoTasks",
    headerIcon: "detail-view",
    iconBlue: true,
    hint: false,
  });
}

// A transient outcome set by an action handler for IMMEDIATE feedback (before the
// next poll round-trips). The reload-safe source of truth is the server-written
// state.lastOutcome, read in renderIdle — this flag just avoids a one-poll flicker
// between the action and the server state coming back. Cleared when a new run starts.
let pendingIdleOutcome: IdleMessageOpts | null = null;

function setIdleOutcome(opts: IdleMessageOpts): void {
  pendingIdleOutcome = opts;
  setIdleMessage(opts);
  showScreen("idle");
}

// Build the idle-screen message for a server-persisted reset/clear outcome. This is
// what makes the confirmation survive a reload or a second tab: it comes from state,
// not from a client-only flag.
function outcomeMessage(outcome: NonNullable<ModernizationState["lastOutcome"]>): IdleMessageOpts {
  if (outcome.kind === "merged-cleared") {
    // State 5 — Merge success. Illustration KeyTask, combine icon (blue).
    return {
      title: "Successfully merged and cleaned up",
      subtitle: `“${outcome.workBranch}” was merged into “${outcome.originalBranch}”. The dashboard has been reset.`,
      variant: "success",
      illustration: "KeyTask",
      headerIcon: "combine",
      iconBlue: true,
      hint: false,
    };
  }
  // State 4 — Reset success. Illustration ReloadScreen, sys-enter-2 icon (green).
  return {
    title: "App is back to its original state",
    subtitle: `Reset to “${outcome.originalBranch}”. Your modernization is kept as a backup on branch “${outcome.workBranch}”.`,
    variant: "success",
    illustration: "ReloadScreen",
    headerIcon: "sys-enter-2",
    hint: false,
  };
}

// Decide what the idle screen shows, in priority order. Called from applyState's
// idle/stale branch and on REST-only error paths.
function renderIdle(state: ModernizationState | null): void {
  showScreen("idle");

  // Waiting for the user to continue (half-autonomous / manual). Reached from the
  // running-branch redirect in applyState; takes priority over the other idle
  // states. Display-only — the user continues by typing `continue` in the chat.
  if (state?.awaitingInput) {
    const atGate = state.awaitingInput === "gate";
    setIdleMessage({
      title: "Waiting for you",
      subtitle: atGate
        ? "Review the gate result, then type “continue” in the chat to proceed to the next phase."
        : "Review this phase, then type “continue” in the chat to proceed to the next phase.",
      variant: "warning",
      illustration: "KeyTask",
      headerIcon: "pause",
      hint: false,
    });
    return;
  }

  // State 7 — a general (non-connection) error reported in the state. Wired for a
  // future `status:"error"` / `state.error`; there is no server-side error status
  // yet, so this branch simply works once one lands. Distinct from state 6 below,
  // which is the client-only "can't reach the server" case.
  if (state && ((state.status as string) === "error" || (state as any).error)) {
    setIdleMessage({
      title: "An error occurred",
      subtitle: "Is the coding agent still running correctly? If so, restart the dashboard.",
      variant: "error",
      illustration: "NoData",
      headerIcon: "error",
      hint: false,
    });
    return;
  }

  // State 6 — a client-only error outcome (server unreachable) set only while there
  // is no reachable server state.
  if (pendingIdleOutcome?.variant === "error") { setIdleMessage(pendingIdleOutcome); return; }

  // Server-persisted reset/clear confirmation (states 4/5) — reload- and tab-safe.
  if (state?.lastOutcome) { setIdleMessage(outcomeMessage(state.lastOutcome)); return; }

  // Transient success outcome set this session (immediate feedback before the
  // server state round-trips).
  if (pendingIdleOutcome) { setIdleMessage(pendingIdleOutcome); return; }

  // Paused — the run is held at a safe checkpoint (agent called pause-status). Offer
  // Resume (continue the run) and Stop (end it, preserving progress).
  const paused = state && ((state.status as string) === "paused" || (state as any).paused === true);
  if (paused) {
    // Desktop widget, Resume already clicked: a sandboxed widget can't open a terminal,
    // so keep showing the "resume from the chat" hint on every poll (the flag is set in
    // resumeRun and cleared in applyState once the run leaves "paused"). Without this the
    // block below would re-render the normal paused screen over the hint each tick.
    if (desktopResumeHintShown && !standaloneMode) {
      showDesktopResumeHint();
      return;
    }
    // After a resume, the run may stall on a fresh permission prompt in the terminal —
    // the dashboard can't see it, so the agent flags resumeNeedsAttention and we hint.
    const needsAttention = state.resumeNeedsAttention === true;
    setIdleMessage({
      title: needsAttention ? "Resumed — needs your attention" : "Paused",
      subtitle: needsAttention
        ? "The resumed run is waiting on a permission prompt in your terminal. Switch to that "
          + "terminal and approve it to let the modernization continue."
        : "The modernization is paused at a safe point. Resume to continue, or stop the run.",
      variant: "warning",
      illustration: "Connection",
      headerIcon: "pause",
      hint: false,
      keepAction: true, // this branch fills #idle-action itself (idempotently); don't let it be wiped each poll
    });
    // Two actions (resume + stop) — setIdleMessage renders a single button, so fill
    // the action slot directly with both.
    const actionEl = document.getElementById("idle-action");
    if (actionEl && state) {
      // data-sig idempotency: renderIdle runs on every 0.6s poll. Without this the
      // block (and an open stop-confirm popover + its handlers) would be rebuilt
      // each tick, losing the popover state. Only rebuild when something relevant
      // changes. resumeInFlight/resumeRequested also drive the disabled state.
      const resumeLocked = resumeInFlight || state.resumeRequested === true;
      const sig = `${needsAttention}|${resumeLocked}`;
      if (actionEl.getAttribute("data-sig") !== sig || !actionEl.querySelector("#btn-resume")) {
        actionEl.innerHTML = `
          <ui5-button id="btn-resume" icon="play" design="Emphasized"${resumeLocked ? " disabled" : ""}>${resumeLocked ? "Resuming…" : "Resume"}</ui5-button>
          <ui5-button id="btn-stop-paused" icon="stop" design="Transparent">Stop run</ui5-button>
          <ui5-popover id="stop-paused-popover" class="stop-popover" opener="btn-stop-paused" placement="Bottom" header-text="Stop the paused run?">
            <div class="stop-popover-body">
              <p class="stop-popover-text">The run ends for good. Your work stays on the branch — you can still reset or merge it from the end screen.</p>
              <p class="stop-popover-text">Note: stopping from a pause does <strong>not</strong> write the modernization report/issues — a paused run has none yet. To get the documentation, resume and let it stop from the running state instead.</p>
            </div>
            <div slot="footer" class="stop-popover-footer">
              <ui5-button id="stop-paused-cancel" design="Transparent">Cancel</ui5-button>
              <ui5-button id="stop-paused-confirm" design="Negative" icon="stop">Stop run</ui5-button>
            </div>
          </ui5-popover>`;
        actionEl.classList.remove("hidden");
        actionEl.setAttribute("data-sig", sig);
        document.getElementById("btn-resume")?.addEventListener("click", () => resumeRun(state));
        // Same confirm-popover pattern as the header Stop button — stopping a paused
        // run is definitive, so it must be confirmed (it was firing directly before).
        const pausedPopover = document.getElementById("stop-paused-popover") as any;
        document.getElementById("btn-stop-paused")?.addEventListener("click", () => {
          if (pausedPopover) pausedPopover.open = true;
        });
        document.getElementById("stop-paused-cancel")?.addEventListener("click", () => {
          if (pausedPopover) pausedPopover.open = false;
        });
        document.getElementById("stop-paused-confirm")?.addEventListener("click", () => {
          if (pausedPopover) pausedPopover.open = false;
          stopFromPaused(state);
        });
      }
    }
    return;
  }

  // State 3 — Stale run (>24h): surface the interrupted run + offer a reset.
  const isStale = !!(state && state.status === "running" && state.startedAt
    && (Date.now() - new Date(state.startedAt).getTime()) > 24 * 60 * 60 * 1000);
  if (isStale && state) {
    const started = state.startedAt ? new Date(state.startedAt).toLocaleDateString("en-US") : "unknown";
    const canReset = !!(state.workBranch && state.originalBranch);
    setIdleMessage({
      title: `Run from ${started} interrupted`,
      subtitle: canReset
        ? `The run is stuck on “${state.workBranch}”. Reset to “${state.originalBranch}” to clean up — or restart the agent to continue.`
        : "The run appears interrupted. No backup branch recorded.",
      variant: "warning",
      illustration: "BeforeSearch",
      headerIcon: "alert",
      hint: false,
      action: canReset
        ? { label: `Reset to ${state.originalBranch}`, icon: "history", onClick: () => resetApp(state) }
        : undefined,
    });
    return;
  }

  // Early-run screens before the phase view exists. The skill sets an explicit
  // `stage` so this is unambiguous — no guessing from currentActivity. `started`
  // is pushed with open-dashboard, `linting` right before the baseline linter runs;
  // both arrive before any phases, and `stage` is dropped once phases exist. A
  // running state with no phases and no stage (older skill) still means a run is
  // under way, so default to the "started" screen rather than the idle-0 screen.
  // This also covers the window where a pending-only phases array has arrived but no
  // phase is running yet — applyState keeps us here (notStartedYet) precisely so the
  // user doesn't see an empty phase shell, so the branch must match that same case.
  const earlyPhases = Array.isArray(state?.phases) ? state!.phases : [];
  const earlyAnyActive = earlyPhases.some(
    p => p.status === "running" || p.status === "completed" || p.status === "failed"
  );
  const earlyHasProgress = (state?.currentPhase ?? 0) >= 1
    || (state?.findingsFixed ?? 0) > 0 || (state?.overallProgress ?? 0) > 0;
  if (state && state.status === "running" && !earlyAnyActive && !earlyHasProgress) {
    if (state.stage === "analyzed") {
      // State 2b — Linter done, phases about to arrive. Bridges the gap so the screen
      // isn't blank between the linter finishing and the first phases push landing.
      setIdleMessage({
        title: "Linter analysis completed",
        subtitle: "The baseline scan is done — connecting the dashboard to the run…",
        variant: "neutral",
        illustration: "tnt/Settings",
        headerIcon: "sys-enter-2",
        iconBlue: true,
        loading: "subtitle",
        hint: false,
      });
    } else if (state.stage === "linting") {
      // State 2 — Linter running.
      setIdleMessage({
        title: "Linter analysis running…",
        subtitle: "The UI5 linter is scanning the app for all deprecations.",
        variant: "neutral",
        illustration: "tnt/Settings",
        headerIcon: "developer-settings",
        iconBlue: true,
        loading: "title",
        hint: false,
      });
    } else {
      // State 1 — Modernization started (stage:"started", or running-without-stage).
      setIdleMessage({
        title: "Modernization started",
        subtitle: "The agent has started the modernization workflow. The run will appear here.",
        variant: "neutral",
        illustration: "tnt/Settings",
        headerIcon: "process",
        iconBlue: true,
        hint: false,
      });
    }
    return;
  }

  // State 0 — no modernization running (plain idle, no outcome).
  resetIdleToReady();
}

// ── State handling ────────────────────────────────────────────────────────────

function normalizePhase(p: Record<string, unknown>, index: number): PhaseState {
  // Back-compat: if old skill set status="testing", treat it as gateStatus="running"
  const rawStatus = (p.status ?? "pending") as PhaseStatus;
  const effectiveStatus: PhaseStatus = rawStatus === "testing" ? "completed" : rawStatus;
  const defaultGate: GateStatus = rawStatus === "testing" ? "running" : "idle";
  return {
    id: (p.id ?? p.phase ?? index + 1) as number,
    name: (p.name ?? p.title ?? `Phase ${index + 1}`) as string,
    description: (p.description ?? "") as string,
    status: effectiveStatus,
    gateStatus: (p.gateStatus ?? defaultGate) as GateStatus,
    gateDurationSeconds: (p.gateDurationSeconds ?? null) as number | null,
    gateTestsPassed: (p.gateTestsPassed ?? null) as number | null,
    gateTestsTotal: (p.gateTestsTotal ?? null) as number | null,
    gateNote: (p.gateNote ?? null) as string | null,
    findingsBefore: (p.findingsBefore ?? null) as number | null,
    findingsAfter: (p.findingsAfter ?? null) as number | null,
    filesChanged: (p.filesChanged ?? null) as number | null,
    commit: (p.commit ?? null) as string | null,
    commitMessage: (p.commitMessage ?? null) as string | null,
    skills: (p.skills ?? []) as string[],
    durationSeconds: (p.durationSeconds ?? null) as number | null,
  };
}

let lastStatus: string | null = null;
// Handle for the delayed "show completed screen" transition. Must be cancellable:
// if a new run starts during the 1.5s delay, the stale timeout would otherwise fire
// and slam the old completed screen back over the fresh "started" screen.
let completedTransition: ReturnType<typeof setTimeout> | null = null;

// Show the UI build, and warn when the server runs a different build — the
// classic "Desktop loaded a stale runtime copy" symptom.
function renderBuildInfo(serverBuild: string | null) {
  const el = document.getElementById("build-info");
  if (!el) return;
  if (serverBuild && serverBuild !== UI_BUILD) {
    el.className = "build-info build-mismatch";
    el.textContent = `UI ${UI_BUILD} · server ${serverBuild} — Versionen weichen ab (Server veraltet?)`;
  } else {
    el.className = "build-info";
    el.textContent = `build ${UI_BUILD}`;
  }
}

function applyState(raw: unknown) {
  if (!raw || typeof raw !== "object") return;
  const state = raw as ModernizationState;
  lastAppliedState = state;

  // Track the phase the UI is currently showing so setActionStatus can tag labels with
  // it, and clear a phase-scoped label when the run advances to a new phase. Resolve the
  // phase change BEFORE the ack-confirm block below sets any new label.
  const incomingPhase = typeof state.currentPhase === "number" ? state.currentPhase : null;
  if (actionStatusPhase !== null && incomingPhase !== null && incomingPhase !== actionStatusPhase) {
    clearActionStatus();
  }
  currentRenderedPhase = incomingPhase;

  // Leaving the paused state drops the Desktop "resume from the chat" hint so a later
  // pause shows the normal resume/stop screen again.
  if (state.status !== "paused") desktopResumeHintShown = false;

  // Stage 2 of click transparency: the AGENT sets actionAck when it reads our
  // request (honest "seen it" signal — distinct from the *Requested flags, which
  // the dashboard button sets). Show the confirmation once, then clear pending.
  //
  // Stop is race-prone: the agent's abbreviated doc pass can be very short (e.g. a
  // sub-agent cut mid-read with nothing to commit), so `stop-status` lands
  // `actionAck:null` + `status:"stopped"` almost on top of the `actionAck:"stop"`
  // push, and the 1.5s Desktop poll can miss the brief running+ack window entirely.
  // So also fire the confirmation when a pending stop resolves straight to "stopped",
  // regardless of whether actionAck is still "stop" — the click did get acknowledged.
  if (stopAckPending && (state.actionAck === "stop" || state.status === "stopped")) {
    stopAckPending = false;
    // A stop ack is immediately followed by the (longer) abbreviated documentation
    // pass before the run finalizes to "stopped", so tell the user why it now waits.
    // No auto-clear: this message must stay visible through the doc pass and carry over
    // onto the stopped/completed screen (setActionStatus writes both status elements).
    // Once the run is already "stopped" the doc pass is done, so word it accordingly.
    setActionStatus("ok", state.status === "stopped"
      ? "Stop confirmed by the agent — the run has stopped."
      : "Stop confirmed by the agent — writing the modernization report now "
        + "(this takes a little longer), then the run stops.");
  }
  if (pauseAckPending && state.actionAck === "pause") {
    pauseAckPending = false;
    setActionStatus("ok", "Pause confirmed by the agent — pausing at the next checkpoint.");
  }

  renderBuildInfo(state.serverBuild ?? null);

  // Cancel a pending "switch to completed screen" transition whenever the incoming
  // state is no longer completed — otherwise a new run that starts during the 1.5s
  // delay gets overwritten when the stale timeout fires (old dashboard "sticks").
  if (completedTransition && state.status !== "completed") {
    clearTimeout(completedTransition);
    completedTransition = null;
  }

  // A fresh, valid state means the server is reachable again — drop a stale
  // "unreachable" error outcome. Success outcomes (reset/merge) are kept; they
  // are cleared only when a new run starts (see the running branch below).
  if (pendingIdleOutcome?.variant === "error") pendingIdleOutcome = null;

  if (Array.isArray(state.phases)) {
    state.phases = state.phases.map((p, i) =>
      normalizePhase(p as unknown as Record<string, unknown>, i)
    );
  }

  // Treat stale "running" state (startedAt > 24h ago) as idle to avoid phantom timers
  const isStale = state.status === "running" && state.startedAt
    && (Date.now() - new Date(state.startedAt).getTime()) > 24 * 60 * 60 * 1000;

  if (state.status === "idle" || !state.status || isStale) {
    stopLiveTimer();
    renderIdle(state);
  } else if (state.status === "running") {
    // A genuine new run supersedes any transient idle outcome (reset/merge/error).
    if (!isStale) pendingIdleOutcome = null;
    // Stay on the early-run screen until a phase has ACTUALLY started — not merely
    // until a phases array exists. The first phases push (Step 1.1) sends all phases
    // "pending" with currentPhase 0; switching to the dashboard then shows an empty
    // "Phase — of 5" shell with nothing active for the ~1-2s until Phase 1 flips to
    // "running". So we hold the "analyzed/linting" screen while the run has no live
    // phase and no progress yet, and only reveal the dashboard once something runs.
    const phases = Array.isArray(state.phases) ? state.phases : [];
    const anyPhaseActive = phases.some(
      p => p.status === "running" || p.status === "completed" || p.status === "failed"
    );
    const hasProgress = (state.currentPhase ?? 0) >= 1
      || (state.findingsFixed ?? 0) > 0
      || (state.overallProgress ?? 0) > 0;
    const notStartedYet = !anyPhaseActive && !hasProgress;
    if (notStartedYet) {
      stopLiveTimer();
      renderIdle(state);
      lastStatus = state.status;
      return;
    }
    // half-autonomous / manual: the agent is waiting for the user to type `continue`
    // in the chat. Status is still "running", but show the idle-based waiting screen
    // so the hold doesn't read as a hang. Same redirect pattern as notStartedYet.
    if (state.awaitingInput) {
      stopLiveTimer();
      renderIdle(state);
      lastStatus = state.status;
      return;
    }
    showScreen("dashboard");
    renderDashboard(state);
    const lastActive = state.lastGitActivityAt ? new Date(state.lastGitActivityAt).getTime() : null;
    const isInactive = lastActive !== null && (Date.now() - lastActive) > 90_000;
    if (isInactive) {
      pauseLiveTimer();
    } else if (state.startedAt) {
      startLiveTimer(state.startedAt, state.phaseStartedAt ?? null);
    }
  } else if (state.status === "completed") {
    stopLiveTimer();
    // The brief "dashboard → completed" transition is only a nice touch when a live
    // run finishes (lastStatus was "running"). On a cold load / reload (lastStatus
    // null or already completed) jump straight to the completed screen — no 1.5s of
    // empty dashboard shell.
    if (lastStatus === "running") {
      showScreen("dashboard");
      renderDashboard(state);
      completedTransition = setTimeout(() => {
        completedTransition = null;
        showScreen("completed");
        renderCompleted(state);
      }, 1500);
    } else {
      showScreen("completed");
      renderCompleted(state);
    }
  } else if (state.status === "stopped") {
    stopLiveTimer();
    showScreen("completed");
    renderCompleted(state);
  } else if (state.status === "paused") {
    // Paused is a hold inside a run: show the paused idle screen (resume / stop), and
    // freeze the elapsed timer so it doesn't keep ticking while nothing runs.
    stopLiveTimer();
    renderIdle(state);
  }

  lastStatus = state.status;
}

// ── Live timer ────────────────────────────────────────────────────────────────
// Elapsed uses the server-owned startedAt and pauses on inactivity.
// A new run replaces the anchor; elapsedSeconds is not a clock source.

let timerInterval: ReturnType<typeof setInterval> | null = null;
let timerStartedAt = 0;       // absolute ms timestamp when run began
let timerPausedAt: number | null = null;  // elapsed ms at pause point
let phaseTimerBase = 0;

function tickTimer() {
  const elapsed = timerPausedAt !== null
    ? timerPausedAt
    : Date.now() - timerStartedAt;
  setText("stat-elapsed", formatElapsed(Math.round(elapsed / 1000)));
  if (phaseTimerBase) {
    setText("phase-elapsed", formatElapsed(Math.round((Date.now() - phaseTimerBase) / 1000)));
  }
}

function startLiveTimer(startedAt: string, phaseStartedAt: string | null) {
  const nextStart = Date.parse(startedAt);
  if (!Number.isFinite(nextStart)) { stopLiveTimer(); return; }
  timerStartedAt = nextStart;
  phaseTimerBase = phaseStartedAt ? Date.parse(phaseStartedAt) : 0;
  timerPausedAt = null;
  tickTimer();
  if (timerInterval) return;
  timerInterval = setInterval(tickTimer, 1000);
}

function pauseLiveTimer() {
  if (timerPausedAt !== null) return; // already paused
  timerPausedAt = timerStartedAt ? Date.now() - timerStartedAt : 0;
  if (timerInterval) { clearInterval(timerInterval); timerInterval = null; }
  tickTimer(); // update display once at pause value
}

function stopLiveTimer() {
  if (timerInterval) { clearInterval(timerInterval); timerInterval = null; }
  timerStartedAt = 0;
  timerPausedAt = null;
  phaseTimerBase = 0;
  setText("phase-elapsed", "");
}

function syncLiveTimer(_serverElapsed: number, phaseStartedAt: string | null) {
  phaseTimerBase = phaseStartedAt ? Date.parse(phaseStartedAt) : 0;
}

// ── Standalone mode detection ────────────────────────────────────────────────
// When opened directly in a browser (not inside Claude Desktop's MCP app
// iframe), app.connect() will fail. In that case, fall back to polling the
// REST API at /api/status instead of using the MCP tool calls.

let standaloneMode = false;

// ── Markdown viewer ───────────────────────────────────────────────────────────

async function openMarkdown(filePath: string, title: string) {
  mdTitle.textContent = title;
  mdBody.innerHTML = `<div class="md-loading">Loading…</div>`;
  mdOverlay.classList.remove("hidden");

  try {
    if (standaloneMode) {
      const filename = filePath.split("/").pop() ?? "";
      const res = await fetch(`http://localhost:3001/files/${encodeURIComponent(filename)}`);
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      const text = await res.text();
      // Report markdown comes from an arbitrary modernized repo — sanitize the
      // rendered HTML before it touches innerHTML so a crafted report can't run
      // script in the dashboard origin.
      mdBody.innerHTML = DOMPurify.sanitize(await marked.parse(text) as string);
      return;
    }
    // Claude Desktop: call get-file tool via MCP
    const result = await app.callServerTool({ name: "get-file", arguments: { path: filePath } }) as any;
    const content: string = result?.structuredContent?.content ?? "";
    if (!content) {
      // Surface the real reason from the tool (e.g. "File not found: …") instead of
      // a generic "empty response", and fall back to showing the path so the user
      // can open the file themselves.
      const reason: string = result?.content?.[0]?.text || "the file could not be read";
      throw new Error(reason);
    }
    mdBody.innerHTML = DOMPurify.sanitize(await marked.parse(content) as string);
  } catch (err) {
    mdBody.innerHTML = `<div class="md-error">Could not load the file.<br><small>${escapeHtml(String(err))}</small>`
      + `<br><small>You can open it directly: <code>${escapeHtml(filePath)}</code></small></div>`;
  }
}

async function fetchRestStatus(): Promise<ModernizationState | null> {
  try {
    const res = await fetch("/api/status");
    if (!res.ok) return null;
    const data = await res.json();
    return (data && typeof data === "object" && data.status) ? data as ModernizationState : null;
  } catch {
    return null;
  }
}

// ── Polling ───────────────────────────────────────────────────────────────────

// Base poll cadence. In standalone/browser (CLI) mode there is NO push channel —
// app.ontoolresult only fires in the Desktop/MCP bridge — so the poll is the only
// way updates reach the page; a tighter interval makes the browser feel live (the
// request is a cheap local file read). In Desktop the bridge pushes every
// update-status instantly, so the poll is just a heartbeat and can stay relaxed.
const POLL_DELAY_STANDALONE_MS = 600;
const POLL_DELAY_MCP_MS = 1500;
// The healthy (non-backoff) delay for the current mode. standaloneMode is only set
// true later (in the connect().catch branch), so this is read at each reset, not cached.
const healthyPollDelay = () => (standaloneMode ? POLL_DELAY_STANDALONE_MS : POLL_DELAY_MCP_MS);

let polling = false;
let connectionLost = false;   // Desktop MCP bridge went dead; poll() drives a reconnect.
let reconnecting = false;     // guard so only one reconnect runs at a time.
let pollDelay = POLL_DELAY_MCP_MS;  // backs off while the connection is down; reset via healthyPollDelay().

// Show a small, honest connection indicator. In standalone (CLI) mode the bridge
// cannot "die" the same way, so this is primarily for the Desktop widget.
function setConnectionStatus(state: "ok" | "lost" | "reconnecting") {
  const el = document.getElementById("conn-status");
  if (!el) return;
  if (state === "ok") { el.textContent = ""; el.className = "conn-status"; return; }
  el.className = `conn-status conn-${state}`;
  el.textContent = state === "lost"
    ? "⚠ Lost connection to the dashboard server"
    : "… reconnecting";
}

// Desktop only: the MCP bridge does not reconnect itself. Re-run app.connect()
// once, and on success resume normal polling cadence.
async function reconnect() {
  if (reconnecting || standaloneMode) return;
  reconnecting = true;
  setConnectionStatus("reconnecting");
  try {
    await app.connect();
    connectionLost = false;
    pollDelay = healthyPollDelay();
    setConnectionStatus("ok");
    if (!polling) startPolling();
  } catch {
    pollDelay = Math.min(pollDelay * 2, 8000); // back off, try again next tick
  } finally {
    reconnecting = false;
  }
}

async function poll() {
  if (!polling) return;
  try {
    if (standaloneMode) {
      const state = await fetchRestStatus();
      if (state) {
        applyState(state);
      } else if (!screenIdle.classList.contains("hidden")) {
        // REST stopped answering while the idle screen is up — surface it rather
        // than leaving a stale "Ready". A running/completed screen is left intact
        // (a single dropped poll shouldn't tear it down); the next good poll heals.
        setIdleOutcome({
          title: "Dashboard server unreachable",
          subtitle: "Connection to the status was interrupted. Retrying…",
          variant: "error",
          illustration: "NoData",
          headerIcon: "error",
          hint: false,
        });
      }
    } else {
      const result = await app.callServerTool(
        { name: "get-status", arguments: {} },
        { signal: AbortSignal.timeout(5000) },
      );
      applyState(result.structuredContent);
      if (connectionLost) { connectionLost = false; pollDelay = healthyPollDelay(); setConnectionStatus("ok"); }
    }
  } catch (err) {
    // A dead Desktop bridge surfaces here (timeout / send failure). Instead of
    // polling a corpse forever, flag it and drive a reconnect.
    if (!standaloneMode) {
      if (!connectionLost) { connectionLost = true; setConnectionStatus("lost"); }
      reconnect();
    } else {
      console.error("poll error:", err);
    }
  }
  if (polling) setTimeout(poll, pollDelay);
}

function startPolling() {
  if (polling) return;
  polling = true;
  poll();
}

// ── Connect ───────────────────────────────────────────────────────────────────

app.onteardown = async () => { polling = false; stopLiveTimer(); return {}; };
app.onerror = console.error;
app.onhostcontextchanged = handleHostContext;

app.ontoolresult = (result) => {
  applyState(result.structuredContent);
};

// ── Eager REST pre-fetch ──────────────────────────────────────────────────────
// Show the correct screen immediately on load without waiting for app.connect()
// to resolve. If the server already has a running/completed state, don't make
// the user stare at idle while the MCP handshake is still in flight.
fetchRestStatus().then((state) => {
  if (document.body.className) return; // connect() already resolved, don't interfere
  // Route through applyState so the early-run screens (started / linting / no-phases)
  // are chosen correctly — rendering the dashboard shell directly here showed an
  // empty "PHASE — OF 0" on reload during the pre-phase stage.
  if (state) applyState(state);
});

// Try MCP app connection first; fall back to standalone REST polling
app.connect().then(async () => {
  document.body.classList.add("desktop");
  // Propagate iframe height to html/body so height:100% works in CSS
  document.documentElement.style.height = "100%";
  document.body.style.height = "100%";
  // Desktop idle uses a smaller illustration than the browser. The HTML pins
  // design="Scene" (large, right for the full-window browser idle); in the
  // compact desktop idle panel that is oversized, so step it down to "Dialog".
  document.getElementById("idle-illustration")?.setAttribute("design", "Dialog");
  const ctx = app.getHostContext();
  if (ctx) handleHostContext(ctx);
  // Initial height request; the first showScreen (via applyState below) refines
  // it to the actual screen.
  requestScreenHeight("idle");

  // Check if a run is already active on load
  let desktopInitDone = false;
  try {
    // Bounded: if the bridge accepts the connection but never answers the first
    // call (observed on Desktop), do NOT await forever — fall through to REST and
    // still start polling, which re-tries (and reconnects) on its own cadence.
    const result = await app.callServerTool(
      { name: "get-status", arguments: {} },
      { signal: AbortSignal.timeout(5000) },
    );
    const state = result.structuredContent as ModernizationState | undefined;
    if (state) {
      // applyState picks the right screen (incl. early-run / idle); then poll.
      applyState(state);
      startPolling();
      desktopInitDone = true;
    }
  } catch {
    // get-status via MCP hung or failed — fall back to REST, and ensure polling runs.
  }

  if (!desktopInitDone) {
    // MCP get-status unavailable or returned idle — try REST as fallback
    const restState = await fetchRestStatus();
    if (restState) {
      applyState(restState);
      startPolling();
    } else {
      // Reached neither — begin polling; it retries on its own cadence.
      startPolling();
    }
  }
}).catch(async () => {
  // MCP app connection failed — running in standalone browser mode
  console.log("MCP app connection unavailable — using standalone REST polling");
  standaloneMode = true;

  const state = await fetchRestStatus();
  if (state) {
    applyState(state);
    startPolling();
  } else {
    // Neither MCP nor REST answered — the server is genuinely unreachable. Say so
    // instead of a blank "Ready" screen. Polling keeps retrying; a later success
    // clears this via a fresh state. (Desktop uses the conn-status strip instead.)
    setIdleOutcome({
      title: "Dashboard server unreachable",
      subtitle: "The status could not be loaded. Is the dashboard server running? Retrying…",
      variant: "error",
      illustration: "NoData",
      headerIcon: "error",
      hint: false,
    });
    startPolling();
  }
});
