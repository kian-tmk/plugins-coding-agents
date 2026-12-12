# UI5 Modernization Dashboard — Architektur & Stand

> Stand: 2026-11-11. Diese Datei hält den Gesamtstand der MCP-App fest: wie die Teile
> zusammenspielen, welche Daten fließen und was die App heute kann.
>
> **Pflege-Konvention:** Bei jeder nennenswerten Änderung am Dashboard (Datenfluss,
> State-Schema, Screens, Features) zwei Dinge tun: (1) den betroffenen Abschnitt oben
> aktualisieren und (2) einen Eintrag unten im **Changelog** ergänzen (neueste zuerst,
> ISO-Datum, kurz und faktisch). So bleibt der Stand nachvollziehbar, auch über
> Session- und Werkzeuggrenzen hinweg — diese Datei ist das Gedächtnis, nicht der Chat.

## Was die App ist

Ein **Fortschritts-Dashboard für die UI5-Modernisierung**, gebaut als **MCP App**
(`@modelcontextprotocol/ext-apps`). Während der `modernize-ui5-app`-Skill eine
UI5-App modernisiert, pusht er laufend Status-Updates über MCP-Tools. Das Dashboard
rendert diese live — als **natives Inline-Widget in Claude Desktop** oder als
**Seite im Browser** (`http://localhost:3001`).

Die App zeigt **keine** eigene Logik der Modernisierung — sie ist reine Anzeige.
Die einzige Quelle der Wahrheit ist eine State-Datei, die der Workflow beschreibt
und die App liest.

### Drei Plattformen

Das Dashboard läuft auf allen drei Claude-Plattformen:

| Plattform | Wo | Dashboard-Anzeige | Status-Push |
|---|---|---|---|
| **Claude Code CLI** | Terminal | Browser auf `localhost:3001` | `update-status` MCP-Tool |
| **Claude Code Desktop** | Claude Desktop App (3P-Profil), Code-Modus | Natives Inline-Widget (MCP App im iframe) | `update-status` MCP-Tool |
| **Claude Cowork** | Claude Desktop App (3P-Profil), Cowork-Modus | Natives Inline-Widget (MCP App im iframe) | — (nur Anzeige) |

Claude Code Desktop und Cowork laufen beide in der Claude Desktop App und teilen dieselbe `claude_desktop_config.json` unter `~/Library/Application Support/Claude-3p/`. Ein dort registrierter Dashboard-Server ist in beiden Modi verfügbar. Cowork kann das Dashboard rendern und anzeigen, nutzt aber die Modernisierungs-Tools nicht selbst — der Lauf wird immer von Claude Code (CLI oder Desktop) gesteuert. Claude Code CLI nutzt `claude_desktop_config.json` nicht — dort startet der `modernize-ui5-app`-Skill den Server als HTTP-Prozess (`node dist-server/main.js` auf Port 3001), und der Browser zeigt das Dashboard.

### MCP-App-Rendering in Claude Desktop

Die UI ist eine **MCP App** — sie nutzt das `@modelcontextprotocol/ext-apps` SDK:

1. **Server registriert eine UI-Resource** (`registerAppResource`) unter der URI `ui://ui5-modernization/mcp-app.html`. Diese liefert das gebaute Single-File-HTML (alle JS/CSS inline, ~1320 KB).
2. **Das `open-dashboard`-Tool** trägt `_meta: { ui: { resourceUri } }` — das signalisiert dem Host, dass dieses Tool ein Widget öffnet. Kein anderes Tool hat `_meta.ui`.
3. **Claude Desktop rendert das HTML in einem iframe**. Der Host liefert Theme, Fonts und Style-Variablen über den **Host-Context** (`McpUiHostContext`).
4. **Die UI verbindet sich per `app.connect()`** und kommuniziert dann bidirektional mit dem Server:
   - `app.callServerTool()` → ruft MCP-Tools (`get-status`, `reset-app`, etc.)
   - `app.onhostcontextchanged` → Theme-Wechsel, Display-Mode-Updates
   - `app.ontoolresult` → empfängt `update-status`-Ergebnisse (live Updates)
   - `app.requestDisplayMode()` → Fullscreen-Toggle (aktuell blockiert, s.u.)
   - `app.sendSizeChanged()` → bevorzugte Widget-Breite (720px)

**Widget-Rendering-Regeln (Claude Desktop):**
- Der MCP-Server **muss** in `claude_desktop_config.json` registriert sein (app-config). Plugin-`.mcp.json` allein reicht **nicht** für Widget-Rendering.
- Plugin-`.mcp.json` darf den Dashboard-Server **nicht** registrieren — ein doppelter Eintrag (Plugin + app-config) erzeugt mehrere PIDs und bricht Widget-Rendering stumm.
- Alle Dashboard-MCP-Tools laufen über die eine App-Config-Instanz, die auch das Widget rendert.

**Fullscreen** ist im Code bereit (`toggleFullscreen`, `syncFullscreenButtons`), aber die Buttons sind nicht im HTML — blockiert durch 3P Feature-Gate `513873720` (`epitaxyMcpAppPane`). Ohne Gate liefert der Host `availableDisplayModes: ["inline"]`. Kommentar im Code dokumentiert Wiederaktivierung.

**Standalone-Fallback:** Wenn `app.connect()` fehlschlägt (Browser, kein MCP-Host), fällt die UI auf REST-Polling zurück (`/api/status` alle 0,6 s — im Browser gibt es keinen Push, daher engeres Intervall). Markdown-Dateien werden über `/files/:filename` statt `get-file` geladen.

## Verzeichnis-Layout

```
apps/ui5-modernization-dashboard/
├── main.ts                 # Server-Einstieg: HTTP- + stdio-Transport, Git-Polling, REST-API
├── server.ts               # MCP-Server-Fabrik: registriert Tools + UI-Resource
├── state-store.ts          # Atomare State-Persistenz (~/.ui5-modernization-dashboard/state.json)
├── state-schema.ts         # Zod-Schemas für State- und Update-Validierung
├── server.test.ts          # Regressionstests (Widget-Tool-Count, Schema-Survival)
├── mcp-app.html            # UI-Grundgerüst (Screens, statische IDs)
├── src/
│   ├── mcp-app.ts          # UI-Logik: State lesen, rendern, Live-Timer, Polling
│   └── mcp-app.css         # Styling
├── desktop-setup.mjs       # macOS Claude Desktop MCP-Registrierung (launchd-basiert, dependency-frei)
├── desktop-setup-worker.mjs # launchd-Worker für desktop-setup
├── desktop-setup.d.mts     # TypeScript-Deklarationen für desktop-setup
├── desktop-setup.test.mjs  # Unit-Tests (11 Tests)
├── scripts/
│   ├── copy-to-plugin.mjs  # Artefakte nach plugins/ui5-modernization/dashboard/ kopieren
│   └── test-desktop-setup-launchd.mjs  # Integrationstest (launchd end-to-end)
├── dist/                   # BUILD-OUTPUT (gitignored): gebündelte mcp-app.html (alles inline)
├── dist-server/            # BUILD-OUTPUT (gitignored): kompilierte main.js + server.js
├── vite.config.ts          # baut src/* + mcp-app.html → dist/mcp-app.html (single file)
├── tsconfig.server.json    # kompiliert main.ts + server.ts → dist-server/
└── modernization-history/  # Beispiel-Reports aus früheren Läufen (Referenz/Fixtures)
```

## Die drei beweglichen Teile

Die statische Struktur in einem Bild — dieselbe Codebasis (`main.js`) läuft in zwei Welten,
die sich nur über die state.json treffen. **CLI/Browser = zwei Node-Prozesse** (stdio-MCP +
HTTP :3001), **Desktop = ein Prozess** (stdio-MCP, der zusätzlich das Widget rendert):

```
                      ┌──────────────────────────────────────────────┐
                      │ AGENT  (Skill: modernize-ui5-app)            │
                      │ läuft in der Ziel-App                        │
                      └───────────────────────┬──────────────────────┘
                                              │
                    Tool-Aufruf: update-status / get-status / reset-app …
                             (über MCP-stdio — in BEIDEN Welten)
                                              │
                     ┌────────────────────────┴────────────────────────┐
                     ▼                                                 ▼
╔════════════════════════════════════════════╗     ╔════════════════════════════════════════════╗
║  WELT A — CLI / Browser                    ║     ║  WELT B — Claude Desktop                   ║
║  MCP-Host: Claude Code CLI                 ║     ║  MCP-Host: Claude Desktop                  ║
║  Registrierung: claude mcp add -s user     ║     ║  Registrierung: claude_desktop_config.json ║
╠════════════════════════════════════════════╣     ╠════════════════════════════════════════════╣
║  ZWEI Node-Prozesse (gleiches main.js):    ║     ║  EIN Node-Prozess:                         ║
║  ┌──────────────────────────────────────┐  ║     ║  ┌──────────────────────────────────────┐  ║
║  │ P1: stdio-MCP                        │  ║     ║  │ stdio-MCP                            │  ║
║  │     node main.js --stdio             │  ║     ║  │     node main.js --stdio             │  ║
║  │ → Agent ruft hier Tools auf          │  ║     ║  │ → Agent ruft hier Tools auf          │  ║
║  └──────────────────────────────────────┘  ║     ║  │ → rendert ZUSÄTZLICH das Widget      │  ║
║  ┌──────────────────────────────────────┐  ║     ║  │     aus der UI-Resource:             │  ║
║  │ P2: HTTP-Server :3001                │  ║     ║  │     ui://…/mcp-app.html              │  ║
║  │     node main.js                     │  ║     ║  └──────────────────────────────────────┘  ║
║  │ (pro Lauf vom Skill gestartet)       │  ║     ║                     │ app.connect() OK     ║
║  │ • GET /   → Browser-Seite            │  ║     ║                     ▼ + host-context       ║
║  │ • /api/*  → REST-API                 │  ║     ║  ┌──────────────────────────────────────┐  ║
║  │ • Git-Polling (5s) → state.json      │  ║     ║  │ FRONTEND: iframe-Widget (sandboxed)  │  ║
║  └──────────────────────────────────────┘  ║     ║  │ app.connect() OK → MCP-Bridge        │  ║
║                     │ GET /api/status      ║     ║  │ • LIVE-PUSH  app.ontoolresult        │  ║
║                     ▼                      ║     ║  │ • Heartbeat  get-status (1.5s)       │  ║
║  ┌──────────────────────────────────────┐  ║     ║  │ • Aktionen → callServerTool          │  ║
║  │ FRONTEND: Browser-Seite              │  ║     ║  └──────────────────────────────────────┘  ║
║  │ „standalone mode“                    │  ║     ║                                            ║
║  │ app.connect() SCHLÄGT FEHL           │  ║     ║  NICHT vorhanden in Welt B:                ║
║  │ • Poll GET /api/status (0.6s)        │  ║     ║  • kein HTTP-Server / kein :3001           ║
║  │ • Aktionen → POST /api/* (:3001)     │  ║     ║  • kein Git-Polling                        ║
║  │ • KEIN Push                          │  ║     ║    (Git-Aktivität nur via update-status)   ║
║  └──────────────────────────────────────┘  ║     ║                                            ║
║                                            ║     ║                                            ║
╚════════════════════╤═══════════════════════╝     ╚════════════════════╤═══════════════════════╝
```

### 1. Der State (einzige Quelle der Wahrheit)

Eine JSON-Datei unter **`~/.ui5-modernization-dashboard/state.json`** (fester
Home-Directory-Pfad, unabhängig von TMPDIR/Sandbox). Alles, was das Dashboard
zeigt, steht hier drin. Lesen/Schreiben passiert über `state-store.ts` (atomare
Writes via tmp+rename), `server.ts` (`writeState` für Timestamp-Management) und
`main.ts` (Git-Polling).

Wichtigste Felder (TypeScript-Schema: `ModernizationState` in `src/mcp-app.ts`):

| Feld | Bedeutung |
|---|---|
| `status` | `"idle"` \| `"running"` \| `"completed"` \| `"stopped"` \| `"paused"` — steuert, welcher Screen gezeigt wird |
| `runId`, `model`, `buildCommand`, `testCommand` | Run-Metadaten |
| `project`, `projectPath`, `ui5Version`, `verificationMode`, `workingTreeStatus` | Preflight-Infos im Kopf |
| `originalBranch`, `workBranch` | Git-Branches für reset-app (Original-Branch des Users, Modernisierungs-Branch) |
| `linterBaseline`, `totalFindings`, `findingsFixed`, `findingsRemaining` | Finding-Zähler |
| `currentPhase`, `currentActivity`, `overallProgress` | aktueller Fortschritt |
| `activityEvent`, `activityHistory` | Reichhaltige Aktivität. `activityEvent` ist **input-only** (`{text, detail?}`): der Agent pusht EIN Ereignis, der Server setzt daraus `currentActivity=text`, hängt einen Zeitstempel-Eintrag an `activityHistory` an und verwirft `activityEvent` (nie persistiert). `activityHistory` ist **server-verwaltet** (newest-first, auf 50 gedeckelt, bei neuem Lauf geleert) — ein vom Agenten gepushter Wert wird ignoriert. Treibt den „now"-Block (Überschrift + Stichpunkte) und das „Show full history"-Popup |
| `startedAt`, `phaseStartedAt`, `completedAt`, `stoppedAt`, `stopReason`, `elapsedSeconds` | Zeitanker für die Timer + Stop-Info |
| `stopRequested`, `pauseRequested` | reine Button-Signale (Stop/Pause), ändern `status` nicht selbst — der Agent liest sie aus dem `update-status`-Rückgabewert und reagiert am nächsten Checkpoint |
| `sessionId`, `resumeRequested`, `resumeNeedsAttention` | Resume-Felder (CLI). `sessionId` = `CLAUDE_CODE_SESSION_ID` des Laufs (das `claude --resume`-Ziel), vom Skill bei Start und erneut beim Pausieren gepusht — nie ein Token, nur die ID. `resumeRequested` = Button-Signal (Server löscht es nach dem Spawn). `resumeNeedsAttention` = der fortgesetzte Lauf hängt an einer Permission-Abfrage im Terminal → Paused-Screen zeigt einen Hinweis |
| `mergedAt`, `mergeStatus` | Merge-Status (`"pending"` \| `"merged"` \| `"skipped"` \| `null`); `mergedAt` server-verwaltet |
| `lastOutcome` | server-geschriebene, persistente Bestätigung der letzten Reset/Clear-Aktion (`kind:"reset"\|"merged-cleared"`, Branch-Namen, `at`). Der Idle-Screen liest sie aus dem State, damit die „zurückgesetzt"-Meldung Reload/zweiten Tab überlebt. Ein neuer Lauf verwirft sie |
| `stage` | Früh-Zustand vor der Phasen-Ansicht: `"started"` (Dashboard geöffnet) → `"linting"` (Baseline-Linter läuft). Steuert die Idle-Screens „Modernisierung gestartet"/„Linter läuft". Wird verworfen, sobald die erste `phases`-Liste ankommt |
| `phases[]` | die 6 Phasen (siehe unten) |
| `deferredIssues[]` | zurückgestellte Findings (Completed-Screen) |
| `reportPath`, `issuesPath` | absolute Pfade zu MODERNIZATION-REPORT.md / -ISSUES.md; `null` bis die Documentation-Phase sie schreibt |
| `gitActivity`, `lastGitActivityAt` | vom Server-Polling befüllt (nicht vom Workflow) |

**Phasen-Objekt** (`PhaseState`), pro Eintrag in `phases[]`:
`id`, `name`, `description`, `status` (`pending`/`running`/`testing`/`completed`/`failed`),
`gateStatus` (`idle`/`running`/`passed`/`failed`), `findingsBefore`, `findingsAfter`,
`filesChanged`, `commit`, `commitMessage`, `skills[]`, `durationSeconds`,
sowie die Gate-Felder `gateDurationSeconds`, `gateTestsPassed`, `gateTestsTotal`, `gateNote`.

> **Schema-Falle:** Die Phasen-Objekte MÜSSEN `id` und `name` heißen. `normalizePhase`
> fängt altes `phase`/`title` noch ab, aber der Workflow muss `id`/`name` pushen.

> **Merge-Semantik (`phases`):** `writeState` ersetzt das `phases`-Array **nicht**,
> sondern mergt es bei Same-Run-Pushes **per `id`** (eingehende Felder überlagern,
> `null`/`undefined` wird übersprungen, neue `id`s angehängt, nach `id` sortiert). So
> kollabiert ein verkürzter Push (nur die geänderte Phase) den Stepper nicht und löscht
> keine früher gesetzten Felder wie `durationSeconds`/`commit`. Nur ein **neuer Lauf**
> ersetzt das Array ganz. Siehe Changelog 2026-12-12.

### 2. Der Server (`main.ts` + `server.ts`)

Ein Node-Prozess, der in **zwei Transport-Modi** laufen kann — beide bedienen denselben State. **In beiden Fällen ist der tragende Statuskanal das MCP-Tool `update-status`** (der Workflow pusht darüber, nie über HTTP). Welcher Modus läuft, entscheidet nur das `--stdio`-Startflag:

- **stdio-Modus** (`node dist-server/main.js --stdio`): MCP-Server über stdio, für **Claude Desktop**. Der Host spricht den Server direkt über die MCP-Verbindung an — kein HTTP, kein Port (die Desktop-Sandbox blockiert Port-Binding ohnehin). Kein Git-Polling, daher fehlt die Git-Aktivität im Desktop-Widget, es sei denn, der Workflow pusht sie explizit in den State.
- **HTTP-Modus** (`node dist-server/main.js`, der Zweig ohne `--stdio`): Express auf Port **3001** (überschreibbar via `PORT`-Env), gebunden auf **`127.0.0.1`** (Loopback — nicht `0.0.0.0`; aktiviert zugleich die Host-/Origin-Validierung, CORS auf Loopback-Origins beschränkt — s. Security-Härtung 2026-12-12). Dieser Modus existiert **allein, um im CLI-Fall die Dashboard-Seite im Browser auszuliefern** — er ist nicht der „Haupt"- oder bevorzugte Weg, sondern die Browser-Variante. Er bietet das MCP-Protokoll zusätzlich über HTTP (`/mcp`) an und macht als Einziger das **Git-Polling** (alle 5 s): liest Commits seit `startedAt` und aktuell geänderte/neue Dateien aus `projectPath` und schreibt sie als `gitActivity` zurück in den State.

> Statusfluss und Transport sind getrennt: Der Status der Modernisierung geht in CLI **und** Desktop über `update-status` (MCP). HTTP liefert im CLI nur die Browser-Oberfläche — der Browser *liest* dann per `/api/status`, aber geschrieben wird nie über HTTP.


**HTTP-Endpunkte** (nur HTTP-Modus):
- `GET /` → liefert `dist/mcp-app.html`
- `GET /api/status` → aktueller State (JSON); startet bei `running` das Git-Polling
- `POST /api/reset` → State auf idle, stoppt Polling
- `POST /api/stop` → Run als gestoppt markieren (mit optionalem `reason` im JSON-Body), Fortschritt bleibt erhalten
- `POST /api/request-stop` / `POST /api/request-pause` → nur das jeweilige Signal (`stopRequested`/`pauseRequested`) setzen, `status` bleibt `running` (Browser-Backup für die Header-Buttons)
- `POST /api/reset-app` → Repo auf Original-Branch zurücksetzen (optional `removeWorkBranch: true` im Body)
- `POST /api/merge-app` → Work-Branch via `git merge --no-ff` in Original-Branch mergen; nur wenn Run completed und alle Gates passed
- `POST /api/resume-app` → pausierten Lauf fortsetzen: spawnt `claude --resume <sessionId>` in einem Terminal (macOS); nur wenn `status:"paused"` und eine gültige `sessionId` vorliegt
- `GET /files/:filename` → rendert eine .md-Datei (Report/Issues) als styled HTML-Seite; löst Pfad aus State auf, Fallback auf `modernization-history/`. Der gerenderte Markdown wird **sanitized** (`sanitize-html`) und die Seite trägt eine strikte CSP (Markdown stammt aus beliebigen modernisierten Repos → Stored-XSS-Schutz, s. 2026-12-12)
- `ALL /mcp` → Streamable-HTTP-MCP-Transport (pro Request eine neue `McpServer`-Instanz)

**MCP-Tools** (`server.ts`, in beiden Modi verfügbar):
- `open-dashboard` — Dashboard-Widget öffnen (einziges Tool mit `_meta.ui`); gibt aktuellen State zurück
- `get-status` — aktuellen State lesen OHNE Widget zu öffnen (für Polling und Agent-Status-Checks)
- `update-status` — Partial-State mergen (der Workflow pusht hierüber); Server verwaltet Zeitstempel (`startedAt`, `phaseStartedAt`, `completedAt`, `stoppedAt`)
- `reset-status` — State auf idle
- `stop-status` — Run als gestoppt markieren (`status:"stopped"`), dabei Fortschrittsdaten erhalten (Phasen, Findings, deferred Issues). Für User-Abbruch, nicht für `reset`
- `reset-app` — Gesamten Modernisierungslauf rückgängig machen: verwirft uncommitted Changes auf dem Work-Branch (`git checkout . && git clean -fd`), wechselt zurück auf den Original-Branch, setzt Dashboard auf idle und schreibt ein persistentes `lastOutcome`. Optional: Work-Branch löschen (`removeWorkBranch: true`). Nach einem Merge: erkennt `mergeStatus:"merged"` und setzt nur Dashboard auf idle (kein Branch-Switch nötig). **Worktree-aware:** ist `projectPath` ein Git-Worktree (Desktop „Use worktree"), wird der Worktree entfernt (`git worktree remove`) statt eines Branch-Switches — der Original-Branch lebt bereits im Root-Checkout. **Branch-Guard:** validiert `originalBranch`/`workBranch` aus dem State via `isValidBranchName()` und verwendet `--` vor Branch-Operanden, bevor irgendein `git` läuft (Argument-Injection-Schutz, s. 2026-12-12)
- `merge-app` — Work-Branch via `git merge --no-ff` in Original-Branch mergen. Nur verfügbar wenn Run completed und alle Gates passed. Erstellt Merge-Commit mit Zusammenfassung (Findings, Phasen). Setzt `mergeStatus:"merged"` und `mergedAt`. Verweigert bei fehlgeschlagenen Gates oder wenn bereits gemergt. **Worktree-aware:** bei einem Worktree läuft der Merge direkt im Root-Repo (das schon auf dem Original-Branch steht), mit `git merge --abort` als Rollback. **Branch-Guard:** wie bei `reset-app` — Namen validiert + `--`-Separator (s. 2026-12-12)
- `request-stop` / `stop-status` — Zwei-Stufen-Stop: `request-stop` setzt nur `stopRequested` (Button), `stop-status` finalisiert (`status:"stopped"`, s.o.)
- `request-pause` / `pause-status` — Zwei-Stufen-Pause: `request-pause` setzt nur `pauseRequested` (Button), `pause-status` finalisiert (`status:"paused"`, Fortschritt erhalten, resumbar)
- `resume-app` — pausierten Lauf fortsetzen (CLI/Standalone): spawnt `claude --resume <sessionId>` in einem neuen Terminal (nur macOS), sodass **dieselbe** Session ab der pausierten Phase weiterläuft. Nur wenn `status:"paused"` und eine gültige `sessionId` vorliegt; validiert die Session-ID gegen einen sicheren Zeichensatz vor dem Shell-Spawn. Lässt `status:"paused"` stehen — der wiedererweckte Agent setzt selbst auf `running` (via `writeState`-Resuming-Branch, `startedAt`/Fortschritt bleiben erhalten). Im Desktop-Widget ein No-Op (ein sandboxed iframe kann kein Terminal öffnen) — die UI führt es nur bei `standaloneMode` aus
- `get-file` — eine .md-Datei per absolutem Pfad lesen (für die Markdown-Anzeige im Desktop)
- `setup-desktop-dashboard` — (nur macOS, nur stdio-Modus, gated durch `enableDesktopSetup`-Flag) MCP-Server-Registrierung in Claude Desktop Config vorbereiten; launchd-Helper wartet auf User-Quit. Optionale `projectPath` + `resumeContext` bereiten einen Fortsetzungs-Chat vor (Deep-Link `claude://code/new`), der den Workflow nach dem Neustart fortsetzt. Rückgabe-Status steuert den Skill: `configured` (schon registriert → **kein** Neustart, direkt weiter), `waiting-for-quit` (Registrierung vorbereitet → User muss ⌘Q drücken, Helper öffnet Claude + Fortsetzungs-Chat neu), oder Fehler (→ ohne Dashboard fortfahren)
- Resource `ui://ui5-modernization/mcp-app.html` — die UI selbst

### 3. Die UI (`src/mcp-app.ts` + `mcp-app.html` + `mcp-app.css`)

Eine Single-Page-App mit drei HTML-Screens, umgeschaltet nach `state.status`:

- **Idle** — genereller Zustands-/Info-Screen auf Basis von `ui5-illustrated-message`. `setIdleMessage` ist ein Varianten-Helper (`neutral`/`success`/`error`/`warning`, Icon + Akzentfarbe, optionaler Action-Button), `renderIdle(state)` wählt nach Priorität: allgemeiner Fehler (`error`), server-nicht-erreichbar (`error`), Reset/Merge-Bestätigung aus `lastOutcome` (`success`, reload-fest), Stale-Run >24h (`warning` + Reset-Button), Früh-Phase „Modernisierung gestartet"/„Linter läuft" (via `stage`, `neutral`) und sonst „keine Modernisierung". Jeder Zustand mit eigener Illustration + Header-Icon. **Paused-Screen** (`warning`) mit **Resume**- und **Stop**-Button (Resume funktioniert in CLI, s. Resume-Szenario); bei `resumeNeedsAttention` ein „needs your attention"-Hinweis. Alle Texte Englisch (seit 2026-11-11).
- **Running** — Live-Dashboard: Preflight-Infos, Phasen-Stepper (Custom, mit Gate-Knoten), Finding-Zähler, Live-Timer, aktuelle Aktivität (strukturierter „now"-Block: Überschrift + Stichpunkte aus `activityHistory[0]`, plus „Show full history"-Popup mit dem gesamten Verlauf), Git-Commits und live geänderte Dateien (Liste ab 5 Dateien per „+N more" ausklappbar).
- **Completed / Stopped** — Zusammenfassung: Phasen-Tabelle mit Gate-Ergebnissen, Statistiken, Links zu Report/Issues (Markdown-Viewer), Reset-Button. Bei `stopped`: Stop-Grund statt Erfolgs-Header, Remaining-Findings hervorgehoben. Beide Status nutzen denselben HTML-Screen (`screen-completed`).

Gebaut mit **UI5 Web Components** (`@ui5/webcomponents`, `-fiori`, `-icons`). Gezielte Imports, kein `Assets.js`. Themes (`sap_horizon`/`sap_horizon_dark`) per `registerThemePropertiesLoader`, umgeschaltet nach Host-Context. Responsive Layout (CSS-Media-Queries, Breakpoints 700px/500px).

**Theme-Synchronisation:** Alle UI-Farben — Hintergrund, Text, Borders, Surfaces — sind ausschließlich über SAP-Theme-Variablen (`--sapBackgroundColor`, `--sapTextColor`, `--sapGroup_TitleBorderColor` usw.) gesetzt; keine hardcodierten Farbwerte außerhalb von `:root`-Fallbacks. Das Theme wird an zwei Stellen gesetzt: (1) **Standalone/Browser:** beim Laden per `prefers-color-scheme` (`light` → `sap_horizon`, `dark` → `sap_horizon_dark`) + ein `matchMedia`-Listener, der bei OS-Wechsel nachzieht — solange kein Desktop-Modus aktiv ist. (2) **Desktop:** `handleHostContext` überschreibt das mit dem `ctx.theme`-Wert des Hosts (ebenfalls `sap_horizon`/`sap_horizon_dark`), `applyDocumentTheme` und `applyHostStyleVariables` veredeln es mit host-spezifischen Tokens. Der `body.desktop`-Guard stellt sicher, dass der `matchMedia`-Listener im Desktop-Modus schweigt.

**Polling:** Mode-abhängig — **0,6 s im Standalone-Modus** (`fetch("/api/status")`; dort gibt es keinen Push, der Poll ist der einzige Update-Kanal, und der Datei-Read ist mit ~1–6 ms billig), **1,5 s im MCP-Modus** (`app.callServerTool("get-status")`; nur Heartbeat). Zusätzlich empfängt die UI im MCP-Modus jeden `update-status`-Aufruf sofort über `app.ontoolresult` (Push, nicht Poll) — deshalb braucht der MCP-Poll kein enges Intervall. Konstanten: `POLL_DELAY_STANDALONE_MS`/`POLL_DELAY_MCP_MS`; die Backoff-Logik setzt via `healthyPollDelay()` auf den modus-korrekten Wert zurück.

**Eager pre-fetch:** Beim Laden holt die UI per `fetch("/api/status")` sofort den State, noch bevor `app.connect()` abgeschlossen ist — so sieht der Nutzer den aktuellen Screen ohne Wartezeit auf den MCP-Handshake.

**Counter-Derivation:** Sowohl Server (`writeState`) als auch Frontend (`renderDashboard`) leiten `findingsFixed`/`findingsRemaining`/`overallProgress` aus den Phasen-Daten ab, falls der Agent sie nicht explizit pusht.

**Stepper-Reconcile:** Vor dem Rendern reconciled das Frontend das `phases`-Array gegen `EXPECTED_PHASES` (die 6 bekannten Phasen) via `reconcilePhases()`: fehlende Phasen werden als `pending`-Platzhalter ergänzt, tatsächlich vorhandene Phasen gewinnen. So zeigt der Stepper bei einem Live-Lauf immer alle 6 Kreise inkl. Documentation, auch wenn ein Push ein kürzeres Array trug. Bei leerem `phases`-Array (Idle/Früh-Screens) ist es ein No-op. Gürtel-und-Hosenträger zum server-seitigen By-`id`-Merge (s. Phasen-Merge-Semantik oben).

## Datenfluss (End-to-End)

```
          ┌──────────────────────────────────────────────────────────────┐
          │ AGENT  (Skill: modernize-ui5-app)                            │
          └───────────────────────────────┬──────────────────────────────┘
                                           │
                                           │  update-status
                                           │  (fire-and-forget, über MCP in BEIDEN Welten)
                                           │
          ┌──────────────────────────────────────────────────────────────┐
          │ server.ts: writeState()                                      │
          │ (Timestamps + Counter-Ableitung)                             │
          └───────────────────────────────┬──────────────────────────────┘
                                           │  WRITE
                                           │
      ┌────────────────────────────────────┴───────────────────────────────┐
      │ state.json  —  SINGLE SOURCE OF TRUTH                              │
      │ ~/.ui5-modernization-dashboard/state.json                          │
      │ ▲ Git-Polling schreibt gitActivity  (5s, nur CLI/HTTP)             │
      └────────────┬───────────────────────────────────────────┬───────────┘
                   │ READ                                      │ READ
                   ▼                                           ▼
  ┌────────────────────────────────┐          ┌────────────────────────────────┐
  │ WELT A — CLI / Browser         │          │ WELT B — Claude Desktop        │
  ├────────────────────────────────┤          ├────────────────────────────────┤
  │ HTTP :3001 liest state         │          │ stdio-Server beantwortet       │
  │ für GET /api/status            │          │ get-status (Heartbeat 1.5s)    │
  │         │ READ                 │          │         │ READ                 │
  │         ▼                      │          │         ▼                      │
  │ Browser pollt /api/status      │          │ + LIVE-PUSH ontoolresult       │
  │ alle 0.6s  (KEIN Push)         │          │   bei jedem update-status      │
  └────────────────────────────────┘          └────────────────────────────────┘

Legende:  WRITE = Pfeil IN die state.json   (update-status, Git-Polling)
          READ  = Pfeil AUS der state.json   (GET /api/status, get-status, Push-Quelle)
```

Beide Oberflächen können gleichzeitig laufen und spiegeln denselben State.
Status-Push ist immer fire-and-forget — ein fehlgeschlagener Push darf den
Modernisierungslauf nie abbrechen.

## Die 6 Phasen (vom Workflow vorgegeben)

1. Mechanical Baseline — Autofix + Test-Starter-Modernisierung
2. Foundation — manifest.json + Component.js
3. Module System & Globals — JS-Globals, Pseudo-Module, Zyklen, Blind Spots
4. Deprecated APIs — deprecated APIs/Themes ersetzen
5. CSP Compliance — Inline-Skripte externalisieren
6. Documentation — Report + Issues schreiben

Nach jeder Phase (außer 6) läuft ein **Verification Gate** (Tests), je nach
gewähltem Modus (full autonomous / half autonomous / manual).

## Szenarien

### Modernisierung starten (CLI)

1. User startet `modernize-ui5-app`-Skill in Claude Code CLI.
2. **MCP-Registrierung (einmalig, agentengesteuert):** Findet der Agent keinen `ui5-modernization-*` MCP-Server, registriert er den stdio-Server selbst — `claude mcp add ui5-modernization-dashboard -s user -- node <bundle>/dist-server/main.js --stdio` (bevorzugt die plugin-ausgelieferte Kopie, sonst der Dev-Build). **Nicht** über die Plugin-`.mcp.json` (Duplikat bricht das Desktop-Widget). Da die CLI **kein** MCP-Hot-Reload hat (`/mcp` lädt keine neuen Server, `/reload-plugins` nur Plugin-gebündelte), ist der frisch registrierte Server in *dieser* Session noch nicht verbunden. Der Agent **relauncht** deshalb automatisch: er spawnt via `osascript` ein neues Terminal mit einer Fortsetzungs-Session (`claude "<Skill neu starten>"`, Dashboard-Frage auto-bejaht) und beendet die aktuelle. Die frische Session lädt den Server beim Start → Dashboard verbunden. Nur beim allerersten Lauf nach frischer Installation; danach ist der Server dauerhaft registriert und der Relaunch entfällt. Desktop braucht das nicht — dort erledigt der launchd-Worker (`setup-desktop-dashboard`) die Registrierung.
3. Workflow erstellt Work-Branch, ruft `update-status` mit Preflight-Daten (Projekt, UI5-Version, Baseline-Findings, Branch-Namen).
4. HTTP-Server startet auf `:3001`, öffnet Browser. Die UI pollt `/api/status` alle 0,6 s (Browser hat keinen Push).
5. Pro Phase: Workflow ruft Skills, committet, pusht `update-status` mit Phasen-Fortschritt. Dashboard zeigt Live-Timer, Stepper, Finding-Zähler.
6. Nach jeder Phase: Verification Gate (Tests). Ergebnis wird als `gateStatus`/`gateTestsPassed`/`gateTestsTotal` gepusht.
7. Am Ende: `status:"completed"` + `deferredIssues`. Completed-Screen zeigt Phasen-Summary, Report-/Issues-Links.

> **Zwei Server-Rollen in der CLI (nicht verwechseln):** (1) der **HTTP-Server** auf `:3001` (`node main.js`, vom Skill pro Lauf gestartet) liefert nur die Browser-Seite; (2) der **stdio-MCP-Server** `ui5-modernization-dashboard` (`node main.js --stdio`, einmalig per `claude mcp add` registriert) liefert die Tools, die der Agent aufruft (`update-status`, `get-status`, `resume-app`, …). Der Status-Push läuft in der CLI wie im Desktop über `update-status` (MCP), daher ist Rolle 2 zwingend registriert — sonst bleibt das Dashboard stumm.

### Modernisierung starten (Claude Code Desktop)

1. Skill prüft ob Dashboard-Server in `claude_desktop_config.json` registriert ist.
2. Falls nein: `setup-desktop-dashboard`-Tool aufrufen → kopiert Runtime nach `~/Library/Application Support/UI5 Modernization Dashboard/<profile>/runtime/`, registriert MCP-Server in Config, launchd-Helper wartet auf User-Quit und öffnet Claude neu (mit vorbereitetem Fortsetzungs-Chat, wenn `projectPath`/`resumeContext` übergeben wurden). Gibt das Tool `configured` zurück, ist der Server schon registriert → **kein** Neustart, direkt weiter.
3. **Wichtig:** Server muss in `claude_desktop_config.json` stehen (nicht nur in Plugin-`.mcp.json`), sonst rendert der Host kein Widget. Plugin-`.mcp.json` darf den Dashboard-Server **nicht** zusätzlich registrieren (Duplicate = Widget bricht).
4. `open-dashboard` öffnet das Widget. Status-Updates laufen über `update-status` (MCP-Tool, kein HTTP).

### User stoppt den Lauf

1. Agent ruft `stop-status` mit optionalem `reason` → `status:"stopped"`, Fortschritt bleibt erhalten.
2. Dashboard zeigt Stopped-Screen mit bisherigen Phasen und Stop-Grund.
3. Reset-Button im Dashboard oder `reset-app`-Tool: verwirft uncommitted Changes (`git checkout . && git clean -fd`), wechselt auf Original-Branch, Dashboard auf idle.

### User pausiert & resümiert den Lauf (CLI)

Pause ist ein *resumbarer* Hold (im Gegensatz zum Stop): derselbe Lauf soll genau hier weitergehen.

1. Pause-Button → `request-pause` setzt `pauseRequested:true` (Status bleibt `running`). Der Agent sieht das Flag im Rückgabewert seines nächsten `update-status`.
2. Am nächsten sicheren Checkpoint pusht der Agent `sessionId`, ruft `pause-status` (`status:"paused"`) und **beendet den REPL-Prozess**. Das Beenden ist nötig, damit `claude --resume` dieselbe Session lädt statt eine Kopie abzuspalten.
3. Dashboard zeigt den Paused-Screen mit **Resume**- und **Stop**-Button.
4. Resume-Button → `resume-app` (CLI: via `POST /api/resume-app`). Der Server spawnt `claude --resume <sessionId>` in einem neuen Terminal (macOS). Der wiedererweckte Agent liest den State neu, pusht `status:"running"` (der `paused → running`-Übergang erhält `startedAt`/Fortschritt) und setzt ab `currentPhase` fort — ohne die Verifikations-Modus-Frage erneut zu stellen.
5. Hängt der fortgesetzte Lauf an einer Permission-Abfrage im Terminal, pusht der Agent `resumeNeedsAttention:true` → der Paused-Screen zeigt einen „needs your attention"-Hinweis; nach sichtbarem Fortschritt wird es wieder gelöscht.

> **Grenzen:** Nur CLI/Browser-Dashboard (`standaloneMode`) und nur macOS (osascript/Terminal). Im Desktop-Widget ist `resume-app` ein No-Op mit Hinweis „continue from the chat". Resume läuft immer in einem **neuen** Terminal-Fenster — „gleiches Fenster" ist nicht umgesetzt (es bräuchte Claude Codes privaten, undokumentierten Messaging-Socket; bewusst verworfen zugunsten des stabilen `--resume`-Spawns).

### User will Reset nach Abschluss

1. `reset-app`-Tool aufrufen (oder Reset-Button im Dashboard).
2. Tool liest `originalBranch`/`workBranch`/`projectPath` aus State, räumt Working Tree auf, wechselt Branch (oder entfernt den Worktree, falls `projectPath` ein Git-Worktree ist).
3. Optional: `removeWorkBranch: true` löscht den Work-Branch.
4. **Nie manuell** per `git checkout`/`git branch -D` — das lässt modifizierte Dateien auf dem Ziel-Branch liegen.
5. Erfolg schreibt `lastOutcome` in den State → der Idle-Screen zeigt eine reload-feste Bestätigung.

### Auto-Merge nach Abschluss

Drei Fälle nach `status:"completed"`:

1. **Clean** (alle Gates passed, 0 deferred, 0 remaining): Agent ruft `merge-app` automatisch → `git merge --no-ff` vom Work-Branch in Original-Branch. Merge-Commit enthält Zusammenfassung. Dashboard zeigt Erfolg, Reset-Button wird zu "Clear dashboard".
2. **Deferred Issues** (Gates OK, aber Review-Items): Kein Auto-Merge. Dashboard zeigt Warn-Hinweis + Merge-Button. User entscheidet nach Review.
3. **Gate failed**: Merge blockiert. Dashboard zeigt Fehler-Hinweis. Reset oder manuelle Behebung nötig.

## Bauen & Starten

```bash
npm run build     # vite (UI → dist/) + tsc (Server → dist-server/)
node dist-server/main.js            # HTTP-Server auf :3001 — nur für die Browser-Anzeige (CLI)
node dist-server/main.js --stdio    # stdio-/MCP-Server (Claude Desktop)
npm run dev       # watch-Build + tsx-Server (Entwicklung)
npm run bundle    # vite UI + esbuild: Server zu EINER dist-server/main.js (Deps inline, kein node_modules)
npm run deliver   # bundle + Artefakte nach plugins/ui5-modernization/dashboard/ kopieren (nach jeder Änderung ausführen)
```

`dist/` und `dist-server/` sind gitignored — nach einem frischen Checkout muss
erst gebaut werden. UI-Deps (für den Build): `@ui5/webcomponents`,
`@ui5/webcomponents-fiori`, `@ui5/webcomponents-icons`, `@ui5/webcomponents-theming`,
`@ui5/webcomponents-base`. Laufzeit-Deps (für den Server): express, cors, marked, zod,
@modelcontextprotocol/*.

## Integration & Auslieferung

### Plugin-Auslieferung

Die Quelle ist `apps/ui5-modernization-dashboard/`. Der Server wird per esbuild zu **einer** Datei gebündelt (`dist-server/main.js`, ~2,5 MB, alle Deps inline). Die UI wird per Vite zu einer Single-File-HTML gebündelt (`dist/mcp-app.html`, ~1320 KB, JS+CSS inline). Beides wird per `npm run deliver` nach `plugins/ui5-modernization/dashboard/` kopiert und dort committet.

```
plugins/ui5-modernization/
├── .mcp.json                    # NUR chrome-devtools, NICHT dashboard
├── dashboard/
│   ├── dist-server/main.js      # Gebündelter Server (self-contained, kein node_modules)
│   ├── dist/mcp-app.html        # Gebündelte UI
│   ├── desktop-setup.mjs        # Desktop-Registrierungshelper
│   ├── desktop-setup-worker.mjs # launchd-Worker
│   └── package.json
└── skills/
    └── modernize-ui5-app/SKILL.md
```

**Wichtig:** Die Plugin-`.mcp.json` registriert **nur** `chrome-devtools`, **nicht** den Dashboard-Server. Der Dashboard-Server läuft in der CLI als HTTP-Prozess (vom Skill gestartet, für die Browser-Anzeige) und im Desktop als stdio-Instanz (registriert in `claude_desktop_config.json`). In beiden Fällen pusht der Workflow den Status über das `update-status`-MCP-Tool, nicht über HTTP.

### Server-Instanz im Desktop

Im Desktop gibt es **eine** Instanz des Dashboard-Servers: die **App-Config-Instanz** namens `ui5-modernization-dashboard` (stdio, `…/runtime/dist-server/main.js --stdio`), registriert in `claude_desktop_config.json` durch `setup-desktop-dashboard`. Nur diese Instanz kann Widgets rendern. (Der Host startet sie als Prozess-Paar — Node-Prozess + `disclaimer`-Wrapper —, das ist **eine** logische Instanz, nicht zwei.)

Das Plugin (`.mcp.json`) registriert **nur** `chrome-devtools`, **nicht** den Dashboard-Server; auch `plugin.json` lädt keinen MCP-Server (nur `skills`). Die Dashboard-MCP-Tools (`open-dashboard`, `update-status` etc.) werden ausschließlich von der App-Config-Instanz bereitgestellt.

**Achtung:** Wenn `.mcp.json` den Dashboard-Server **zusätzlich** registrieren würde, entstünden zwei Server-PIDs, und das Widget-Rendering bricht stumm. Deshalb steht der Dashboard-Server **nie** in `.mcp.json`.

> **Verwaiste Alt-Einträge:** In einer über längere Zeit gewachsenen `claude_desktop_config.json` kann zusätzlich ein veralteter HTTP-Eintrag auftauchen (z.B. `ui5-modernization` mit `url: http://localhost:3001/mcp`) — ein Relikt aus der abgeschafften curl-an-`:3001/mcp`-Ära (siehe Changelog 2026-10-29). Er wird von keinem aktuellen Setup-Code geschrieben und gehört nicht zur Soll-Architektur. Maßgeblich ist allein der stdio-Eintrag `ui5-modernization-dashboard`; ein solcher HTTP-Alt-Eintrag kann entfernt werden.

### Desktop-Setup

Das `setup-desktop-dashboard`-Tool (nur macOS, gated durch `enableDesktopSetup`-Flag):

1. Kopiert Bundle-Artefakte nach `~/Library/Application Support/UI5 Modernization Dashboard/<profile>/runtime/`
2. Registriert den MCP-Server-Eintrag in `claude_desktop_config.json`
3. Ein launchd-Helper wartet auf User-Quit und öffnet Claude neu

### Skill-Integration

Der `modernize-ui5-app`-Skill (`SKILL.md`) orchestriert den gesamten Ablauf:
- Startet den HTTP-Server (CLI) oder prüft Desktop-Registrierung
- Pusht Status über `update-status` (MCP-Tool, kein HTTP/curl)
- Nutzt `stop-status` bei User-Abbruch (erhält Fortschritt)
- Nutzt `reset-app` bei Reset (nie manueller Git-Reset)
- Nutzt `merge-app` bei Clean-Run (Auto-Merge); bei Deferred Issues entscheidet der User über das Dashboard
- Dokumentiert alle Tools und wann sie aufzurufen sind

## Changelog

> Neueste zuerst. Ein Eintrag pro nennenswerter Änderung. Format: `### JJJJ-MM-TT — Titel`,
> darunter kurze Stichpunkte. Bei Code-Änderungen gern den Commit-Hash nennen.

### 2026-12-12 — Stepper-Kollaps-Fix: `phases` wird per `id` gemergt, nie mehr ersetzt

Ein realer Modernisierungslauf zeigte den Phasen-Stepper, wie er Kreis um Kreis wuchs (1 nach Phase 1, dann 2, … nie 6), „current phase" hing fest, keine Dauern unter den Kreisen, und die Documentation-Phase fehlte im Stepper **und** in der Abschlusstabelle. Commits `cf6c671` (Fix), `92d0cd4` (vorbestehende Working-Tree-Änderungen), `39bb3f9` (Rebuild). Dreischichtiger Fix, Server ist der tragende:

- **Grundursache:** `writeState` (`server.ts`) mergte jeden `update-status`-Push mit einem flachen Spread (`{ ...existing, ...fields }`), sodass ein eingehendes `phases`-Array das bestehende **komplett ersetzte**. Der Workflow soll auf jedem Push das volle `$PHASES_JSON` mitschicken, aber in jenem Lauf pushte der Agent verkürzte Arrays (nur die geänderte Phase) → jeder Push kollabierte den Stepper und verlor weggelassene Felder (`durationSeconds`, `commit`). Das ist die bekannte „Agent-folgt-Prosa"-Lücke, kein Skill-Textfehler.
- **`server.ts` (Grundfix):** `phases` wird bei Same-Run-Pushes (`!isNewRun`) jetzt **per `id` gemergt** — bestehende Phasen nach `id` indexieren, eingehende Felder überlagern, aber `null`/`undefined` überspringen (damit ein winziger `{id,status}`-Push `commit`/`durationSeconds` nicht ausnullt; echte `0`/`""`/`false` gewinnen), neue `id`s anhängen, nach `id` sortieren. Neue Läufe ersetzen weiterhin ganz. Spiegelt das bestehende „Server besitzt `activityHistory`"-Muster. Grep-Token im Bundle: `allHaveId`.
- **`src/mcp-app.ts` (Gürtel + Hosenträger):** `EXPECTED_PHASES` (die 6 Phasen) + `reconcilePhases()` füllen fehlende Phasen als `pending`-Platzhalter vor `buildStepper`, sodass der Stepper bei einem Live-Lauf immer alle 6 Kreise inkl. Documentation zeigt; „Phase X of 6". No-op, solange `phases` leer ist (Idle-/Früh-Screens unverändert).
- **`SKILL.md` (Konsistenz):** Die Documentation-Phase pusht Phase 6 jetzt `running` → `completed` mit Metriken (Dauer/Commit/Dateien) wie Phase 1, sodass der Completion-Push ein vollständiges 6-Phasen-Array trägt.
- **Tests (`server.test.ts`):** Merge-per-`id` über inkrementelle Pushes; neuer Lauf ersetzt ganz; ein 1-Element-Push erhält die übrigen Phasen. 28/28 grün.
- **Verifikations-Falle:** Der laufende stdio-MCP-Server einer Session bleibt nach `npm run deliver` auf dem **alten** Code, bis die Session neu startet (`get-status` zeigt den alten `serverBuild`). Logik über `npm test` (In-Process-`createServer`) + Bundle-Grep prüfen, nicht am Live-Tool.

### 2026-12-12 — Security-Härtung: Markdown-Sanitizing, Loopback-Bind, Branch-Namen-Guard

Drei Sicherheits-Findings im Dashboard behoben (Commit `4c76172`, Branch `security-fixes-dashboard`, mit nach main gemergt). Betrifft `main.ts`, `server.ts`, `src/mcp-app.ts`, plus `dompurify`/`sanitize-html` als neue Dependencies.

- **Stored XSS:** Report-/Issues-Markdown (aus beliebigen modernisierten Repos) ging via `marked` ungefiltert in `innerHTML` bzw. `res.send`. Jetzt sanitized — `sanitize-html` serverseitig (vermeidet jsdom im Bundle), `DOMPurify` in der Browser-UI (`openMarkdown`) — plus strikte CSP auf der `/files`-Ansicht.
- **Offene HTTP-Fläche:** Der Express-Server band auf `0.0.0.0` mit weit offenem CORS → unauthentifizierte state-mutierende `/api`-Routen im LAN, CSRF/DNS-Rebinding. Jetzt Bind auf `127.0.0.1` (aktiviert zugleich die Host-/Origin-Validierung des Frameworks), CORS auf Loopback-Origins beschränkt.
- **git-Argument-Injection:** Branch-Namen aus dem State flossen ohne `--`-Separator als Positional-Args in `git`. Jetzt `isValidBranchName()` (lehnt option-artige/malformede Namen ab) + `--` vor Branch-/Pfad-Operanden in `reset-app`/`merge-app`. Regressionstest ergänzt.

### 2026-12-07 — Theme folgt dem Host: prefers-color-scheme im Browser, Host-Context im Desktop

Alle UI-Farben (Hintergrund, Text, Borders, Surfaces) verwenden ausschließlich SAP-Theme-Variablen (`--sapBackgroundColor`, `--sapTextColor`, `--sapGroup_TitleBorderColor` usw.); keine hardcodierten Farbwerte mehr außerhalb der `:root`-Fallbacks. Das initiale Theme im Standalone/Browser-Modus folgt jetzt `prefers-color-scheme` statt immer `sap_horizon_dark` zu setzen. Ein `matchMedia`-Listener zieht bei OS-seitigem Wechsel nach, schweigt aber im Desktop-Modus (`body.desktop`). Im Desktop bleibt `handleHostContext` maßgeblich.

### 2026-12-05 — Working-Tree-Status wird beim Start befüllt

Das bereits verdrahtete Header-Feld `workingTreeStatus` (Schema + UI vorhanden, aber nie gepusht → zeigte immer `—`) wird jetzt im `stage:"started"`-Push der `modernize-ui5-app`-Skill gesetzt: ein einmaliges `git status --porcelain` auf dem Originalbranch liefert `clean` bzw. `dirty (N files)`, das die UI grün bzw. orange einfärbt. Reine Skill-Änderung, keine Server-/Schema-Anpassung.

### 2026-12-04 — Pause/Stop/Resume: Label-Lebenszyklus, verlässliche Stop-Bestätigung, Activity-Einträge

Kosmetische Nacharbeit am Feedback-Label (`#dashboard-action-status` / `#completed-action-status`, geschrieben über `setActionStatus`) und am Paused-Screen, plus ein Robustheits-Fix für die Stop-Bestätigung. Commits `16ca4ab`, `c780517`, `116d6b8`, `f41305a`. Überwiegend Frontend (`mcp-app.ts`); die Activity-Einträge sind reine Skill-Anweisungen (bestehende `activityEvent`-Mechanik).

- **Resume-Erfolgs-Label clearet sich jetzt (`16ca4ab`).** `setActionStatus` bekam optionale `{ autoClearMs, clearOnPhaseChange }` + einen `clearActionStatus()`-Helper. Das Resume-Label verschwindet nach **10 s ODER beim nächsten Phasenwechsel** (je nachdem was zuerst kommt) statt bis zum Lauf-Ende stehenzubleiben. Phasenwechsel wird in `applyState` über einen Modul-`currentRenderedPhase`/`actionStatusPhase`-Abgleich erkannt; nur Labels mit `clearOnPhaseChange` sind phasen-gebunden.
- **Stop-Bestätigung mit Doku-Hinweis (`16ca4ab`).** Beim Agent-Ack (`actionAck:"stop"`) zeigt das Label jetzt, dass vor dem Ende noch der Report geschrieben wird (dauert länger) — bewusst **ohne** Auto-Clear, damit es die Doku-Phase über sichtbar bleibt und auf den Stopped/Completed-Screen überträgt (`setActionStatus` schreibt beide Status-Elemente).
- **Stop-Bestätigung race-frei (`c780517`).** Die abgekürzte Doku-Phase kann sehr kurz sein, sodass `stop-status` `actionAck:null` + `status:"stopped"` fast gleichzeitig zum `actionAck:"stop"`-Push setzt und der 1,5-s-Desktop-Poll das schmale running+ack-Fenster verfehlt — die Bestätigung erschien dann gar nicht. `applyState` feuert sie jetzt **auch**, wenn ein offener Stop direkt auf `status:"stopped"` auflöst (Wortlaut an den Bereits-gestoppt-Fall angepasst).
- **Desktop-Resume-Hinweis poll-persistent (`16ca4ab`).** Im Desktop-Widget (kein Terminal) zeigt der Resume-Klick den „continue from the chat"-Hinweis. Da der Status `paused` bleibt, überschrieb ihn der nächste Poll bisher mit dem normalen Paused-Screen. Ein Flag `desktopResumeHintShown` (gesetzt in `resumeRun`, in `applyState` beim Verlassen von `paused` gelöscht) lässt `renderIdle` den Hinweis (ausgelagert in `showDesktopResumeHint()`) bei jedem Tick neu zeichnen.
- **Lifecycle-Aktionen landen in der Activity (`c780517`, Wortlaut `f41305a`).** Der Agent pusht beim Ack je ein `activityEvent`, sodass Stop („Finalizing the run at your request"), Pause („Pausing at your request") und Resume („Continuing the modernization") in Current Activity + History erscheinen. Der Stop-Event ist zugleich eine **persistente Absicherung** der Stop-Sichtbarkeit — anders als `actionAck` wird er nicht wieder genullt.
- **Classifier-Falle beim Wortlaut (`f41305a`).** Die erste Formulierung des Stop-`activityEvent` („cutting in-flight work before the run ends") ließ den Claude-Code-Permission-Classifier den `update-status`-Push als `[Undermining Oversight]` **blockieren** — womit genau die Stop-Bestätigung ausblieb. Lehre: beschreibende Status-Texte rund um Abbruch/Stop bewusst neutral halten; derselbe Classifier blockiert auch Commits, deren Diff-Kontext solche Prozedur-Prosa zeigt.

### 2026-12-04 — Concurrency-Safety-Net: Start-Prüfung gegen stilles Überschreiben

Der State ist ein **einziger globaler Slot** (`~/.ui5-modernization-dashboard/state.json`). Startete ein zweiter Lauf für ein anderes Projekt, überschrieb sein erster `running`-Push den bestehenden Lauf **still** (`writeState` stuft ihn als `isNewRun` ein) — beide Oberflächen zeigten dann denselben Lauf, und ein `reset`/`merge`-Klick konnte das falsche Repo treffen. Das in Doku/Memory als „umgesetzt" geführte Safety-Net existierte im Code **nicht**; es ist jetzt gebaut (Commit `a70449f`). Siehe `BACKLOG-AND-KNOWN-ISSUES.md §4.1` für die vollständige Einordnung inkl. des noch offenen vollen Multi-Run-Umbaus.

- **Nur Skill-seitig, Server bleibt permissiv.** Neuer **Step 3.5** im `SKILL.md` (vor `reset-status`/erstem `update-status` in Step 4) liest per `get-status` den aktuellen Slot und fragt bei Kollision per `AskUserQuestion`. Bewusst **kein** Hard-Refuse in `writeState`: nur das Skill hat `AskUserQuestion`, und ein Server-Refuse müsste die Resume-/Same-Session-Ausnahmen duplizieren und könnte das Dashboard verklemmen. `writeState`, `reset-status`, `update-status`, `get-status` bleiben verhaltensgleich — **kein neues Tool, kein Schema-Feld**.
- **Exemptions (fallen ohne Frage durch):** `status` idle/stopped/completed/leer; gleiches `projectPath` (Wiedereinstieg); gleiche `sessionId` (derselbe Lauf pusht erneut). Resume (`paused→running`, gleiche Session) durchläuft Step 3.5 nie.
- **Lebendig vs. stale.** Entscheidung aus `startedAt`-Alter + best-effort-Probe (CLI: `curl` gegen :3001; Desktop: kein Port → „unklar"). Schwelle **90 min** als `STALE_RUN_MS`; reine Funktion `isStaleRun(state, opts)` in `state-store.ts` (kein I/O) ist die gemeinsame Quelle der Regel, die die Skill-Prosa kodiert. Drei `AskUserQuestion`-Varianten mit kippendem Empfehlungs-Default (aktiv+jung → *Abbrechen*; alt+kein Lebenszeichen → *Wiederverwenden*; unklar → *Abbrechen*). *Abbrechen* ist ein echter No-op (weder `reset-status` noch `update-status`).
- **Tests (`server.test.ts`):** Unit-Tests für `isStaleRun` (Status-Filter, Schwelle beidseitig, alive-evidence & unparsebares `startedAt` blocken Staleness) + ein `InMemoryTransport`-Test, der die Guard-Effekte belegt (Abbrechen = No-op, Überschreiben = neuer Lauf mit frischem `startedAt`, Resume behält `startedAt`). 25/25 grün.
- Keine Delivery-Artefakte nötig: die neuen Symbole sind test-only, die Runtime (geliefertes `dist-server/main.js`) ändert sich nicht.

### 2026-12-03 — „Waiting for you"-Screen an den Half-/Manual-Gates

In half-autonomous und manual wartet der Lauf am Gate darauf, dass der Nutzer im Chat `continue` tippt — aber das Dashboard blieb auf dem „running"-Screen. Ein echter Lauf ließ das Phase-1-Gate wie einen Hänger aussehen: der Agent hatte keine Anweisung, den Wartezustand zu pushen. Commit `030d181` (Schema, Frontend, Skill + gelieferte Artefakte).

- **Neues Feld `awaitingInput` (`"gate"`|`"phase"`|`null`):** vom Server generisch durchgereicht. Reiner Anzeige-Zustand, kein Back-Channel — der Nutzer macht weiter über den Chat, es gibt keinen Dashboard-Button.
- **Frontend (`mcp-app.ts`):** `applyState` leitet `running` + `awaitingInput` auf einen idle-basierten Warte-Screen um (gleiches Redirect-Muster wie `notStartedYet`, `stopLiveTimer`); neuer `renderIdle`-Zweig mit KeyTask-Illustration + Pause-Icon, Variante „warning", priorisiert vor den übrigen Idle-Zuständen. Texte unterscheiden Gate („Review the gate result…") und Phase („Review this phase…").
- **Skill:** pusht `awaitingInput:"gate"` in **half** (nach den Tests) und `awaitingInput:"phase"` in **manual** nach **jeder Phase außer der Doku-Phase** (Phase 6 hat keinen Wait); beim Fortfahren (`continue`) im nächsten Phasen-Start-Push auf `null` zurückgesetzt. Nie in full-autonomous.
- Delivery-Artefakte (`dist/mcp-app.html`, `dist-server/main.js`) mitgebaut und geliefert, damit das Feature die Runtime erreicht.

### 2026-12-03 — Kosmetische Feinarbeit nach dem End-to-End-Test

Kleinere Korrekturen aus dem ersten vollständigen Desktop-Lauf (Commits `1514843`, `ce66cf6`, `bd4f919`). Rein Frontend, kein Server/Schema.

- **Doku-Viewer-Fehler (`1514843`):** `openMarkdown` zeigt bei fehlgeschlagenem Laden jetzt den **echten Grund** aus dem `get-file`-Tool (z.B. „File not found: …") statt des generischen „Empty response" — plus den Dateipfad, damit der Nutzer die Datei selbst öffnen kann. (Der ursprünglich beobachtete „empty response" kam vom veralteten Desktop-Server-Prozess; Code war korrekt.)
- **Idle-Höhe (`1514843`):** Desktop-Zielhöhe des Idle-Screens 480 → 430 (war leicht zu hoch).
- **„Show full history"-Popup (`1514843`):** `.history-body` max-height `60vh` → `calc(95vh - 96px)` — das Popup nutzt jetzt ~95 % der Höhe statt ~50 %. Betrifft nur das History-Popup, nicht den Doku-Viewer.
- **Completed-Screen eingerückt (`ce66cf6`):** `.completed-wrap` bekommt im Desktop `padding-left/right: 2.5%`, damit der gesamte Endscreen-Inhalt (Stats, Phasentabelle, Links) nicht die volle Panel-Breite einnimmt. Die Überschrift sitzt außerhalb des Wraps und bleibt full-width. Die frühere Tabellen-Sonderbreite (width:95%) entfiel zugunsten bündiger Einrückung.
- **Phasen-Commits-Liste wächst (`bd4f919`):** Der Activity-Bereich hatte im Running-Screen zwei geschachtelte Scroll-Container — den gewollten äußeren `.activity-scroll` (feste Höhe) und die innere `#phase-commits`-Liste mit eigenem `max-height:160px`. Die feste Höhe der inneren Liste entfällt, sie wächst mit der Phasenzahl; der äußere Container bleibt der einzige Scroller. `overflow-y:auto` bleibt als Notfall-Fallback erhalten (nicht auf `hidden` gezwungen).
- **Activity-Scroll-Höhe:** `.activity-scroll` max-height im Desktop 260 → 220 px, damit der Activity-Bereich in die Panel-Höhe passt und intern scrollt, statt den gesamten Body overflowen zu lassen.

### 2026-12-03 — Pause/Stop/Resume: Klick-Transparenz, Resume-Mehrfach-Spawn-Schutz, Paused-Abfrage

Mehrere zusammenhängende UX-Fixes an der Stop/Pause/Resume-Steuerung (Commits `aeb32d7`, `d38002b`). Am echten Lauf getestet.

- **Ehrliches Agent-Ack (`actionAck`, `aeb32d7`):** Neues nullable Feld `actionAck` (`"pause"|"stop"`), das der **Agent** setzt, sobald er einen Stop/Pause-Request liest — das ehrliche „gesehen"-Signal, getrennt vom `*Requested`-Flag, das der Button setzt. Der Ack-Push ist jetzt **erster Schritt** beider Prozeduren (Stopping early / Pausing) im Skill, nicht nur in der Vorrede (die der Agent übersprang). Server löscht `actionAck` beim Finalisieren.
- **Klick-Transparenz zweistufig (`d38002b`):** Beim Klick „Pause/Stop angefordert — gesendet…", sobald der Agent `actionAck` pusht „…vom Agenten bestätigt". Sichtbar im **Running-Screen** über ein neues `#dashboard-action-status` (vorher landete das Feedback im versteckten Completed-Element); `setActionStatus` schreibt beide.
- **Resume-Mehrfach-Spawn-Schutz (`d38002b`):** Jeder Resume spawnt `claude --resume`. Client-Guard `resumeInFlight` (Button synchron sperren, poll-persistent) + **Server-Cooldown** in `resumeApp` (`RESUME_COOLDOWN_MS` 30 s, In-Memory) — alle Fenster teilen denselben Server-Prozess, daher blockiert ein Timestamp einen zweiten Spawn auch über mehrere Fenster. Synchroner Check vor jedem await; isolierter Logiktest: 2 gleichzeitige Calls → 1 Spawn.
- **Paused-Screen Stop-Abfrage (`d38002b`):** „Stop run" zeigt jetzt dasselbe Bestätigungs-Popover wie der Header-Stop (vorher sofortiges Stoppen) und weist darauf hin, dass ein Stop aus der Pause **keine** Doku schreibt (ein pausierter Lauf hat noch keine; dafür resumen und aus dem laufenden Zustand stoppen).
- **Poll-Persistenz-Fix (`d38002b`):** `setIdleMessage` leerte `#idle-action` bei jedem Poll und zerstörte den Paused-Aktionsblock (inkl. offenem Popover); neues `keepAction`-Flag lässt den selbstverwalteten Block in Ruhe.

### 2026-12-03 — Desktop-Widget: iframe-Höhen pro Screen, Browser-Idle, stabile Illustration, Scrollen

Mehrere zusammenhängende UI-Fixes, damit Browser und Desktop-Widget denselben, konsistenten Stand haben. Py-Höhenwerte (480/760/260) sind am echten Desktop justierte Startwerte.

- **iframe-Höhe pro Screen (`311200a`, `mcp-app.ts`):** Der frühere Ansatz, die *Inhaltshöhe* zu messen (`0a07aa3`), war der falsche Hebel — er kämpfte mit dem Desktop-`flex:1`-Füll-Layout und blieb nach einem Push hängen. Ersetzt durch feste, pro Screen angeforderte **iframe-Höhen** via `sendSizeChanged({height})`: `idle 480`, `running`/`completed 760`, gedeckelt an `HostContext.maxDimensions.maxHeight`. Angefordert nur bei echtem Screen-Wechsel (`lastSizedScreen`-Guard), nicht pro Poll.
- **Pulsieren pro Poll behoben (`114350d`, `mcp-app.ts`):** `showScreen` läuft bei jedem Poll (~1,5 s); ohne Guard wurde jedes Mal ein identisches `sendSizeChanged` gesendet und der Host relayoutete sichtbar (Panel „pulste"). Guard: nur bei tatsächlichem Screen-Wechsel senden.
- **Browser-Idle-Scroll + Illustration (`311200a`):** `.idle-wrap min-height:100vh` entfernt (verursachte unnötigen Browser-Scrollbalken + verfälschte Desktop-Messung); stattdessen `.app` als Flex-Spalte, Idle-Screen `flex:1`. Die `ui5-illustrated-message` stand auf `design="Auto"` → timing-abhängige Größe, die bei bloßem Reload zwischen klein/groß sprang → fest auf `design="Scene"` (Browser) bzw. `design="Dialog"` (Desktop, kleiner).
- **Flüssiges Scrollen (`36ba212`, `mcp-app.css`):** Der Scroll-Fallback `.screen { max-height:100vh; overflow-y:auto }` galt für alle Hosts und erzeugte im Browser einen zweiten, fenstergroßen inneren Scroll-Container (ruckeliges „scroll chaining“). Auf `body.desktop` eingegrenzt (ohne `max-height`) — Browser scrollt wieder nativ am Fenster.
- **Scrollbare Activity-Card (`f56cacb`, `mcp-app.html` + `mcp-app.css`):** Bei viel current-activity-Inhalt wurde unten abgeschnitten. Neuer `.activity-scroll`-Wrapper um current-activity + detail + git + commits; „Show full history" als festes Geschwister darunter; Header bleibt fest (separates geslottetes `ui5-card-header`). Da ein `flex:1`-Chain die geslottete `.activity-body` durch die `ui5-card`-Shadow-Ebenen **nicht** erreicht (gemessen), bekommt `.activity-scroll` im Desktop eine explizite `max-height` (260px) + `overflow-y:auto` statt flex. Browser: kein erzwungener Scroll, Card wächst natürlich.
- **Zwei getrennte Host-Rulesets** (Browser `body:not(.desktop)` vs. Desktop `body.desktop`) statt Abstraktion — die Host-Layouts (Fenster besitzt Höhe vs. iframe-Höhe wird angefordert) sind zu verschieden.

### 2026-12-02 — Doku bei vorzeitigem Abbruch + Stop/Pause-Prozeduren geschärft

Workflow-/Skill-seitig (`plugins/ui5-modernization/skills/modernize-ui5-app/SKILL.md`, Commit `0f93d8a`). Am echten Lauf verifiziert: ein nach einer Phase gestoppter Lauf schreibt Report + Issues und das Dashboard verlinkt sie im Stopped-Screen.

- **Problem:** `MODERNIZATION-REPORT.md` + `MODERNIZATION-ISSUES.md` wurden nur in Phase 6 nach einem *vollständigen* Lauf geschrieben → ein vorzeitiger Stop/Abbruch verlor sie (gerade die deferred-findings-Liste, das wertvollste Artefakt).
- **Fix:** Wiederverwendbare Prozedur **„Abbreviated documentation pass (early exit)"** — schreibt beide Artefakte im erreichten Teilstand, Zahlen aus `$PHASES_JSON` abgeleitet (nicht aus den beim frühen Exit ungesetzten `$FIXED_TOTAL`/`$DEFERRED_JSON`), plus ein **„Work performed"-Abschnitt** aus der Dashboard-`activityHistory`. Committet die zwei Dateien **vor** dem finalen `stop-status`-Push (gespiegelt vom Normal-Phase-6), und pusht `reportPath`/`issuesPath` via `update-status`, damit der Stopped-Screen die Links zeigt (die `linkCard`-Logik dort war schon vorbereitet).
- **Austrittspfade sauber getrennt:** Stop (definitiv) → Doku; Kontext-knapp-Abbruch → Doku (statt „skip documentation"); **Pause schreibt bewusst keine Doku** (resumierbar → der echte Phase 6 überschriebe sie); Non-interactive bleibt ein bewusster Skip (kein Dashboard-Ziel).
- **Stop/Pause-Checkpoints geschärft:** Ein Stop wird am nächsten Checkpoint befolgt statt erst nach Phasenende (beobachteter Bug: test-starter lief weiter, Phase 1 wurde fertig, bevor gestoppt wurde).
- **Verifiziert (echter Lauf):** Stop und Pause funktionieren als Interaktion — der Klick kommt zügig beim Agenten an, der Lauf hält am nächsten Checkpoint, und Stop schreibt die Doku. Offene Detail-Punkte (separat, nicht Teil dieses Eintrags): Resume auf dem Desktop; Transparenz des Klick-Eingangs (nur „pause requested" sichtbar); fehlende „wirklich abbrechen?"-Abfrage beim Stop-Button auf dem Paused-Screen.

### 2026-11-27 — Architektur- & Datenfluss-Abbildung neu gezeichnet (zwei getrennte Diagramme)

- **Nur Doku.** Das alte, unübersichtliche ASCII-Diagramm (das Architektur und Datenfluss
  vermischte) durch **zwei** von Grund auf neue, box-basierte Abbildungen ersetzt.
- **Abbildung 1 „Die drei beweglichen Teile"** (statische Architektur): die zwei Welten klar
  getrennt — **CLI/Browser = zwei Node-Prozesse** aus demselben `main.js` (stdio-MCP +
  HTTP :3001), **Desktop = ein Prozess** (stdio-MCP, der zusätzlich das iframe-Widget aus der
  UI-Resource `ui://…/mcp-app.html` rendert). Mit Registrierungsweg (`claude mcp add -s user`
  vs. `claude_desktop_config.json`), Frontend-Varianten und dem, was in Welt B fehlt
  (kein HTTP/:3001, kein Git-Polling).
- **Abbildung 2 „Datenfluss (Status: schreiben & lesen)"**: gemeinsamer Schreibweg oben
  (Agent → `update-status` über MCP in **beiden** Welten → `writeState()` → state.json),
  state.json als einzige Quelle, darunter die Lesewege je Welt. Git-Polling als **Schreib**pfeil
  (5 s, nur CLI/HTTP) klar vom Lesepfeil getrennt; Legende WRITE/READ.
- Inhaltlich sinngemäß wie zuvor, aber präzisiert: der Status-Push läuft in CLI **und** Desktop
  über den MCP-Server (stdio), nie über :3001.

### 2026-11-18 — Completed-Screen: ausklappbare Phasen- & Gate-Zeilen (Detail-Panel)

- **Phasen-Zeilen** (abgeschlossen) sind klickbar und klappen ein Detail-Panel auf — Chevron-Indikator, `role=button`/`tabindex`/`aria-expanded`. Inhalt **rein aus dem State** (kein .md-Parsing): prosanahe Zusammenfassung (`N findings resolved (before → after) across M files in <dur>`), eingesetzte `skills[]`, Commit + Message, und die zu dieser Phase gehörenden `activityHistory`-Einträge (mit `detail[]`-Unterpunkten) als „Activity"-Liste — kommt dem früheren .md-Prosatext nahe, ohne den brüchigen Umweg über die Doku-Datei (das Template garantiert diese Prosa ohnehin nicht).
- **Gate-Zeilen bleiben strukturell unverändert** (Icon, Label, Dauer in der Zeile); nur die frühere inline-`→ gateNote` wandert ins Panel. Eine Gate-Zeile **mit** Note zeigt ein „more…/less"-Label + Chevron und ist ausklappbar; ein problemfreies Gate (keine Note) bleibt schlicht und nicht ausklappbar.
- **Zuordnung activityHistory ↔ Phase:** primär per Text-Präfix `^Phase N`, Fallback über das Zeitfenster der „Phase N … starting"-Einträge. Läufe ohne `activityHistory` (vor dem Feed-Feature) zeigen nur die generierte Zusammenfassung.
- **Poll-robust:** offene Panels leben in einem modullokalen `expandedRows`-Set (`phase:<id>`/`gate:<id>`); `renderCompleted` baut die Tabelle bei jedem 0,6-s-Poll neu, stellt die offenen Panels aber aus dem Set wieder her. Ein delegierter Klick/Enter/Space-Handler auf `#completed-phases` (einmal gebunden) togglet und rendert neu. Verträgt sich mit dem Stat-Highlight (Idee 3), das danach läuft.
- **Panel-Optik:** kein Hintergrund-Kasten — der Inhalt sitzt direkt auf der Card und ist links bündig mit der Phasenbezeichnung (inneres Links-Padding 0; die Panel-Zelle beginnt ohnehin an der Phasen-Spalte). Das Panel nutzt die Tabellenbreite (`grid-column: 2 / 7`, bis zur Duration-Spalte); Chevron minimal nach links gerückt.
- Rein Frontend — kein Server/Schema/Skill. Tests 21/21 grün; in-browser über chrome-devtools verifiziert (Phasen-Panel, Gate-Note + „more…", mehrere offen, Poll-Überleben, Tastatur, Ausrichtung/Breite).

### 2026-11-17 — Completed-Screen: Stat-Kachel highlightet die Phasen-Spalte

- **Gimmick:** Klick auf eine Stat-Kachel (findings resolved / files changed / commits) lässt die zugehörige Spalte in der Phasen-Tabelle ~3 s aufleuchten, dann verschwindet es wieder. „findings remaining" (Stopped-Fall) ist nicht klickbar (keine eigene Spalte).
- **Umsetzung (`src/mcp-app.ts`/`.css`):** Kacheln mit `data-stat` + klickbar/fokussierbar; Zellen-Spans mit `data-col`. Modullokaler `highlightedStatCol` + `statHighlightPhase` (`on`/`fading`) + 3-s-Timer; `flashStatColumn` setzt, `applyStatHighlight` wendet an. Delegierter Klick/Enter/Space-Handler auf `#completed-stats` (einmal gebunden). **`applyStatHighlight()` läuft am Ende von `renderCompleted`** erneut, damit das Highlight (und der Fade-Zustand) den 0,6-s-Poll-Re-Render überlebt (sonst würde es in <1 s weggewischt / der Fade würde springen).
- **UI5-Table-Styling-Falle (wichtig für künftige Arbeit, in-browser verifiziert):** Die `ui5-table`/`ui5-table-cell`-Zellen defeaten `background` **und** `outline` (slotted Span *und* Zelle, sogar inline mit `!important`), und ein *outset* `box-shadow` wird am Zellenrand abgeschnitten (`overflow:clip`, 0 Padding). Was zuverlässig paintet und nicht geclippt wird: ein **`inset` box-shadow** mit großem Spread — er füllt den Span von innen. Das Highlight ist daher ein **solider amber Fill** (`inset 0 0 0 999px --sapCriticalElementColor`), der Text in der Tabellen-Hintergrundfarbe (`--sapGroup_ContentBackground`) für vollen Kontrast, plus `font-weight`.
- **Fade-out statt abruptem Ende:** Nach dem 3-s-Halten geht das Highlight in die `fading`-Phase (Fill-Spread → 0, Farbe → transparent über 0,3 s Transition), erst dann werden die Inline-Styles entfernt. Die Phase steuert `applyStatHighlight`, damit der Fade einen Poll-Re-Render übersteht.
- Rein Frontend — kein Server/Schema. Tests 21/21 grün, in-browser über chrome-devtools verifiziert (Klick → Fill, überlebt Poll, Fade-out + Klären nach 3 s, Spaltenwechsel, Tastatur).

### 2026-11-16 — CLI-Registrierung: Auto-Mode-Self-Modification-Block + Zustimmungsfluss

- **Befund:** In einem echten Lauf (Server nicht registriert) blockte der Auto-Mode-Klassifikator `claude mcp add -s user` unter **„Self-Modification"** — der Agent ändert seine eigene User-Config, und die Zustimmung des Users („Dashboard im Browser zeigen") hatte die Registrierung nicht konkret benannt. Frühere Läufe blockten nur deshalb nicht, weil der Server schon registriert war (der „already registered"-Zweig ruft `claude mcp add` nie auf); diesmal war er zu Testzwecken entfernt — genau die Erstlauf-Situation eines echten Endnutzers.
- **Verifiziert (`claude auto-mode defaults`):** „Self-Modification" ist ein **`soft_deny`**, kein `hard_deny` — also durch **expliziten User-Intent klärbar** („must name that this specific permission/consent change is wanted"). Es gibt **keinen** plugin-mitlieferbaren Weg, das für den Endnutzer vorzuautorisieren (keine Plugin-Permissions/Settings/Hooks vor dem Klassifikator). Der Klassifikator ist als nicht-deterministisch zu behandeln.
- **Fix (`SKILL.md`, nur Text):** (1) Die CLI-Dashboard-Frage (Step A) und ihre **Yes**-Option **benennen jetzt die MCP-Registrierung** explizit, plus ein Klartext-Satz davor — damit die Auswahl des Users die Aktion benennt. (2) Step 2b bekam einen dreistufigen **Zustimmungs-Notanker**, falls der Block trotzdem kommt: a) Agent fragt und benennt die exakte Aktion → User „yes" → Retry; b) sonst führt der User den fertigen `! claude mcp add …`-Befehl selbst aus (umgeht den Self-Modification-Check, da der User ausführt); c) nur bei Ablehnung `DASHBOARD=false`. Kein Umgehen des Klassifikators auf anderem Weg (ausdrücklich verboten).
- Rein Skill-Text — kein Server/UI/Schema. Kein Build nötig.

### 2026-11-16 — Ausklappbare Datei-Liste + mehr Aktivitäts-Pushes

- **Git-Datei-Liste ausklappbar (`src/mcp-app.ts`, `renderGitActivity`):** Das statische „+N more" ist jetzt ein klickbarer Button, der die volle Liste zeigt bzw. wieder auf die ersten 5 einklappt („show less"). Zustand in `gitFilesExpanded`; `data-sig`-Idempotenz, damit der 0,6-s-Poll den Klick nicht zurücksetzt; Klick-Handler per Delegation am stabilen `#git-activity`-Container (überlebt die `innerHTML`-Neuschreibungen). Im Voll-Zustand ist der Container scrollbar gedeckelt (`.git-activity-expanded`). Rein Frontend — die Daten (`gitActivity.modifiedFiles`) lagen schon vollständig im State.
- **Mehr & reichere Aktivitäts-Pushes (`SKILL.md`):** Die gestern eingebaute `activityEvent`-Mechanik wird jetzt an echten Phasen-Pushes genutzt (repräsentativ, nicht flächendeckend): Phase-3-Parallel-Batch und Phase-2-manifest listen ihre Sub-Agenten/Regeln als `detail[]`. Lücken geschlossen: Ankündigung vor dem Autofix-/Linter-Lauf und vor dem Phase-4-Regressionscheck; Phase 4 bekam Zwischen-Pushes (vorher zwischen Start und „complete" stumm). Push-Regel geschärft: **lange Operationen (Linter, Test-Gate, Sub-Agent-Batch, Commit) VOR dem Start ankündigen**, nicht erst danach berichten.
- **Sub-Agent-Fehlverhalten dokumentiert, nicht gefixt:** In einem echten Lauf meldete der `modernize-test-starter`-Sub-Agent „already done", ohne Dateien zu ändern (Modell-Fehlurteil, kein Skill-Bug — Skill verifiziert sauber). Der Haupt-Agent fing es per Linter-Check ab. Härtung ist ein separates Thema.
- **Tests:** unverändert 21/21 grün (keine Server-/Schema-Änderung). Build + deliver.

### 2026-11-16 — Reichhaltige Aktivität: `activityEvent` + Verlauf-Popup

- **Problem:** Im Browser hing das Dashboard gefühlt hinterher und zeigte nur eine karge `currentActivity`-Zeile (oft eine Datei-Litanei oder „Phase 1 running"). Gewünscht: das, was der Agent ohnehin im Chat sagt („starte diese 3 Sub-Agenten mit diesen Aufgaben"), auch im Dashboard — strukturiert + als abrufbarer Verlauf.
- **Datenmodell (`state-schema.ts`):** zwei neue Felder. `activityEvent` (**input-only**, `{text, detail?}`) — der Agent pusht EIN kleines Ereignis. `activityHistory` (**server-verwaltet**, newest-first, Cap 50) — der Verlauf.
- **Server (`writeState`, `server.ts`):** Aus einem `activityEvent`-Push setzt der Server `currentActivity=text`, hängt `{ts,text,detail}` vorne an `activityHistory` an (gedeckelt) und verwirft `activityEvent` (nie persistiert). `activityHistory` wird nie aus dem Patch übernommen (server-owned) und bei neuem Lauf geleert. Ein winziger Push erzeugt also „now"-Zeile + Verlaufseintrag zugleich; kein vom Agenten gepflegtes Array, kein Race.
- **Frontend (`mcp-app.html`/`.ts`/`.css`):** „Current activity"-Card um eine Stichpunkt-Liste (`activity-detail` aus `activityHistory[0].detail`) und einen „Show full history"-Link erweitert. Neues History-Overlay (spiegelt das Markdown-Overlay-Muster, kein neues Dialog-Widget) listet den Verlauf newest-first mit Zeitstempeln. Render idempotent (`data-sig`), Popup nur bei offenem Zustand aktualisiert.
- **Skill (`SKILL.md`):** neue `activityEvent`-Push-Konvention mit Beispielen (Sub-Agenten-Fan-out, Batch-Ergebnisse, Commit) — reichere Inhalte statt nur häufigerer karger Strings. `activityHistory` nie selbst pushen.
- **Nur Haupt-Agent pusht.** Sub-Agenten-Pushes verworfen: MCP-Server werden nicht an Sub-Agenten vererbt (jede generische Fix-Skill müsste umgebaut werden) und `writeState` ist read-merge-write → parallele Pusher würden sich überschreiben. Der Haupt-Agent kündigt die Batch-Aufgaben vor dem Start an; das Git-Polling zeigt die Datei-Änderungen während des Batches.
- **Tests:** 3 neue (Append/Consume, Server-owned + Cap 50, Reset bei neuem Lauf). 21/21 grün. Build + deliver.

### 2026-11-13 — Browser-Poll auf 0,6 s (mode-abhängig)

- **Hintergrund:** Im Browser/Standalone-Modus gibt es **keinen** Push — `app.ontoolresult` existiert nur im Desktop/MCP-Bridge-Pfad. Updates kamen also nur über den 1,5-s-Poll an → sichtbarer Verzug von gefühlt 1–2 s gegenüber dem Agent-Chat.
- **Fix (`src/mcp-app.ts`):** Poll-Intervall mode-abhängig gemacht: `POLL_DELAY_STANDALONE_MS = 600` (Browser), `POLL_DELAY_MCP_MS = 1500` (Desktop, da der Push ohnehin sofort trägt). Neuer Helper `healthyPollDelay()` liefert den modus-korrekten Wert; alle vormals auf `1500` hartcodierten Backoff-Resets (`reconnect()`, `poll()`-Erfolgszweig) nutzen ihn jetzt, damit ein Reconnect nicht auf 1,5 s zurückspringt. `/api/status` kostet ~1–6 ms, 0,6 s ist also unkritisch.
- **Desktop unverändert** bei 1,5 s — der `update-status`-Push macht engeres Pollen dort überflüssig.

### 2026-11-13 — CLI: Agent registriert den MCP-Server selbst (Step 2b)

- **Problem:** In der CLI war der `ui5-modernization-dashboard`-MCP-Server nur **einmal manuell** eingetragen (`claude mcp add -s user`, auf den Dev-Pfad zeigend). Bei einer frischen Plugin-Installation fehlt der Eintrag → der Agent kann `update-status`/`get-status`/`resume-app` nicht aufrufen, das Dashboard bleibt stumm. Bewusst **nicht** in der Plugin-`.mcp.json` (Duplikat = zwei PIDs = Desktop-Widget bricht). Desktop löst das über den launchd-Worker (`setup-desktop-dashboard`); die CLI hatte kein Pendant.
- **Fix (`SKILL.md`, neuer Step 2b, nur CLI):** Findet der Agent keinen `ui5-modernization-*`-MCP-Server (`claude mcp list`), registriert er ihn selbst — `claude mcp add ui5-modernization-dashboard -s user -- node <bundle>/dist-server/main.js --stdio`. Pfad wie in Step 1 aufgelöst (bevorzugt die plugin-ausgelieferte Kopie, sonst der Dev-Build); `CLAUDE_PLUGIN_ROOT` ist im Agent-Shell nicht verlässlich gesetzt, daher per Dateisystem-Probe. Idempotent (nie ein zweiter Eintrag).
- **Kein CLI-Hot-Reload → Auto-Relaunch:** Die CLI liest MCP-Config nur beim Session-Start; `/mcp` lädt keine neuen Server, `/reload-plugins` nur Plugin-gebündelte. Ein frisch registrierter Server ist in derselben Session also unbenutzbar. Deshalb **relauncht** der Agent nach der Registrierung automatisch in eine frische Session (Fortsetzungs-Chat, dasselbe Muster wie Dashboard-Resume): `osascript` öffnet ein neues Terminal mit `claude "<Skill neu starten, Dashboard auto-bejaht>"`, die aktuelle Session wird beendet. Nur beim allerersten Lauf nach frischer Installation; danach entfällt der Relaunch.
- **Klarstellung der zwei CLI-Server-Rollen** im Szenario „Modernisierung starten (CLI)": HTTP-Server (:3001, nur Browser-Seite) vs. stdio-MCP-Server (die Tools).

### 2026-11-13 — One-Click-Resume für pausierte Läufe (CLI)

- **Resume-Button funktioniert jetzt (vorher Platzhalter).** Ein Klick auf dem Paused-Screen setzt einen pausierten Lauf fort, indem der HTTP-Server `claude --resume <sessionId>` in einem neuen Terminal spawnt — dieselbe Session läuft ab der pausierten Phase automatisch weiter, ohne dass der User im Chat tippen muss. **Nur CLI/Standalone + macOS;** im Desktop-Widget ein No-Op mit „continue from the chat"-Hinweis.
- **Neue State-Felder** (`state-schema.ts`): `sessionId` (das `claude --resume`-Ziel, vom Skill bei Start und beim Pausieren gepusht — nie ein Token), `resumeRequested` (Button-Signal), `resumeNeedsAttention` (Permission-Stall-Hinweis). Gleiche Felder im `ModernizationState`-Interface (`src/mcp-app.ts`).
- **`resumeApp()`-Helper + `resume-app`-Tool** (`server.ts`, nach dem `resetApp`/`mergeApp`-Muster): prüft `status:"paused"` + macOS + gültige `sessionId` (validiert gegen sicheren Zeichensatz vor dem Shell-Spawn), staget den Fortsetzungs-Prompt in einer Temp-Datei (umgeht Quoting), spawnt via `osascript`, löscht `resumeRequested`. Lässt `status:"paused"` — der `writeState`-Resuming-Branch (`paused → running`) erhält `startedAt`/Fortschritt.
- **REST:** `POST /api/resume-app` (`main.ts`, analog zu `/api/reset-app`). Frontend: echter `resumeRun()` über die `callAction`-Dual-Dispatch; Desktop-No-Op hinter dem `standaloneMode`-Guard; „needs your attention"-Hinweis auf dem Paused-Screen bei `resumeNeedsAttention`.
- **Skill (`SKILL.md`):** erfasst `CLAUDE_CODE_SESSION_ID` bei Laufstart (+ Temp-Datei); neue **Pausing**-Prozedur (sessionId pushen → `pause-status` → **REPL beenden**, damit `--resume` die eine Session lädt statt eine Kopie); neue **Resuming**-Prozedur (State neu lesen, `running` pushen, ab `currentPhase` weiter, Modus nicht erneut fragen).
- **„Gleiches Fenster" bewusst verworfen:** Research ergab, dass Pause den Agenten nicht killt (REPL bleibt leben), aber es gibt keinen stabilen/dokumentierten Weg, einen laufenden Vordergrund-REPL von außen zu füttern — der Messaging-Socket (`/tmp/cc-socks/<pid>.sock`) spricht ein privates, undokumentiertes Protokoll, und `attach`/`logs` greifen nur bei `--bg`-Sessions. Daher der stabile `--resume`-Spawn im neuen Fenster.
- **Tests:** 4 neue (sessionId round-trips, resume-app verweigert wenn nicht paused / ohne sessionId, resume-app ist Non-UI-Tool). 18/18 grün. `npm run deliver` ausgeführt.

### 2026-11-11 — Komplette Sprach-Umstellung auf Englisch

- **Alle nutzer-sichtbaren Strings der MCP-App und des Skills sind jetzt Englisch** (Commit `dbb4777`): Idle-Screen-Titel/-Beschreibungen aller Zustände, Inline-Confirm-Dialoge inkl. „Cancel"-Button, Verbindungs-/Fehlermeldungen, der Default-Stop-Grund, das Datums-Locale (`de-DE` → `en-US`), die `desktop-setup`-Meldungen samt Fortsetzungs-Chat-Prompt, sowie im Skill die `AskUserQuestion`-Fragen/-Optionen (`Ja`/`Nein` → `Yes`/`No` samt aller nachgelagerten Code-Referenzen), `echo`-Ausgaben und die Status-Strings in den `push_status`-Beispielen.
- **Auch Code-Kommentare und Testdaten übersetzt.** Das einzelne `ä` im `desktop-setup`-Test-Pfad bleibt bewusst als Nicht-ASCII-Encoding-Testfall.
- **Nicht angefasst:** die deutschen Zod-Locale-Strings im Server-Bundle sind toter Code (Zod bündelt alle Sprachen; zur Laufzeit ist immer Englisch aktiv, da keine Locale registriert wird) und diese Dokumentation (bewusste Ausnahme — bleibt Deutsch).

### 2026-11-11 — Früh-Zustände (`stage`) + Reload-/Tab-robustes Rendern

- **Explizites `stage`-Feld (`"started"`/`"linting"`)** (Commit `b6572b1`): Der Skill pusht `stage:"started"` zusammen mit `open-dashboard` (vor dem Linter) und `stage:"linting"` direkt vor der Baseline — so kann das Dashboard „Modernisierung gestartet" eindeutig von „Linter läuft" unterscheiden, statt aus `currentActivity` zu raten. Der Server verwirft `stage`, sobald die erste `phases`-Liste ankommt.
- **Alle Init-/Pre-Fetch-Pfade laufen über `applyState`:** Ein Reload während der Früh-Phase landet nicht mehr auf einem leeren Running-Screen, sondern wählt den korrekten Früh-Screen.
- **Completed-Transition abbrechbar:** Ein neuer Lauf überschreibt den alten Completed-Screen nicht mehr durch einen hängenden 1,5-s-Timer.
- **Idle-Flash entfernt:** Der „started"-State wird gepusht, bevor die Ansicht geöffnet wird (Reihenfolge im Skill umgestellt).
- **Tests:** neuer stage-Lifecycle-Test. 10/10 grün.

### 2026-11-10 — Idle-Screen-Upgrade, worktree-aware reset/merge, Schema-Diagnose

- **Idle-Screen als genereller Zustands-/Info-Screen (abgeschlossen):** `setIdleMessage` zu einem Varianten-Helper ausgebaut (`neutral`/`success`/`error`/`warning`, Icon + Akzentfarbe via `idle-<variant>`-Klassen, optionaler Action-Button). Neue `renderIdle(state)`-Funktion mit Prioritätslogik deckt alle Zustände ab: „keine Modernisierung" (idle), „Modernisierung gestartet"/„Linter läuft" (Früh-Phase), Stale-Run (>24h, mit Reset-Button), Server-nicht-erreichbar, allgemeiner Fehler und Reset/Merge-Bestätigung. Jeder Zustand mit eigener Illustration + Header-Icon. Pausiert-Darstellung vorbereitet (noch kein Server-Status). Browser-Pfad verifiziert.
- **Reload-feste Reset-Bestätigung (`lastOutcome`):** Der Server schreibt nach Reset/Clear `status:"idle"` **plus** ein persistentes `lastOutcome` (`kind:"reset"|"merged-cleared"`, Branch-Namen, Zeitstempel) ins State-Schema. Der Idle-Screen liest das aus dem State statt aus einem client-lokalen Flag — die „App zurückgesetzt"-Meldung überlebt jetzt Reload und zweiten Tab. Ein neuer Lauf (`isNewRun`) verwirft `lastOutcome` automatisch.
- **Worktree-aware `reset-app`/`merge-app`:** Neuer Helper `getWorktreeRoot()` erkennt, ob `projectPath` ein Git-Worktree ist (Desktop „Use worktree"). Reset entfernt dann den Worktree (`git worktree remove`) statt Branch-Wechsel; Merge läuft direkt im Root-Repo (das schon auf dem Original-Branch steht) mit `merge --abort` als Rollback. Normale Checkouts unverändert.
- **Poll-Idempotenz für Reset/Merge-Buttons:** `renderResetButton`/`renderMergeStatus` überspringen das `innerHTML`-Neuschreiben, wenn sich die Render-Signatur (`data-sig`) nicht geändert hat. Verhindert, dass der 1,5-s-Poll den Button unter einem Klick austauscht. Fehlerpfade re-rendern mit `force`.
- **`update-status`-Schema diagnostisch (`superRefine`):** Die „Supply at least one writable field"-Ablehnung listet jetzt empfangene Keys, unbekannte Keys und Korrekturvorschläge (z.B. `phase → phases`, `current_phase → currentPhase`) und erkennt Wrapper-Payloads (`{arguments:{…}}`). Hintergrund: schwächere Modelle trafen Feldnamen/Struktur unzuverlässig und drehten ohne Hinweis Rückversuch-Schleifen; das JSON-Schema des Tools bleibt unverändert.
- **Tests:** reset-app-Tests um `lastOutcome`-Assertions erweitert (reset + merged-cleared). 9/9 grün.
- Commit `d988576`.

### 2026-11-06 — Desktop-Sandbox: tote Buttons + fehlendes Polling

- **Reset/Merge-Buttons tot in Desktop-Sandbox (`39bc1a7`):** `window.confirm`/`alert` sind im sandboxed Desktop-MCP-App-iframe blockiert (liefern `false` ohne Dialog) — die destruktiven Buttons wirkten dadurch funktionslos. Ersetzt durch eine Inline-Confirm-Zeile (`confirmInline`): Button wird gegen „<Frage> [Bestätigen] [Abbrechen]" getauscht, Feedback läuft über die Action-Status-Zeile.
- **Widget pollte nie nach Connect (`0d6f5b6`):** Nach erfolgreichem `app.connect()` wurde das Polling im Desktop-Fall nicht gestartet, wenn der erste `get-status` einen idle/unbekannten State lieferte — spätere Pushes erschienen nie. Jetzt startet Polling in allen Zweigen.
- **Artefakt-Rebuilds** (`689920a`, `edec2ff`) mit passender Build-ID.

### 2026-11-05 — merge-app Tool + Auto-Merge

- **`merge-app`-Tool:** Mergt den Work-Branch via `git merge --no-ff` in den Original-Branch. Validiert Preconditions (Status completed, alle Gates passed, noch nicht gemergt). Merge-Commit enthält Zusammenfassung (Findings, Phasen). Setzt `mergeStatus:"merged"` und `mergedAt`.
- **Drei Merge-Fälle:** Clean-Run → Auto-Merge durch Agent; Deferred Issues → User entscheidet (Merge-Button im Dashboard); Gate failed → blockiert.
- **State-Felder:** `mergedAt` (server-verwaltet) und `mergeStatus` (`"pending"` | `"merged"` | `"skipped"` | `null`) in State-Schema.
- **Frontend:** Merge-Section im Completed-Screen — Erfolgs-Meldung, Warn-Hinweis oder Blockiert-Meldung je nach Fall. Merge-Button mit Confirmation bei Deferred Issues. Reset-Button nach Merge zeigt "Clear dashboard".
- **REST:** `POST /api/merge-app` Endpunkt im HTTP-Modus.
- **`reset-app` erweitert:** Erkennt Post-Merge-State (`mergeStatus:"merged"` auf Original-Branch) und setzt nur Dashboard auf idle.
- **SKILL.md:** Post-Completion Merge-Anweisungen, neuer Call-Site für `merge-app`.
- **Tests:** 4 neue Tests — Merge-Erfolg, Gate-Verweigerung, Doppel-Merge-Verweigerung, Reset nach Merge.

### 2026-11-04 — stop-status, reset-app Tools + Stopped-Screen

- **`stop-status`-Tool:** Markiert den Lauf als `"stopped"` (mit optionalem `reason`), erhält dabei alle Fortschrittsdaten (Phasen, Findings, deferred Issues). Server setzt `stoppedAt`-Timestamp.
- **`reset-app`-Tool:** Setzt die gesamte Modernisierung zurück — verwirft uncommitted Changes auf dem Work-Branch (`git checkout . && git clean -fd`), wechselt auf den Original-Branch zurück, setzt Dashboard auf idle. Behebt den Bug, bei dem modifizierte Dateien beim Branch-Wechsel auf den Original-Branch mitgenommen wurden.
- **Stopped-Variante** im Frontend: Completed-Screen zeigt bei `status:"stopped"` den Stop-Grund, bisherige Phasen und Reset-Button statt Erfolgs-Header.
- **Fullscreen-Logik** im TS bereit (syncs `availableDisplayModes` aus Host-Context), aber Buttons nicht im HTML — blockiert durch 3P Feature-Gate `513873720` (`epitaxyMcpAppPane`). Kommentar im Code dokumentiert Wiederaktivierung.
- **No-Cache Meta-Tags** in `mcp-app.html`.
- **SKILL.md:** `reset-app`-Tool dokumentiert; Agent darf Reset nie manuell per Git machen.
- Commit `efe2261`.

### 2026-11-03 — Dashboard Rebuild (sauberer Neuaufbau)

- **Anlass:** Aufgeschichtete Änderungen (teils von anderem Agenten) machten das Dashboard instabil. Statt Hinterherfixen: kontrollierter Neuaufbau ab committetem HEAD (b6116bd).
- **State-Pfad** von TMPDIR auf `~/.ui5-modernization-dashboard/state.json` migriert (`state-store.ts`, atomare Writes). Server-verwaltete Zeitstempel (startedAt, phaseStartedAt, completedAt).
- **Tool-Split:** `open-dashboard` (einziges Widget-Tool) + `get-status` (liest nur, kein Widget). Schemas statt passthrough().
- **Desktop-Setup:** `setup-desktop-dashboard`-Tool (macOS, launchd-basiert). Locale-Bug in `processIdentity()` behoben (ps-Ausgabe war locale-abhängig).
- **Frontend:** Kaputte Fullscreen-Erweiterung zurückgenommen; funktionierende Minimal-Form beibehalten. Polling-Idempotenz, vereinfachter Timer (server-owned startedAt), startPolling bei completed-Screen.
- **Delivery:** `copy-to-plugin.mjs` kopiert jetzt auch desktop-setup-Artefakte + package.json.
- **Duplicate-Server-Fix (cf647f8):** Dashboard-Server aus Plugin-`.mcp.json` entfernt. Duplicate Registrierung (Plugin + `claude_desktop_config.json`) erzeugte mehrere Server-PIDs und verhinderte Widget-Rendering. Regel: Dashboard-Server nur in app-config, nie zusätzlich in Plugin-`.mcp.json`.
- **viewId-Entfernung (df8ba6a):** viewId-Teardown-Logik wieder entfernt — war ungetestet, unverifiziert, und nach dem Duplicate-Server-Fix nicht mehr nötig.
- **Counter-Derivation:** Server (`writeState`) und Frontend (`renderDashboard`) leiten `findingsFixed`/`findingsRemaining`/`overallProgress` aus den Phasen-Daten ab, wenn der Agent sie nicht explizit pusht.

### 2026-10-29 — Server self-contained ins Plugin (Delivery-Fix)

- **Problem:** Die Plugin-`.mcp.json` zeigte mit `${CLAUDE_PLUGIN_ROOT}/../../apps/...` aus dem Plugin heraus. Laut Doku verletzt ein `..`-Pfad die Plugin-Containment-Regel (`claude plugin validate`: „Path contains '..'…") → lädt bei echter Marketplace-Installation nicht. Zudem zeigte er auf gitignorte `dist*`-Artefakte, die nach frischem Clone fehlen.
- **Fix (Variante A1):** Server wird per esbuild zu **einer** Datei gebündelt (`npm run bundle`: vite→`dist/mcp-app.html`, esbuild→`dist-server/main.js` mit allen 8 Laufzeit-Deps inline, kein `node_modules` zur Laufzeit). Die gebauten Artefakte werden per `scripts/copy-to-plugin.mjs` (`npm run deliver`) nach `plugins/ui5-modernization/dashboard/` kopiert und dort **committet**. Layout `dashboard/dist-server/main.js` + `dashboard/dist/mcp-app.html` erhält die bestehende `import.meta.url`-relative `../dist/`-Auflösung — **keine** Code-Änderung in `server.ts`/`main.ts`.
- **`.mcp.json`:** Pfad jetzt `${CLAUDE_PLUGIN_ROOT}/dashboard/dist-server/main.js` — self-contained, kein `..`. `claude plugin validate` ist grün; `claude mcp list` zeigt den Server `✔ Connected`.
- **Quelle der Wahrheit bleibt `apps/`**: dort entwickeln + `npm run deliver` nach jeder Server-/UI-Änderung, um die Plugin-Artefakte zu aktualisieren.
- Bundle-Größe: Server `dist-server/main.js` ~2,5 MB (Deps inline), UI `dist/mcp-app.html` ~1,3 MB. Standalone-Start ohne `node_modules` verifiziert.

### 2026-10-29 — Status-Transport auf MCP-Tool vereinheitlicht (desktop-sandbox-tauglich)

- **Hintergrund:** Ein echter Modernisierungslauf in **Claude Code Desktop** scheiterte am Dashboard: die Desktop-Sandbox blockiert Port-Binding (`EPERM` auf :3001) **und** direkte `/tmp`-Schreibzugriffe. Der curl-basierte Push an `localhost:3001/mcp` konnte dort nicht laufen → Widget blieb leer.
- **State-Pfad variabel:** `STATE_FILE` in `server.ts` und `main.ts` von hartcodiert `/tmp/...` auf `path.join(process.env.TMPDIR || "/tmp", "ui5-modernization-state.json")` umgestellt. Der Server schreibt in sein eigenes `$TMPDIR`; da nur der Server-Prozess die Datei anfasst, ist eine `$TMPDIR`-Divergenz zwischen Agent und Server irrelevant.
- **Push über MCP-Tool statt curl:** Der Workflow pusht Status jetzt in **beiden** Hosts über das `update-status`-MCP-Tool (kein HTTP, kein Port, kein curl). Verifiziert, dass `update-status`/`get-status` im Desktop ohne HTTP-Server end-to-end funktionieren.
- **HTTP-Server nur noch CLI:** Der Server auf :3001 wird nur im CLI-Fall gestartet und dient allein der **Browser-Anzeige**, nicht mehr dem Push. Im Desktop: kein Server, kein Port.
- Bundle-Größe unverändert ~1316 KB. Die `:3001/files`-Links im Widget sind bereits an `standaloneMode` gebunden (im Desktop über das `get-file`-Tool) — keine Änderung nötig.

### 2026-10-28 — `install-dashboard`-Skill entfernt, Dashboard-Anzeige auf zwei Wege konsolidiert

- **`install-dashboard`-Skill entfernt.** Er patchte `claude_desktop_config.json`, um den Dashboard-MCP-Server in die GUI-App zu registrieren. Verifiziert: sowohl die CLI als auch Claude Code Desktop laden den Server bereits über die Plugin-`.mcp.json` (`plugins/ui5-modernization/.mcp.json`); in Code Desktop zeigt `/mcp` den Server auch bei geleerter `claude_desktop_config.json`. Der Config-Patch war damit redundant.
- **Zwei konsolidierte Anzeige-Wege** (beide aus derselben Plugin-`.mcp.json`, kein separates Setup): CLI → Dashboard im Browser (`localhost:3001`, Workflow startet den HTTP-Server automatisch); Claude Code Desktop → natives Inline-Panel, alternativ Browser. Beide teilen denselben State-File `/tmp/ui5-modernization-state.json`.
- **Workflow `modernize-ui5-app`:** die „Claude Desktop-Frage" (Schritt B inkl. Config-Detection und `/install-dashboard`-Aufruf) entfällt; nach der Dashboard-Frage (Schritt A) + Server-Start folgt direkt die Verification-Mode-Frage.
- **Hinweis zur früheren „deferred delivery"-Notiz** (unten, Abschnitt „Integration & Auslieferung"): die `.mcp.json`-Auslieferung ist umgesetzt. Verbleibender echter Blocker für fremde Nutzer: `.mcp.json` zeigt auf das gitignored `dist-server/` — nach frischem Clone fehlt der Build. Separat zu lösen.
- **Cowork** nutzt dieselbe `claude_desktop_config.json` wie Code Desktop — Dashboard-Widget ist dort ebenfalls verfügbar.

### 2026-10-28 — Responsive Layout, Phase-Summary-Alignment, Desktop-Höhen-Fixes

- **Running-Screen:** max. Breite 78% / 820px (vorher 90% ohne Cap), mehr Card-Spacing
  (gap 12px, Stats 10px), höhere Stepper-Card. Die Activity-Commit-Liste ist der einzige
  scrollende Bereich (`max-height`-Cap) — das Fenster scrollt nicht mehr mit.
- **Responsive (CSS-Media-Queries):** ≤ 700px → 95% Breite, Preflight als 2-Spalten-Grid,
  Stats 2×2, Stepper kompakt (Gate-Text + Phasen-Dauern weg, kleinere Kreise). ≤ 500px →
  Gate-Knoten ganz ausgeblendet (nur Phasen-Kreise + Connectoren).
- **Completed Phase-Summary:** Spalten `Commit` und `Duration` getauscht (jetzt
  `# / Phase / Fixed / Files / Commit / Duration`). Duration-Spalte rechtsbündig —
  Phasen-Dauern, Gate-Dauern und der Spalten-Header enden auf einer Achse, mit 28px-Inset
  passend zum Rechtsabstand der übrigen Spalten; Spalte auf 6.5rem verbreitert.
- **Completed Desktop-Höhe:** Inline-Modus füllt jetzt die volle iframe-Höhe (vorher fester
  `max-height: 420px`, der die untere Hälfte leer ließ). Fullscreen: Bottom-Padding auf
  `80px + 3rem` erhöht, damit die Chat-Leiste die Report-/Issues-Link-Buttons nicht verdeckt.
- Bundle-Größe unverändert ~1316 KB (reine Layout-/CSS-Änderungen). Commit `b76acea`.

### 2026-10-22 — Visual finetuning: Completed & Idle Screens

- **Idle screen:** Illustration changed from `Achievement` to `tnt/Tools`; title now includes
  `developer-settings` icon with `--sapLinkColor` accent.
- **Amber color correction:** All `--sapCriticalColor` (#ffdf72 "senfy") replaced with
  `--sapCriticalElementColor` (#f7bf00 stronger amber) across stepper, gates, and preflight.
- **Stepper spacing:** Top padding increased to 20px; duration labels aligned to bottom via
  `margin-top: auto` + `min-height: 80px` on steps.
- **Completed screen:** Background set to `transparent` (fixes dark border). Stats cards now
  show icons (task, document, source-code) beside value+label. Link cards rebuilt as custom
  layout: large clickable button area (opens markdown viewer) + vertical separator + download
  icon area. Phase table columns have explicit widths (Fixed/Files/Duration/Commit pinned right).
  Gate notes now use `→` arrow. Deferred issues render description inline.
- Bundle size: **~1315 KB** (up from ~1261 KB, mainly tnt/Tools illustration + download icon).

### 2026-10-22 — Dashboard/Running-Screen + Stepper auf UI5 Web Components migriert

- Phase 3+4 der Migration (`MIGRATION-UI5-WEBCOMPONENTS.md`): alle verbleibenden Screens
  nutzen jetzt UI5 Web Components. Die gesamte App ist migriert (Idle, Running, Completed).
- **Running-Screen:** Header → `ui5-bar` + `ui5-title` + `ui5-button`; Preflight/Stepper/
  Phase-Info/Stats/Activity → je `ui5-card`; Progress → `ui5-progress-indicator`;
  Status → `ui5-tag` (Farbschema per State); Icons → `ui5-icon` (task, history, trend-up,
  source-code); `ui5-card-header` für Activity.
- **Stepper (Phase 4):** Custom-Aufbau beibehalten (kein `ui5-wizard`/`ui5-timeline` —
  die Gate-Semantik passt nicht), aber alle Farben auf SAP-Theme-Tokens umgestellt
  (`--sapPositiveColor`, `--sapCriticalColor`, `--sapNegativeColor`, `--sapInformativeColor`,
  `--sapGroup_TitleBorderColor`).
- `durationColor()` und Commit-Listen-Farben in `mcp-app.ts` ebenfalls auf Theme-Tokens.
- Bundle-Größe: **~1261 KB** (+55 KB gegenüber Phase 1+2). Commit `d5ff48d`.

### 2026-10-21 — Completed- & Idle-Screen auf UI5 Web Components migriert
- Erste echte Migrationsphase (Plan `MIGRATION-UI5-WEBCOMPONENTS.md`, Phase 1 + Idle):
  Completed- und Idle-Screen nutzen jetzt echte UI5 Web Components
  (`ui5-card`, `ui5-table`, `ui5-tag`, `ui5-illustrated-message`, `ui5-busy-indicator`,
  `ui5-list`/`ui5-li`, `ui5-icon`). Dashboard/Running-Screen inkl. Stepper **unverändert**.
- **🔴 Bundle-Regel umgesetzt:** gezielte Imports, **kein** `Assets.js`. Theme-Registrierung
  korrigiert: der reine CSS-Import registriert das Theme NICHT — stattdessen
  `registerThemePropertiesLoader` für die drei Theme-Pakete (`-theming`, core, `-fiori`) auf
  `sap_horizon_dark`, dann `setTheme`. Details im Migrationsplan.
- Gemessene Bundle-Größe: `dist/mcp-app.html` **~1206 KB** (Baseline 310 KB). Divergenz zur
  Spike-Schätzung dokumentiert und bewusst akzeptiert (s. Migrationsplan).
- Phase-Summary ist jetzt eine echte `ui5-table`; die Zeilen (inkl. der Gate-Detailzeilen)
  werden als direkte `ui5-table-row`-Kinder injiziert — die Header-Row bleibt erhalten. Die
  3-Zustands-Gate-Logik (grün/amber/rot + `gateNote`) ist unverändert.
- Visuell verifiziert im Standalone-Browser (Completed + Idle, Dark-Theme, keine Konsolenfehler).

### 2026-10-21 — Stunden-Timer, Drei-Zustands-Gate, Architektur-Doku
- Alle Timer zeigen jetzt Stunden (`Xh Ym Zs` ab 1 h) über die zentrale
  `formatElapsed`-Funktion — wirkt in Elapsed-, Phasen-, Stepper-, Phase-Summary-
  und Completed-Timern. (Commit `7c0dbb1`)
- Gate-Metriken eingeführt: `gateDurationSeconds`, `gateTestsPassed`,
  `gateTestsTotal`, `gateNote` im Phasen-Schema; der Workflow pusht sie am
  Verification Gate. (Commits `7c0dbb1`, `46e10eb`)
- Gate-Darstellung in der Completed-Phase-Summary mit drei Zuständen:
  grün ✅ (alle Tests grün), amber ⚠ (passed, aber nicht alle Tests), rot ❌ (failed);
  plus optionale, direkt anschließende Erklärzeile aus `gateNote` (ohne Trennlinie).
- Dauer-Spalte verbreitert, damit Phasen >1 h einzeilig rendern.
- `install-dashboard`-Abschlussmeldung konkretisiert (Neustart → neuer Chat →
  nach Status fragen). (Commit `46e10eb`)
- Diese `ARCHITECTURE.md` neu angelegt als dauerhafter Stand-Nachweis.

