# Backlog, bekannte Probleme & Ausblick

> Stand: 2026-12-04. Diese Datei bündelt alles **Offene, Ungelöste und bewusst Verworfene** rund
> um das Dashboard — als Ergänzung zu `ARCHITECTURE.md` (das den *funktionierenden* Stand und
> Datenfluss beschreibt). Sie ist nach **Art des Punktes** gegliedert, nicht nach Thema:
>
> 1. **Host-/Plattform-Grenzen** — durch den Host/die Sandbox erzwungen, von mir **nicht behebbar**.
> 2. **Mögliche Features** — Ideen/Gimmicks, die man einbauen *könnte*.
> 3. **Bewusst nicht umgesetzt** — technisch möglich, aber aus Scope-/Sinn-Gründen verworfen.
> 4. **To-Do** — eingeplant / noch zu bauen oder zu verifizieren.
>
> **Pflege-Konvention:** Wie in `ARCHITECTURE.md`. Neue Punkte in die passende Kategorie; Status
> `[ ]` offen · `[~]` teilweise/umgangen · `[x]` erledigt/verworfen. Quellen in Klammern:
> `SKILL.md` = Workflow-Skill, `memory` = projektübergreifendes Gedächtnis, `git <hash>` = Commit.

---

## 1. Host-/Plattform-Grenzen (nicht selbst behebbar)

> Diese Punkte liegen **außerhalb meiner Kontrolle** — sie folgen daraus, wie der Claude-Host
> bzw. die Desktop-Sandbox MCP-Apps lädt und rendert. Dokumentiert mit Begründung, warum sie
> nicht lösbar sind, solange sich der Host so verhält.

### 1.1 MCP-Server darf NIE über `.mcp.json` registriert werden `[~]`
Der Dashboard-MCP-Server muss direkt in der jeweiligen **`config.json`** des Hosts geladen werden
(CLI: User-Scope via `claude mcp add`; Desktop: `claude_desktop_config.json`) — **niemals** über
die Plugin-`.mcp.json`.

**Begründung:** Desktop kann **nicht rendern**, wenn der Server in der `.mcp.json` steht. Stehen
Server gleichzeitig in `.mcp.json` **und** config.json, startet der Host **doppelte Instanzen**
(2 Desktop-PIDs + 1 Plugin-PID) → das Widget-Rendering bricht **still** (Tools liefern weiter
JSON, aber kein Widget erscheint). Theoretisch ginge ein `.mcp.json`-Eintrag nur-für-CLI — das
würde aber Desktop kaputtmachen, weil dieselbe Plugin-`.mcp.json` in beiden Hosts gilt. Deshalb:
**beide** Hosts laden den Server direkt über ihre eigene config.json, die Plugin-`.mcp.json`
enthält nur `chrome-devtools`.

### 1.2 Eintrag in `config.json` nur über Workarounds `[~]`
Der config-Eintrag ist möglich, aber **in keinem Host sauber automatisierbar**:
- **Desktop:** Die **Sandbox verhindert den Host-Zugriff** — der Agent kann
  `claude_desktop_config.json` nicht selbst schreiben. Nötig ist eine **Worker-Datei**
  (`setup-desktop-dashboard`). Zusätzlich muss der **Nutzer selbst ⌘Q** machen (Claude beenden),
  damit die geänderte Config übernommen wird — **der Agent kann das nicht** auslösen.
- **CLI:** Der Agent ist **nicht** durch eine Sandbox limitiert — er kann den config-Eintrag
  selbst machen (`claude mcp add -s user`) und danach ein neues Terminal öffnen. ABER: Der Aufruf
  kann am **Self-Modification-Schutz** scheitern, solange die Nutzer-Zustimmung die
  MCP-Registrierung nicht **explizit benennt**. Deshalb ist die Registrierung in der
  `AskUserQuestion` ganz explizit formuliert — sonst wird sie abgelehnt. Das ist ein
  **Sicherheitsnetz**, kann aber eine Rückfrage an den Nutzer erzwingen.

### 1.3 Resume nicht im selben Chat / Terminalfenster möglich `[~]`
Einen pausierten Lauf **im selben Terminalfenster** fortzusetzen ist **nicht sauber machbar** —
es fehlt die Schnittstelle, um in einen laufenden Vordergrund-Prozess zu injizieren. Deshalb der
Workaround: Resume **spawnt ein neues Terminal** (`claude --resume <sessionId>`, neues Fenster auf
macOS).

### 1.4 Fullscreen / Vollbild geht nicht `[~]` — Logik liegt vor, keine Lösung verfügbar
Der **Code und die Logik für Fullscreen existieren bereits** — es liegt aber keine Lösung bereit,
um sie zu aktivieren. Ablauf: Die Anwendung **requested beim Host den Screen-Mode**, der Host
antwortet mit einem **Array verfügbarer Größen** (z. B. `["fullscreen", "inline"]`). Für diese
Anwendung meldet der Host jedoch **nur `"inline"`** zurück. Das liegt an einer **Systemvariable,
die gesetzt ist, sich aber nicht abändern lässt**. Der Fullscreen-Button wird deshalb
**ausgeblendet**, weil der Host nur `"inline"` zurückmeldet — die dahinterliegende Logik ist aber
fertig. **Sobald der Host `"fullscreen"` zurückmeldet, kann die vorhandene Logik unverändert
genutzt werden; man muss lediglich den Button einblenden.** Nicht von mir behebbar, solange die
Systemvariable fixiert ist.

---

## 2. Mögliche Features (könnte man einbauen)

### 2.1 Laufzeit-Schätzung & Fertig-Benachrichtigung `[ ]`
Kleinere Gimmicks, die man ergänzen könnte: eine **Schätzung der verbleibenden Laufzeit** und eine
**Nutzerbenachrichtigung bei vollendetem Lauf**. Als Ausblick notiert, nicht eingeplant.

### 2.2 Heartbeat: echtes Lebenszeichen statt Git-Aktivität `[ ]`

**Problem.** Die „Running / Waiting"-Anzeige leitet sich heute allein aus **Git-Aktivität** ab
(`lastGitActivityAt`), die ein **Server-Poller alle 5 s** aus dem Projektverzeichnis zieht
(`main.ts:32-91`): `git log --since=<startedAt>` (neue Commits), `git diff --name-only HEAD`
(geänderte Dateien) und `git ls-files --others` (untracked). Das Frontend zeigt „Waiting", wenn
`status==="running"`, aber seit **>90 s** keine Git-Aktivität (`mcp-app.ts:631-633` **und**
`2152-2153` — dieselbe Logik **doppelt**). Git ist ein **schlechter Proxy** für „arbeitet der Agent
noch?": Es gibt lange, völlig legitime Phasen **ohne** Diff (Linter-Analyse in Phase 0,
Verifikations-Gates/Tests, Lesen/Suchen/Planen, Sub-Agents vor dem ersten Write) → Fehlalarm
„Waiting", obwohl der Agent lebt. Umgekehrt: hängt der Agent mit **dreckigem** Working Tree, ist
`modifiedFiles.length > 0` dauerhaft wahr (ein **Level**, kein Event, `main.ts:82`) → ewig „Running",
obwohl tot. Ziel: ein **passives** Signal, das die **Agentenaktivität selbst** abbildet (lebt noch /
abgebrochen), **ohne** dass der Agent aktiv etwas pushen muss.

**Struktur-bedingte Weggabelung (am Code verifiziert).** Welches passive Signal überhaupt existiert,
hängt am **Transport-Modus**, in dem der Server läuft:
- **stdio-Modus** (CLI-Agent, `--stdio`, `main.ts:293-295`): Der Server ist **Kindprozess der
  Claude-Session**. Das ist das **realste** Lebenszeichen überhaupt — kein Proxy:
  - **`process.stdin` `end`/`close`**: Endet oder bricht die Session ab, schließt der Transport
    stdin → Lauf sofort als **abgebrochen** markieren (nicht nur „waiting"). Exakteste
    Abbruch-Erkennung, die es gibt.
  - **`process.getppid()`-Watch** (Intervall): Wechselt der Eltern-PID auf `1` (reparented) oder
    existiert nicht mehr → Session-Prozess ist weg → **abgebrochen**. Fängt harte Kills ab, die
    stdin nicht sauber schließen.
- **HTTP-Modus** (Desktop/launchd-Worker, `main.ts:239-269`): Der Server **überlebt die Session**
  und baut **pro MCP-Request** Server+Transport neu auf und wieder ab (`res.on("close")` feuert nach
  *jedem* Request, **nicht** beim Session-Ende). Es gibt **kein Prozess-Band**, nur die `sessionId`
  (UUID, **kein** PID). Passiver Puls hier: **Zeitstempel bei jedem eingehenden MCP-Request** vom
  Agenten-Transport (`lastAgentContactAt`, gesetzt **im Request-Handler** — ohne bewussten Push des
  Agenten); bleibt der Takt trotz `status==="running"` aus → wahrscheinlich tot. Optional ergänzend
  ein PID-Check, falls die Session lokal auffindbar ist.

**Umsetzungsskizze.**
- **State:** neues Feld `liveness` (`live` | `idle-quiet` | `likely-dead`) + `lastAgentContactAt` in
  `state-schema.ts` (und Interface in `mcp-app.ts`). Der **Server** leitet `liveness` ab, das
  Frontend liest **nur noch dieses Feld** — beseitigt die doppelte 90-s-Rechnung an zwei Call-Sites.
- **Frontend-Mapping:** `live` → „Running" (Spinner); `idle-quiet` → „Running · ruhig" (**kein**
  Alarm — Agent lebt, arbeitet gerade nur nicht an Dateien); `likely-dead` → „Lauf abgebrochen?"
  (bestehender Stale-Screen). Der qualitative Gewinn: **„lebt, aber still"** (Linter/Gate/Planen →
  kein Fehlalarm) wird von **„Prozess ist weg"** (echter Abbruch) unterschieden.
- **Git bleibt als Anzeige** (geänderte Dateien/Commits sind nützlich), zählt aber **nicht mehr als
  Heartbeat**. Der Level-Trigger `modifiedFiles.length > 0` (`main.ts:82`) sollte dann durch eine
  echte Delta-Erkennung (Datei-Set seit letztem Poll geändert) ersetzt werden, damit ein dreckiger,
  stillstehender Tree nicht fälschlich als „aktiv" gilt.

**Offene Punkte:** (a) Schwelle für `idle-quiet`→`likely-dead` ggf. **phasenabhängig** (Gate/Linter
großzügiger als Edit-Phasen); (b) im HTTP-Modus ist der Request-Takt nur so dicht wie das
Frontend-Polling + die tatsächlichen Agent-Tool-Calls — in reinen „Nur-Lesen"-Phasen ohne
`update-status` kann der Puls dünn werden, daher Schwelle nicht zu knapp wählen.

### 2.3 Erweiterte Theme-Unterstützung & Dark/Light-Toggle `[ ]`

**Aktueller Stand:** Das Dashboard folgt dem Host-Theme automatisch — im Browser per
`prefers-color-scheme`, im Desktop per `handleHostContext`. Hell- und Dunkel-Modus sind beide
voll verwendbar; die App passt sich bei einem OS-seitigen Wechsel live an. Weitere
SAP-Horizons-Themes (z.B. `sap_horizon_hcb`/`sap_horizon_hcw` für High Contrast) sind im Theme-
Registrierungsaufruf noch nicht geladen, könnten aber analog ergänzt werden — reine kosmetische
Entscheidung, kein strukturelles Hindernis.

**Mögliche Erweiterungen:**
- **Zusätzliche Themes** (High Contrast Black/White, Morning Horizon): Themes über
  `registerThemePropertiesLoader` registrieren, `resolveStandaloneTheme()` und `handleHostContext`
  um die neuen Themennamen erweitern.
- **Dark/Light-Toggle innerhalb der MCP-App** (unabhängig vom OS/Host): Ein kleiner Toggle-Button
  (z.B. in der App-Footer-Leiste oder im Header) könnte zwischen `sap_horizon` und
  `sap_horizon_dark` wechseln und die Präferenz in `sessionStorage` halten. Im Desktop würde
  dieser Toggle den Host-Context temporär übersteuern — was technisch möglich, aber semantisch
  fraglich ist (der Host kommuniziert seine Theme-Präferenz bewusst). Für den CLI/Browser-Modus
  wäre es natürlicher.

---

## 3. Bewusst nicht umgesetzt (Scope / Sinn)

### 3.1 Continue-Button bei half-/manual-autonomous — verworfen `[x]`
**Kontext zu den Modi:** Die Modernisierung läuft in fünf Phasen mit einem Verifikations-Gate nach
jeder Phase; den Modus wählt der Nutzer einmal zu Beginn (`SKILL.md:8,13`).
- **Full autonomous** — läuft ohne Unterbrechung durch.
- **Half autonomous** — nach jeder Phase laufen die Tests automatisch, der Agent fixt nichts; dann
  **wartet er auf „continue"** (`SKILL.md:90`).
- **Manual** — keine Tests, nur Linter-Check; nach jeder Phase eine kurze Zusammenfassung, dann
  **wartet er auf „continue"** (`SKILL.md:91`).

In half/manual **muss** also auf den Nutzer gewartet werden, damit er das Phasenergebnis prüfen
und bewusst freigeben kann, bevor die nächste Phase startet. Dafür wurde ein **„waiting for your
input"-Screen** ins Dashboard eingefügt (`awaitingInput`), **aber bewusst kein Continue-Button**:
Ein Button-Klick käme aus dem Widget, könnte dem laufenden Chat das „continue" aber nicht
zustellen (keine Schnittstelle, wie bei Resume 1.3) — er müsste **jedes Mal ein neues
Terminalfenster öffnen**, was über mehrere Phasen hinweg **unübersichtlich** wird. Stattdessen
bekommt der Nutzer einen **Hinweis** auf dem Screen und tippt „continue" weiterhin im Chat.

### 3.2 Resume-Button auf Desktop (nach Pause) — möglich, aber nicht sinnvoll `[x]`
Gemeint ist ein **Resume-Button, der nach einer Pause** einen pausierten Lauf fortsetzt — auf dem
Desktop. Technisch baubar, aber praktisch wenig sinnvoll: Der Nutzer müsste den Resume-Button
drücken → **⌘Q** (Claude beenden) → die Worker-Datei öffnet ein neues Fenster → und es ist
**unklar, ob der ursprüngliche Chat überhaupt geladen wird**. Zu viele manuelle Schritte mit
ungewissem Ergebnis; Resume ist daher primär für CLI/Browser gedacht (neues Terminal via
`claude --resume`, 1.3).

### 3.3 Data Loss bei Pause→Stopp — bewusst nicht gefixt `[x] (won't fix)`
**Wie man in diesen Zustand gelangt:** Der Lauf wird zuerst **pausiert** und danach — aus der
Pause heraus — **gestoppt**. Der Stop-Pfad behandelt diesen Übergang nicht gesondert; es läuft
kein Doku-Schritt, sodass am Teilstand Fortschritt/Artefakte verloren gehen können. Darauf wird
der Nutzer **explizit in einer Popover-Warnung vor dem Stop hingewiesen**.
**Um das zu verhindern, müsste man vor *jeder* Pause einen Doku-Schritt laufen lassen** (Report +
Issues am erreichten Stand schreiben). Das wird als **unnötig** eingeschätzt: Bei einer **Pause**
geht man davon aus, dass der Nutzer die Modernisierung **fortsetzen** will — ein Doku-Lauf vor
jeder Pause wäre reiner Overhead für den Normalfall. Dokumentiert als anerkanntes Verhalten, nicht
als offener Bug.

### 3.4 Laden über das Browser-Seitenpanel in Claude Code Desktop — bewusst nicht verfolgt `[x]`
Claude Code Desktop hat ein **Browser-Seitenpanel**, in dem sich auch **HTTP-Server** anzeigen
lassen. Das Dashboard könnte dort als normale Web-Seite (der bestehende :3001-HTTP-Server) laufen
statt als MCP-App-Widget. **Bewusst nicht verfolgt:** Wie stark dieses Panel gesandboxt ist, ist
unklar — der entscheidende Grund ist aber der **Scope der Arbeit: eine MCP-App.** Wenn Claude
Desktop MCP-Apps anbietet, ist das Ziel eine echte MCP-App, **nicht** ein MCP-Server, der
daneben eine Webseite im Desktop ausliefert. Als Alternativweg notiert, aber außerhalb des
gewählten Scopes.

### 3.5 Portabilität auf andere MCP-Hosts — auf Codex versucht, verworfen `[x]`
Eine Nutzung über **andere MCP-Hosts** wurde **auf Codex versucht** — dieser konnte die **Skills
nicht nutzen**. Der Lock-in sitzt im **Workflow / in den Skills** (Claude-spezifische Mechanik wie
Subagents), nicht primär im Dashboard. Da ich den **Workflow nicht selbst baue und ihn nicht zu
stark verändern will**, wurde die Host-Portabilität **verworfen**.

---

## 4. To-Do (eingeplant / noch zu bauen oder zu verifizieren)

### 4.1 Multi-Run — Safety-Net implementiert, voller Umbau offen `[~]`

**Worum es geht.** Ein „Run" ist ein Modernisierungslauf für ein Projekt. Multi-Run = **mehrere
solche Läufe gleichzeitig** (typischerweise an *verschiedenen* Projekten). Das Dashboard ist heute
**Single-Run**: Es bildet zu einem Zeitpunkt nur **einen** Lauf ab. Das genügt dem heutigen
Einzelnutzer-Betrieb (ein Projekt zur Zeit) — der Aufwand unten lohnt erst, wenn mehrere Projekte
nebeneinander modernisiert werden sollen, etwa nach einer Auslieferung mit mehreren Nutzern. Bis
dahin reicht das Safety-Net mit der Einschränkung „nur ein Lauf gleichzeitig".

**Was aktuell umgesetzt ist (Safety-Net).** Weil ein zweiter paralleler Lauf sonst stillen Schaden
anrichtet (siehe unten), erkennt der Agent **beim Start einen bereits aktiven Lauf** und **fragt
nach**, statt den bestehenden Lauf kommentarlos zu überschreiben. Das ist die Absicherung des
gefährlichsten Falls, nicht der volle Multi-Run-Support. Konkret (verifiziert am Code, `git a70449f`):

- **Ort: nur im Skill.** Die Prüfung läuft als neuer **Step 3.5** im `SKILL.md`
  (`skills/modernize-ui5-app/SKILL.md`), **vor** dem `reset-status`/ersten `update-status` in Step 4
  — also bevor der eine Slot überschrieben wird. Sie lebt im Skill, weil nur dort `AskUserQuestion`
  zur Verfügung steht; der Server bleibt bewusst **permissiv** (kein Hard-Refuse in `writeState`),
  damit er nicht die Resume-/Same-Session-Ausnahmen duplizieren muss und das Dashboard nicht
  verklemmen kann.
- **Wann es durchfällt (keine Kollision).** `status` ist `idle`/`stopped`/`completed`/leer; **oder**
  der State gehört zum **gleichen Projekt** (normaler Wiedereinstieg); **oder** die `sessionId` des
  bestehenden States ist die eigene (derselbe Lauf pusht erneut). Nur ein lebender/pausierter Lauf
  eines **anderen** Projekts löst eine Nachfrage aus.
- **Lebendig vs. stale (Stale-Erkennung ist mitgebaut).** Entschieden wird über das Alter aus
  `startedAt` plus einer best-effort-Lebenszeichen-Probe (CLI: `curl` gegen :3001; Desktop: kein
  erreichbarer Port → „unklar"). Schwelle **90 Minuten** (`STALE_RUN_MS` in `state-store.ts`, reine
  Funktion `isStaleRun()` als gemeinsame Quelle der Regel). Drei Varianten mit kippendem
  Empfehlungs-Default: **aktiv+jung** → Nachfrage, Default *Abbrechen*; **alt+kein Lebenszeichen** →
  Nachfrage, Default *Wiederverwenden* (stale); **sonst/unklar** → Nachfrage, Default *Abbrechen*.
  Ein abgestürzter Lauf bleibt sonst ewig auf „läuft" stehen — die Stale-Erkennung verhindert, dass
  das Netz dann einen legitimen neuen Lauf dauerhaft sperrt.
- **Abbrechen = echter No-op.** Bei *Abbrechen* ruft das Skill **weder** `reset-status` **noch**
  `update-status` — der bestehende Lauf behält seinen Slot unangetastet. Resume (`paused→running`,
  gleiche Session) durchläuft Step 3.5 **nie**.

Noch **nicht** gebaut ist der volle Multi-Run-Support (echtes paralleles Anzeigen/Verwalten mehrerer
Läufe); das Netz ist die Absicherung, nicht die Lösung.

**Warum es ohne Umbau nicht mehr als das sein kann — die Ursache.** Der gesamte Zustand eines
Laufs liegt in **einer einzigen, global festen Datei**: `~/.ui5-modernization-dashboard/state.json`
(`state-store.ts:7`, abgeleitet aus dem Home-Verzeichnis, **ohne** Run-, Projekt- oder
Prozess-Kennung). Der Pfad liegt bewusst im gemeinsamen Home-Verzeichnis statt im prozess-lokalen
`$TMPDIR`, damit alle drei Anzeige-Hosts (CLI-Browser auf Port 3001, Desktop-Widget, Plugin-Server)
**denselben** Lauf konsistent sehen. Die Kehrseite: ein gemeinsamer Zustand bedeutet **einen Slot**
für alle Läufe. (Nach dem Umbau wird genau diese gemeinsame Basis zum Vorteil — alle Hosts läsen
dann dasselbe `runs/`-Verzeichnis, aus „ein Slot" wird „ein Verzeichnis vieler Läufe".)

**Was bei zwei parallelen Läufen ohne Umbau passiert:**
1. **Stilles Überschreiben.** Der erste Status-Push des zweiten Laufs überschreibt den Zustand des
   ersten. Danach zeigen **alle** Oberflächen (Browser *und* Desktop-Widget — sie lesen dieselbe
   Datei) denselben, zuletzt geschriebenen Lauf; den jeweils anderen sieht man nie.
2. **`reset`/`merge` am falschen Projekt.** Diese Aktionen lesen Projektpfad und Branch-Namen aus
   der geteilten Datei. Nachdem der zweite Lauf sie überschrieben hat, führt ein „Reset"-Klick im
   (vermeintlich) ersten Dashboard die git-Operation im Verzeichnis des **zweiten** Laufs aus.
3. **Geteilte Hilfsdateien mit festen Namen** (dazu unten mehr) — überschreiben sich gegenseitig.
4. **Fester Port 3001.** Zwei CLI-Läufe wollen denselben Port → der zweite scheitert mit
   „Adresse belegt".

**Festnamige Hilfsdateien — zwei Ebenen, am Code verifiziert (2026-12-04).** Unabhängig von der
`state.json` legt der Modernisierungs-Workflow Hilfsdateien mit **festen Namen** (ohne Run-Kennung)
ab. Zu trennen ist, was davon schon im **Original-Plugin** steckt und was zum **Fork** gehört:

- **Schon im Original-Plugin** (`github.com/UI5/plugins-coding-agents`, `main`,
  `skills/modernize-ui5-app/SKILL.md:128,138`): nur die zwei **Linter-Zählstände**
  `/tmp/ui5-linter-baseline.txt` und `/tmp/ui5-linter-post-autofix.txt`. Zwei gleichzeitige Läufe
  überschreiben sie gegenseitig, der Schaden bleibt aber auf die **berichtete Findings-Statistik**
  beschränkt (falsche Zahlen im Report, **keine** falschen Branches, **kein** falscher Code) —
  Multi-Run wäre also auch im Original nicht ohne Weiteres möglich, nur eben statistik-tief. Leicht
  zu entschärfen: Der Linter-Output geht per `tee` zugleich in die Datei und nach stdout
  (`SKILL.md:727,790`), und der Workflow weist den Agenten an, den Zählstand direkt zu parsen und zu
  merken (*„Parse … Store for final comparison"*, `SKILL.md:731`). Der Agent kann die Werte also
  **aus seinem eigenen Kontext** halten; die `.txt` wird — anders als `branches.txt` — nie wieder
  zurückgelesen.
- **Nur im Fork** (`skills/modernize-ui5-app/SKILL.md:339,708`):
  `${TMPDIR:-/tmp}/ui5-modernization-branches.txt` (Branch-Namen) und `…-session.txt`
  (Session-Kennung), beides Resume-/Reset-Mechanik. Genau sie machen die Kollision **gefährlich**:
  Der Workflow liest die Branch-Namen später *aus* `branches.txt` zurück (Shell-Variablen überleben
  keine Tool-Aufrufe, `SKILL.md:742-743`), ein Lauf kann also die Branch-Namen eines **fremden**
  Laufs einlesen und **auf dem falschen Branch committen oder zurücksetzen**.

**Projekt-Trennung löst das nicht.** Läufe auf *verschiedene* Projekte zu beschränken adressiert
nur den git-Konflikt im gemeinsamen Checkout — den fängt das Safety-Net ohnehin ab. Alle übrigen
Kollisionen (`state.json`, festnamige Hilfsdateien, Port 3001) liegen auf der **globalen** Ebene
und bleiben projektunabhängig bestehen; bei verschiedenen Projekten trifft eine fehlgeleitete
`reset`/`merge`-Operation sogar ein *fremdes* Repository. Der eigentliche Fix ist „Zustand **pro
Lauf** trennen", nicht „Projekte auseinanderhalten".

**Anzeige: Desktop ist aufwändiger als CLI.** Die Hosts zeigen das Dashboard verschieden an, was
den Aufwand für Multi-Run-Anzeige bestimmt:
- **CLI** rendert kein Widget, sondern öffnet das Dashboard als Web-Seite des :3001-Servers im
  Browser. Mehrere Läufe sind trivial: ein zweiter Tab mit `?runId=<B>`, jeder Tab fragt seinen
  eigenen Lauf ab — keine Instanz-Begrenzung, nichts muss umschalten.
- **Desktop** rendert das Dashboard als **MCP-App-Widget**, von dem **genau eines** gerendert wird.
  Das Rendering hängt an der App-Config-Registrierung des Servers, nicht am Lauf (1.1,
  [[dashboard-widget-rendering-rules]]) — ein zweites Widget pro Lauf daneben geht nicht (= Punkt G,
  verworfen). Mehrere Läufe erfordern deshalb **ein** Widget mit **interner Lauf-Auswahl**, das die
  Läufe **nacheinander** (umschaltbar) zeigt. Darum steht der Desktop im Plan zuletzt (D/13).
Zustand **pro Lauf** in `~/.ui5-modernization-dashboard/runs/<runId>.json` statt einer einzigen
Datei; `runId` aus der Claude-Session-Kennung ableiten (stabil über ein Resume hinweg). Die
Lese-/Schreib-Funktionen nehmen den Dateipfad bereits als Parameter (`state-store.ts:9,14`) — die
Infrastruktur ist also vorhanden, hart kodiert sind nur der Default-Pfad, die Skill-Textstellen und
die Widget-Aufrufe.
- **A. State** — (1) State-Pfad → `runs/<runId>.json`; (2) `runId` aus der Session-Kennung.
  **[KRITISCH]** diese Stabilität über ein Resume **empirisch prüfen** — vergibt das Fortsetzen
  einer Session eine neue Kennung, erzeugt der Resume einen *neuen* `runId`, der alte Lauf bleibt
  als „läuft" verwaist, und der Resume **gabelt den Lauf** statt ihn fortzusetzen. *(Hinweis: Eine
  erste empirische Prüfung deutet auf eine **stabile** Session-Kennung über Resume hin; das Gate
  bleibt hier dennoch stehen, bis es unabhängig bestätigt ist.)*
- **B. Server (`server.ts`)** — (3) Status-Abfrage nimmt optional `runId`; **ohne** `runId` →
  **Liste** aller Läufe aus `runs/*.json` (Vorsicht: das ändert still das Verhalten für alle
  bisherigen Aufrufer, die ein einzelnes Status-Objekt erwarten — besser ein eigenes
  „Läufe-auflisten"-Werkzeug); (4) Status-Schreiben nimmt + reicht `runId` durch — **[KRITISCH]**
  den Default-Pfad auf einen **ungültigen Platzhalter** setzen (nicht den alten geteilten Pfad!),
  damit ein vergessener `runId` **laut scheitert** statt still in den einen Slot zurückzufallen
  (ein nur teilweise mitgeführter `runId` ist schlimmer als heute: der Zustand zerfällt
  sporadisch auf zwei Dateien); (5) alle übrigen Werkzeuge (Dashboard öffnen, Reset, Merge,
  Stop/Pause/Resume) + ihre Schemas um `runId`; (6) die Resume-Sperrzeit ist heute **global** →
  pro `runId`; (7) der Resume-Prompt muss den `runId` bzw. den lauf-spezifischen Pfad mitgeben.
- **C. HTTP-Server (`main.ts`)** — (8) die HTTP-Routen lesen den `runId` aus der URL; (9) **ein**
  Server-Prozess bedient alle Läufe über die URL-Kennung (kein Port pro Lauf) — dabei
  **Zuständigkeit klären:** Lauf A darf den geteilten Server nicht beenden, während Lauf B noch
  läuft, und er darf nicht als Waise zurückbleiben, wenn alle Läufe enden.
- **D. Widget (`src/mcp-app.ts`)** — (10) die regelmäßige Status-Abfrage übergibt den `runId`
  statt eines leeren Arguments; (11) die Button-Aktionen (Reset/Merge/Resume, Datei lesen) ebenso;
  (12) im Browser kommt der `runId` aus der URL; (13) im Desktop braucht das Widget eine **interne
  Lauf-Auswahl** — es zeigt die Läufe **nacheinander** (umschaltbar), nie nebeneinander, weil der
  Desktop nur ein einziges Widget rendert. Im Browser genügen dagegen zwei Tabs.
- **E. Workflow-Skill (`SKILL.md`)** — (14) den `runId` an **jeden** Tool-Aufruf hängen; (15) die
  oben genannten festnamigen Hilfsdateien auf `…-<runId>.txt` umbenennen (sonst liest ein
  fortgesetzter Lauf die Branch-Namen eines fremden Laufs); (16) beim Start prüfen, ob für dasselbe
  Projekt schon ein Lauf aktiv ist → ablehnen. **[KRITISCH]** gepaart mit **Stale-Erkennung**:
  Ein abgestürzter Lauf bleibt sonst für immer auf „läuft" stehen, und je besser die Erkennung,
  desto eher sperrt sie dann fälschlich einen legitimen neuen Lauf. *(Beides ist bereits als
  Safety-Net umgesetzt — die Start-Prüfung **mitsamt** Stale-Erkennung (90-min-Schwelle,
  `isStaleRun()`), siehe oben „Was aktuell umgesetzt ist". Beim vollen Umbau bleibt davon die Regel
  erhalten; neu hinzu käme nur, die Prüfung pro `runId` statt gegen den einen Slot laufen zu lassen.)*
- **F. Lebenszyklus/Betrieb** (gab es bei Single-Run nicht) — (18) **Aufräumen** alter
  `runs/*.json` (ohne Verfallsregel wächst die Lauf-Liste zu „Leichen", die Auswahl verrottet);
  (19) neue **Nebenläufigkeits-Flächen** im einen geteilten Server-Prozess (Sperrzeit, Caches,
  gleichzeitiges Anlegen des `runs/`-Verzeichnisses).
- **G. Bewusst NICHT tun** — mehrere Desktop-Widgets **nebeneinander** (je eine eigene
  Registrierung pro Lauf): unpraktikabel, verworfen.

**Reihenfolge, falls der volle Umbau gebaut wird.** Zuerst das Netz (Start-Prüfung + Stale-
Erkennung + ungültiger Default-Platzhalter), eigenständig und verifiziert — es ist auch dann
wertvoll, wenn der Rest nie kommt. Danach der volle Umbau für CLI/Browser, der Desktop zuletzt.
Ein **halbfertiger** Umbau (Zustand getrennt, aber Hilfsdateien/Port noch global) ist
**gefährlicher als gar keiner**, weil er getrennt *aussieht* und es nicht ist. Vollständige
technische Analyse mit Fundstellen: `memory dashboard-multirun-plan`.

### 4.2 Verifizierung an GitHub Copilot CLI `[ ]` — kein Zugriff möglich gewesen
Eine Verifizierung an **GitHub Copilot CLI** konnte **nicht** erfolgen: Ich hatte **spezifisch
keinen Zugriff** — bei dem Versuch, es zu registrieren, kam jedes Mal die Popup-Benachrichtigung
**„Systemadministrator blockiert diesen Inhalt"**. Die Funktionsweise sollte der Claude CLI ähneln
(mit einigen Unterschieden), ist aber **unverifiziert**. Nachzuholen, sobald der Zugriff
freigegeben ist.
