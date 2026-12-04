import { randomUUID } from "node:crypto";
import fs from "node:fs/promises";
import { homedir } from "node:os";
import path from "node:path";

// App, plugin and HTTP servers must agree even when their TMPDIR values differ.
export const STATE_FILE = path.join(homedir(), ".ui5-modernization-dashboard", "state.json");

export async function readState(stateFile = STATE_FILE): Promise<Record<string, unknown> | null> {
  try { return JSON.parse(await fs.readFile(stateFile, "utf-8")); }
  catch { return null; }
}

export async function saveState(state: Record<string, unknown>, stateFile = STATE_FILE) {
  await fs.mkdir(path.dirname(stateFile), { recursive: true });
  const temporary = `${stateFile}.${randomUUID()}.tmp`;
  try {
    await fs.writeFile(temporary, JSON.stringify(state, null, 2), { flag: "wx", mode: 0o600 });
    await fs.rename(temporary, stateFile);
  } finally { await fs.rm(temporary, { force: true }); }
}

// Concurrency safety-net: how long a "running"/"paused" run may sit without any sign
// of life before the start-time guard (SKILL.md Step 3.5) is allowed to treat it as a
// crashed leftover and offer to reuse the dashboard without a collision warning.
// Deliberately generous: `startedAt` is pinned once and never refreshed on later pushes
// (server.ts writeState), so run age alone can look old on a long legitimate job — which
// is exactly why staleness ALSO requires the absence of alive-evidence, and why anything
// younger (or with alive-evidence) is routed to an explicit user question, never a silent
// overwrite. This constant and `isStaleRun` are the single source of truth for the rule
// the skill's prose encodes; a unit test pins them so the two cannot drift apart.
export const STALE_RUN_MS = 90 * 60 * 1000;

// Pure, no I/O. Returns true only when an existing run should be considered an abandoned
// leftover: it is a live-run status ("running"/"paused"), there is no evidence it is still
// alive, and its start is at least STALE_RUN_MS in the past. An unparseable `startedAt`
// returns false (cannot tell → caller must ASK, not auto-overwrite).
export function isStaleRun(
  state: Record<string, unknown> | null,
  opts: { now?: number; aliveEvidence?: boolean } = {},
): boolean {
  if (!state) return false;
  const status = state.status;
  if (status !== "running" && status !== "paused") return false;
  if (opts.aliveEvidence === true) return false;
  const started = Date.parse(String(state.startedAt ?? ""));
  if (Number.isNaN(started)) return false;
  return (opts.now ?? Date.now()) - started >= STALE_RUN_MS;
}
