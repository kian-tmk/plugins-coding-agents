---
name: modernize-ui5-app
description: |
  End-to-end workflow for modernizing a UI5 application. Use this skill when:
  - User wants to modernize their UI5 app
  - User mentions "UI5 modernization", "modernize UI5 app", "upgrade UI5", "make app modern UI5 compatible"
  - User asks to "fix all linter errors", "run full modernization", "modernize my UI5 project"
  This skill runs the modernization in five phases with a verification gate after each phase. The user picks the verification mode once at the start (full autonomous / half autonomous / manual). The agent applies that mode at every gate without re-asking.
---

# UI5 Modernization Workflow

This skill modernizes a UI5 application in **five phases**, each followed by a **verification gate**. The user picks the gate behavior **once at the start** — full autonomous, half autonomous, or manual — and the orchestrator applies that choice at every phase boundary.

## The five phases

1. **Mechanical baseline** — autofix + test starter restructure. Low-risk, unlocks test runs.
2. **Foundation** — `manifest.json` and `Component.js`. Everything downstream reads the manifest.
3. **Module system & globals** — dependency graph (sap.ui.define arrays, lazy requires, no implicit globals). Cyclic-dep and blind-spot fixes belong here.
4. **Deprecated APIs** — pure name-for-name replacement. Safe after phase 3 stabilizes the graph.
5. **CSP compliance** — last, because it depends on every prior phase being CSP-clean.

A documentation pass writes `MODERNIZATION-REPORT.md` and `MODERNIZATION-ISSUES.md` after phase 5.

## Rule ID to Skill Mapping

| Rule ID | Skill | Phase |
|---------|-------|-------|
| `no-deprecated-theme` | `fix-bootstrap-params` | 4 |
| `no-outdated-manifest-version` | `fix-manifest-json` | 2 |
| `no-legacy-ui5-version-in-manifest` | `fix-manifest-json` | 2 |
| `no-deprecated-library` | `fix-manifest-json` (manifest) or `fix-bootstrap-params` (HTML) | 2 / 4 |
| `no-deprecated-component` | `fix-manifest-json` | 2 |
| `no-removed-manifest-property` | `fix-manifest-json` or `fix-component-async` | 2 |
| `async-component-flags` | `fix-component-async` | 2 |
| `no-globals` | `fix-xml-globals` (ALL XML) or `fix-js-globals` (JS — sap.*/jQuery.*) | 3 |
| `no-ambiguous-event-handler` | `fix-xml-globals` | 3 |
| `no-deprecated-control-renderer-declaration` | `fix-control-renderer` | 4 |
| `ui5-class-declaration` | `fix-control-renderer` | 4 |
| `no-pseudo-modules` | `fix-pseudo-modules` | 3 |
| `no-implicit-globals` | `fix-pseudo-modules` | 3 |
| `unsupported-api-usage` | `fix-partially-deprecated-apis` | 4 |
| `prefer-test-starter` | `modernize-test-starter` | 1 |
| `csp-unsafe-inline-script` | `fix-csp-compliance` | 5 |
| (structural) | `fix-cyclic-deps` | 3 |
| (runtime) | `fix-linter-blind-spots` | 3 |

### Disambiguating `no-deprecated-api`

| File Type | Message Contains | Skill | Phase |
|-----------|------------------|-------|-------|
| `.html` | "bootstrap parameter", "deprecated theme" | `fix-bootstrap-params` | 4 |
| `manifest.json` | "view type", "model type", "resources/js" | `fix-manifest-json` | 2 |
| `.js` | "Lib.init/Library.init" | `fix-library-init` | 4 |
| `.js` | "deprecated renderer", "apiVersion", "IconPool", "rerender" | `fix-control-renderer` | 4 |
| `.js` | "deprecated class/property/interface" | `fix-deprecated-controls` | 4 |
| `.js` | "registerControllerExtensions" or `sap.ui.controller` in manifest `sap.ui.controllerExtensions` | `fix-fiori-elements-extensions` | 4 |
| `.js` | "sap.ui.controller" NOT in manifest extensions | `fix-js-globals` (case 9) | 3 |
| `.js` | "jQuery.sap.declare", "jQuery.sap.require" | `fix-js-globals` (case 10) | 3 |
| `.js` | "getLibraryResourceBundle" | `fix-js-globals` | 3 |
| `.js` | "MessagePage" | `fix-deprecated-controls` | 4 |
| `.js` | "Parameters.get", "loadData", "Mobile.init", "createEntry", "View.create", "Fragment.load", "Router" | `fix-partially-deprecated-apis` | 4 |
| `.xml` | "native HTML", "SVG" | `fix-xml-native-html` | 4 |
| `.xml` | "visibleRowCountMode", row-mode attrs | `fix-table-row-mode` | 4 |
| `.xml` | "MessagePage" | `fix-deprecated-controls` | 4 |
| any | *(no match)* | Log to `MODERNIZATION-ISSUES.md` | — |

## Phase 0: Prerequisites and Mode Selection

### Prerequisite check

```bash
npx @ui5/linter --version || echo "ERROR: @ui5/linter not available"
```

If not installed, tell user to run `npm install --save-dev @ui5/linter` and stop.

### Non-interactive mode

If the prompt contains "Do not ask for confirmation" or similar: skip mode selection, skip gates, skip commits, skip documentation. Execute phases 1–5 sequentially without pausing. (Skipping documentation is intentional here — a non-interactive run has no dashboard to push paths to, and makes no commits. This is the one path where the artifacts are deliberately not written; the early-exit doc pass does not apply.)

### Ask the user once: which verification mode?

**Use the `AskUserQuestion` tool** (never a plain chat message) to present the mode selection. This renders a structured choice the user can navigate with keyboard.

Question: `"Which verification mode would you like to use?"`

Options:
- **Full autonomous** — Tests run automatically, the agent fixes errors itself (max. 3 attempts). Only unfixable errors prompt a question. Can take 2–5 min per phase.
- **Half autonomous** — Tests run automatically, the agent fixes nothing. After each phase: result + wait for "continue".
- **Manual** — No tests, linter check only. After each phase a short summary + wait for "continue". Fastest mode.

Save mode. Do not re-ask between phases.

### Build & test commands

Read `references/build-and-test-commands.md`. Chrome DevTools MCP must be connected (install via `/install-mcps` if needed).

- **`pom.xml` exists** → Maven. Use §1.3 (`mvn clean verify -P execute.qunit ...`) for gates.
- **No `pom.xml`** → npm. Use `package.json` scripts. Fallback: `npx @ui5/linter --details`.

## Dashboard Integration

The UI5 Modernization Dashboard shows live progress. The workflow **detects the host** and offers the matching view — the user is asked only one, host-appropriate question:
- **CLI** (`CLAUDE_CODE_ENTRYPOINT=cli`) → dashboard in the **browser** (`http://localhost:3001`).
- **Claude Code Desktop** (`CLAUDE_CODE_ENTRYPOINT` ≠ `cli`, e.g. `claude-desktop-3p`) → dashboard as a **native inline widget**. **IMPORTANT:** The desktop host renders widgets **only** for MCP servers registered in `claude_desktop_config.json` (app-config servers) — NOT for plugin-loaded servers. The plugin loads the dashboard server so that tools like `update-status` and `get-status` work, but for the widget to render, the server must ALSO be registered in the app config. The `setup-desktop-dashboard` tool handles this registration.

**Both views are fed the same way:** live updates are pushed through the **`update-status` MCP tool** (no HTTP, no port, no curl) — the dashboard server writes the state file inside its own process, reached over the already-open stdio MCP connection. This works identically in CLI and Desktop. The HTTP server on `:3001` is started **only in the CLI case**, and only to *serve the browser page* — not for pushing status. In the Desktop case no server and no port are needed (and the sandbox blocks port binding anyway); the host already loads the dashboard MCP server over stdio. Only the *display* differs (browser tab vs. native widget).

Integration is **optional and non-blocking** — if declined or unavailable the skill continues normally.

### Setup (once, in Phase 0)

After the prerequisite check and **before** asking for the verification mode, follow this **exact sequence** — do not combine steps, do not skip, do not reorder:

#### Detect host (before Step A)

```bash
# cli → browser dashboard; anything else (e.g. claude-desktop-3p) → native desktop widget
if [ "$CLAUDE_CODE_ENTRYPOINT" = "cli" ]; then
  DASHBOARD_HOST="cli"
else
  DASHBOARD_HOST="desktop"
fi
echo "DASHBOARD_HOST: $DASHBOARD_HOST"
```

#### Dashboard question (AskUserQuestion — Step A)

Call `AskUserQuestion` with exactly one question, matching `DASHBOARD_HOST`. Do NOT combine it with the verification mode question or any other question.

**CLI only — name the MCP registration in the question.** On the first run the dashboard's status tools come from an MCP server that is not yet registered, and registering it edits the user's own config — which auto mode treats as a "Self-Modification" soft-block that only the user's own intent can clear. So the CLI question and its **Yes** option must *name that registration*, so that choosing Yes is the user specifically authorizing it (not just "show a dashboard"). Before calling `AskUserQuestion`, also print one plain sentence stating it, e.g.: *"Showing the dashboard the first time registers its helper (the `ui5-modernization-dashboard` MCP server) in your Claude config — choosing Yes authorizes that one-time setup."*

- If `DASHBOARD_HOST=cli` — Question: `"Show the live dashboard in the browser? On first run this registers its helper (the ui5-modernization-dashboard MCP server) in your Claude config."`
  Options: **Yes, register the MCP server and show the dashboard** — one-time `claude mcp add` in user scope, then the browser view (recommended) / **No** — Continue without the dashboard
- If `DASHBOARD_HOST=desktop` — Question: `"Would you like the dashboard shown as a widget here in Desktop with the current progress?"`
  Options: **Yes** — Open the dashboard widget (recommended) / **No** — Continue without the dashboard

→ If **No**: set `DASHBOARD=false`, skip Steps 1–4. Go directly to the verification mode question.

→ If **Yes**: execute Steps 1–4 (server start + open the matching view), then go directly to the verification mode question.

#### Step 0D: Desktop app-config registration (Desktop only — before Steps 1–4)

**This step applies ONLY when `DASHBOARD_HOST=desktop` and the user answered Yes.** Skip it entirely for CLI.

The desktop host renders MCP App widgets **only** for servers registered in `claude_desktop_config.json` — plugin-loaded servers can receive tool calls but their widgets are NOT rendered. Before opening the dashboard widget, you MUST ensure the server is registered in the app config.

**Check** whether the dashboard server is already registered by calling the `setup-desktop-dashboard` tool (server `plugin_ui5-modernization_ui5-modernization-dashboard`) with the appropriate profile. The tool inspects the config and returns one of the statuses below. **Branch strictly on the returned `status` field — never on what you expected or intended to happen.** The ⌘Q / restart / continuation-chat flow belongs to **exactly one** status (`waiting-for-quit`) and to no other.

- `status: "configured"` → the server is **already registered and running** — nothing is set up, no restart happens, no continuation chat is opened. Do **NOT** tell the user to quit Claude with ⌘Q. Do **NOT** announce a restart or a continuation chat. Do **NOT** stop. Simply go straight to Step 4 (`open-dashboard`) and then continue to the verification-mode question. If you catch yourself about to write a ⌘Q / restart message here, you have misread the status — re-read it: `configured` means "carry on in this very session."
- `status: "waiting-for-quit"` → **and only this status** — the registration is prepared but not yet applied. This is the *only* branch where a restart is involved. Tell the user:

  > The dashboard is being set up. Quit Claude completely once with **⌘Q**. Setup will finish and Claude will reopen automatically — with a prepared continuation chat.

  Then **stop**. Do not proceed with the workflow. The launchd helper will register the server, reopen Claude, and open a continuation chat. The workflow resumes from there.

- An error (e.g. "Expected one running Claude Desktop application") → tell the user and fall back to `DASHBOARD=false`. Continue without the dashboard.

**Profile detection:** Use `claude-3p` when the entrypoint contains `3p` (e.g. `claude-desktop-3p`), otherwise use `claude`.

```bash
if [ "$DASHBOARD_HOST" = "desktop" ]; then
  case "$CLAUDE_CODE_ENTRYPOINT" in
    *3p*) DESKTOP_PROFILE="claude-3p" ;;
    *)    DESKTOP_PROFILE="claude" ;;
  esac
fi
```

Call the tool with `profile` set to `$DESKTOP_PROFILE`, and optionally `projectPath` (the current project directory) and `resumeContext` (any already-agreed constraints like the verification mode) so the continuation chat picks up where you left off.

**IMPORTANT — common mistakes to avoid in Step 0D:**
- Do NOT skip this step for Desktop — without app-config registration the widget will not render, even though the tool calls work fine (they go through the plugin server)
- Do NOT manually edit `claude_desktop_config.json` — the `setup-desktop-dashboard` tool handles this safely (backup, atomic write, SHA verification)
- Do NOT proceed with the workflow after `waiting-for-quit` — the user must quit Claude first
- Do NOT send the ⌘Q / restart / continuation-chat message on any status other than `waiting-for-quit`. In particular, after `configured` there is **no** restart and **no** continuation chat — telling the user to quit Claude then is a bug: the user quits, nothing resumes, and the run is orphaned. Read the actual `status` string the tool returned and match the message to it.
- If the tool returns `configured`, you can go straight to Step 4 (reset + open-dashboard) — Steps 1–3 are CLI-only — and continue to the verification-mode question **in this same session**, without any restart

#### Steps 1–4: Start server and open the view

(See below.) Only run these if the user answered **Yes** to Step A. Steps 1–3 are **CLI only** (resolve dir, build, start HTTP server). Desktop skips Steps 1–3 entirely (the server is plugin-loaded + app-config registered via Step 0D) and goes straight to Step 4.

**IMPORTANT — common mistakes to avoid:**
- Do NOT bundle Step A and the verification mode into one `AskUserQuestion` call
- Do NOT start the HTTP server / bind :3001 in the desktop case — it is blocked by the sandbox and not needed; status flows through the `update-status` MCP tool
- Do NOT call `open-dashboard` in the desktop case without first ensuring the server is app-config registered (Step 0D) — the widget will not render otherwise
- Push status via the `update-status` MCP tool in BOTH hosts — never via curl to :3001
- The next question after Step A (and Steps 0D/1–4, if **Yes**) is always the verification mode — not another dashboard question

If the user answered **Yes** to Step A, execute the following steps in order, then proceed to the verification mode question:

#### Step 1: Resolve the dashboard directory

```bash
# Try git root first, then $HOME fallback
DASHBOARD_DIR="$(git rev-parse --show-toplevel 2>/dev/null)/apps/ui5-modernization-dashboard"
if [ ! -f "$DASHBOARD_DIR/main.ts" ]; then
  DASHBOARD_DIR="$HOME/plugins-coding-agents/apps/ui5-modernization-dashboard"
fi
if [ ! -f "$DASHBOARD_DIR/main.ts" ]; then
  echo "⚠ Dashboard directory not found — skipping dashboard."
  DASHBOARD=false
fi
```

#### Step 2: Ensure compiled server exists

```bash
if [ "$DASHBOARD" != "false" ] && [ ! -f "$DASHBOARD_DIR/dist-server/main.js" ]; then
  echo "⏳ Building dashboard..."
  (cd "$DASHBOARD_DIR" && npm run build > "${TMPDIR:-/tmp}/ui5-dashboard-build.log" 2>&1)
  if [ ! -f "$DASHBOARD_DIR/dist-server/main.js" ]; then
    echo "⚠ Dashboard build failed — log: ${TMPDIR:-/tmp}/ui5-dashboard-build.log"
    DASHBOARD=false
  fi
fi
```

#### Step 2b: Ensure the dashboard MCP server is registered — CLI only

**This step applies ONLY when `DASHBOARD_HOST=cli`.** Skip it for Desktop — there the `setup-desktop-dashboard` launchd worker (Step 0D) handles registration, because the agent cannot edit `claude_desktop_config.json` itself.

Status in the CLI is pushed through the **`update-status` MCP tool** on the `ui5-modernization-dashboard` server — exactly as in Desktop (there is no HTTP/curl push). So that MCP server **must** be registered in the CLI, or every `update-status`/`get-status`/`resume-app` call fails and the dashboard never updates. Unlike Desktop (launchd worker) and unlike the HTTP server (Step 3, started per-run), **the agent registers this stdio MCP server itself**, once, with `claude mcp add`.

**This is deliberately NOT done via the plugin `.mcp.json`.** A dashboard entry there would create a duplicate registration (plugin + the user-scope entry) → two server PIDs → silently broken Desktop widget rendering (see the "Why two servers?" note above and ARCHITECTURE.md). The plugin `.mcp.json` registers only `chrome-devtools`.

**The catch — CLI has no hot-reload.** Claude Code reads MCP config only at session startup; there is no in-session reload (`/mcp` only manages already-known servers, `/reload-plugins` only plugin-bundled ones). So a server registered in *this* session is unusable until a *new* session starts. Because the dashboard is wanted from the very first status push, we handle this by **relaunching into a fresh session automatically** (a continuation chat — the same pattern as the dashboard Resume): register, spawn a new terminal that re-runs this skill, and exit the current session. The continuation session starts with the server already connected.

Check for any already-registered `ui5-modernization-*` MCP server first. If one exists, do nothing (idempotent — never add a second entry) and continue the workflow in THIS session. Only when none exists do you register + relaunch.

```bash
if [ "$DASHBOARD" != "false" ] && [ "$DASHBOARD_HOST" = "cli" ]; then
  if claude mcp list 2>/dev/null | grep -qE '^ui5-modernization-'; then
    echo "✅ Dashboard MCP server already registered — continuing in this session."
    DASHBOARD_MCP_JUST_REGISTERED=false
  else
    # Prefer the plugin-delivered, self-contained bundle; fall back to the dev build.
    # (Resolve the same way as Step 1 — CLAUDE_PLUGIN_ROOT is not reliably set here.)
    MCP_SERVER_JS="$DASHBOARD_DIR/dist-server/main.js"
    PLUGIN_SERVER_JS="$(git rev-parse --show-toplevel 2>/dev/null)/plugins/ui5-modernization/dashboard/dist-server/main.js"
    [ -f "$PLUGIN_SERVER_JS" ] && MCP_SERVER_JS="$PLUGIN_SERVER_JS"
    if [ -f "$MCP_SERVER_JS" ]; then
      if claude mcp add ui5-modernization-dashboard -s user -- node "$MCP_SERVER_JS" --stdio; then
        echo "✅ Registered dashboard MCP server — relaunching into a fresh session so it connects."
        DASHBOARD_MCP_JUST_REGISTERED=true
      else
        echo "⚠ Could not register the dashboard MCP server — continuing without the dashboard."
        DASHBOARD=false
        DASHBOARD_MCP_JUST_REGISTERED=false
      fi
    else
      echo "⚠ Dashboard server bundle not found — continuing without the dashboard."
      DASHBOARD=false
      DASHBOARD_MCP_JUST_REGISTERED=false
    fi
  fi
fi
```

**If auto mode blocks the `claude mcp add` (Self-Modification).** Registering the server edits the user's own config, so in auto mode the classifier may deny the `claude mcp add` Bash call with a "Self-Modification" reason — even though the user chose "Yes, register the MCP server" at Step A. This is a *soft* block that the user's own explicit intent clears, so do NOT give up or silently fall back to `DASHBOARD=false`. Instead, escalate in this order and stop at the first that works:

1. **Ask the user, naming the exact action.** Tell them plainly: *"Auto mode blocked me from registering the dashboard's helper. May I register the `ui5-modernization-dashboard` MCP server in your Claude user config (one-time `claude mcp add -s user … --stdio`)? Reply **yes** to let me, or run it yourself."* Then retry the same `claude mcp add` once after they reply yes — the user's naming of the action plus their yes is the explicit consent the classifier needs.
2. **If it is still blocked after their yes, have the user run it themselves** (this bypasses the agent-self-modification check entirely because the user executes it). Give them the exact line to paste, resolving `<path>` to `$MCP_SERVER_JS`:

   ```
   ! claude mcp add ui5-modernization-dashboard -s user -- node <path>/dist-server/main.js --stdio
   ```

   Once it is registered (by either route), set `DASHBOARD_MCP_JUST_REGISTERED=true` and continue to the relaunch below — a registration done any way still needs a fresh session to connect.
3. **Only if the user declines entirely**, set `DASHBOARD=false` and continue the modernization without the dashboard.

Never work around the block by other means (encoding, a different config path, editing the file directly) — that is exactly what the classifier's Auto-Mode-Bypass / Self-Modification rules forbid. The only valid clearance is the user's own consent or the user running the command.

**If `DASHBOARD_MCP_JUST_REGISTERED=true`, relaunch now — do NOT continue the workflow in this session.** The MCP server is not connected here; pushing status would fail. Spawn a continuation chat in a new terminal that re-runs this skill (a fresh session loads the just-registered server), then stop. The continuation prompt must re-invoke the skill AND re-affirm the dashboard answer so the user is not asked again:

```bash
if [ "${DASHBOARD_MCP_JUST_REGISTERED:-false}" = "true" ]; then
  PROJECT_DIR_ABS="$(pwd)"
  CONT_PROMPT="/ui5-modernization:modernize-ui5-app — the dashboard MCP server was just registered in a previous session, so it is now connected. Show the dashboard in the browser (answer Yes to the dashboard question automatically — do not ask again) and continue the normal modernization workflow."
  PROMPT_FILE="${TMPDIR:-/tmp}/ui5-modernization-relaunch-prompt.txt"
  printf '%s' "$CONT_PROMPT" > "$PROMPT_FILE"
  SHELL_CMD="cd '$PROJECT_DIR_ABS' && claude \"\$(cat '$PROMPT_FILE')\""
  # Escape for the AppleScript double-quoted string, then open a new Terminal window.
  ESCAPED=$(printf '%s' "$SHELL_CMD" | sed 's/\\/\\\\/g; s/"/\\"/g')
  osascript -e "tell application \"Terminal\"" -e "activate" -e "do script \"$ESCAPED\"" -e "end tell" \
    && echo "✅ Opened a fresh session with the dashboard connected. You can close this window." \
    || echo "⚠ Could not open a new terminal. Start a new 'claude' session and re-run the skill — the dashboard server is now registered."
fi
```

After spawning the continuation chat, **tell the user a fresh window has opened with the dashboard connected, and stop.** Do not run Steps 3–4 or any `update-status` in this (now superseded) session — they would fail against the unconnected server. If the `osascript` spawn failed (non-macOS, or no Terminal), fall back to telling the user to start a new `claude` session themselves; the server is registered and will connect there.

**IMPORTANT:**
- The relaunch only happens on the FIRST run after a fresh plugin install (when the server was missing). Every later run finds it already registered and proceeds in-session with no relaunch.
- Never register the dashboard server in the plugin `.mcp.json`. Never add a second `ui5-modernization-*` entry.
- Do NOT loop trying to call `update-status` in a session where the server was just registered — it is not connected until the next session.

#### Step 3: Start the HTTP server — CLI only

The HTTP server on :3001 serves the **browser** view and is started **only in the CLI case**. In the desktop case the dashboard MCP server is already loaded by the host (stdio) and binding a port is blocked by the sandbox — so skip the server start entirely; status flows through the `update-status` MCP tool and the widget reads it via `get-status`.

```bash
if [ "$DASHBOARD" != "false" ] && [ "$DASHBOARD_HOST" = "cli" ]; then
  if curl -s http://localhost:3001/api/status > /dev/null 2>&1; then
    echo "✅ Dashboard server already running."
    DASHBOARD=true
  else
    node "$DASHBOARD_DIR/dist-server/main.js" > "${TMPDIR:-/tmp}/ui5-dashboard.log" 2>&1 &
    for i in 1 2 3 4 5; do
      sleep 1
      curl -s http://localhost:3001/api/status > /dev/null 2>&1 && break
    done
    if curl -s http://localhost:3001/api/status > /dev/null 2>&1; then
      DASHBOARD=true
    else
      echo "⚠ Dashboard server could not be started — log: ${TMPDIR:-/tmp}/ui5-dashboard.log"
      DASHBOARD=false
    fi
  fi
fi
```

#### Step 3.5: Concurrency guard — detect an already-active run (both hosts)

**Why.** The dashboard state is a single global file (`~/.ui5-modernization-dashboard/state.json`), one slot for every run. Step 4 below first calls `reset-status` (wiping that slot) and then pushes this run's "started" state. If a run for a **different** project is already live in that slot, doing so **silently overwrites it** — both the browser and the Desktop widget then show only this run, and a later `reset`/`merge` click could hit the wrong project's repo. This guard makes that collision **visible** and lets the user decide, **before** anything is wiped. Run it **after** Step 3, **before** Step 4.

**Read the current slot (read-only, no port needed) by calling the `get-status` MCP tool.** From the result take `status`, `projectPath` (call it `OTHER_PATH`), `startedAt` (`OTHER_START`) and `sessionId` (`OTHER_SESSION`). Let `MY_SESSION = $CLAUDE_CODE_SESSION_ID`.

**Fall straight through to Step 4 (no question) in any of these cases — they are not collisions:**
- `status` is absent, `"idle"`, `"stopped"`, or `"completed"` → no live run in the slot.
- `OTHER_PATH == $PROJECT_PATH` → same project, a normal re-entry.
- `OTHER_SESSION` is set and `OTHER_SESSION == MY_SESSION` → this same run re-pushing, not a second run.

**Otherwise** `status` is `"running"` or `"paused"` for a **different** project — decide live vs. stale and ASK:
- Compute the run's age in minutes from `OTHER_START` (`(now − OTHER_START)/60000`). If `OTHER_START` is missing or unparseable, treat the run as **not** stale (you cannot tell → you must ask).
- Best-effort liveness probe (never blocks, never auto-overwrites): CLI only — `curl -s --max-time 2 http://localhost:3001/api/status` ; a 200 means *some* dashboard server is up (there is ONE shared :3001 server for all windows, so this does **not** prove the specific run's agent is alive). Desktop has no reachable port → liveness is "unknown". A probe success therefore **never** overrides the age cutoff; it only nudges a young run toward "ask".
- Pick the variant (stale cutoff = **90 minutes**, matching `STALE_RUN_MS` in `state-store.ts`):
  - **age ≥ 90 min AND not proven alive → STALE_OVERRIDE** (recommended default: reuse)
  - **proven alive AND age < 90 min → COLLISION_LIVE** (recommended default: cancel)
  - **otherwise → COLLISION_UNKNOWN** (recommended default: cancel)

Call **`AskUserQuestion`** with exactly the matching one (one question; `<N>` = age in minutes; use path basenames for readability):

- **COLLISION_LIVE** — *"A modernization run for a different project (`<OTHER_basename>`) appears ACTIVE — started `<N>` min ago and its dashboard server is responding. Starting a new run here will overwrite its dashboard state and you may lose track of it. What do you want to do?"*
  - **Cancel (recommended)** — "Leave the other run's state intact. I will not start a new run."
  - **Overwrite** — "Discard the other run's dashboard state and start modernizing `<THIS_basename>` now."
- **COLLISION_UNKNOWN** — *"The dashboard shows a run for a different project (`<OTHER_basename>`) started `<N>` min ago. I can't confirm whether it's still running. Starting here will overwrite its dashboard state. Proceed?"*
  - **Cancel (recommended)** — "Don't touch the other run's state; stop here."
  - **Overwrite** — "Overwrite the dashboard state and start modernizing `<THIS_basename>`."
- **STALE_OVERRIDE** — *"The dashboard has a leftover run for `<OTHER_basename>` that started `<N>` min ago and looks abandoned (no sign it's still active). Reuse the dashboard for `<THIS_basename>`?"*
  - **Reuse (recommended)** — "Clear the stale state and start the new run."
  - **Cancel** — "Leave it as-is and stop."

**On Overwrite / Reuse:** fall through to Step 4 unchanged (its `reset-status` + first push do the overwrite).
**On Cancel:** STOP the whole workflow cleanly. Do **not** call `reset-status`, do **not** call `update-status`. Tell the user: *"Left the existing run's dashboard untouched — nothing was changed."* (This is the only safe outcome; the other run keeps its slot.)

#### Step 4: Reset state, push "started", THEN open the matching view

Order matters here — it removes the ~2 s window where the freshly opened dashboard
shows "no modernization running" before the first status arrives. Do these three steps
**in this exact order**:

1. **Reset** the state via the **`reset-status` MCP tool** (works in both hosts — no HTTP/port needed): call `reset-status` on the `ui5-modernization-dashboard` server once, so any previous run is cleared.

2. **Push the "started" state FIRST**, before the view is opened, so the state file already says `stage:"started"` when the browser/widget loads and its very first fetch shows "Modernization started" — no idle flash:

```bash
# Capture this CLI session's id so the dashboard Resume button can reopen THIS chat
# after a pause (claude --resume <id>). Only the id goes into state — never any token.
# Persist it to a file too, so it survives across tool calls (like the branch file).
SESSION_ID="${CLAUDE_CODE_SESSION_ID:-}"
printf '%s\n' "$SESSION_ID" > "${TMPDIR:-/tmp}/ui5-modernization-session.txt"

# Working-tree state at the moment the run starts (still on the original branch,
# before any branch switch), so the dashboard header shows what it inherited.
WT_DIRTY=$(cd "$PROJECT_PATH" && git status --porcelain | wc -l | tr -d ' ')
[ "$WT_DIRTY" = "0" ] && WORKING_TREE="clean" || WORKING_TREE="dirty ($WT_DIRTY files)"

# stage:"started" drives the "Modernization started" screen. No phases yet.
push_status "{\"status\":\"running\",\"stage\":\"started\",\"sessionId\":\"$SESSION_ID\",\"project\":\"$(basename $PROJECT_PATH)\",\"projectPath\":\"$PROJECT_PATH\",\"workingTreeStatus\":\"$WORKING_TREE\",\"startedAt\":\"$(date -u +%Y-%m-%dT%H:%M:%SZ)\"}"
```

Call the `update-status` MCP tool with that payload.

3. **Only now open the view:**

```bash
if [ "$DASHBOARD" = "true" ] && [ "$DASHBOARD_HOST" = "cli" ]; then
  echo "✅ Dashboard started: http://localhost:3001"
  open http://localhost:3001 2>/dev/null || true
elif [ "$DASHBOARD" = "true" ]; then
  echo "✅ Dashboard widget will open in Desktop."
fi
```

**Desktop only (`DASHBOARD_HOST=desktop`):** open the native widget by calling the **`open-dashboard`** tool on the **app-config registered** `ui5-modernization-dashboard` server (NOT the `plugin_ui5-modernization_ui5-modernization-dashboard` server — that is the plugin-loaded instance whose widgets are not rendered by the host). The `open-dashboard` tool carries the `_meta.ui` resource, so the host renders the dashboard panel inline — and because the "started" state was already pushed in step 2, it renders populated. For subsequent status checks, use `get-status` instead — it reads without opening another widget. (The CLI case needs no such call — the browser tab is the view.)

> **Why two servers?** The plugin loads its own instance (`plugin_ui5-modernization_...`) — it handles tool calls but its widgets don't render. Step 0D registers a second instance (`ui5-modernization-dashboard`) in the app config — that one renders widgets. Both share the same state file (`~/.ui5-modernization-dashboard/state.json`), so updates via either server are visible in the widget. Use the app-config server name for `open-dashboard`; use either server for `update-status`/`get-status`.

After the dashboard setup, define the timer helpers used throughout the skill:

```bash
START_TS=$(date +%s)

elapsed_seconds() { echo $(( $(date +%s) - START_TS )); }

push_status() {
  [ "$DASHBOARD" = "true" ] || return 0
  local elapsed=$(elapsed_seconds)
  python3 -c "
import json, sys
d = json.loads(sys.argv[1])
d['elapsedSeconds'] = $elapsed
print(json.dumps(d))
" "$1" 2>/dev/null || printf '%s' "$1"
}
```

**Status is pushed through the `update-status` MCP tool — the SAME mechanism in both hosts (CLI and Desktop). There is no `curl`, no HTTP server, and no port involved in the push.** The `push_status` bash helper only *prepares* the payload (it injects `elapsedSeconds` and echoes the JSON object). To actually send it, you — the agent — call the `update-status` tool of the `ui5-modernization-dashboard` MCP server, passing the prepared JSON object as the tool `arguments`.

So each "push_status" step below is a two-move convention:
1. Run `push_status "{...payload...}"` in bash to get the enriched JSON (it prints the object to stdout).
2. Call the **`update-status` MCP tool** with that object as `arguments`.

In practice you can skip step 1 and call `update-status` directly with the payload when you don't need the `elapsedSeconds` enrichment. The call is fire-and-forget: a failed push must never abort the run, and you must never block waiting on it.

This replaces the old HTTP/curl push: it works in the desktop sandbox (which blocks port binding) because the MCP tool writes the state file inside the dashboard server process itself (reached over the already-open stdio connection), and it works in the CLI identically.

### Call sites

| When | Fields to include |
|---|---|
| Dashboard opened (before linter) | `status:"running"`, `stage:"started"`, `project`, `projectPath`, `startedAt` — the "Modernization started" screen |
| Just before the linter baseline runs | `status:"running"`, `stage:"linting"`, `currentActivity:"Linter analysis running…"` — the "Linter running" screen |
| After linter baseline (Phase 0) | `status:"running"`, `project`, `projectPath`, `ui5Version`, `linterBaseline`, `totalFindings`, `phases` (all pending — use exact schema below), `startedAt` (omit `stage` — the `phases` array now drives the live view) |
| Each phase starts | `currentPhase`, phase N `status:"running"`, `phaseStartedAt`, `currentActivity` |
| Each sub-agent launched | `currentActivity` describing what is being fixed (e.g. `"Fixing manifest.json — no-outdated-manifest-version"`) |
| Each sub-agent returns | `currentActivity` with result summary (e.g. `"manifest.json fixed — 3 findings resolved"`) |
| After autofix / linter re-run | `findingsFixed`, `findingsRemaining`, `overallProgress`, `currentActivity` |
| Each phase ends (after commit) | phase N `status:"completed"`, `findingsAfter`, `filesChanged`, `commit`, `commitMessage`, `durationSeconds`, `findingsFixed`, `findingsRemaining`, `overallProgress` |
| Run complete (after docs commit) | `status:"completed"`, `completedAt`, `overallProgress:100`, `deferredIssues` |
| User stops the run early | Call the **`stop-status`** tool (optional `reason`) — do NOT push `status:"completed"`. Preserves remaining findings, phases and deferred issues on the end screen. |
| Dashboard **Stop button** clicked | The server sets `stopRequested:true` (status stays `running`). You see it in the **return value of your next `update-status`** — then run the Stopping-early procedure below. |
| Dashboard **Pause button** clicked | The server sets `pauseRequested:true` (status stays `running`). You see it in the **return value of your next `update-status`** — then run the **Pausing** procedure below. |
| User asks to reset/undo | Call the **`reset-app`** tool — discards uncommitted changes, switches back to original branch, resets dashboard to idle. Never do manual git checkout/branch -D. |
| Run complete, clean (auto-merge) | Call the **`merge-app`** tool — merges work branch into original via `git merge --no-ff`. Do NOT merge manually. |

**Rule:** push `currentActivity` whenever the agent switches tasks — before launching a sub-agent, after it returns, before running the linter, before committing. Every meaningful action should be visible in the dashboard within seconds.

**Announce long operations BEFORE they run, not after.** Before any step that blocks for more than a second or two — running the linter (`--fix` or `--details`), a verification-gate test run, a sub-agent batch, a `git commit` — push a status that says it is *starting* (e.g. "Running linter…", "Committing Phase 2…"). Reporting only *after* the step finishes leaves the dashboard looking frozen for the whole duration — the exact gap users notice. A push is fire-and-forget and cheap; err on the side of one too many rather than a silent window.

#### Richer activity events (`activityEvent`) — give the dashboard what you'd say in chat

The dashboard has a structured activity view (a "now" line with bullet points) plus a full
history popup. To feed it, push an **`activityEvent`** instead of just overwriting the bare
`currentActivity` string. Shape: `{"activityEvent": {"text": "<one present-tense sentence>", "detail": ["…", "…"]}}`.

- The **server** does the rest from that one small push: it sets `currentActivity` to `text`
  (so the plain line still works) **and** appends a timestamped entry to the history. Keep the
  push tiny — one sentence plus a few bullets. **Never** push `activityHistory` yourself; it is
  server-managed and a value you send is ignored.
- Use `detail[]` for exactly the things you'd narrate in chat — above all the **sub-agents you
  are launching and their tasks**, or the files/fixes you are about to touch. Prefer a heading +
  bullets over a comma-separated file litany crammed into one line.
- It composes with a normal status push: a big phase push (with `phases`, `currentPhase`, …) may
  also carry `activityEvent` in the same call — the server handles both in one write.

Examples:

```bash
# Before a parallel fix batch — list the sub-agents and what each one fixes:
push_status "{\"status\":\"running\",\"currentPhase\":3,\"activityEvent\":{\"text\":\"Launching 3 fix sub-agents in parallel\",\"detail\":[\"fix-js-globals — sap.* globals\",\"fix-xml-globals — XML views\",\"fix-pseudo-modules — enum/DataType imports\"]},\"phases\":\$PHASES_JSON}"

# After the batch returns — summarize results:
push_status "{\"status\":\"running\",\"currentPhase\":3,\"activityEvent\":{\"text\":\"Parallel batch complete — 9 findings resolved\",\"detail\":[\"js-globals: 4\",\"xml-globals: 3\",\"pseudo-modules: 2\"]},\"phases\":\$PHASES_JSON}"

# Before a commit:
push_status "{\"status\":\"running\",\"currentPhase\":2,\"activityEvent\":{\"text\":\"Committing Phase 2 (Foundation)\",\"detail\":[\"manifest.json\",\"Component.js\"]},\"phases\":\$PHASES_JSON}"
```

Fall back to a plain `currentActivity` string only for trivial one-liners with no detail. For
anything the user would want to follow — sub-agent fan-out, multi-file steps, batch results —
use `activityEvent` with bullets.

### Checking for a stop or pause request (dashboard Stop / Pause buttons)

The dashboard has a **Stop button** and a **Pause button** in the header. Clicking either does
**not** interrupt the run by itself — the agent (you) can't be interrupted mid-task from outside.
Instead the button sets a flag in the dashboard state and leaves `status:"running"`:
- **Stop** → `stopRequested:true` → run the **Stopping early** procedure (definitive end).
- **Pause** → `pauseRequested:true` → run the **Pausing** procedure (resumable hold).

You learn about **both** flags the same way: **every `update-status` call returns the merged
state** as its result. After each push, check the returned object for `stopRequested === true`
(or `status === "stopped"`) **and** `pauseRequested === true` (or `status === "paused"`). If
either is set, the user clicked that button — run the matching procedure **at the next
checkpoint**. Treat the two flags as co-equal: a pause is just as binding as a stop, only
resumable. If both are somehow set, stop wins.

**The moment you SEE a set flag, the matching procedure's first step is to acknowledge it**
(`actionAck`) so the dashboard can tell the user their click was received — see step 1 of
Stopping early / Pausing below. Then proceed to the rest of the procedure at the next checkpoint.

- **Checkpoints** are the points where you already call `push_status`: phase start, after a
  sub-agent batch returns, before a commit, before a gate. At those points the tree is
  consistent (no half-applied edits), so it is safe to interrupt there. Do not abandon work in
  the middle of a single file edit — finish the current atomic step, then stop/pause.
- **Check BOTH flags at every checkpoint — especially at each phase boundary before starting the
  next phase.** This boundary is where a pause most easily slips through: if you finish a phase
  and start the next one without re-checking, a `pauseRequested` that arrived mid-phase stays up
  and the next phase runs anyway (the bug this guards against). Before pushing the next phase's
  `currentPhase`/`status:"running"`, inspect the **return value of your last push** (or a fresh
  `get-status`): if `pauseRequested`/`stopRequested` is set, do NOT start the next phase — run the
  Pausing / Stopping-early procedure instead.
- This check is essentially free and only matters when a dashboard is attached. In
  **non-interactive mode** or when `DASHBOARD=false` there are no buttons, so neither flag ever
  appears — the check simply never fires.

#### The blocking problem — long steps must poll, not block

A foreground sub-agent (`modernize-test-starter`, a verification-gate test run) **blocks you
completely** while it runs: you make no tool calls, so you cannot see `stopRequested` /
`pauseRequested` until it returns — which can be minutes. An external Stop/Pause click **cannot**
interrupt a blocked turn (there is no supported IPC for that). So for the **long-running steps**
below, run the **stoppable wait** pattern so a Stop **or Pause** click is honored within ~1-3s:

1. **Delegate the whole step to a background sub-agent — then actually wait.** Launch the
   `modernize-test-starter` / test-gate work as a **background** Agent task and capture its id.
   **Do NOT also do that step's work yourself in the foreground.** If you start the background
   task and then keep reading/writing/committing the same files yourself, there is no idle
   window to interrupt and the click is useless — exactly the bug this pattern prevents.
   Hand the step off completely; your only job now is to watch for completion or an interrupt.

2. **Arm a `Monitor` on both interrupt flags before you wait.** The dashboard state lives at
   `~/.ui5-modernization-dashboard/state.json`. Start a `Monitor` that emits a line the moment
   **either** flag flips, e.g.:

   ```bash
   until grep -qE '"(stop|pause)Requested"[[:space:]]*:[[:space:]]*true' ~/.ui5-modernization-dashboard/state.json 2>/dev/null; do sleep 1; done; echo INTERRUPT_REQUESTED
   ```

   This wakes you within ~1s of the click without busy-looping. You are also woken when the
   background task finishes (the harness notifies you). So you resume on **either** event:
   - **Background task finished first** → cancel the Monitor (`TaskStop` its id), push the
     "returned" status, continue the workflow normally.
   - **Monitor fired `INTERRUPT_REQUESTED` first** → read the state once to see which flag is set
     (`grep -E '"(stop|pause)Requested"' ~/.ui5-modernization-dashboard/state.json`), then act
     now: `TaskStop` the background sub-agent and run the matching procedure —
     `stopRequested` → **Stopping early**; `pauseRequested` → **Pausing**. Do not wait for the
     task to end on its own.

3. If you cannot use `Monitor`, fall back to an explicit poll loop: repeatedly call
   **`get-status`** (read-only, ~2s apart) and check **both** `stopRequested` and `pauseRequested`,
   re-issuing the check after each wait — a **single** `get-status` right after launch is NOT
   enough (that was the original bug). Never push `update-status` on every tick; only when
   something changes.

This pattern is **required** for the long blockers explicitly marked below (Phase 1 test
starter; every verification gate) and nowhere else. The short parallel fix batches (Phases 3/4)
return quickly, so the plain between-batches checkpoint check (both flags) is enough there — leave
them foreground. When `DASHBOARD=false` / non-interactive, skip the Monitor and just run the step.

### Abbreviated documentation pass (early exit)

A reusable sub-procedure. Run it **before** finalizing any *definitive* early exit (the stop
procedure below, and the context-low case) so `MODERNIZATION-REPORT.md` and
`MODERNIZATION-ISSUES.md` are never lost. It writes both artifacts at the **reached partial
state**, commits only those two files, and returns the paths — it does **not** push a status
itself (the caller does that). It is fire-and-forget: a failed write or commit must never block
the finalization.

**Derive the numbers from `$PHASES_JSON`, never from `$FIXED_TOTAL`/`$DEFERRED_JSON`** — those two
are only constructed at normal completion and are **not set** at an early exit. `$PHASES_JSON` is
always current and is the source of truth; `$BASELINE_COUNT` and the linter files
(`${TMPDIR:-/tmp}/ui5-linter-baseline.txt`, `ui5-linter-post-autofix.txt`) are the other inputs.

```bash
# Derive resolved/remaining and a per-phase stats breakdown from the reliable $PHASES_JSON.
# Phases not yet 'completed' are emitted as "not run" so the table is honest about the partial state.
DOC_STATS=$(echo "$PHASES_JSON" | BASELINE_COUNT="$BASELINE_COUNT" python3 -c "
import json, sys, os
phases = json.load(sys.stdin)
baseline = int(os.environ.get('BASELINE_COUNT') or 0)
last_after = None
rows = []
for p in phases:
    if p.get('id') == 6:  # documentation phase has no findings row
        continue
    if p.get('status') == 'completed' and p.get('findingsAfter') is not None:
        last_after = p['findingsAfter']
        rows.append(f\"| After Phase {p['id']} ({p.get('name','')}) | n/a | n/a | {p['findingsAfter']} |\")
    else:
        rows.append(f\"| After Phase {p['id']} ({p.get('name','')}) | — | — | not run |\")
resolved = (baseline - last_after) if last_after is not None else 0
remaining = last_after if last_after is not None else baseline
pct = round(resolved * 100 / baseline) if baseline else 0
print(json.dumps({'resolved': resolved, 'remaining': remaining, 'pct': pct, 'rows': rows}))
")
```

Then, using the templates in `references/documentation-templates.md`:
- **MODERNIZATION-REPORT.md** — fill the statistics table (columns `Phase | Errors | Warnings |
  Total`) with a `Baseline | n/a | n/a | $BASELINE_COUNT` row followed by the `rows` from
  `$DOC_STATS`. `$PHASES_JSON` only carries a single `findingsAfter` total per phase, not an
  error/warning split, so put the total in the Total column and `n/a` in Errors/Warnings for
  completed phases, `not run` for phases that never ran — do **not** invent an error/warning
  breakdown. Fill the Improvement section from `resolved`/`remaining`/`pct`, and in **Next Steps**
  state plainly that the run was ended early, which phase was the last completed, and that the
  remaining phases were not run.
- **MODERNIZATION-ISSUES.md** — from whatever has already been accumulated in that file during the
  run plus the deferred findings you know about; if none, write the template with
  `Total unfixable issues: 0`.

**Record what the run actually did, not just the counts.** A reader of a partial report needs to
know *what work happened* before the stop — which skills ran, which files changed, what each
sub-agent accomplished — not only "21 findings resolved". That narrative already exists in the
dashboard's `activityHistory` (each entry has a `text` and a `detail[]` list). Read it from the
state file and turn it into a **Work performed** section in the report:

```bash
# The activityHistory is the running log of what each phase/sub-agent did (text + detail bullets).
DOC_WORKLOG=$(python3 -c "
import json
try:
    s = json.load(open('$HOME/.ui5-modernization-dashboard/state.json'))
except Exception:
    s = {}
ah = s.get('activityHistory') or []
lines = []
for e in reversed(ah):  # activityHistory is newest-first; print oldest-first for a timeline
    lines.append(f\"- {e.get('text','')}\")
    for d in (e.get('detail') or []):
        lines.append(f\"  - {d}\")
print('\n'.join(lines))
")
```

Add a `## Work performed` section to the report (before Next Steps) containing `$DOC_WORKLOG` — a
chronological list of what each phase and sub-agent did. If `$DOC_WORKLOG` is empty (no history
pushed), fall back to a one-line summary derived from `$PHASES_JSON` (which phases reached
`completed` and their commit messages) rather than omitting the section.

Commit only the two doc files (never `git add -A` — uncommitted phase edits must stay untouched):

```bash
git add MODERNIZATION-REPORT.md MODERNIZATION-ISSUES.md \
  && git commit -m "docs: add partial modernization report (early exit)" || true
```

The paths to hand back to the caller are `$PROJECT_PATH/MODERNIZATION-REPORT.md` and
`$PROJECT_PATH/MODERNIZATION-ISSUES.md`.

**Stopping early (user asks to stop/abort mid-run, OR `stopRequested:true` seen):** This is a
specific, mandatory procedure — do NOT just end your turn, and do NOT call `reset-status` (that
wipes the dashboard to idle and loses the stop context). Do exactly this, in order:

1. **Acknowledge the request immediately** so the dashboard can tell the user their click landed
   (it only knows the button was pressed, not that you read it). Fire-and-forget, do not block.
   Push the ack together with an `activityEvent` so the stop is also recorded in Current Activity
   and the history (this survives even if the short ack→stopped window is missed by a poll):
   ```bash
   push_status "{\"actionAck\":\"stop\",\"activityEvent\":{\"text\":\"Finalizing the run at your request\",\"detail\":[\"Wrapping up the current step\",\"Writing the report and issues files next\"]}}"
   ```
2. **Stop all running sub-agents / background work immediately** with **`TaskStop`** (pass each
   running sub-agent's id/name). Do not wait for them to finish and do not launch new ones. This
   is the "stop at the next possible moment" the user expects — in flight work is cut, not left
   running in the background.
3. Do **not** commit the current phase if you are mid-step — partial edits stay uncommitted on
   the `workBranch`, which is fine: the user's original branch is the backup and the dashboard
   reset handles cleanup.
4. **Run the Abbreviated documentation pass (early exit)** from above — a stop is *definitive*, so
   the report and issues files must be written now or they are lost. This writes and commits the
   two doc files (only those two) on the `workBranch`, before the stop is finalized.
5. **Push the doc paths so the stopped screen can link them.** The `stop-status` tool carries only
   `reason`/`note`, so push the paths via `update-status` *first*:
   ```bash
   push_status "{\"reportPath\":\"$PROJECT_PATH/MODERNIZATION-REPORT.md\",\"issuesPath\":\"$PROJECT_PATH/MODERNIZATION-ISSUES.md\"}"
   ```
6. Call the **`stop-status`** MCP tool with:
   - `reason`: a short label shown in the subtitle (e.g. `"Stopped by user"`).
   - `note`: 1–3 sentences of plain prose describing the state at stop time — which phase was active, whether changes were committed or are still uncommitted on the work branch, and what phases were not started. This text is shown verbatim below the phase summary in the dashboard. Example: `"The run was stopped during Phase 1 (Mechanical Baseline). The autofix resolved 12 findings but the phase had not yet committed — the changes are on the work branch as uncommitted edits. Phases 2–6 were not started."`
   This sets `status:"stopped"` while preserving remaining findings, completed phases and deferred issues, so the dashboard shows the "Modernization Stopped" end screen with that data — and the reset button (because `originalBranch`/`workBranch` are already in the state).
7. Tell the user the run is stopped, which branch the work is on (`workBranch`), and that they can reset to `originalBranch` from the dashboard or by asking you.

Never push `status:"completed"` or `status:"idle"` for a user stop. It is fire-and-forget like the other pushes.

**Pausing (user asks to pause, OR `pauseRequested:true` seen in an `update-status` return):** A pause is a *resumable* hold — unlike a stop, the run is meant to continue later from exactly here. **A pause writes no documentation** — it would only be overwritten when the resumed run reaches the real Phase 6, and a paused run is not a finished one. If the user actually wants to end the run (not continue it), use the **Stopping early** procedure instead — that one writes the report and issues files. Do this, in order:

1. **Acknowledge the request immediately** so the dashboard can tell the user their click landed. Fire-and-forget, do not block. Push the ack together with an `activityEvent` so the pause is also recorded in Current Activity and the history: `push_status "{\"actionAck\":\"pause\",\"activityEvent\":{\"text\":\"Pausing at your request\",\"detail\":[\"Wrapping up the current step so the run can resume cleanly\"]}}"`.
2. **Reach a safe checkpoint first.** Same checkpoints as a stop (phase start, after a sub-agent batch returns, before a commit, before a gate) — the tree must be consistent (no half-applied edits). If a long step is in flight, finish the current atomic step or `TaskStop` the background sub-agent at the checkpoint; do not abandon a half-written file.
3. **Push `sessionId` so the dashboard can reopen this exact chat.** Call `update-status` with `{"sessionId":"<value of $CLAUDE_CODE_SESSION_ID>"}` (also in `${TMPDIR:-/tmp}/ui5-modernization-session.txt` from Step 4). The dashboard Resume button runs `claude --resume <sessionId>` against it.
4. **Call the `pause-status` MCP tool.** This sets `status:"paused"` and clears `pauseRequested`. All progress (phases, findings, branch) is preserved.
5. **Tell the user the run is paused and how to resume, then end the session.** Say: *"Paused at <phase/step>. Click **Resume** on the dashboard to continue this same run — it will reopen this chat in a terminal."* Then **exit the Claude Code process** (end the session, not just the turn). Exiting matters: the dashboard's Resume uses `claude --resume <sessionId>`, which re-attaches to this one transcript only if the original process has exited — a still-running process would make `--resume` fork a *copy* instead. (If the user is in a context where they prefer to keep typing, they can simply continue in the chat instead of exiting; but for the one-click dashboard Resume to work cleanly, exit here.)

**Resuming (dashboard Resume button, via `claude --resume`):** When you are started by a resume, you are continuing a paused run — do NOT start fresh and do NOT re-run preflight. In particular, **skip Step 3.5 (the concurrency guard): a resume is the same run continuing, not a new run, so it must never prompt about "an active run for another project".** First actions, in order:

1. **Re-read the state:** read `~/.ui5-modernization-dashboard/state.json` for `currentPhase`, `phases`, `originalBranch`, `workBranch`, `sessionId`, `verificationMode`, and read `${TMPDIR:-/tmp}/ui5-modernization-branches.txt` and `ui5-modernization-session.txt` to restore `ORIGINAL_BRANCH`/`WORK_BRANCH`/`SESSION_ID` and re-define the `push_status`/timer helpers (Step 4). Confirm the repo is on `workBranch`.
2. **Clear the paused state:** push `status:"running"` via `update-status`, together with an `activityEvent` so the resume is recorded in Current Activity and the history: `push_status "{\"status\":\"running\",\"activityEvent\":{\"text\":\"Continuing the modernization\",\"detail\":[\"Resumed from the paused checkpoint\"]}}"`. The server recognizes the `paused → running` transition and preserves `startedAt` and all progress (it is not treated as a new run).
3. **Continue the workflow from `currentPhase`** using the recorded `verificationMode` — do **not** re-ask the mode question.
4. **Permission stalls:** because a resumed run inherits the project's permission settings, it may hit a prompt the dashboard can't show. If you are about to do work that could prompt, push `{"resumeNeedsAttention":true}` first (the dashboard shows a "needs your attention" hint), and push `{"resumeNeedsAttention":null}` once real work is visibly moving again.

**Resetting (user asks to undo/reset the modernization):** Call the **`reset-app`** MCP tool (on the `ui5-modernization-dashboard` server). It reads `originalBranch`, `workBranch` and `projectPath` from the stored state, discards all uncommitted changes on the work branch (`git checkout . && git clean -fd`), switches back to `originalBranch`, and resets the dashboard to idle. Pass `{"removeWorkBranch": true}` to also delete the work branch. **Do NOT implement the reset manually** (no manual `git checkout main`, no manual `git branch -D`) — always use the tool, it handles edge cases and cleanup correctly.

**Critical — phase object must be fully updated on completion:** When a phase ends, the `phases` array must contain the updated phase object with all fields filled in (`status:"completed"`, `findingsAfter`, `filesChanged`, `commit`, `commitMessage`, `durationSeconds`). A push that only updates top-level fields like `findingsFixed` without updating the phase object will show `0 commits` and stale stats in the dashboard. Use python3 to mutate the phase in `$PHASES_JSON` before every phase-completion push (see Phase 1 example).

## Operating Principles

1. **Fix every error that has a mapped skill.** Volume is not a reason to defer.
2. **Phases are mandatory in order.** Phase 3 catches runtime patterns invisible to the linter — a zero-error report does NOT mean phase 3 is complete.
3. **Never auto-modernize sync→async when return type changes.** `sap.ui.xmlfragment()`, `sap.ui.component()`, `sap.ui.view()`, `sap.ui.controller()` (instantiation) → document in `MODERNIZATION-ISSUES.md`.
4. **`MODERNIZATION-ISSUES.md` is a last resort.** Valid: no skill exists, or a skill genuinely failed. Invalid: "~N remaining errors for rule X" while a skill exists.

## Git Commit Strategy

The run works on a dedicated `ui5-modernization-*` branch (created in Step 1.0); the user's original branch stays untouched and serves as the backup. On a clean run (all gates passed, no deferred issues), the agent auto-merges via the `merge-app` tool; otherwise the user merges from the dashboard or manually. To abort, the dashboard reset switches back to the original branch. One commit per phase, five total (plus documentation). Stage only files modified in that phase — never `git add -A`.

**Never stage:** `headless-chrome.json`, `pom.xml` (dev profile patch), `.gitignore` (local test infra).

| # | After Phase | Message |
|---|---|---|
| 1 | 1 | `chore: apply UI5 linter autofix and modernize test starter` |
| 2 | 2 | `fix: modernize manifest.json and Component.js` |
| 3 | 3 | `fix: modernize module system (globals, pseudo-modules, cycles, blind spots)` |
| 4 | 4 | `fix: replace deprecated UI5 APIs` |
| 5 | 5 | `fix: enforce CSP compliance` |
| 6 | Docs | `docs: add modernization report and issues` |

Skip commit if phase makes no changes.

## Phase 1: Mechanical Baseline

### Step 1.0: Create the modernization branch

Before any changes, move onto a dedicated branch so the user's original branch stays untouched. This is the backup: a reset is just a switch back, never a destructive `git reset`. Capture both branch names for the dashboard.

```bash
if git -C "$PROJECT_PATH" rev-parse --is-inside-work-tree >/dev/null 2>&1; then
  ORIGINAL_BRANCH=$(git -C "$PROJECT_PATH" rev-parse --abbrev-ref HEAD)
  WORK_BRANCH="ui5-modernization-$(date +%Y%m%d-%H%M%S)"
  git -C "$PROJECT_PATH" checkout -b "$WORK_BRANCH"
else
  ORIGINAL_BRANCH=""
  WORK_BRANCH=""
fi
# Persist the branch names so later steps (and the stop/reset flow) can read them
# even though each bash call is a fresh shell — $ORIGINAL_BRANCH does NOT survive
# between tool calls, so a file is the only reliable carrier.
printf '%s\n%s\n' "$ORIGINAL_BRANCH" "$WORK_BRANCH" > "${TMPDIR:-/tmp}/ui5-modernization-branches.txt"
cat "${TMPDIR:-/tmp}/ui5-modernization-branches.txt"
```

Not a git repo (or `$PROJECT_PATH` unknown) → leave both empty; the dashboard reset then declines cleanly instead of touching git. Any uncommitted changes travel onto the new branch with the checkout — that is fine. All phase commits below land on `$WORK_BRANCH`.

**Carry these two values forward.** `originalBranch` and `workBranch` MUST be present in the first `update-status` call (next step) and are what lets the dashboard show the reset button. Because bash variables do not survive between tool calls, read them back from the file above (line 1 = originalBranch, line 2 = workBranch) whenever you build a status payload directly. Omitting them silently disables reset.

### Step 1.1: Initial Analysis

**Before running the linter**, push the **"Linter running"** state so the dashboard shows the linter screen while the (potentially slow) baseline analysis runs — the baseline push below only arrives *after* the linter finishes:

```bash
push_status "{\"status\":\"running\",\"stage\":\"linting\",\"currentActivity\":\"Linter analysis running…\"}"
```

Call `update-status` with that payload, then run the linter:

```bash
npx @ui5/linter --details 2>&1 | tee "${TMPDIR:-/tmp}/ui5-linter-baseline.txt"
grep -c " error \| warning " "${TMPDIR:-/tmp}/ui5-linter-baseline.txt" || echo "0"
```

Parse: total errors/warnings, grouped by rule ID and file. Store for final comparison.

**Immediately after the linter finishes**, push the **"analyzed"** stage so the dashboard shows "Linter analysis completed — connecting…" while you build the phases array. Without this the screen sits on the "Linter running" message (or briefly looks idle) for the ~1-2s it takes to assemble `$PHASES_JSON` and send the next push:

```bash
push_status "{\"status\":\"running\",\"stage\":\"analyzed\",\"currentActivity\":\"Linter analysis completed — connecting dashboard…\"}"
```

Call `update-status` with that payload, then push the initial dashboard state after parsing the baseline. This push carries the `phases` array, which moves the dashboard from the early screens to the live phase view. Read the two branch names back from the file written in Step 1.0 (they are not in this shell's variables yet):

```bash
ORIGINAL_BRANCH=$(sed -n '1p' "${TMPDIR:-/tmp}/ui5-modernization-branches.txt" 2>/dev/null)
WORK_BRANCH=$(sed -n '2p' "${TMPDIR:-/tmp}/ui5-modernization-branches.txt" 2>/dev/null)
push_status "{\"status\":\"running\",\"project\":\"$(basename $PROJECT_PATH)\",\"projectPath\":\"$PROJECT_PATH\",\"ui5Version\":\"$UI5_VERSION\",\"verificationMode\":\"$VERIFICATION_MODE\",\"originalBranch\":\"$ORIGINAL_BRANCH\",\"workBranch\":\"$WORK_BRANCH\",\"linterBaseline\":$BASELINE_COUNT,\"totalFindings\":$BASELINE_COUNT,\"findingsFixed\":0,\"findingsRemaining\":$BASELINE_COUNT,\"currentPhase\":0,\"overallProgress\":0,\"startedAt\":\"$(date -u +%Y-%m-%dT%H:%M:%SZ)\",\"phases\":$PHASES_JSON}"
```

Where `$PHASES_JSON` is the phases array with all phases set to `"status":"pending"`, built from the linter output.

**Required phase object schema** — use these exact field names (the dashboard will break on `"phase"`/`"title"`):

```json
[
  {"id":1,"name":"Mechanical Baseline","description":"Autofix + test starter modernization","status":"pending","gateStatus":"idle","skills":["modernize-test-starter"],"findingsBefore":null,"findingsAfter":null,"filesChanged":null,"commit":null,"commitMessage":null,"durationSeconds":null,"gateDurationSeconds":null,"gateTestsPassed":null,"gateTestsTotal":null,"gateNote":null},
  {"id":2,"name":"Foundation","description":"manifest.json + Component.js","status":"pending","gateStatus":"idle","skills":["fix-manifest-json","fix-component-async"],"findingsBefore":null,"findingsAfter":null,"filesChanged":null,"commit":null,"commitMessage":null,"durationSeconds":null,"gateDurationSeconds":null,"gateTestsPassed":null,"gateTestsTotal":null,"gateNote":null},
  {"id":3,"name":"Module System & Globals","description":"JS globals, pseudo-modules, cycles, blind spots","status":"pending","gateStatus":"idle","skills":["fix-js-globals","fix-xml-globals","fix-pseudo-modules","fix-cyclic-deps","fix-linter-blind-spots"],"findingsBefore":null,"findingsAfter":null,"filesChanged":null,"commit":null,"commitMessage":null,"durationSeconds":null,"gateDurationSeconds":null,"gateTestsPassed":null,"gateTestsTotal":null,"gateNote":null},
  {"id":4,"name":"Deprecated APIs","description":"Replace deprecated APIs and themes","status":"pending","gateStatus":"idle","skills":["fix-bootstrap-params","fix-library-init","fix-control-renderer","fix-deprecated-controls","fix-partially-deprecated-apis","fix-table-row-mode","fix-xml-native-html","fix-fiori-elements-extensions"],"findingsBefore":null,"findingsAfter":null,"filesChanged":null,"commit":null,"commitMessage":null,"durationSeconds":null,"gateDurationSeconds":null,"gateTestsPassed":null,"gateTestsTotal":null,"gateNote":null},
  {"id":5,"name":"CSP Compliance","description":"Externalize inline scripts","status":"pending","gateStatus":"idle","skills":["fix-csp-compliance"],"findingsBefore":null,"findingsAfter":null,"filesChanged":null,"commit":null,"commitMessage":null,"durationSeconds":null,"gateDurationSeconds":null,"gateTestsPassed":null,"gateTestsTotal":null,"gateNote":null},
  {"id":6,"name":"Documentation","description":"Write modernization report and issues file","status":"pending","gateStatus":"idle","skills":[],"findingsBefore":null,"findingsAfter":null,"filesChanged":null,"commit":null,"commitMessage":null,"durationSeconds":null,"gateDurationSeconds":null,"gateTestsPassed":null,"gateTestsTotal":null,"gateNote":null}
]
```

When updating a phase (start/end), carry all fields forward — only change `status`, and fill in `findingsBefore`/`findingsAfter`/`filesChanged`/`commit`/`commitMessage`/`durationSeconds` as they become known. Gate fields (`gateStatus`/`gateDurationSeconds`/`gateTestsPassed`/`gateTestsTotal`/`gateNote`) are filled by the Verification Gate step.

### Step 1.2: Apply Autofix

Push phase start before applying autofix:

```bash
PHASE_1_STARTED_AT=$(date -u +%Y-%m-%dT%H:%M:%SZ)
PHASES_JSON=$(echo "$PHASES_JSON" | python3 -c "
import json, sys
phases = json.load(sys.stdin)
for p in phases:
    if p['id'] == 1:
        p['status'] = 'running'
        p['findingsBefore'] = $BASELINE_COUNT
print(json.dumps(phases))
")
push_status "{\"status\":\"running\",\"currentPhase\":1,\"currentActivity\":\"Phase 1: Mechanical Baseline\",\"phaseStartedAt\":\"$PHASE_1_STARTED_AT\",\"phases\":$PHASES_JSON}"
```

**Announce the autofix + linter run before it starts** (it can take a few seconds — don't leave the dashboard silent):

```bash
push_status "{\"status\":\"running\",\"currentPhase\":1,\"activityEvent\":{\"text\":\"Running UI5 linter autofix\",\"detail\":[\"npx @ui5/linter --fix\",\"re-running linter to count remaining findings\"]},\"phases\":$PHASES_JSON}"
```

```bash
npx @ui5/linter --fix
npx @ui5/linter --details 2>&1 | tee "${TMPDIR:-/tmp}/ui5-linter-post-autofix.txt"
```

Parse the post-autofix count and push it to the dashboard immediately:

```bash
POST_AUTOFIX_COUNT=$(grep -c " error \| warning " "${TMPDIR:-/tmp}/ui5-linter-post-autofix.txt" || echo "0")
FIXED_AUTOFIX=$((BASELINE_COUNT - POST_AUTOFIX_COUNT))
push_status "{\"status\":\"running\",\"currentPhase\":1,\"currentActivity\":\"Autofix complete — ${FIXED_AUTOFIX} findings resolved\",\"findingsFixed\":$FIXED_AUTOFIX,\"findingsRemaining\":$POST_AUTOFIX_COUNT,\"overallProgress\":$(( FIXED_AUTOFIX * 100 / BASELINE_COUNT )),\"phases\":$PHASES_JSON}"
```

### Step 1.3: Test Starter modernization

Push before launching:
```bash
push_status "{\"status\":\"running\",\"currentPhase\":1,\"currentActivity\":\"Modernizing test starter...\",\"phases\":$PHASES_JSON}"
```

Launch sub-agent with `modernize-test-starter`. Use custom prompt instructing it to: read the skill, run Phase 0 detection completely before changes, follow ALL phases, verify against the 14-item Completion Checklist.

**This is a long blocker — use the stoppable wait pattern** ("The blocking problem" above): launch
the `modernize-test-starter` sub-agent in the **background**, arm the stop-or-pause `Monitor`, and
wait for whichever comes first (task done → continue; `stopRequested` → `TaskStop` + Stopping-early;
`pauseRequested` → `TaskStop` + Pausing). **Do the test starter work ONLY inside that background
sub-agent — do not read/write/commit the test files yourself in the foreground while it runs**, or
there is no interruptible window (this is exactly what went wrong before). In non-interactive mode /
`DASHBOARD=false` a plain foreground launch is fine.

**If the background sub-agent returns having changed nothing** (no test-file diffs — e.g. it
misread the task and no-op'd), do **NOT** silently redo the whole step yourself in the foreground:
that destroys the interruptible window and is how a Stop sat unseen until Phase 1 finished.
Instead, **re-dispatch a fresh background sub-agent** (keep the Monitor armed) with a sharper
prompt. Only if a second background attempt also fails may you fall back to foreground — and even
then, **first re-check both interrupt flags and honor a pending stop/pause before you start**,
because that foreground stretch will be uninterruptible.

Push after sub-agent returns:
```bash
push_status "{\"status\":\"running\",\"currentPhase\":1,\"currentActivity\":\"Test starter modernized — running linter check...\",\"phases\":$PHASES_JSON}"
```

### Phase 1 commit + gate

After committing, collect phase metrics and update the phase object to `completed`:

```bash
COMMIT_1=$(git rev-parse --short HEAD)
COMMIT_MSG_1=$(git log -1 --pretty=%s)
FILES_1=$(git diff-tree --no-commit-id -r --name-only HEAD | wc -l | tr -d ' ')
PHASE_START_TS=$(date -d "$PHASE_1_STARTED_AT" +%s 2>/dev/null || python3 -c "from datetime import datetime; print(int(datetime.fromisoformat('${PHASE_1_STARTED_AT}'.replace('Z','+00:00')).timestamp()))")
DURATION_1=$(( $(date +%s) - PHASE_START_TS ))

# Update phase 1 object to completed with all fields filled in
PHASES_JSON=$(echo "$PHASES_JSON" | python3 -c "
import json, sys
phases = json.load(sys.stdin)
for p in phases:
    if p['id'] == 1:
        p['status'] = 'completed'
        p['findingsAfter'] = $REMAINING_1
        p['filesChanged'] = $FILES_1
        p['commit'] = '$COMMIT_1'
        p['commitMessage'] = '$COMMIT_MSG_1'
        p['durationSeconds'] = $DURATION_1
print(json.dumps(phases))
")

push_status "{\"status\":\"running\",\"currentPhase\":1,\"currentActivity\":\"Phase 1 complete — gate running\",\"findingsFixed\":$FIXED_1,\"findingsRemaining\":$REMAINING_1,\"overallProgress\":$PROGRESS_1,\"phases\":$PHASES_JSON}"
```

## Phase 2: Foundation

### Step 2.1: manifest.json

Push phase start before launching sub-agents:

```bash
PHASE_2_STARTED_AT=$(date -u +%Y-%m-%dT%H:%M:%SZ)
PHASES_JSON=$(echo "$PHASES_JSON" | python3 -c "
import json, sys
phases = json.load(sys.stdin)
for p in phases:
    if p['id'] == 2:
        p['status'] = 'running'
        p['findingsBefore'] = $REMAINING_1
print(json.dumps(phases))
")
push_status "{\"status\":\"running\",\"currentPhase\":2,\"currentActivity\":\"Phase 2: Foundation\",\"phaseStartedAt\":\"$PHASE_2_STARTED_AT\",\"phases\":$PHASES_JSON}"
```

**Important:** Always include `\"currentPhase\":2` in every Phase 2 `push_status` call — not just `currentActivity`. The dashboard uses `currentPhase` to highlight the active stepper step.

Push before launching the sub-agent:
```bash
push_status "{\"status\":\"running\",\"currentPhase\":2,\"activityEvent\":{\"text\":\"Fixing manifest.json\",\"detail\":[\"version + minUI5Version\",\"deprecated libraries / components\",\"view & model types\"]},\"phases\":$PHASES_JSON}"
```

Launch sub-agent with `fix-manifest-json`. Pass all `manifest.json` errors from rules: `no-outdated-manifest-version`, `no-legacy-ui5-version-in-manifest`, `no-deprecated-library`, `no-deprecated-component`, `no-removed-manifest-property`, plus `no-deprecated-api` with "view type"/"model type"/"resources/js".

Push after sub-agent returns:
```bash
push_status "{\"status\":\"running\",\"currentPhase\":2,\"currentActivity\":\"manifest.json fixed — running Component.js fix...\",\"phases\":$PHASES_JSON}"
```

### Step 2.2: Component.js

Launch sub-agent with `fix-component-async`. Unconditional — apply even if linter didn't flag `async-component-flags` (the error only appears after manifest.json removes `async: true` from rootView).

### Step 2.3: Verify Component.js

Push before verification:
```bash
push_status "{\"status\":\"running\",\"currentPhase\":2,\"currentActivity\":\"Verifying Component.js async setup...\",\"phases\":$PHASES_JSON}"
```

If exit code 1, fix: `imported-interface` → remove from deps, use string literal; `interface-not-string` → replace variable with string; `missing-interface` → add to metadata. Re-run to confirm.

### Phase 2 commit + gate

After committing, collect phase metrics and update the phase object to `completed`:

```bash
COMMIT_2=$(git rev-parse --short HEAD)
COMMIT_MSG_2=$(git log -1 --pretty=%s)
FILES_2=$(git diff-tree --no-commit-id -r --name-only HEAD | wc -l | tr -d ' ')
PHASE_START_TS=$(date -d "$PHASE_2_STARTED_AT" +%s 2>/dev/null || python3 -c "from datetime import datetime; print(int(datetime.fromisoformat('${PHASE_2_STARTED_AT}'.replace('Z','+00:00')).timestamp()))")
DURATION_2=$(( $(date +%s) - PHASE_START_TS ))

PHASES_JSON=$(echo "$PHASES_JSON" | python3 -c "
import json, sys
phases = json.load(sys.stdin)
for p in phases:
    if p['id'] == 2:
        p['status'] = 'completed'
        p['findingsAfter'] = $REMAINING_2
        p['filesChanged'] = $FILES_2
        p['commit'] = '$COMMIT_2'
        p['commitMessage'] = '$COMMIT_MSG_2'
        p['durationSeconds'] = $DURATION_2
print(json.dumps(phases))
")

push_status "{\"status\":\"running\",\"currentPhase\":2,\"currentActivity\":\"Phase 2 complete — gate running\",\"findingsFixed\":$FIXED_2,\"findingsRemaining\":$REMAINING_2,\"overallProgress\":$PROGRESS_2,\"phases\":$PHASES_JSON}"
```

## Phase 3: Module System & Globals

**Strategy:** Three global/module skills run **in parallel** (different files). `fix-linter-blind-spots` and `fix-cyclic-deps` run **sequentially after** (need stable complete JS layer).

**Critical:** Always use sub-agents for Step 3.1. The `fix-js-globals` Key Rules are not in main-agent context.

Push phase start before launching sub-agents:

```bash
PHASE_3_STARTED_AT=$(date -u +%Y-%m-%dT%H:%M:%SZ)
PHASES_JSON=$(echo "$PHASES_JSON" | python3 -c "
import json, sys
phases = json.load(sys.stdin)
for p in phases:
    if p['id'] == 3:
        p['status'] = 'running'
        p['findingsBefore'] = $REMAINING_2
print(json.dumps(phases))
")
push_status "{\"status\":\"running\",\"currentPhase\":3,\"currentActivity\":\"Phase 3: Module System & Globals\",\"phaseStartedAt\":\"$PHASE_3_STARTED_AT\",\"phases\":$PHASES_JSON}"
```

### Step 3.1: Parallel batch

Push before launching (use `activityEvent` so the dashboard lists the parallel sub-agents, not one crammed line):
```bash
push_status "{\"status\":\"running\",\"currentPhase\":3,\"activityEvent\":{\"text\":\"Launching 3 fix sub-agents in parallel\",\"detail\":[\"fix-js-globals — JS no-globals + routed no-deprecated-api\",\"fix-pseudo-modules — no-pseudo-modules / no-implicit-globals\",\"fix-xml-globals — XML no-globals / no-ambiguous-event-handler\"]},\"phases\":$PHASES_JSON}"
```

Launch sub-agents in parallel (up to 8 concurrent):
- `fix-js-globals` for JS `no-globals` errors + routed `no-deprecated-api` cases
- `fix-pseudo-modules` for `no-pseudo-modules` / `no-implicit-globals`
- `fix-xml-globals` for ALL XML `no-globals` / `no-ambiguous-event-handler` (including app-namespace globals)

**Test resources are included** — same rules apply to `test/` files.

### Step 3.1b: Regression check

Push before re-run:
```bash
push_status "{\"status\":\"running\",\"currentPhase\":3,\"currentActivity\":\"Regression check after parallel batch...\",\"phases\":$PHASES_JSON}"
```

Re-run linter. If new errors appear for Step 3.1 rules, launch a second batch for those. Ignore errors belonging to other phases.

### Step 3.2: fix-linter-blind-spots

Push before launching:
```bash
push_status "{\"status\":\"running\",\"currentPhase\":3,\"currentActivity\":\"Fixing linter blind spots...\",\"phases\":$PHASES_JSON}"
```

Launch one sub-agent. Instruct it to: read the skill, read manifest for namespace, run `detect-blind-spots.js`, fix all patterns, re-run script to confirm zero total.

### Step 3.3: fix-cyclic-deps

Launch one sub-agent. Instruct it to: read the skill, build dependency graph, auto-fix 2-node cycles (lazy require), flag 3+ node chains in MODERNIZATION-ISSUES.md.

### Phase 3 commit + gate

Re-run linter to verify no regression before committing.

After committing, collect phase metrics and update the phase object to `completed`:

```bash
COMMIT_3=$(git rev-parse --short HEAD)
COMMIT_MSG_3=$(git log -1 --pretty=%s)
FILES_3=$(git diff-tree --no-commit-id -r --name-only HEAD | wc -l | tr -d ' ')
PHASE_START_TS=$(date -d "$PHASE_3_STARTED_AT" +%s 2>/dev/null || python3 -c "from datetime import datetime; print(int(datetime.fromisoformat('${PHASE_3_STARTED_AT}'.replace('Z','+00:00')).timestamp()))")
DURATION_3=$(( $(date +%s) - PHASE_START_TS ))

PHASES_JSON=$(echo "$PHASES_JSON" | python3 -c "
import json, sys
phases = json.load(sys.stdin)
for p in phases:
    if p['id'] == 3:
        p['status'] = 'completed'
        p['findingsAfter'] = $REMAINING_3
        p['filesChanged'] = $FILES_3
        p['commit'] = '$COMMIT_3'
        p['commitMessage'] = '$COMMIT_MSG_3'
        p['durationSeconds'] = $DURATION_3
print(json.dumps(phases))
")

push_status "{\"status\":\"running\",\"currentPhase\":3,\"currentActivity\":\"Phase 3 complete — gate running\",\"findingsFixed\":$FIXED_3,\"findingsRemaining\":$REMAINING_3,\"overallProgress\":$PROGRESS_3,\"phases\":$PHASES_JSON}"
```

## Phase 4: Deprecated APIs

**Strategy:** Skills target different rules/files → run **in parallel** by skill. Group errors by skill using the mapping tables, launch one sub-agent per file (or cluster).

Push phase start before launching sub-agents:

```bash
PHASE_4_STARTED_AT=$(date -u +%Y-%m-%dT%H:%M:%SZ)
PHASES_JSON=$(echo "$PHASES_JSON" | python3 -c "
import json, sys
phases = json.load(sys.stdin)
for p in phases:
    if p['id'] == 4:
        p['status'] = 'running'
        p['findingsBefore'] = $REMAINING_3
print(json.dumps(phases))
")
push_status "{\"status\":\"running\",\"currentPhase\":4,\"currentActivity\":\"Phase 4: Deprecated APIs\",\"phaseStartedAt\":\"$PHASE_4_STARTED_AT\",\"phases\":$PHASES_JSON}"
```

### Execution

**Push before launching the batch** (name the deprecated-API groups you are fixing), and **again after it returns** — Phase 4 otherwise looks frozen in the dashboard for the whole batch:

```bash
push_status "{\"status\":\"running\",\"currentPhase\":4,\"activityEvent\":{\"text\":\"Launching deprecated-API fix sub-agents\",\"detail\":[\"fix-deprecated-controls\",\"fix-partially-deprecated-apis\",\"fix-table-row-mode\"]},\"phases\":$PHASES_JSON}"
```

Launch sub-agents in parallel (up to 8 concurrent). Use the Sub-Agent Prompt Template. Group files by skill. (List only the skills you actually launch in the `detail` array above.)

```bash
push_status "{\"status\":\"running\",\"currentPhase\":4,\"activityEvent\":{\"text\":\"Deprecated-API batch complete — verifying\"},\"phases\":$PHASES_JSON}"
```

### Step 4.2: Regression check

**Announce the re-run**, then re-run the linter. Second batch for new Phase 4 errors only.

```bash
push_status "{\"status\":\"running\",\"currentPhase\":4,\"activityEvent\":{\"text\":\"Running linter regression check (Phase 4)\"},\"phases\":$PHASES_JSON}"
```

### Phase 4 commit + gate

After committing, collect phase metrics and update the phase object to `completed`:

```bash
COMMIT_4=$(git rev-parse --short HEAD)
COMMIT_MSG_4=$(git log -1 --pretty=%s)
FILES_4=$(git diff-tree --no-commit-id -r --name-only HEAD | wc -l | tr -d ' ')
PHASE_START_TS=$(date -d "$PHASE_4_STARTED_AT" +%s 2>/dev/null || python3 -c "from datetime import datetime; print(int(datetime.fromisoformat('${PHASE_4_STARTED_AT}'.replace('Z','+00:00')).timestamp()))")
DURATION_4=$(( $(date +%s) - PHASE_START_TS ))

PHASES_JSON=$(echo "$PHASES_JSON" | python3 -c "
import json, sys
phases = json.load(sys.stdin)
for p in phases:
    if p['id'] == 4:
        p['status'] = 'completed'
        p['findingsAfter'] = $REMAINING_4
        p['filesChanged'] = $FILES_4
        p['commit'] = '$COMMIT_4'
        p['commitMessage'] = '$COMMIT_MSG_4'
        p['durationSeconds'] = $DURATION_4
print(json.dumps(phases))
")

push_status "{\"status\":\"running\",\"currentPhase\":4,\"currentActivity\":\"Phase 4 complete — gate running\",\"findingsFixed\":$FIXED_4,\"findingsRemaining\":$REMAINING_4,\"overallProgress\":$PROGRESS_4,\"phases\":$PHASES_JSON}"
```

## Phase 5: CSP Compliance

CSP comes last because earlier phases may introduce inline blocks.

**Critical: never delete inline scripts — always externalize.** Move inline code to `.js` file, replace with `<script src="...">`.

Push phase start before launching sub-agents:

```bash
PHASE_5_STARTED_AT=$(date -u +%Y-%m-%dT%H:%M:%SZ)
PHASES_JSON=$(echo "$PHASES_JSON" | python3 -c "
import json, sys
phases = json.load(sys.stdin)
for p in phases:
    if p['id'] == 5:
        p['status'] = 'running'
        p['findingsBefore'] = $REMAINING_4
print(json.dumps(phases))
")
push_status "{\"status\":\"running\",\"currentPhase\":5,\"currentActivity\":\"Phase 5: CSP Compliance\",\"phaseStartedAt\":\"$PHASE_5_STARTED_AT\",\"phases\":$PHASES_JSON}"
```

Launch sub-agents for files with `csp-unsafe-inline-script`. Use template with `fix-csp-compliance`.

### Phase 5 commit + gate

Final linter run for error count.

After committing, collect phase metrics and update the phase object to `completed`:

```bash
COMMIT_5=$(git rev-parse --short HEAD)
COMMIT_MSG_5=$(git log -1 --pretty=%s)
FILES_5=$(git diff-tree --no-commit-id -r --name-only HEAD | wc -l | tr -d ' ')
PHASE_START_TS=$(date -d "$PHASE_5_STARTED_AT" +%s 2>/dev/null || python3 -c "from datetime import datetime; print(int(datetime.fromisoformat('${PHASE_5_STARTED_AT}'.replace('Z','+00:00')).timestamp()))")
DURATION_5=$(( $(date +%s) - PHASE_START_TS ))

PHASES_JSON=$(echo "$PHASES_JSON" | python3 -c "
import json, sys
phases = json.load(sys.stdin)
for p in phases:
    if p['id'] == 5:
        p['status'] = 'completed'
        p['findingsAfter'] = $REMAINING_5
        p['filesChanged'] = $FILES_5
        p['commit'] = '$COMMIT_5'
        p['commitMessage'] = '$COMMIT_MSG_5'
        p['durationSeconds'] = $DURATION_5
print(json.dumps(phases))
")

push_status "{\"status\":\"running\",\"currentPhase\":5,\"currentActivity\":\"Phase 5 complete — gate running\",\"findingsFixed\":$FIXED_5,\"findingsRemaining\":$REMAINING_5,\"overallProgress\":$PROGRESS_5,\"phases\":$PHASES_JSON}"
```

## Verification Gate

After every phase commit, run the gate matching the mode chosen in Phase 0. **Use 600000ms timeout** for all test commands.

Before starting the gate, set `gateStatus: "running"` on the current phase so the dashboard shows the gate circle. Also record the gate start time so the duration can be reported:

```bash
GATE_START=$(date +%s)
PHASES_JSON=$(echo "$PHASES_JSON" | python3 -c "
import json, sys
phases = json.load(sys.stdin)
for p in phases:
    if p['id'] == $CURRENT_PHASE:
        p['gateStatus'] = 'running'
print(json.dumps(phases))
")
push_status "{\"status\":\"running\",\"currentPhase\":$CURRENT_PHASE,\"currentActivity\":\"Phase $CURRENT_PHASE: Verification gate — tests running...\",\"phases\":$PHASES_JSON}"
```

After the gate completes, push the result — set `gateStatus` to `"passed"` or `"failed"` (leave `phase.status` unchanged). Also fill in `gateDurationSeconds` (elapsed since `$GATE_START`) and, when the test runner reports counts, `gateTestsPassed` / `gateTestsTotal`. These drive the gate line in the completed-screen phase summary (e.g. `Gate: 18/18 Tests passed ✅ 3m 04s`). Set `$GATE_PASSED` / `$GATE_TOTAL` from the sub-agent's test summary (`N passed`, `N+M+skipped` total); if the runner reports no counts, leave them unset and the dashboard shows just `Gate passed/failed`.

**When not every test is green, add a short `gateNote` explaining why.** The dashboard colours the gate line by outcome: all green → green ✅; `gateStatus:"passed"` but `gateTestsPassed < gateTestsTotal` → amber ⚠ (the gate was let through, but the user deserves to know which tests were skipped/tolerated and why); `failed` → red ❌. Whenever `gateTestsPassed < gateTestsTotal` (amber or red), set `$GATE_NOTE` to one short sentence — e.g. `"1 test skipped: opaTests/Worklist not phase-related"` or `"3 tests failed after IllustratedMessage migration"`. When all tests pass, leave `$GATE_NOTE` empty:

```bash
GATE_DURATION=$(( $(date +%s) - GATE_START ))

# On pass:
PHASES_JSON=$(echo "$PHASES_JSON" | GATE_DURATION=$GATE_DURATION GATE_PASSED="$GATE_PASSED" GATE_TOTAL="$GATE_TOTAL" GATE_NOTE="$GATE_NOTE" python3 -c "
import json, sys, os
phases = json.load(sys.stdin)
for p in phases:
    if p['id'] == $CURRENT_PHASE:
        p['gateStatus'] = 'passed'
        p['gateDurationSeconds'] = int(os.environ['GATE_DURATION'])
        if os.environ.get('GATE_PASSED'): p['gateTestsPassed'] = int(os.environ['GATE_PASSED'])
        if os.environ.get('GATE_TOTAL'): p['gateTestsTotal'] = int(os.environ['GATE_TOTAL'])
        if os.environ.get('GATE_NOTE'): p['gateNote'] = os.environ['GATE_NOTE']
print(json.dumps(phases))
")
push_status "{\"status\":\"running\",\"currentPhase\":$CURRENT_PHASE,\"currentActivity\":\"Phase $CURRENT_PHASE: Tests passed ✅\",\"phases\":$PHASES_JSON}"

# On fail (after retries exhausted):
PHASES_JSON=$(echo "$PHASES_JSON" | GATE_DURATION=$GATE_DURATION GATE_PASSED="$GATE_PASSED" GATE_TOTAL="$GATE_TOTAL" GATE_NOTE="$GATE_NOTE" python3 -c "
import json, sys, os
phases = json.load(sys.stdin)
for p in phases:
    if p['id'] == $CURRENT_PHASE:
        p['gateStatus'] = 'failed'
        p['gateDurationSeconds'] = int(os.environ['GATE_DURATION'])
        if os.environ.get('GATE_PASSED'): p['gateTestsPassed'] = int(os.environ['GATE_PASSED'])
        if os.environ.get('GATE_TOTAL'): p['gateTestsTotal'] = int(os.environ['GATE_TOTAL'])
        if os.environ.get('GATE_NOTE'): p['gateNote'] = os.environ['GATE_NOTE']
print(json.dumps(phases))
")
push_status "{\"status\":\"running\",\"currentPhase\":$CURRENT_PHASE,\"currentActivity\":\"Phase $CURRENT_PHASE: Tests failed ❌ — waiting for user\",\"phases\":$PHASES_JSON}"
```

### Full autonomous

**Delegate to a sub-agent.** Print `⏳ Phase {N} gate: launching test sub-agent...`

**This is a long blocker — use the stoppable wait pattern** ("The blocking problem" above): launch
the test sub-agent in the **background**, arm the stop-or-pause `Monitor`, and wait for whichever
comes first. If `stopRequested` turns true during the gate, `TaskStop` the test task and run the
Stopping-early procedure; if `pauseRequested` turns true, `TaskStop` and run the Pausing procedure —
either way instead of waiting for the tests to finish. **Run the tests only inside
the background sub-agent — don't also run them yourself in the foreground.** (Non-interactive mode
/ `DASHBOARD=false`: foreground launch is fine — no Stop/Pause buttons exist.)

Sub-agent instructions:
1. Read `references/build-and-test-commands.md` → detect Maven vs npm
2. Run the test command (Maven §1.3 or npm test). **Linter-only is NOT verification** unless no test command exists.
3. **Maven: exit code 0 ≠ all tests passed.** Check output for failure summaries AND `target/surefire-reports/`.
4. On pass → report `✅ TESTS OK`
5. On fail → analyze, attempt minimal fix (broken import/path/assertion only — never modernize code), re-run. Stop after 3 retries or 1 failed debug.
6. **Scope constraint:** Only fix failing tests caused by current phase. Never apply other-phase modernizations.

After return: ✅ → push completed, proceed. ❌ → push failed, print summary, ask user.

When the sub-agent reports a test count (`N passed`, `M total`), set `GATE_PASSED=N` and `GATE_TOTAL=M` before the pass/fail push so the gate line shows `Gate: N/M Tests passed`. If no counts are available, leave them unset. When `N < M` (some tests skipped, tolerated, or failed), also set `GATE_NOTE` to one short sentence explaining why — this renders an amber (passed-but-not-all) or red (failed) explanation line instead of a misleading green ✅.

### Half autonomous

Same sub-agent but do NOT debug failures. Report results only:
```
✅/❌ Tests: N passed, N failed, N skipped
Failed test names (≤10)
```

Same long-blocker rule as Full autonomous: launch the test sub-agent in the **background** and
poll `get-status` (~2s) so a Stop or Pause click is honored mid-gate (`TaskStop` + Stopping-early
resp. Pausing).

Push result (completed or failed), then **mark the run as waiting for the user** so the dashboard
shows the "waiting for you" screen instead of a stale "running": `push_status '{"awaitingInput":"gate"}'`.
Then wait for user: "continue" / "skip phase" / "run tests" / "abort". When the user continues,
clear it in the next phase-start push (`"awaitingInput":null` — see note below).

### Manual

Skip tests entirely. Do NOT push `testing` state — go directly from the phase-completion push to the next phase.

Print: `Phase {N} done. Files: {count}. Fixed: {count}. Deferred: {count}.`
**Mark the run as waiting** so the dashboard shows the "waiting for you" screen: `push_status '{"awaitingInput":"phase"}'` — after every phase **except the documentation phase** (Phase 6 has no wait). Then wait for user "continue"; clear it in the next phase-start push (`"awaitingInput":null`).

> **Clearing `awaitingInput`:** whenever you proceed (the user typed "continue"), include `"awaitingInput":null` in the very next `push_status` (the next phase's start push) so the waiting screen goes away. Never set it in full-autonomous. Display-only — the user always continues via the chat, there is no dashboard button.

## Sub-Agent Prompt Template (Phases 1–5)

```
Fix UI5 linter errors in the following file(s) using the {skill-name} skill.

Project root: {project-path}

File: {file-path}
Errors to fix:
{errors}

Instructions:
1. Read {skills-dir}/{skill-name}/SKILL.md
2. Pay special attention to "Key Rules" — load-bearing constraints from past failures.
3. Read reference files mentioned in the skill.
4. Read the affected file(s).
5. Apply fix patterns EXACTLY as documented.
6. Verify each error is resolved.
7. Report: files modified, errors fixed, unfixable errors ({file}:{line} | {rule} | {reason}).
```

### Sub-agent execution rules

- **Foreground, single-message batches — for the short parallel fix steps** (Phases 2–5 fix
  batches). Launch all sub-agents for the step in ONE message; it blocks until all return. These
  return quickly, so the between-batches `stopRequested`/`pauseRequested` checkpoint is responsive
  enough — check both flags between batches and at the phase boundary.
- **Exception — long blockers run in the background.** The Phase 1 test-starter sub-agent and
  every verification-gate test run use the **stoppable wait** pattern instead (background launch +
  `get-status` poll), so a Stop or Pause click is honored within seconds rather than after minutes.
  See "The blocking problem" above.
- **Cap ~8 concurrent per message.** Batch sequentially if more — do NOT stop after one batch.
- **Group related files** (controller + its XML view) into one sub-agent.
- **No validation between batches within a phase step.** Checks happen AFTER phase step completes.
- **Every file with a mapped error MUST be processed.**

### Per-phase skill dispatch

| Phase | Skills |
|-------|--------|
| 1 | `modernize-test-starter` |
| 2 | `fix-manifest-json`, `fix-component-async` |
| 3 (parallel) | `fix-js-globals`, `fix-pseudo-modules`, `fix-xml-globals` |
| 3 (sequential) | `fix-linter-blind-spots`, `fix-cyclic-deps` |
| 4 | `fix-bootstrap-params`, `fix-library-init`, `fix-control-renderer`, `fix-deprecated-controls`, `fix-fiori-elements-extensions`, `fix-partially-deprecated-apis`, `fix-table-row-mode`, `fix-xml-native-html` |
| 5 | `fix-csp-compliance` |
| 6 | *(no sub-agents — write docs directly)* |

## Documentation Phase (after Phase 5)

Push phase 6 start:

```bash
PHASE_6_STARTED_AT=$(date -u +%Y-%m-%dT%H:%M:%SZ)
PHASES_JSON=$(echo "$PHASES_JSON" | python3 -c "
import json, sys
phases = json.load(sys.stdin)
for p in phases:
    if p['id'] == 6:
        p['status'] = 'running'
print(json.dumps(phases))
")
push_status "{\"status\":\"running\",\"currentPhase\":6,\"currentActivity\":\"Phase 6: Documentation\",\"phaseStartedAt\":\"$PHASE_6_STARTED_AT\",\"phases\":$PHASES_JSON}"
```

Create `MODERNIZATION-ISSUES.md` and `MODERNIZATION-REPORT.md` using templates in `references/documentation-templates.md`.

Commit: `docs: add modernization report and issues`

**Mark phase 6 completed** before the final push — otherwise the Documentation phase never
shows as done in the stepper or the summary table. Fill in its metrics the same way as the fix
phases (the by-id merge on the server tolerates a partial push, but send the full array anyway):

```bash
COMMIT_6=$(git rev-parse --short HEAD)
COMMIT_MSG_6=$(git log -1 --pretty=%s)
FILES_6=$(git diff-tree --no-commit-id -r --name-only HEAD | wc -l | tr -d ' ')
PHASE_6_START_TS=$(date -d "$PHASE_6_STARTED_AT" +%s 2>/dev/null || python3 -c "from datetime import datetime; print(int(datetime.fromisoformat('${PHASE_6_STARTED_AT}'.replace('Z','+00:00')).timestamp()))")
DURATION_6=$(( $(date +%s) - PHASE_6_START_TS ))
PHASES_JSON=$(echo "$PHASES_JSON" | python3 -c "
import json, sys
phases = json.load(sys.stdin)
for p in phases:
    if p['id'] == 6:
        p['status'] = 'completed'
        p['filesChanged'] = $FILES_6
        p['commit'] = '$COMMIT_6'
        p['commitMessage'] = '$COMMIT_MSG_6'
        p['durationSeconds'] = $DURATION_6
print(json.dumps(phases))
")
```

Push run completion after the docs commit:

```bash
push_status "{\"status\":\"completed\",\"currentActivity\":\"Modernization complete\",\"overallProgress\":100,\"completedAt\":\"$(date -u +%Y-%m-%dT%H:%M:%SZ)\",\"findingsFixed\":$FIXED_TOTAL,\"findingsRemaining\":0,\"reportPath\":\"$PROJECT_PATH/MODERNIZATION-REPORT.md\",\"issuesPath\":\"$PROJECT_PATH/MODERNIZATION-ISSUES.md\",\"phases\":$PHASES_JSON,\"deferredIssues\":$DEFERRED_JSON}"
```

## Post-Completion: Merge

After pushing `status:"completed"`, evaluate the merge conditions:

**Case 1 — Clean run:** All gates passed, 0 deferred issues, 0 findings remaining.
→ Call the **`merge-app`** tool. Inform user: "Merged {workBranch} into {originalBranch}."

**Case 2 — Deferred issues:** Gates passed, but `deferredIssues` non-empty.
→ Do NOT auto-merge. Inform user about deferred issues. The dashboard shows a merge button so the user can merge after reviewing.

**Case 3 — Gate failed:** Any phase has `gateStatus:"failed"`.
→ Do NOT merge. Inform user about failures.

**Critical:** Always use the `merge-app` tool, never `git merge` manually. The tool validates preconditions, creates the merge commit message, and updates the dashboard state.

## Context Management

The main agent never reads child skill files — only sub-agents do.

1. **Never read child skills.** Routing table tells you which skill; sub-agent reads its own.
2. **Parse and discard linter output.** Give each sub-agent only its filtered errors.
3. **Compress sub-agent results.** Keep: count fixed, unfixable errors, files modified.
4. **Prioritize completion.** If context runs low, finish Phase 5. The *full* Phase 6 ceremony may be skipped — but you MUST still run the **Abbreviated documentation pass (early exit)** so `MODERNIZATION-REPORT.md` and `MODERNIZATION-ISSUES.md` are written and committed. The artifacts must never be dropped, even under low context.

## Error Handling

If a fix genuinely fails: log, add to MODERNIZATION-ISSUES.md, continue with next error.

## Completion Checklist

- [ ] User picked verification mode in Phase 0; agent did not re-ask
- [ ] Each of phases 1–5 has a commit (or was skipped — no changes)
- [ ] Verification gate ran after every phase per chosen mode
- [ ] Phase 3 ran ALL three steps (parallel + blind-spots + cycles), even if linter showed 0 after batch
- [ ] Sub-agents launched in foreground, single-message batches
- [ ] Files staged per-phase (no `git add -A`)
- [ ] MODERNIZATION-ISSUES.md contains only genuinely unfixable errors
