import assert from "node:assert/strict";
import { execFile } from "node:child_process";
import { mkdir, mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import test from "node:test";
import { promisify } from "node:util";
import { fileURLToPath } from "node:url";
import { Client } from "@modelcontextprotocol/client";
import { StdioClientTransport } from "@modelcontextprotocol/client/stdio";
import { InMemoryTransport } from "@modelcontextprotocol/server";
import { createServer, resumeApp } from "./server.js";
import { isStaleRun, STALE_RUN_MS } from "./state-store.js";

const execFileAsync = promisify(execFile);

// Build a throwaway git repo: initial commit on <main>, then a work branch with one extra commit.
async function makeRepo(dir: string): Promise<{ originalBranch: string; workBranch: string }> {
  const git = (args: string[]) => execFileAsync("git", args, { cwd: dir });
  await git(["init", "-q"]);
  await git(["config", "user.email", "test@example.com"]);
  await git(["config", "user.name", "Test"]);
  await writeFile(path.join(dir, "app.js"), "// original\n");
  await git(["add", "-A"]);
  await git(["commit", "-q", "-m", "initial"]);
  const originalBranch = (await git(["rev-parse", "--abbrev-ref", "HEAD"])).stdout.trim();
  const workBranch = "ui5-modernization-test";
  await git(["checkout", "-q", "-b", workBranch]);
  await writeFile(path.join(dir, "app.js"), "// modernized\n");
  await git(["commit", "-q", "-am", "modernize"]);
  return { originalBranch, workBranch };
}

test("one explicit dashboard opening followed by 20 updates and polls exposes only one widget tool", async (t) => {
  const directory = await mkdtemp(path.join(tmpdir(), "ui5-widget-test-"));
  const server = createServer({ stateFile: path.join(directory, "state.json") });
  const client = new Client({ name: "widget-regression-test", version: "1.0.0" });
  t.after(async () => {
    await client.close();
    await server.close();
    await rm(directory, { recursive: true, force: true });
  });
  const [clientTransport, serverTransport] = InMemoryTransport.createLinkedPair();
  await server.connect(serverTransport);
  await client.connect(clientTransport);
  const { tools } = await client.listTools();
  const resourceFor = (name: string) => {
    const meta = tools.find(tool => tool.name === name)?._meta;
    return (meta?.ui as { resourceUri?: string } | undefined)?.resourceUri
      ?? meta?.["ui/resourceUri"];
  };
  assert.deepEqual(tools.filter(tool => resourceFor(tool.name)).map(tool => tool.name), [
    "open-dashboard",
  ]);
  const opened = await client.callTool({ name: "open-dashboard", arguments: {} });
  assert.deepEqual(opened.structuredContent, { status: "idle", serverBuild: "dev" });
  const startedAt = "2026-11-02T12:00:00.000Z";
  let serverStartedAt: unknown;
  for (let progress = 1; progress <= 20; progress++) {
    const updated = await client.callTool({
      name: "update-status",
      arguments: { status: "running", overallProgress: progress, startedAt },
    });
    const polled = await client.callTool({ name: "get-status", arguments: {} });
    // get-status adds serverBuild (not persisted); update-status does not — compare without it.
    assert.deepEqual({ ...polled.structuredContent, serverBuild: undefined }, { ...updated.structuredContent, serverBuild: undefined });
    assert.equal(polled.structuredContent?.serverBuild, "dev");
    assert.equal(polled.structuredContent?.overallProgress, progress);
    serverStartedAt ??= polled.structuredContent?.startedAt;
    assert.equal(polled.structuredContent?.startedAt, serverStartedAt);
    assert.notEqual(serverStartedAt, startedAt);
    assert.equal(updated.isError, undefined);
    assert.equal(updated._meta?.ui, undefined);
    assert.equal(polled._meta?.ui, undefined);
  }
  const report = path.join(directory, "MODERNIZATION-REPORT.md");
  await writeFile(report, "# Report\nDone.");
  const file = await client.callTool({ name: "get-file", arguments: { path: report } });
  assert.equal(file.structuredContent?.content, "# Report\nDone.");
  assert.equal(file._meta?.ui, undefined);
  await client.callTool({ name: "update-status", arguments: { status: "completed" } });
  assert.equal((await client.callTool({ name: "get-status", arguments: {} })).structuredContent?.status, "completed");
  const reset = await client.callTool({ name: "reset-status", arguments: {} });
  assert.deepEqual(reset.structuredContent, { status: "idle" });
  assert.deepEqual((await client.callTool({ name: "get-status", arguments: {} })).structuredContent, { status: "idle", serverBuild: "dev" });
  assert.equal(reset._meta?.ui, undefined);
  const rejected = await client.callTool({ name: "update-status", arguments: {} });
  assert.equal(rejected.isError, true);
  const rejectedClock = await client.callTool({
    name: "update-status", arguments: { startedAt },
  });
  assert.equal(rejectedClock.isError, true);
  assert.deepEqual(JSON.parse(await readFile(path.join(directory, "state.json"), "utf8")), { status: "idle" });
});

test("early-run stage is tracked then cleared once phases arrive", async (t) => {
  const directory = await mkdtemp(path.join(tmpdir(), "ui5-stage-test-"));
  const server = createServer({ stateFile: path.join(directory, "state.json") });
  const client = new Client({ name: "stage-test", version: "1.0.0" });
  t.after(async () => {
    await client.close();
    await server.close();
    await rm(directory, { recursive: true, force: true });
  });
  const [ct, st] = InMemoryTransport.createLinkedPair();
  await server.connect(st);
  await client.connect(ct);
  const get = async () => (await client.callTool({ name: "get-status", arguments: {} })).structuredContent as Record<string, any>;

  // "started" (dashboard opened) and "linting" (baseline running) are distinct,
  // explicit sub-states before any phases — this is what lets the dashboard tell
  // "Modernization started" from "Linter running".
  await client.callTool({ name: "update-status", arguments: { status: "running", stage: "started", project: "x", projectPath: "/x" } });
  assert.equal((await get()).stage, "started");
  await client.callTool({ name: "update-status", arguments: { status: "running", stage: "linting" } });
  assert.equal((await get()).stage, "linting");

  // After the linter, the skill pushes stage:"analyzed" while it builds the phases
  // array — the dashboard shows "Linter analysis completed" instead of an empty shell.
  await client.callTool({ name: "update-status", arguments: { status: "running", stage: "analyzed" } });
  assert.equal((await get()).stage, "analyzed");

  // The FIRST phases push sends every phase "pending" with currentPhase 0. stage must
  // SURVIVE this so the dashboard can keep the early screen until a phase truly starts
  // (otherwise the user sees an empty "Phase — of N" shell for ~1-2s).
  await client.callTool({ name: "update-status", arguments: { status: "running", currentPhase: 0, phases: [{ id: 1, name: "P1", status: "pending" }, { id: 2, name: "P2", status: "pending" }] } });
  assert.equal((await get()).stage, "analyzed", "stage survives a pending-only phases push");

  // Once a phase actually starts (running + currentPhase 1), the server drops stage so
  // the live phase view takes over.
  await client.callTool({ name: "update-status", arguments: { status: "running", currentPhase: 1, phases: [{ id: 1, name: "P1", status: "running" }] } });
  const afterStart = await get();
  assert.equal(afterStart.stage, null, "stage cleared once a phase is running");
  // The push above carried only phase 1, but the server merges phases by id, so phase 2
  // must survive (pending) — a short push must not collapse the stepper.
  assert.equal(afterStart.phases.length, 2, "phase 2 preserved across a 1-element push");
  assert.equal(afterStart.phases[0].status, "running");
  assert.equal(afterStart.phases[1].id, 2);
  assert.equal(afterStart.phases[1].status, "pending", "phase 2 stays pending");
});

test("phases merge by id across incremental pushes", async (t) => {
  const directory = await mkdtemp(path.join(tmpdir(), "ui5-phasemerge-test-"));
  const server = createServer({ stateFile: path.join(directory, "state.json") });
  const client = new Client({ name: "phasemerge-test", version: "1.0.0" });
  t.after(async () => {
    await client.close();
    await server.close();
    await rm(directory, { recursive: true, force: true });
  });
  const [ct, st] = InMemoryTransport.createLinkedPair();
  await server.connect(st);
  await client.connect(ct);
  const get = async () => (await client.callTool({ name: "get-status", arguments: {} })).structuredContent as Record<string, any>;

  // New run: push the full 6 pending phases.
  const sixPending = Array.from({ length: 6 }, (_, i) => ({ id: i + 1, name: `P${i + 1}`, status: "pending" }));
  await client.callTool({ name: "update-status", arguments: { status: "running", project: "x", projectPath: "/x", linterBaseline: 10, currentPhase: 0, phases: sixPending } });
  assert.equal((await get()).phases.length, 6);

  // Push phase 1 only, completed with duration + commit.
  await client.callTool({ name: "update-status", arguments: { status: "running", currentPhase: 1, phases: [{ id: 1, name: "P1", status: "completed", durationSeconds: 42, commit: "abc1234" }] } });
  // Push phase 2 only, running.
  await client.callTool({ name: "update-status", arguments: { status: "running", currentPhase: 2, phases: [{ id: 2, name: "P2", status: "running" }] } });

  const s = await get();
  assert.equal(s.phases.length, 6, "all six phases survive incremental pushes");
  assert.deepEqual(s.phases.map((p: any) => p.id), [1, 2, 3, 4, 5, 6], "ordered by id");
  assert.equal(s.phases[0].status, "completed");
  assert.equal(s.phases[0].durationSeconds, 42, "phase 1 duration retained");
  assert.equal(s.phases[0].commit, "abc1234", "phase 1 commit retained");
  assert.equal(s.phases[1].status, "running");
  assert.equal(s.phases[5].status, "pending", "phase 6 (Documentation) still pending");

  // A later tiny push for phase 1 that omits duration must NOT blank it out.
  await client.callTool({ name: "update-status", arguments: { status: "running", currentPhase: 2, phases: [{ id: 1, name: "P1", status: "completed" }] } });
  const s2 = await get();
  assert.equal(s2.phases[0].durationSeconds, 42, "duration survives a push that omits it (null-skip rule)");
  assert.equal(s2.phases[0].commit, "abc1234", "commit survives too");
});

test("a new run replaces the phases array wholesale", async (t) => {
  const directory = await mkdtemp(path.join(tmpdir(), "ui5-phasereplace-test-"));
  const server = createServer({ stateFile: path.join(directory, "state.json") });
  const client = new Client({ name: "phasereplace-test", version: "1.0.0" });
  t.after(async () => {
    await client.close();
    await server.close();
    await rm(directory, { recursive: true, force: true });
  });
  const [ct, st] = InMemoryTransport.createLinkedPair();
  await server.connect(st);
  await client.connect(ct);
  const get = async () => (await client.callTool({ name: "get-status", arguments: {} })).structuredContent as Record<string, any>;

  // Run A: six phases.
  const sixPending = Array.from({ length: 6 }, (_, i) => ({ id: i + 1, name: `P${i + 1}`, status: "pending" }));
  await client.callTool({ name: "update-status", arguments: { status: "running", project: "a", projectPath: "/a", phases: sixPending } });
  await client.callTool({ name: "stop-status", arguments: {} });

  // A fresh run (stopped → running is a new run) pushes only three phases. The by-id
  // merge must NOT apply here — the new run's array replaces the old one entirely.
  const threePending = Array.from({ length: 3 }, (_, i) => ({ id: i + 1, name: `Q${i + 1}`, status: "pending" }));
  await client.callTool({ name: "update-status", arguments: { status: "running", project: "b", projectPath: "/b", phases: threePending } });
  const s = await get();
  assert.equal(s.phases.length, 3, "new run starts from its own phases, no leftover from run A");
  assert.equal(s.phases[0].name, "Q1");
});

test("stop-status marks the run stopped while preserving progress", async (t) => {
  const directory = await mkdtemp(path.join(tmpdir(), "ui5-stop-test-"));
  const server = createServer({ stateFile: path.join(directory, "state.json") });
  const client = new Client({ name: "stop-test", version: "1.0.0" });
  t.after(async () => {
    await client.close();
    await server.close();
    await rm(directory, { recursive: true, force: true });
  });
  const [clientTransport, serverTransport] = InMemoryTransport.createLinkedPair();
  await server.connect(serverTransport);
  await client.connect(clientTransport);

  // Push a mid-run state with remaining findings and phases.
  await client.callTool({
    name: "update-status",
    arguments: {
      status: "running", linterBaseline: 40, findingsFixed: 15, findingsRemaining: 25,
      currentPhase: 2, startedAt: "2026-11-02T12:00:00.000Z",
      phases: [{ id: 1, name: "Mechanical Baseline", status: "completed" }],
    },
  });

  const stopped = await client.callTool({ name: "stop-status", arguments: { reason: "User stopped" } });
  assert.equal(stopped.isError, undefined);

  const state = (await client.callTool({ name: "get-status", arguments: {} })).structuredContent as any;
  assert.equal(state.status, "stopped");
  assert.equal(state.stopReason, "User stopped");
  assert.ok(state.stoppedAt, "stoppedAt is set by the server");
  // Progress is preserved, not wiped like reset-status.
  assert.equal(state.findingsRemaining, 25);
  assert.equal(state.findingsFixed, 15);
  assert.equal(state.currentPhase, 2);
  assert.equal(state.phases.length, 1);
  // startedAt survives the stop.
  assert.notEqual(state.startedAt, undefined);

  // Stopping without a reason is allowed and leaves stopReason null.
  const directory2 = await mkdtemp(path.join(tmpdir(), "ui5-stop-test2-"));
  const server2 = createServer({ stateFile: path.join(directory2, "state.json") });
  const client2 = new Client({ name: "stop-test-2", version: "1.0.0" });
  t.after(async () => {
    await client2.close();
    await server2.close();
    await rm(directory2, { recursive: true, force: true });
  });
  const [ct2, st2] = InMemoryTransport.createLinkedPair();
  await server2.connect(st2);
  await client2.connect(ct2);
  await client2.callTool({ name: "update-status", arguments: { status: "running", linterBaseline: 10 } });
  await client2.callTool({ name: "stop-status", arguments: {} });
  const state2 = (await client2.callTool({ name: "get-status", arguments: {} })).structuredContent as any;
  assert.equal(state2.status, "stopped");
  assert.equal(state2.stopReason, null);
});

test("request-stop sets the flag without ending the run, then stop-status finalizes", async (t) => {
  const directory = await mkdtemp(path.join(tmpdir(), "ui5-reqstop-test-"));
  const server = createServer({ stateFile: path.join(directory, "state.json") });
  const client = new Client({ name: "request-stop-test", version: "1.0.0" });
  t.after(async () => {
    await client.close();
    await server.close();
    await rm(directory, { recursive: true, force: true });
  });
  const [clientTransport, serverTransport] = InMemoryTransport.createLinkedPair();
  await server.connect(serverTransport);
  await client.connect(clientTransport);

  // Mid-run state, as the agent would push it.
  await client.callTool({
    name: "update-status",
    arguments: {
      status: "running", linterBaseline: 40, findingsFixed: 15, findingsRemaining: 25,
      currentPhase: 2, startedAt: "2026-11-02T12:00:00.000Z",
      phases: [{ id: 1, name: "Mechanical Baseline", status: "completed" }],
    },
  });

  // The dashboard Stop button → request-stop: flag is set, run stays "running".
  const requested = await client.callTool({ name: "request-stop", arguments: {} });
  assert.equal(requested.isError, undefined);
  const afterRequest = (requested.structuredContent as any);
  assert.equal(afterRequest.stopRequested, true, "request-stop sets the flag");
  assert.equal(afterRequest.status, "running", "request-stop does NOT change status");
  assert.equal(afterRequest.findingsRemaining, 25, "progress preserved");

  // The agent reads the flag back from its next update-status call (the merged state).
  const nextPush = await client.callTool({ name: "update-status", arguments: { currentActivity: "still working" } });
  assert.equal((nextPush.structuredContent as any).stopRequested, true,
    "the agent sees stopRequested in the update-status return value");

  // request-stop is idempotent.
  const again = await client.callTool({ name: "request-stop", arguments: {} });
  assert.equal((again.structuredContent as any).stopRequested, true);
  assert.equal((again.structuredContent as any).status, "running");

  // Then the agent calls stop-status to finalize: status flips, flag stays true.
  await client.callTool({ name: "stop-status", arguments: { reason: "Stopped by user from dashboard" } });
  const final = (await client.callTool({ name: "get-status", arguments: {} })).structuredContent as any;
  assert.equal(final.status, "stopped");
  assert.equal(final.stopReason, "Stopped by user from dashboard");
  assert.equal(final.stopRequested, true, "flag stays coherent through finalize");
  assert.equal(final.findingsRemaining, 25, "progress preserved through the whole flow");
  assert.ok(final.stoppedAt, "stoppedAt set on finalize");
});

test("a new run clears a stale stopRequested flag", async (t) => {
  const directory = await mkdtemp(path.join(tmpdir(), "ui5-reqstop-clear-"));
  const server = createServer({ stateFile: path.join(directory, "state.json") });
  const client = new Client({ name: "request-stop-clear-test", version: "1.0.0" });
  t.after(async () => {
    await client.close();
    await server.close();
    await rm(directory, { recursive: true, force: true });
  });
  const [clientTransport, serverTransport] = InMemoryTransport.createLinkedPair();
  await server.connect(serverTransport);
  await client.connect(clientTransport);

  // A finished-and-stopped run leaves stopRequested true.
  await client.callTool({ name: "update-status", arguments: { status: "running", linterBaseline: 10, startedAt: "2026-11-02T12:00:00.000Z" } });
  await client.callTool({ name: "stop-status", arguments: {} });
  assert.equal((await client.callTool({ name: "get-status", arguments: {} })).structuredContent?.stopRequested, true);

  // Starting a fresh run straight from the stopped state (status stopped→running, no
  // reset in between) must not inherit the old flag — this is the real stale path.
  await client.callTool({ name: "update-status", arguments: { status: "running", stage: "started", project: "y", projectPath: "/y" } });
  const fresh = (await client.callTool({ name: "get-status", arguments: {} })).structuredContent as any;
  assert.equal(fresh.status, "running");
  assert.notEqual(fresh.stopRequested, true, "the new run starts without a stale stop request");
});

test("request-pause sets the flag without ending the run, then pause-status finalizes", async (t) => {
  const directory = await mkdtemp(path.join(tmpdir(), "ui5-reqpause-test-"));
  const server = createServer({ stateFile: path.join(directory, "state.json") });
  const client = new Client({ name: "request-pause-test", version: "1.0.0" });
  t.after(async () => {
    await client.close();
    await server.close();
    await rm(directory, { recursive: true, force: true });
  });
  const [clientTransport, serverTransport] = InMemoryTransport.createLinkedPair();
  await server.connect(serverTransport);
  await client.connect(clientTransport);

  await client.callTool({
    name: "update-status",
    arguments: {
      status: "running", linterBaseline: 40, findingsFixed: 15, findingsRemaining: 25,
      currentPhase: 2, startedAt: "2026-11-02T12:00:00.000Z",
      phases: [{ id: 1, name: "Mechanical Baseline", status: "completed" }],
    },
  });

  // Pause button → request-pause: flag set, run stays "running".
  const requested = await client.callTool({ name: "request-pause", arguments: {} });
  const afterRequest = requested.structuredContent as any;
  assert.equal(afterRequest.pauseRequested, true, "request-pause sets the flag");
  assert.equal(afterRequest.status, "running", "request-pause does NOT change status");

  // The agent sees the flag in its next update-status return value.
  const nextPush = await client.callTool({ name: "update-status", arguments: { currentActivity: "finishing current step" } });
  assert.equal((nextPush.structuredContent as any).pauseRequested, true);

  // Agent pauses at a checkpoint → pause-status: status flips to paused, flag cleared.
  const paused = await client.callTool({ name: "pause-status", arguments: {} });
  const afterPause = paused.structuredContent as any;
  assert.equal(afterPause.status, "paused");
  assert.notEqual(afterPause.pauseRequested, true, "pauseRequested cleared once paused");
  assert.equal(afterPause.findingsRemaining, 25, "progress preserved while paused");
  assert.equal(afterPause.currentPhase, 2);
});

test("resuming from paused keeps progress and startedAt (not a new run)", async (t) => {
  const directory = await mkdtemp(path.join(tmpdir(), "ui5-resume-test-"));
  const server = createServer({ stateFile: path.join(directory, "state.json") });
  const client = new Client({ name: "resume-test", version: "1.0.0" });
  t.after(async () => {
    await client.close();
    await server.close();
    await rm(directory, { recursive: true, force: true });
  });
  const [clientTransport, serverTransport] = InMemoryTransport.createLinkedPair();
  await server.connect(serverTransport);
  await client.connect(clientTransport);

  await client.callTool({
    name: "update-status",
    arguments: {
      status: "running", linterBaseline: 40, findingsFixed: 15, findingsRemaining: 25,
      currentPhase: 2, startedAt: "2026-11-02T12:00:00.000Z",
      phases: [{ id: 1, name: "Mechanical Baseline", status: "completed" }, { id: 2, name: "Foundation", status: "running" }],
    },
  });
  const startedAt = (await client.callTool({ name: "get-status", arguments: {} })).structuredContent?.startedAt;
  await client.callTool({ name: "request-pause", arguments: {} });
  await client.callTool({ name: "pause-status", arguments: {} });

  // Resume: agent pushes status running again. This must be treated as a continuation
  // of the SAME run — startedAt and progress intact, not reset like a fresh run.
  const resumed = await client.callTool({ name: "update-status", arguments: { status: "running", currentActivity: "Resuming Phase 2" } });
  const r = resumed.structuredContent as any;
  assert.equal(r.status, "running");
  assert.equal(r.startedAt, startedAt, "startedAt preserved across resume (not a new run)");
  assert.equal(r.findingsRemaining, 25, "progress preserved across resume");
  assert.equal(r.currentPhase, 2);
  assert.equal(r.phases.length, 2, "phases preserved across resume");
  assert.notEqual(r.pauseRequested, true, "pauseRequested stays cleared after resume");
});

test("sessionId is a writable field that round-trips through update-status", async (t) => {
  const directory = await mkdtemp(path.join(tmpdir(), "ui5-sessionid-test-"));
  const server = createServer({ stateFile: path.join(directory, "state.json") });
  const client = new Client({ name: "sessionid-test", version: "1.0.0" });
  t.after(async () => {
    await client.close();
    await server.close();
    await rm(directory, { recursive: true, force: true });
  });
  const [clientTransport, serverTransport] = InMemoryTransport.createLinkedPair();
  await server.connect(serverTransport);
  await client.connect(clientTransport);

  // sessionId alone must satisfy the "≥1 writable field" refinement and persist.
  const pushed = await client.callTool({
    name: "update-status",
    arguments: { sessionId: "133dc163-2662-420b-ab64-a32482d13438" },
  });
  assert.equal((pushed.structuredContent as any).sessionId, "133dc163-2662-420b-ab64-a32482d13438");
});

test("activityEvent sets currentActivity, appends to history, and is consumed", async (t) => {
  const directory = await mkdtemp(path.join(tmpdir(), "ui5-activity-test-"));
  const server = createServer({ stateFile: path.join(directory, "state.json") });
  const client = new Client({ name: "activity-test", version: "1.0.0" });
  t.after(async () => {
    await client.close();
    await server.close();
    await rm(directory, { recursive: true, force: true });
  });
  const [clientTransport, serverTransport] = InMemoryTransport.createLinkedPair();
  await server.connect(serverTransport);
  await client.connect(clientTransport);

  // Start a run, then push an activity event.
  await client.callTool({ name: "update-status", arguments: { status: "running", linterBaseline: 10 } });
  const r1 = (await client.callTool({
    name: "update-status",
    arguments: { activityEvent: { text: "Launching 2 fix sub-agents", detail: ["fix manifest.json", "fix Component.js"] } },
  })).structuredContent as any;

  assert.equal(r1.currentActivity, "Launching 2 fix sub-agents", "currentActivity set from event.text");
  assert.ok(!("activityEvent" in r1) || r1.activityEvent == null, "activityEvent is consumed (not persisted)");
  assert.equal(r1.activityHistory.length, 1, "one history entry appended");
  assert.equal(r1.activityHistory[0].text, "Launching 2 fix sub-agents");
  assert.deepEqual(r1.activityHistory[0].detail, ["fix manifest.json", "fix Component.js"]);
  assert.ok(typeof r1.activityHistory[0].ts === "string" && r1.activityHistory[0].ts.length > 0, "entry is timestamped");

  // A second event prepends (newest first).
  const r2 = (await client.callTool({
    name: "update-status",
    arguments: { activityEvent: { text: "Batch complete — 5 resolved" } },
  })).structuredContent as any;
  assert.equal(r2.activityHistory.length, 2);
  assert.equal(r2.activityHistory[0].text, "Batch complete — 5 resolved", "newest is at index 0");
  assert.equal(r2.activityHistory[1].text, "Launching 2 fix sub-agents");

  // A push without an event leaves the history untouched.
  const r3 = (await client.callTool({ name: "update-status", arguments: { currentActivity: "idle tick" } })).structuredContent as any;
  assert.equal(r3.activityHistory.length, 2, "history unchanged when no event pushed");
});

test("activityHistory is server-owned: a pushed value is ignored, and the cap holds", async (t) => {
  const directory = await mkdtemp(path.join(tmpdir(), "ui5-activity-cap-test-"));
  const stateFile = path.join(directory, "state.json");
  const server = createServer({ stateFile });
  const client = new Client({ name: "activity-cap-test", version: "1.0.0" });
  t.after(async () => {
    await client.close();
    await server.close();
    await rm(directory, { recursive: true, force: true });
  });
  const [clientTransport, serverTransport] = InMemoryTransport.createLinkedPair();
  await server.connect(serverTransport);
  await client.connect(clientTransport);

  await client.callTool({ name: "update-status", arguments: { status: "running" } });

  // Agent tries to push its own activityHistory — must be ignored (server-owned).
  const forged = await client.callTool({
    name: "update-status",
    arguments: { activityEvent: { text: "real event" }, activityHistory: [{ ts: "x", text: "forged" }, { ts: "y", text: "forged2" }] },
  });
  const fh = (forged.structuredContent as any).activityHistory;
  assert.equal(fh.length, 1, "pushed activityHistory ignored; only the real event is appended");
  assert.equal(fh[0].text, "real event");

  // Cap: push well over 50 events, expect exactly 50 with the newest kept.
  for (let i = 0; i < 60; i++) {
    await client.callTool({ name: "update-status", arguments: { activityEvent: { text: `event ${i}` } } });
  }
  const capped = (await client.callTool({ name: "get-status", arguments: {} })).structuredContent as any;
  assert.equal(capped.activityHistory.length, 50, "history capped at 50");
  assert.equal(capped.activityHistory[0].text, "event 59", "newest kept");
  assert.equal(capped.activityHistory[49].text, "event 10", "oldest within cap; earlier ones dropped");
});

test("a new run clears the activity history", async (t) => {
  const directory = await mkdtemp(path.join(tmpdir(), "ui5-activity-newrun-test-"));
  const server = createServer({ stateFile: path.join(directory, "state.json") });
  const client = new Client({ name: "activity-newrun-test", version: "1.0.0" });
  t.after(async () => {
    await client.close();
    await server.close();
    await rm(directory, { recursive: true, force: true });
  });
  const [clientTransport, serverTransport] = InMemoryTransport.createLinkedPair();
  await server.connect(serverTransport);
  await client.connect(clientTransport);

  await client.callTool({ name: "update-status", arguments: { status: "running", startedAt: "2026-11-02T12:00:00.000Z" } });
  await client.callTool({ name: "update-status", arguments: { activityEvent: { text: "first run event" } } });
  await client.callTool({ name: "reset-status", arguments: {} });

  // Fresh run (idle → running) must start with an empty history.
  const fresh = (await client.callTool({ name: "update-status", arguments: { status: "running" } })).structuredContent as any;
  assert.deepEqual(fresh.activityHistory, [], "history reset for a new run");
});

test("resume-app refuses when the run is not paused (no spawn)", async (t) => {
  const directory = await mkdtemp(path.join(tmpdir(), "ui5-resumeapp-test-"));
  const stateFile = path.join(directory, "state.json");
  t.after(async () => { await rm(directory, { recursive: true, force: true }); });

  // Running (not paused): must refuse without touching a terminal.
  await writeFile(stateFile, JSON.stringify({
    status: "running", projectPath: directory, sessionId: "133dc163-2662-420b-ab64-a32482d13438",
  }));
  const res = await resumeApp({ stateFile });
  assert.equal(res.ok, false, "does not resume a non-paused run");
  assert.match(res.message, /not paused/i);
});

test("resume-app refuses a paused run with no recorded session id (no spawn)", async (t) => {
  const directory = await mkdtemp(path.join(tmpdir(), "ui5-resumeapp-nosid-"));
  const stateFile = path.join(directory, "state.json");
  const savedEnv = process.env.CLAUDE_CODE_SESSION_ID;
  delete process.env.CLAUDE_CODE_SESSION_ID;
  t.after(async () => {
    if (savedEnv !== undefined) process.env.CLAUDE_CODE_SESSION_ID = savedEnv;
    await rm(directory, { recursive: true, force: true });
  });

  await writeFile(stateFile, JSON.stringify({ status: "paused", projectPath: directory }));
  const res = await resumeApp({ stateFile });
  assert.equal(res.ok, false, "no session id → cannot resume");
  // On macOS the no-session-id guard fires; on other platforms the platform guard fires first.
  assert.match(res.message, process.platform === "darwin" ? /session id/i : /only supported on macOS/i);
});

test("resume-app is registered as a non-UI tool", async (t) => {
  const directory = await mkdtemp(path.join(tmpdir(), "ui5-resumetool-test-"));
  const server = createServer({ stateFile: path.join(directory, "state.json") });
  const client = new Client({ name: "resume-tool-test", version: "1.0.0" });
  t.after(async () => {
    await client.close();
    await server.close();
    await rm(directory, { recursive: true, force: true });
  });
  const [clientTransport, serverTransport] = InMemoryTransport.createLinkedPair();
  await server.connect(serverTransport);
  await client.connect(clientTransport);

  const { tools } = await client.listTools();
  const resume = tools.find(tool => tool.name === "resume-app");
  assert.ok(resume, "resume-app tool is registered");
  const meta = resume!._meta;
  const uiResource = (meta?.ui as { resourceUri?: string } | undefined)?.resourceUri ?? meta?.["ui/resourceUri"];
  assert.ok(!uiResource, "resume-app is not a UI-bearing tool");
});

test("reset-app switches the repo back to the original branch and keeps the work branch", async (t) => {
  const repo = await mkdtemp(path.join(tmpdir(), "ui5-reset-repo-"));
  const stateDir = await mkdtemp(path.join(tmpdir(), "ui5-reset-state-"));
  const stateFile = path.join(stateDir, "state.json");
  const { originalBranch, workBranch } = await makeRepo(repo);

  const server = createServer({ stateFile });
  const client = new Client({ name: "reset-test", version: "1.0.0" });
  t.after(async () => {
    await client.close();
    await server.close();
    await rm(repo, { recursive: true, force: true });
    await rm(stateDir, { recursive: true, force: true });
  });
  const [ct, st] = InMemoryTransport.createLinkedPair();
  await server.connect(st);
  await client.connect(ct);

  // Seed a stopped run that recorded the branches.
  await client.callTool({
    name: "update-status",
    arguments: { status: "running", projectPath: repo, originalBranch, workBranch, linterBaseline: 10 },
  });
  await client.callTool({ name: "stop-status", arguments: {} });

  const git = (args: string[]) => execFileAsync("git", args, { cwd: repo });
  assert.equal((await git(["rev-parse", "--abbrev-ref", "HEAD"])).stdout.trim(), workBranch, "starts on work branch");

  const reset = await client.callTool({ name: "reset-app", arguments: {} });
  assert.notEqual(reset.isError, true);

  // Repo is back on the original branch, with the original file contents.
  assert.equal((await git(["rev-parse", "--abbrev-ref", "HEAD"])).stdout.trim(), originalBranch);
  assert.equal(await readFile(path.join(repo, "app.js"), "utf8"), "// original\n");
  // Work branch is preserved as the backup.
  const branches = (await git(["branch", "--list", workBranch])).stdout.trim();
  assert.ok(branches.includes(workBranch), "work branch kept as backup");
  // Dashboard is idle again.
  const afterReset = (await client.callTool({ name: "get-status", arguments: {} })).structuredContent as Record<string, any>;
  assert.equal(afterReset?.status, "idle");
  // The reset is recorded persistently so the confirmation survives a reload / 2nd tab.
  assert.equal(afterReset?.lastOutcome?.kind, "reset", "lastOutcome records a plain reset");
  assert.equal(afterReset?.lastOutcome?.originalBranch, originalBranch);
  assert.equal(afterReset?.lastOutcome?.workBranch, workBranch);
});

test("reset-app refuses a run whose recorded branch name is option-like (no git mutation)", async (t) => {
  const repo = await mkdtemp(path.join(tmpdir(), "ui5-reset-inject-repo-"));
  const stateDir = await mkdtemp(path.join(tmpdir(), "ui5-reset-inject-state-"));
  const stateFile = path.join(stateDir, "state.json");
  const { workBranch } = await makeRepo(repo);

  const server = createServer({ stateFile });
  const client = new Client({ name: "reset-inject-test", version: "1.0.0" });
  t.after(async () => {
    await client.close();
    await server.close();
    await rm(repo, { recursive: true, force: true });
    await rm(stateDir, { recursive: true, force: true });
  });
  const [ct, st] = InMemoryTransport.createLinkedPair();
  await server.connect(st);
  await client.connect(ct);

  // A hostile/malformed state records an originalBranch that git would parse as a
  // flag rather than a ref. reset-app must refuse before running any git command.
  await client.callTool({
    name: "update-status",
    arguments: { status: "running", projectPath: repo, originalBranch: "--upload-pack=touch pwned", workBranch, linterBaseline: 10 },
  });
  await client.callTool({ name: "stop-status", arguments: {} });

  const git = (args: string[]) => execFileAsync("git", args, { cwd: repo });
  assert.equal((await git(["rev-parse", "--abbrev-ref", "HEAD"])).stdout.trim(), workBranch, "still on work branch");

  const reset = await client.callTool({ name: "reset-app", arguments: {} });
  assert.equal(reset.isError, true, "reset refuses an option-like branch name");
  // No git mutation happened: still on the work branch, dashboard untouched.
  assert.equal((await git(["rev-parse", "--abbrev-ref", "HEAD"])).stdout.trim(), workBranch, "repo not switched");
  assert.equal((await client.callTool({ name: "get-status", arguments: {} })).structuredContent?.status, "stopped");
});

test("reset-app refuses cleanly when no branches were recorded", async (t) => {
  const stateDir = await mkdtemp(path.join(tmpdir(), "ui5-reset-none-"));
  const stateFile = path.join(stateDir, "state.json");
  const server = createServer({ stateFile });
  const client = new Client({ name: "reset-none-test", version: "1.0.0" });
  t.after(async () => {
    await client.close();
    await server.close();
    await rm(stateDir, { recursive: true, force: true });
  });
  const [ct, st] = InMemoryTransport.createLinkedPair();
  await server.connect(st);
  await client.connect(ct);

  await client.callTool({ name: "update-status", arguments: { status: "stopped", linterBaseline: 5 } });
  const reset = await client.callTool({ name: "reset-app", arguments: {} });
  assert.equal(reset.isError, true);
  // State untouched — still stopped, not forced to idle on a refusal.
  assert.equal((await client.callTool({ name: "get-status", arguments: {} })).structuredContent?.status, "stopped");
});

test("merge-app merges work branch into original", async (t) => {
  const repo = await mkdtemp(path.join(tmpdir(), "ui5-merge-repo-"));
  const stateDir = await mkdtemp(path.join(tmpdir(), "ui5-merge-state-"));
  const stateFile = path.join(stateDir, "state.json");
  const { originalBranch, workBranch } = await makeRepo(repo);

  const server = createServer({ stateFile });
  const client = new Client({ name: "merge-test", version: "1.0.0" });
  t.after(async () => {
    await client.close();
    await server.close();
    await rm(repo, { recursive: true, force: true });
    await rm(stateDir, { recursive: true, force: true });
  });
  const [ct, st] = InMemoryTransport.createLinkedPair();
  await server.connect(st);
  await client.connect(ct);

  // Seed a completed run with all gates passed.
  await client.callTool({
    name: "update-status",
    arguments: {
      status: "running", projectPath: repo, originalBranch, workBranch, linterBaseline: 10,
      findingsFixed: 10, findingsRemaining: 0,
      phases: [{ id: 1, name: "Phase 1", status: "completed", gateStatus: "passed" }],
    },
  });
  await client.callTool({ name: "update-status", arguments: { status: "completed" } });

  const git = (args: string[]) => execFileAsync("git", args, { cwd: repo });
  assert.equal((await git(["rev-parse", "--abbrev-ref", "HEAD"])).stdout.trim(), workBranch, "starts on work branch");

  const merge = await client.callTool({ name: "merge-app", arguments: {} });
  assert.notEqual(merge.isError, true);

  // Repo is now on the original branch, with the modernized content (merged).
  assert.equal((await git(["rev-parse", "--abbrev-ref", "HEAD"])).stdout.trim(), originalBranch);
  assert.equal(await readFile(path.join(repo, "app.js"), "utf8"), "// modernized\n");
  // The merge commit exists (--no-ff creates a merge commit even for fast-forward).
  const log = (await git(["log", "--oneline", "-1"])).stdout;
  assert.ok(log.includes("modernize UI5 app"), `merge commit message: ${log.trim()}`);
  // State reflects the merge.
  const state = (await client.callTool({ name: "get-status", arguments: {} })).structuredContent as any;
  assert.equal(state.mergeStatus, "merged");
  assert.ok(state.mergedAt, "mergedAt is set");
  assert.equal(state.status, "completed", "status stays completed, not idle");
});

test("merge-app refuses when gates failed", async (t) => {
  const repo = await mkdtemp(path.join(tmpdir(), "ui5-merge-fail-repo-"));
  const stateDir = await mkdtemp(path.join(tmpdir(), "ui5-merge-fail-state-"));
  const stateFile = path.join(stateDir, "state.json");
  const { originalBranch, workBranch } = await makeRepo(repo);

  const server = createServer({ stateFile });
  const client = new Client({ name: "merge-fail-test", version: "1.0.0" });
  t.after(async () => {
    await client.close();
    await server.close();
    await rm(repo, { recursive: true, force: true });
    await rm(stateDir, { recursive: true, force: true });
  });
  const [ct, st] = InMemoryTransport.createLinkedPair();
  await server.connect(st);
  await client.connect(ct);

  await client.callTool({
    name: "update-status",
    arguments: {
      status: "running", projectPath: repo, originalBranch, workBranch, linterBaseline: 10,
      phases: [{ id: 1, name: "Phase 1", status: "completed", gateStatus: "failed" }],
    },
  });
  await client.callTool({ name: "update-status", arguments: { status: "completed" } });

  const merge = await client.callTool({ name: "merge-app", arguments: {} });
  assert.equal(merge.isError, true);
  // Repo stays on the work branch.
  const git = (args: string[]) => execFileAsync("git", args, { cwd: repo });
  assert.equal((await git(["rev-parse", "--abbrev-ref", "HEAD"])).stdout.trim(), workBranch);
});

test("merge-app refuses when already merged", async (t) => {
  const repo = await mkdtemp(path.join(tmpdir(), "ui5-merge-dup-repo-"));
  const stateDir = await mkdtemp(path.join(tmpdir(), "ui5-merge-dup-state-"));
  const stateFile = path.join(stateDir, "state.json");
  const { originalBranch, workBranch } = await makeRepo(repo);

  const server = createServer({ stateFile });
  const client = new Client({ name: "merge-dup-test", version: "1.0.0" });
  t.after(async () => {
    await client.close();
    await server.close();
    await rm(repo, { recursive: true, force: true });
    await rm(stateDir, { recursive: true, force: true });
  });
  const [ct, st] = InMemoryTransport.createLinkedPair();
  await server.connect(st);
  await client.connect(ct);

  await client.callTool({
    name: "update-status",
    arguments: {
      status: "running", projectPath: repo, originalBranch, workBranch, linterBaseline: 10,
      findingsFixed: 10, findingsRemaining: 0,
      phases: [{ id: 1, name: "Phase 1", status: "completed", gateStatus: "passed" }],
    },
  });
  await client.callTool({ name: "update-status", arguments: { status: "completed" } });

  // First merge succeeds.
  const first = await client.callTool({ name: "merge-app", arguments: {} });
  assert.notEqual(first.isError, true);

  // Second merge is refused.
  const second = await client.callTool({ name: "merge-app", arguments: {} });
  assert.equal(second.isError, true);
});

test("reset-app handles post-merge state", async (t) => {
  const repo = await mkdtemp(path.join(tmpdir(), "ui5-merge-reset-repo-"));
  const stateDir = await mkdtemp(path.join(tmpdir(), "ui5-merge-reset-state-"));
  const stateFile = path.join(stateDir, "state.json");
  const { originalBranch, workBranch } = await makeRepo(repo);

  const server = createServer({ stateFile });
  const client = new Client({ name: "merge-reset-test", version: "1.0.0" });
  t.after(async () => {
    await client.close();
    await server.close();
    await rm(repo, { recursive: true, force: true });
    await rm(stateDir, { recursive: true, force: true });
  });
  const [ct, st] = InMemoryTransport.createLinkedPair();
  await server.connect(st);
  await client.connect(ct);

  await client.callTool({
    name: "update-status",
    arguments: {
      status: "running", projectPath: repo, originalBranch, workBranch, linterBaseline: 10,
      findingsFixed: 10, findingsRemaining: 0,
      phases: [{ id: 1, name: "Phase 1", status: "completed", gateStatus: "passed" }],
    },
  });
  await client.callTool({ name: "update-status", arguments: { status: "completed" } });
  await client.callTool({ name: "merge-app", arguments: {} });

  // After merge, we're on the original branch. Reset should just clear the dashboard.
  const git = (args: string[]) => execFileAsync("git", args, { cwd: repo });
  assert.equal((await git(["rev-parse", "--abbrev-ref", "HEAD"])).stdout.trim(), originalBranch);

  const reset = await client.callTool({ name: "reset-app", arguments: {} });
  assert.notEqual(reset.isError, true);
  const afterClear = (await client.callTool({ name: "get-status", arguments: {} })).structuredContent as Record<string, any>;
  assert.equal(afterClear?.status, "idle");
  // Post-merge clear records a distinct, persistent outcome for the idle screen.
  assert.equal(afterClear?.lastOutcome?.kind, "merged-cleared", "post-merge clear records merged-cleared");
  assert.equal(afterClear?.lastOutcome?.originalBranch, originalBranch);
});

// Reproduce hosts that retain only explicitly declared schema properties.
function declaredProperties(value: unknown, schema: any): any {
  if (schema?.anyOf) {
    const branch = schema.anyOf.find((candidate: any) => candidate.type === (value === null ? "null" : Array.isArray(value) ? "array" : typeof value));
    return declaredProperties(value, branch);
  }
  if (Array.isArray(value)) return value.map(item => declaredProperties(item, schema?.items));
  if (value && typeof value === "object") return Object.fromEntries(
    Object.entries(value).filter(([key]) => key in (schema?.properties ?? {}))
      .map(([key, item]) => [key, declaredProperties(item, schema.properties[key])]),
  );
  return value;
}

test("declared status schemas survive host filtering and two stdio servers with different TMPDIR values share updates", async (t) => {
  const home = await mkdtemp(path.join(tmpdir(), "ui5-shared-state-test-"));
  const clients: Client[] = [];
  t.after(async () => {
    await Promise.all(clients.map(client => client.close()));
    await rm(home, { recursive: true, force: true });
  });
  for (const name of ["app", "plugin"]) {
    const temporary = path.join(home, name);
    await mkdir(temporary);
    const client = new Client({ name: `state-${name}-test`, version: "1.0.0" });
    clients.push(client);
    const env = Object.fromEntries(Object.entries(process.env).filter((entry): entry is [string, string] => entry[1] !== undefined));
    await client.connect(new StdioClientTransport({
      command: process.execPath,
      args: ["--import", "tsx", fileURLToPath(new URL("main.ts", import.meta.url)), "--stdio"],
      env: { ...env, HOME: home, TMPDIR: temporary },
      stderr: "pipe",
    }));
  }
  const [agent, widget] = clients;
  const { tools } = await agent.listTools();
  const update = tools.find(tool => tool.name === "update-status")!;
  const get = tools.find(tool => tool.name === "get-status")!;
  const phase = {
    id: 1, name: "Mechanical Baseline", description: "Autofix", status: "running",
    gateStatus: "idle", gateTestsPassed: null, gateTestsTotal: null,
    gateDurationSeconds: null, gateNote: null, findingsBefore: 8, findingsAfter: null,
    filesChanged: null, commit: null, commitMessage: null, skills: ["modernize-test-starter"], durationSeconds: null,
  };
  const payload = {
    status: "running", currentPhase: 1, currentActivity: "Applying autofix",
    project: "sample-app", projectPath: home, startedAt: "2026-11-02T12:49:29.743Z",
    findingsRemaining: 8, phases: [phase],
  };
  assert.deepEqual(declaredProperties(payload, update.inputSchema), payload);
  await widget.callTool({ name: "open-dashboard", arguments: {} });
  const result = await agent.callTool({ name: "update-status", arguments: declaredProperties(payload, update.inputSchema) });
  const expected = { ...payload, stage: null, activityHistory: [], startedAt: result.structuredContent?.startedAt, phaseStartedAt: result.structuredContent?.phaseStartedAt };
  assert.notEqual(expected.startedAt, payload.startedAt);
  assert.equal(expected.phaseStartedAt, expected.startedAt);
  assert.deepEqual(declaredProperties(result.structuredContent, update.outputSchema), expected);
  const polled = await widget.callTool({ name: "get-status", arguments: {} });
  // get-status augments the response with the server build string (not persisted).
  assert.equal((polled.structuredContent as any)?.serverBuild, "dev");
  assert.deepEqual(declaredProperties(polled.structuredContent, get.outputSchema), { ...expected, serverBuild: "dev" });
  assert.deepEqual(JSON.parse(await readFile(path.join(home, ".ui5-modernization-dashboard", "state.json"), "utf8")), expected);
  const gate = { ...phase, gateStatus: "passed", gateTestsPassed: 12, gateTestsTotal: 12, findingsAfter: 0 };
  await agent.callTool({ name: "update-status", arguments: { phases: [gate], findingsRemaining: 0 } });
  const latest = (await widget.callTool({ name: "get-status", arguments: {} })).structuredContent;
  assert.equal(latest?.status, "running");
  assert.equal(latest?.findingsRemaining, 0);
  assert.deepEqual(latest?.phases, [gate]);
  assert.equal(latest?.startedAt, expected.startedAt);
  assert.equal(latest?.phaseStartedAt, expected.phaseStartedAt);
  const phase2 = await agent.callTool({ name: "update-status", arguments: { currentPhase: 2, phaseStartedAt: "2026-11-02T00:01:00Z" } });
  assert.notEqual(phase2.structuredContent?.phaseStartedAt, "2026-11-02T00:01:00Z");
  assert.equal(phase2.structuredContent?.startedAt, expected.startedAt);
  const completed = await agent.callTool({ name: "update-status", arguments: { status: "completed", completedAt: "2026-11-02T00:02:00Z" } });
  assert.notEqual(completed.structuredContent?.completedAt, "2026-11-02T00:02:00Z");
  await agent.callTool({ name: "reset-status", arguments: {} });
  const restarted = await agent.callTool({ name: "update-status", arguments: payload });
  assert.notEqual(restarted.structuredContent?.startedAt, expected.startedAt);
  assert.equal(restarted.structuredContent?.phaseStartedAt, restarted.structuredContent?.startedAt);
});

// --- Concurrency safety-net (start-time guard, SKILL.md Step 3.5) --------------------
// isStaleRun is the single source of truth for the staleness rule the skill's prose
// encodes. These unit tests pin the threshold and every exemption so the two cannot drift.

test("isStaleRun: only running/paused runs can ever be stale", () => {
  const old = "2000-01-01T00:00:00Z"; // far past STALE_RUN_MS under any real clock
  assert.equal(isStaleRun(null), false);
  assert.equal(isStaleRun({}), false);
  assert.equal(isStaleRun({ status: "idle", startedAt: old }), false);
  assert.equal(isStaleRun({ status: "stopped", startedAt: old }), false);
  assert.equal(isStaleRun({ status: "completed", startedAt: old }), false);
  assert.equal(isStaleRun({ status: "running", startedAt: old }), true);
  assert.equal(isStaleRun({ status: "paused", startedAt: old }), true);
});

test("isStaleRun: age decides against a fixed `now`, both sides of the threshold", () => {
  const now = Date.parse("2026-11-02T12:00:00Z");
  const justStale = new Date(now - STALE_RUN_MS).toISOString();          // exactly at cutoff → stale
  const justFresh = new Date(now - STALE_RUN_MS + 60_000).toISOString(); // 1 min short → not stale
  assert.equal(isStaleRun({ status: "running", startedAt: justStale }, { now }), true);
  assert.equal(isStaleRun({ status: "running", startedAt: justFresh }, { now }), false);
});

test("isStaleRun: alive-evidence and an unparseable startedAt both block staleness", () => {
  const now = Date.parse("2026-11-02T12:00:00Z");
  const old = new Date(now - STALE_RUN_MS - 60_000).toISOString();
  // A probe that proved some server is up pins the run to "ask", never "stale".
  assert.equal(isStaleRun({ status: "running", startedAt: old }, { now, aliveEvidence: true }), false);
  assert.equal(isStaleRun({ status: "running", startedAt: old }, { now }), true);
  // Cannot tell the age → not stale → the caller must ASK rather than auto-overwrite.
  assert.equal(isStaleRun({ status: "running", startedAt: "not-a-date" }, { now }), false);
  assert.equal(isStaleRun({ status: "running" }, { now }), false);
});

// The guard itself lives in SKILL.md (only the skill has AskUserQuestion). What the server
// must guarantee for that guard to be correct: the two decision EFFECTS the skill drives,
// plus the resume exemption the guard relies on. These assert those server behaviours.
test("safety-net effects: Cancel is a true no-op; Overwrite replaces the run; resume never trips the guard", async (t) => {
  const directory = await mkdtemp(path.join(tmpdir(), "ui5-guard-test-"));
  const server = createServer({ stateFile: path.join(directory, "state.json") });
  const client = new Client({ name: "guard-test", version: "1.0.0" });
  t.after(async () => {
    await client.close();
    await server.close();
    await rm(directory, { recursive: true, force: true });
  });
  const [ct, st] = InMemoryTransport.createLinkedPair();
  await server.connect(st);
  await client.connect(ct);
  const get = async () => (await client.callTool({ name: "get-status", arguments: {} })).structuredContent as Record<string, any>;

  // Run A is live for project /tmp/A in session sessA.
  await client.callTool({ name: "update-status", arguments: { status: "running", project: "A", projectPath: "/tmp/A", sessionId: "sessA" } });
  const aStartedAt = (await get()).startedAt;
  assert.ok(aStartedAt, "A has a server-pinned startedAt");

  // CANCEL branch: the skill, on Cancel, calls NEITHER reset-status NOR update-status.
  // Modelling that as "no further calls" must leave A exactly intact.
  assert.equal((await get()).projectPath, "/tmp/A");
  assert.equal((await get()).startedAt, aStartedAt);

  // OVERWRITE branch: the skill runs Step 4 — reset-status, then the first running push
  // for the new project B. State must now reflect B with a fresh startedAt (new run).
  await client.callTool({ name: "reset-status", arguments: {} });
  assert.equal((await get()).status, "idle");
  await client.callTool({ name: "update-status", arguments: { status: "running", project: "B", projectPath: "/tmp/B", sessionId: "sessB" } });
  assert.equal((await get()).projectPath, "/tmp/B");
  assert.notEqual((await get()).startedAt, aStartedAt, "overwrite starts a genuinely new run");

  // RESUME exemption: a paused run of project C, resumed (paused→running) in the SAME
  // session, must preserve startedAt — proving resume is a continuation, not a new run,
  // so Step 3.5 (which only guards NEW runs) is correct to skip it.
  await client.callTool({ name: "reset-status", arguments: {} });
  await client.callTool({ name: "update-status", arguments: { status: "paused", project: "C", projectPath: "/tmp/C", sessionId: "sessC" } });
  const cStartedAt = (await get()).startedAt;
  assert.ok(cStartedAt);
  await client.callTool({ name: "update-status", arguments: { status: "running", sessionId: "sessC" } });
  assert.equal((await get()).status, "running");
  assert.equal((await get()).startedAt, cStartedAt, "resume (paused→running) preserves startedAt");
  assert.equal((await get()).projectPath, "/tmp/C");
});
