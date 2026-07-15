# Not Implemented — Spec vs Reality

> Last audited: 2026-06-04
> Reference: `ChatWithGemini.txt` (the original architectural spec)

---

## 1. Plugin Self-Registration System

**Spec says (Line 4428):** Plugins should _"subscribe to global databases or create their own via the SchemaRegistry"_ — meaning a plugin declares its table schema + security defaults, and the kernel auto-creates them on boot.

**Current reality:** All tables are hardcoded in `Database.js` → `initSchema()`. All security defaults are hardcoded in `config/SchemaRegistry.js`. Adding a new plugin with a new table requires manual edits to both files.

**What's missing:**
- A `schema` block in plugins that declares table columns + `_sec` shadow columns
- Auto-migration logic in `Database.js` that reads plugin schemas on boot
- Auto-registration into `SchemaRegistry` from plugin declarations

---

## 2. SecurityDAC.insert() API

**Spec says (Line 3729):** _"When a tool writes to the database, it calls the SecurityDAC.insert() API."_ The plugin maps `row_sec` via this centralized API.

**Current reality:** Plugins write directly via `kernel.db.prepare().run()` and manually set `row_sec`. There is no `SecurityDAC.insert()` method. The security mapping works correctly because plugins are trusted internal code, but there's no centralized enforcement on writes.

**What's missing:**
- `SecurityDAC.insert(tableName, data, requestContext)` method that auto-sets `row_sec` based on chat context
- Validation that `_sec` columns are never set by non-admin callers

---

## 3. TrackB (Reasoning Track) — Disabled

**Spec says (Line 3414-3416):** Complex multi-step tasks route to TrackB, which generates a DAG and executes steps sequentially.

**Current reality:** `requires_reasoning` is hardcoded to `false` in `EdgeRouter.js` (line 83). TrackB never fires. This is intentional to prevent hallucinations during early development.

**What's missing:**
- Re-enable `requires_reasoning` once model quality is validated
- Test TrackB's DAG generation with real complex queries

---

## 4. Context Extractor — Stub Only

**Spec says (Line 3330-3350):** V1.0 is a pass-through stub that hard-slices payloads > 60,000 chars. V2.0 should use smart summarization or vector search.

**Current reality:** V1.0 stub is implemented (simple truncation). V2.0 smart extraction is not built.

**What's missing:**
- Smart summarization using an LLM call for large tool outputs
- Or vector-based chunk extraction relevant to the user's original query

---

## 5. `reminders` Table — No Shadow Security Columns

**Spec says:** Every sensitive table needs `_sec` shadow columns and `row_sec`.

**Current reality:** The `reminders` table has no `_sec` columns, no `_alias` columns, and no `row_sec`. It's also not registered in `SchemaRegistry.js`.

**Impact:** Low — reminders aren't exposed via a reading tool (only `set_reminder` writes). But if a `query_reminders` plugin is ever added, security would be missing.

---

## 6. `dashboard_guidelines` Table — Not in SchemaRegistry

**Spec says:** All tables should be registered.

**Current reality:** `dashboard_guidelines` exists in the DB schema but has no entry in `SchemaRegistry.js`.

**Impact:** Low — this table is only read by `ContextBuilder.js` (injected into the system prompt), not by any LLM-accessible tool.

---

## 7. Crash Recovery — No User Notification

**Spec says (Line 4431):** _"On boot, the Engine sweeps this table, notifies the user of the reboot, and resumes execution at the exact step it failed."_

**Current reality:** The crash recovery sweep in `index.js` resumes jobs but uses `mockCallbacks` that only `console.log`. It does NOT notify the user via WhatsApp because the WhatsApp client isn't authenticated yet at boot time.

**What's missing:**
- Queue recovered jobs until `client.on('ready')` fires
- Send a notification like _"I rebooted and resumed your task from step X"_

---

## 8. `npm start` Script

**Current reality:** `package.json` has no `start` script. The system is started manually with `node src/index.js`.

**What's missing:**
- `"start": "node src/index.js"` in package.json scripts

---

## 9. Groq SDK — Still a Dependency

**Current reality:** After the model migration, neither TrackA, TrackB, nor EdgeRouter use the Groq SDK anymore. But `groq-sdk` is still listed in `package.json` dependencies and installed in `node_modules`.

**What's missing:**
- Remove `groq-sdk` from `package.json` if Groq is no longer used anywhere
- Or keep it if you plan to re-add Groq as a last-resort fallback later

---

## 10. Session Monitor — Destructive Recovery

**Spec says (Line 4432):** _"If WhatsApp disconnects, it pauses the Tumbling Window, queues tasks, and alerts your React Dashboard."_

**Current reality:** On disconnect, `WhatsAppDaemon.js` wipes the entire auth directory and calls `process.exit(1)`. It does NOT pause or queue — it kills the whole process.

**What's missing:**
- Graceful pause of TumblingWindow on disconnect
- Task queue for messages that arrive during reconnection
- Auto-restart logic (currently relies on an external process manager like PM2)

---

## Priority Ranking

| # | Feature | Impact | Effort |
|---|---------|--------|--------|
| 3 | Re-enable TrackB | High (unlocks complex tasks) | Medium |
| 1 | Plugin self-registration | Medium (dev ergonomics) | Medium |
| 2 | SecurityDAC.insert() | Medium (write enforcement) | Low |
| 7 | Crash recovery notification | Medium (UX) | Low |
| 10 | Graceful disconnect handling | Medium (reliability) | Medium |
| 4 | Smart Context Extractor V2 | Medium (handles large docs) | High |
| 5 | Reminders shadow columns | Low | Low |
| 6 | Dashboard guidelines registry | Low | Trivial |
| 8 | npm start script | Low | Trivial |
| 9 | Remove Groq dependency | Low | Trivial |
