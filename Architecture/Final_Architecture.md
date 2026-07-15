# WhatsApp AI Kernel — Final Architecture Specification

> **Document Purpose:** This is the single source of truth for the entire WhatsApp AI Kernel system.  
> It consolidates every architectural decision made during the design phase (ChatWithGemini.txt, 4387 lines),  
> resolving all corrections, reversals, and refinements into one definitive blueprint.

---

## 1. System Philosophy

The system is a **Microkernel Edge-AI Proxy Gateway** for WhatsApp.

| Concept | Analogy |
|---|---|
| **Central Engine** | The OS Kernel — handles routing, security enforcement, I/O, and lifecycle management |
| **Tool Plugins** | Loadable Kernel Modules — declare DB needs, execute business logic, return raw data |
| **Security DAC** | The file-permission subsystem — enforces Cell→Row→Column access control on every data field |
| **Edge Router (Local SLM)** | A hardware firewall — classifies traffic before it ever reaches the cloud |
| **Dashboard** | The admin terminal — out-of-band observation, configuration, and override |

**Core Rule:** The LLM is treated as an **unprivileged user-space application**. It never queries databases directly, never builds its own security context, and never decides what data it can see. All of that is enforced by the Kernel (Central Engine) at the software level, not by prompt instructions.

---

## 2. Global Tech Stack

| Layer | Technology | Notes |
|---|---|---|
| Runtime | **Node.js v18+** | Single language for all layers |
| Database | **better-sqlite3** | Must be initialized with `PRAGMA journal_mode=WAL;` |
| Long-term Search | **SQLite FTS5** | No external vector databases |
| WhatsApp I/O | **whatsapp-web.js** (Puppeteer-based) | With `puppeteer-extra-plugin-stealth` |
| Local Edge AI | **Ollama REST API** | Running a 3B–4B quantized model (Llama 3.2 3B / Qwen 2.5 3B) |
| Cloud AI — Primary | **Google AI Studio** (`@google/generative-ai`) | Gemini 3.1 Flash-Lite |
| Cloud AI — Fallback | **Groq** (`groq-sdk`) | 6-model fallback cascade |
| Dashboard | **Next.js / Vite** (React) on localhost | Communicates via WebSockets (Socket.io) + REST |

---

## 3. Directory Structure

```
/whatsapp-ai-kernel
├── package.json
├── .env                        # API Keys, Admin Phone Number, Ollama URL
├── /data                       # Local Persistence (git-ignored)
│   ├── kernel.sqlite           # Single source of truth database
│   ├── /whatsapp_auth          # Puppeteer session persistence (LocalAuth)
│   └── /media                  # Raw media buffers from WhatsApp
│       ├── /groups
│       └── /personal
├── /config
│   ├── SchemaRegistry.js       # Per-table column-level security defaults
│   ├── RouterPolicy.js         # System prompts, LLM persona definitions
│   └── HardwareConfig.js       # Payload truncator limits, Tumbling Window timings
├── /src
│   ├── index.js                # Bootloader: WAL init, crash recovery sweep, daemon start
│   ├── /io                     # Layer 1: Physical I/O
│   │   ├── WhatsAppDaemon.js   # Puppeteer wrapper, session monitor, stealth dispatch
│   │   └── MediaPipeline.js    # Intercept → write to disk → return file path
│   ├── /ingestion              # Layer 2: Edge Firewall (Pre-LLM)
│   │   ├── TumblingWindow.js   # 15s OR 10-signal-weight batcher
│   │   ├── HeuristicGate.js    # Zero-compute noise filter (emoji/word-count rules)
│   │   └── EdgeRouter.js       # Ollama caller → {is_spam, requires_reasoning}
│   ├── /kernel                 # Layer 3 & 4: Core Engine + Security
│   │   ├── ContextBuilder.js   # Builds RequestContext (badges), formats LLM prompt
│   │   ├── SecurityDAC.js      # 3-Tier cascade interceptor (Cell → Row → Column)
│   │   └── PerformanceGov.js   # Execution Governor (tracks retries, tool-call limits)
│   ├── /execution              # Layer 5: Orchestration
│   │   ├── TrackA_ReAct.js     # Fast autonomous loop (Gemini Flash-Lite, non-reasoning)
│   │   ├── TrackB_Planner.js   # DAG generator + step-by-step executor (reasoning track)
│   │   └── ToolDispatcher.js   # Routes tool requests → SecurityDAC → Plugins
│   └── /plugins                # Layer 7: Loadable Kernel Modules
│       ├── _PluginInterface.js # Base interface for all plugins
│       ├── MemoSearch.js       # FTS5-backed long-term memory search
│       ├── ReadCalendar.js     # Schedule read tool
│       └── ContextExtractor.js # Stub: truncates payloads > 60k chars
└── /logs
    └── system_crashes.log      # Output from Termination Protocol
```

---

## 4. The Intelligence Layer (LLM Brain)

### 4.1 Primary Engine

**Gemini 3.1 Flash-Lite** is the primary driver.

- **Dynamic Thinking:** The router accepts a `reasoning_level` parameter per request.
  - `thinking: "minimal"` — for simple messages, instant speed, strict JSON output.
  - `thinking: "high"` — for multi-step planning; the model internally plans the sequence then outputs clean JSON tool calls.
- **Limits:** 15 RPM | 250,000 TPM | 500 RPD | 1M token context window.
- **Key advantage:** Google's API separates the thinking trace from the final output into different JSON keys, so the thinking never corrupts the tool-call JSON.

### 4.2 Fallback Cascade (Single Flat Array)

If Gemini returns a `429 Rate Limit` or API error, the router catches the exception and cascades down this **strict, intelligence-ranked** array. Rate limits are **per-model, not per-key**, so each model has its own independent quota.

| Rank | Model | Provider | TPM | RPD | Notes |
|------|-------|----------|-----|-----|-------|
| 1 (Primary) | Gemini 3.1 Flash-Lite | Google | 250K | 500 | Dynamic thinking, native tool calling |
| 2 | openai/gpt-oss-120b | Groq | 8K | 1K | Highest raw reasoning fallback |
| 3 | llama-3.3-70b-versatile | Groq | 12K | 1K | Strong instruction following |
| 4 | moonshotai/kimi-k2-instruct | Groq | 10K | 1K | High logic/coding |
| 5 | qwen/qwen3-32b | Groq | 6K | 1K | JSON repair & math savant |
| 6 | meta-llama/llama-4-scout-17b-16e-instruct | Groq | 30K | 1K | High-bandwidth context absorber |
| 7 (Safety Net) | llama-3.1-8b-instant | Groq | 6K | 14.4K | Final reflex reply |
| 8 (Failsafe) | **App Trigger** | Local | — | — | Hardcoded "cannot fulfill" mechanism |

**All Groq models are "one-go" (standard autoregressive).** They do NOT have native thinking modes. The system never forces simulated chain-of-thought on them — it relies on their brute-force parameter size.

### 4.3 Aggregate Free Capacity

| Layer | RPM | TPM | RPD | TPD (Groq only) |
|-------|-----|-----|-----|------------------|
| Intelligent (1–2) | 45 | 258K | 1,500 | 200K + Gemini uncapped |
| Mid (1–5) | 195 | 286K | 4,500 | 1.1M + Gemini uncapped |
| Acceptable (1–7) | 255 | 322K | 19,900 | 2.1M + Gemini uncapped |

### 4.4 Model Classification

- **Supports Both (API-toggled):** Gemini 3.1 Flash-Lite only. `thinking` parameter in API request.
- **Pure One-Go:** All Groq models (gpt-oss-120b, llama-3.3-70b, kimi-k2, qwen3-32b, llama-4-scout, llama-3.1-8b).
- **Thinking-Only:** None on the list (by design — they waste tokens on simple tasks and break JSON).

---

## 5. The WhatsApp I/O Layer

### 5.1 Connection Strategy

**whatsapp-web.js** (Puppeteer-based) is chosen over Baileys because:
- Baileys is more detectable at the protocol level (missing WAM telemetry, socket fingerprinting, "hollow client" problem).
- whatsapp-web.js executes the official WhatsApp Web code, which includes built-in SIM reverification heartbeats.
- Can be hardened with `puppeteer-extra-plugin-stealth`.

### 5.2 Authentication

- Uses `LocalAuth` strategy to persist session to `./data/whatsapp_auth`.
- No QR scan required on restart (unless session expires).
- **SIM-Binding (2026):** WhatsApp enforces ~6-hour session verification. The Session Monitor handles this.

### 5.3 Stealth & Human Jitter

The daemon **MUST NOT** send messages instantly. The dispatch sequence:

1. **Read receipt:** `chat.sendSeen()` after 1–3 second random delay.
2. **"Typing..." indicator:** `chat.sendStateTyping()`.
3. **Variable typing delay:** ~50ms per character of reply, capped at 8 seconds.
4. **Random jitter:** ±15% added to all delays so they're never identical.
5. **Dispatch:** `chat.sendMessage(text)` → `chat.clearState()`.

### 5.4 Media Pipeline

- Media is **never held in RAM** as Base64.
- On `msg.hasMedia === true`: decrypt → determine extension from mimetype → generate unique filename (`timestamp_senderID.ext`) → stream to `/data/media/groups/` or `/data/media/personal/`.
- The message payload replaces the media blob with `{"media_path": "/data/media/personal/17000000_919999.jpg", "type": "image"}`.
- Vision/Audio AI tools (future) receive only this local file path.

### 5.5 Session Monitor Daemon

- Listens on `client.on('disconnected', ...)`.
- On disconnect: freezes TumblingWindow, queues pending tasks, pushes critical WebSocket alert to Dashboard.
- On reconnect: wipes auth folder if needed, restarts client, emits QR to Dashboard.

---

## 6. Ingestion Pipeline & Edge Firewall (Pre-LLM)

### 6.1 Tumbling Window Batcher

Messages do **NOT** immediately trigger LLM calls. They enter the Tumbling Window.

**Dual-Trigger Mechanism** — the window flushes when EITHER condition is met:
- **Time:** 15 seconds since the **first** unprocessed message (new messages do NOT reset the timer).
- **Count:** Accumulated `signal_weight` reaches 10.

A `last_processed_stamp` in the database prevents double-processing.

### 6.2 Heuristic Gate (Zero-Compute)

Before entering the Tumbling Window, a 0ms JavaScript filter assigns weight:

| Rule | Condition | Weight |
|------|-----------|--------|
| Noise | < 3 words, pure emojis, filler ("ok", "k", "hmm", "lol", "yes", "👍") | 0 (logged for context, doesn't advance counter) |
| Signal | Everything else | 1 |

### 6.3 Local Edge Router (4B SLM via Ollama)

When the window flushes, the batch goes to a local quantized model (not the cloud).

**Dual-classification output:**
```json
{
  "is_spam": false,
  "requires_reasoning": true
}
```

**Few-Shot Prompt:** Hardcoded 4–5 examples anchoring the attention heads for reliable binary classification. JSON mode forced via Ollama API (`"format": "json"`, `"temperature": 0.0`).

**Hardware:** ~2.2–2.8 GB VRAM for 4-bit quantized 3B model on RTX 4050 (6GB). Inference ~200ms. Leaves 3+ GB VRAM for other work.

**Routing Logic:**
- `is_spam: true` → Mark batch as processed. Abort. Cost: 0 API tokens.
- `requires_reasoning: false` → Route to **Track A** (Non-Reasoning / ReAct).
- `requires_reasoning: true` → Route to **Track B** (Reasoning / Planner).

---

## 7. Context Engine

### 7.1 The RequestContext (Skeleton Key)

The Central Engine builds this object for every batch. The **LLM never builds this** — the engine knows which message the LLM is replying to and injects the context.

```javascript
const RequestContext = {
    chat_type: "group",                    // 'personal' or 'group'
    chat_id: "group_mnnit_study",          // WhatsApp Group ID or Personal Chat ID
    sender_id: "+919999999999",            // Specific person who sent the trigger
    is_admin: false,                       // true ONLY if sender_id === MASTER_ADMIN_NUMBER
    badges: [
        "+919999999999",                   // Implicit: their phone number
        "group_mnnit_study",               // Implicit: current group context
        "@kros_devs",                      // Queried: from contact_manager.assigned_cohorts
        "global"                           // Implicit: always granted to everyone
    ]
};
```

**Inheritance Rule (Group → Personal, NOT vice versa):**
- If `chat_type === "personal"`, the engine queries SQLite for all mutual groups shared between the Admin and the Sender, and appends those group IDs to the `badges` array.
- This allows DMs to inherit group-level read permissions.
- If data was saved in a DM, the `allowed_entity` is the personal sender_id. Groups **cannot** access it (the group ID won't match the personal ID).

### 7.2 Prompt Formatting (Recency Bias)

```
[SYSTEM INSTRUCTIONS]
You are acting on behalf of Ritanshu.
Current State: {OBSERVER_OR_ACTIVE}
{DASHBOARD_GUIDELINES}

[CONVERSATION HISTORY - LAST {N} MESSAGES]
[Msg 1] (10:05 AM) +918888888888 (Rahul): Did anyone finish the assignment?
[Msg 2] (10:12 AM) +917777777777 (Aman): Not yet.
[Msg 3] (10:15 AM) Ritanshu [You]: I pushed a fix yesterday.

[--- TARGET ACTION MESSAGE ---]
[Msg 4] (11:47 AM) +918888888888 (Rahul): @Ritanshu, can your bot check your schedule?
```

**Template Rules:**
- **[Msg X]:** Numbered chronologically for LLM referencing.
- **[You]:** Admin's past messages always tagged to prevent identity confusion.
- **Isolation Line:** Final message(s) physically separated at the bottom — exploits LLM recency bias.

### 7.3 Long-Term Memory (FTS5)

- Handled via SQLite FTS5 virtual tables. No vector databases.
- Each searchable table gets a companion FTS5 virtual table.
- The `search_memo` tool queries via `MATCH` syntax for instant keyword-based recall.

---

## 8. Security Architecture (Data Access Control)

### 8.1 Core Principle: Zero-Trust, Single-Database

- **One SQLite database** (`kernel.sqlite`). No data duplication.
- Security is enforced via a **Shadow Schema** (dedicated security columns) and a **3-Tier Cascade** evaluated at the software level.
- The LLM **never** sees raw database output. The `SecurityDAC.js` interceptor structurally reduces every response.

### 8.2 The Parallel-Branch Security Model

The security model is **NOT a simple vertical ladder**. It has a parallel branch structure:

```
┌─────────────────────────────────────────────────────────┐
│  Tier 1: GLOBAL (Absolute Freedom)                      │
│  Accessible by anyone. e.g., "Busy at 10 AM"            │
├─────────────────────────┬───────────────────────────────┤
│  Branch A: GROUP DOMAIN │  Branch B: PERSONAL DOMAIN    │
│  ┌─────────────────┐    │  ┌───────────────────────┐    │
│  │ All Groups      │    │  │ All Persons            │    │
│  │ (Broad/Free)    │    │  │ (Broad/Free)           │    │
│  ├─────────────────┤    │  ├───────────────────────┤    │
│  │ Group-Specific  │    │  │ Person-Specific        │    │
│  │ (Restrictive)   │    │  │ (Restrictive)          │    │
│  └─────────────────┘    │  └───────────────────────┘    │
├─────────────────────────┴───────────────────────────────┤
│  Tier 4: INTERNAL (Absolute Restriction / Black Box)    │
│  Never passed to chat LLM. API keys, task names, etc.   │
└─────────────────────────────────────────────────────────┘
```

Tiers 2 and 3 are **horizontally parallel** — group domain and personal domain are separate branches, not stacked levels. A piece of data can be "All Groups" without being "All Persons" and vice versa.

### 8.3 Cohorts (Custom Access Control Lists)

Permissions are **NOT** tied to WhatsApp's physical group infrastructure. The Dashboard provides a **Contact Manager** where the admin creates custom tags called **Cohorts** (e.g., `@close_friends`, `@kros_devs`).

- A person can have multiple cohorts.
- A data row's `_sec` columns store comma-separated cohort/badge strings.
- Access is determined by **Set Intersection** between the user's badges and the data's required badges.

### 8.4 The Shadow Schema

For every sensitive data column `[x]`, there is a corresponding `[x]_sec` shadow column. Every table also has a `row_sec` column.

```sql
CREATE TABLE calendar_events (
    id TEXT PRIMARY KEY,
    
    -- Data Columns
    time TEXT,
    title TEXT,
    notes TEXT,
    
    -- Shadow Security Columns (Cell-Level)
    time_sec TEXT DEFAULT NULL,
    title_sec TEXT DEFAULT NULL,
    notes_sec TEXT DEFAULT NULL,
    
    -- Row-Level Security
    row_sec TEXT DEFAULT NULL
);
```

### 8.5 The 3-Tier Security Cascade Algorithm

When a tool requests data, the `SecurityDAC.js` interceptor evaluates **every requested column** against the user's badges:

```
STEP 1: CELL-LEVEL CHECK (Highest Priority)
  → Look at [column]_sec for this row.
  → If NOT NULL: evaluate badges via Set Intersection. Decision is FINAL. Stop.

STEP 2: ROW-LEVEL CHECK (Fallback 1)
  → If cell_sec was NULL, look at row_sec for this row.
  → If NOT NULL: evaluate badges. Decision is FINAL. Stop.

STEP 3: COLUMN-LEVEL CHECK (Fallback 2)
  → If BOTH cell_sec and row_sec are NULL, look up the column in the
    SchemaRegistry for this SPECIFIC table.
  → Each table has its OWN column-level defaults (e.g., "time" = global
    in calendar but might be "internal" in a finance table).
  → Evaluate against the registry default.
```

### 8.6 Output Strategy: Redacted Fields & Semantic Omission

- **If field passes:** Include `key: value` in the output JSON.
- **If field fails:** Keep the key but replace the value with `"[REDACTED]"`. This tells the LLM the field *exists* but is restricted, so it can respond naturally (e.g., *"He has something at 10 AM but I can't share the details"*) instead of being blind to the field's existence.
- **If entire row is blocked (e.g., searching for private notes):** Return a **Semantic Omission**: `{"system_flag": "ACCESS_DENIED", "reason": "This document is restricted."}`. This tells the LLM *why* it can't help, so it gives a graceful response instead of "I don't have any notes about that."
- **Schedule-specific:** A blocked time slot returns: `{"time": "10:00 AM", "title": "[REDACTED]", "notes": "[REDACTED]"}` — the LLM knows the slot is taken and that details are restricted.

### 8.7 Write Operations (Context-Binding)

When a tool **saves** data, it uses the `RequestContext` to set the `row_sec` field:

| Origin | Default `row_sec` |
|--------|-------------------|
| Admin (owner) private message | `null` (Tier 4 — completely internal by column defaults) |
| Personal DM | `requestContext.sender_id` (Person-Specific) |
| Group Chat | `requestContext.chat_id` (Group-Specific) |

- **Cell-level overrides** (`_sec` columns) remain `NULL` by default and are reserved for manual admin Dashboard updates.
- **Privilege Escalation:** Only the admin can elevate data to Global/All-Groups tier. If anyone else triggers a `visibility: "public"` argument, the engine rejects the escalation and forces Tier 3.

### 8.8 The Schema Registry

Each database table has its **own** column-level security defaults. Different tables can have different defaults for identically named columns.

```javascript
// /config/SchemaRegistry.js
module.exports = {
    "calendar_events": {
        "time": "global",       // Anyone can see time slots
        "title": "internal",    // Locked unless overridden
        "notes": "internal"
    },
    "kros_repository": {
        "module_name": "global",
        "github_link": "@kros_devs",  // Cohort-specific default
        "api_keys": "internal"
    },
    "public_resume": {
        "skill": "global",
        "years_experience": "global"
    }
};
```

---

## 9. Execution Engine

### 9.1 Behavioral Doctrine

| Context | Mode | Behavior |
|---------|------|----------|
| **Group Chat** | Silent Observer | Listens, categorizes relevance, pushes interesting items to Dashboard. Only breaks silence if explicitly @mentioned or if the bot is invoked. Uses strict guardrails — never outputs sensitive data in groups. |
| **Personal DM** | Active Proxy | Acts as the owner's representative. Handles scheduling, answers known questions, declines requests based on known preferences. Escalates to Dashboard if unsure. If contact is defined in Dashboard, adopts appropriate tone. |

### 9.2 Track A: Non-Reasoning (Autonomous ReAct)

- **Trigger:** `requires_reasoning: false` from Edge Router.
- **Model:** Gemini Flash-Lite (`thinking: "minimal"`).
- **Behavior:** Implicit tool-calling loop. The model reads the message, optionally uses tools (e.g., `search_memo`, `check_schedule`), and generates a reply.
- **Tool calls pass through:** ToolDispatcher → SecurityDAC → Plugin → ContextExtractor.

### 9.3 Track B: Reasoning (Master Orchestrator)

- **Trigger:** `requires_reasoning: true` from Edge Router.
- **Phase 1 — The Planner:** Heavy model (Gemini Flash-Lite with `thinking: "high"`, or fallback to Llama 3.3 70B) generates a **Directed Acyclic Graph (DAG)** of simple steps.
  ```json
  {
    "goal": "Extract dates from project PDF and add to calendar",
    "steps": [
      { "step": 1, "task": "Read the PDF file", "requires_reasoning": false },
      { "step": 2, "task": "Analyze and extract dates", "requires_reasoning": true },
      { "step": 3, "task": "Save to calendar", "requires_reasoning": false }
    ]
  }
  ```
- **Phase 2 — The Actor Loop:** The engine reads the plan and executes each step:
  - `requires_reasoning: false` → Fast model (Flash-Lite minimal thinking).
  - `requires_reasoning: true` → Heavy model.
  - Each step's output is committed to `active_jobs` table **before** moving to the next step (crash recovery).

### 9.4 The Tool Dispatcher

Regardless of which track, all tool requests pass through `ToolDispatcher.js`:

1. **Validation:** Ensure `tool_name` exists in registered `/plugins`.
2. **Execution:** `await Plugin[tool_name].execute(args, RequestContext)`.
3. **Security Interception:** If the plugin performed a DB READ, `SecurityDAC` structurally reduces the output.
4. **Context Truncation:** `ContextExtractor.js` truncates if payload > 60,000 chars.
5. **Return:** Sanitized JSON → back to the active LLM.

**Hallucination Catching:** If a plugin throws an error (missing argument, etc.), the ToolDispatcher returns: `[SYSTEM ERROR: Tool execution failed. Reason: {error_msg}. Please retry with corrected arguments.]`

---

## 10. Performance Governor & Failsafes

### 10.1 Execution Governor

Two telemetry counters per job: `valid_call_count` and `syntax_error_count`.

| Track | Cognitive Limit | Syntax/Error Limit |
|-------|----------------|---------------------|
| **Track A (Non-Reasoning)** | 6 valid tool calls total | 5 syntax errors/retries total |
| **Track B (Reasoning)** | 3 valid tool calls **per step** | 3 syntax errors **per step** |

- On cognitive limit breach: Engine injects `[SYSTEM: MAXIMUM CONTEXT GATHERED. GENERATE FINAL REPLY NOW.]`
- On syntax limit breach: **Termination Protocol.**

### 10.2 Termination Protocol (Kill Switch)

1. **Sever API connection** — no more tokens spent.
2. **Audit Log** — `CRITICAL` entry to `system_logs` table (prompt, chat_id, failing output).
3. **Context-Aware Dispatch:**
   - **Group:** Silent abort. No message sent.
   - **Personal DM:** Hardcoded fallback: *"I ran into a technical snag while trying to process that. I've logged the error for Ritanshu to look at later."*
4. **Dashboard Alert** — Critical WebSocket push.

### 10.3 Context Extractor (V1.0 Stub)

```javascript
const MAX_PAYLOAD_SIZE = 60000; // ~15k tokens, safe for Flash-Lite

function extractContext(toolOutput, originalQuery) {
    if (typeof toolOutput === 'string' && toolOutput.length <= MAX_PAYLOAD_SIZE)
        return toolOutput;
    if (typeof toolOutput === 'object' && JSON.stringify(toolOutput).length <= MAX_PAYLOAD_SIZE)
        return toolOutput;
    
    // V1.0: Hard-slice to prevent API crash
    const stringified = typeof toolOutput === 'string' ? toolOutput : JSON.stringify(toolOutput);
    return stringified.substring(0, MAX_PAYLOAD_SIZE) + "\n\n...[DATA TRUNCATED]...";
    
    // V2.0 (Future): SmartSummarizer or VectorSearch
}
```

### 10.4 Crash Recovery (Durable Execution)

- Every DAG step's output is committed to `active_jobs` SQLite table before advancing.
- **Boot Sequence Sweep:** On startup, before attaching to WhatsApp:
  1. Query `SELECT * FROM active_jobs WHERE status = 'in_progress'`.
  2. If jobs exist, notify the chat: *"Hold on, my system just rebooted. Picking up where I left off..."*
  3. Load `plan_json`, grab completed step outputs, resume at `current_step`.

---

## 11. Plugin Architecture

### 11.1 Plugin Interface

Every plugin in `/plugins` exports:

```javascript
module.exports = {
    schema: {
        name: "tool_name",
        description: "What this tool does",
        parameters: {
            type: "object",
            properties: { /* ... */ },
            required: ["arg1"]
        }
    },
    execute: async (args, requestContext, kernel) => {
        // Business logic...
        // Return object or string
        // Throw Error if args invalid (caught by PerformanceGov)
        return { success: true, data: "..." };
    }
};
```

### 11.2 Database Interactions

**READ Operations (Implicit Security):**
```javascript
const rawData = await kernel.db.query("SELECT * FROM table WHERE ...", [args]);
const secureData = kernel.SecurityDAC.filter(rawData, requestContext, "table_name");
return secureData;
```
The plugin does NOT write security WHERE clauses. The SecurityDAC handles everything.

**WRITE Operations (Explicit Row-Level):**
```javascript
const targetRowSec = requestContext.chat_type === 'personal'
    ? requestContext.sender_id
    : requestContext.chat_id;

await kernel.db.insert("table_name", {
    topic: args.topic,
    content: args.content,
    row_sec: targetRowSec
    // _sec columns intentionally NULL (admin-only overrides)
});
```

### 11.3 Plugin Lifecycle

When a new plugin is added:
- It declares: **Subscribe** (needs access to existing global DB tables) or **Create** (creates new table with its own Schema Registry defaults).
- The Central Engine provisions the table and registers column-level security defaults.
- All database access (read AND write) goes through the engine's security layer.

### 11.4 Hallucination Handling

Plugins **MUST** strictly `throw new Error("Missing X argument")` on invalid args. They must **NOT** attempt to guess or fix LLM syntax errors. The ToolDispatcher catches the throw and feeds it to the PerformanceGov retry loop.

---

## 12. Dashboard (GUI)

### 12.1 Responsibilities

| Module | Task | Data Source |
|--------|------|-------------|
| Status Bar | "Active", "Sleeping", "Auth Required" | WhatsApp Controller |
| Waterfall Monitor | TPM/RPD usage bar charts per model | Smart Router |
| Notification Desk | Chronological "interesting" events feed | Central Engine (SQLite) |
| Prompt Lab | Live editor for system prompt & interest filters | Engine config |
| Live Logic Log | Streaming LLM "Thought" blocks | Brain (thinking: high) |
| Contact Manager | Create/manage Cohorts, assign badges | contact_manager table |
| Knowledge Base | Add/edit facts with clearance tier dropdowns | Various tables |
| Kill Switch | Panic button to halt engine | Direct engine control |
| QR Code Display | Re-link WhatsApp session | Session Monitor |

### 12.2 Communication

- **Real-time:** WebSockets (Socket.io) for pushes (interesting findings, model switches, auth alerts).
- **Historical:** REST API querying the Central Engine's SQLite for logs and notifications.
- **No separate database** — Dashboard reads from `kernel.sqlite`.

### 12.3 Interest Logic

Two-stage evaluation:
1. **Heuristic (Fast):** Keywords (e.g., "Exam", "MNNIT", "Project", owner's name).
2. **LLM (Smart):** After generating a reply, quick classification: "Is this important enough to notify the human?"

---

## 13. SQLite Database Schema

### 13.1 System Tables

```sql
-- WAL mode MUST be enabled on boot
PRAGMA journal_mode=WAL;

-- System logs for debugging and audit
CREATE TABLE system_logs (
    id TEXT PRIMARY KEY,
    timestamp DATETIME DEFAULT CURRENT_TIMESTAMP,
    level TEXT,           -- 'INFO', 'WARNING', 'CRITICAL'
    event_type TEXT,
    message TEXT,
    metadata_json TEXT
);

-- Crash recovery: tracks in-flight DAG executions
CREATE TABLE active_jobs (
    id TEXT PRIMARY KEY,
    chat_id TEXT,
    plan_json TEXT,
    current_step INTEGER,
    step_outputs_json TEXT,
    status TEXT,          -- 'in_progress', 'failed', 'completed'
    created_at DATETIME DEFAULT CURRENT_TIMESTAMP
);

-- Contact manager for cohort/badge assignment
CREATE TABLE contact_manager (
    phone_number TEXT PRIMARY KEY,
    name TEXT,
    assigned_cohorts TEXT  -- JSON array: ["@kros_devs", "@close_friends"]
);

-- User notes with shadow schema
CREATE TABLE user_notes (
    id TEXT PRIMARY KEY,
    topic TEXT,
    content TEXT,
    topic_sec TEXT DEFAULT NULL,
    content_sec TEXT DEFAULT NULL,
    row_sec TEXT DEFAULT NULL
);

-- FTS5 index for long-term memory search
CREATE VIRTUAL TABLE user_notes_fts USING fts5(
    topic, content,
    content='user_notes',
    content_rowid='rowid'
);

-- Calendar events with shadow schema
CREATE TABLE calendar_events (
    id TEXT PRIMARY KEY,
    time TEXT,
    title TEXT,
    notes TEXT,
    time_sec TEXT DEFAULT NULL,
    title_sec TEXT DEFAULT NULL,
    notes_sec TEXT DEFAULT NULL,
    row_sec TEXT DEFAULT NULL
);
```

---

## 14. Message Lifecycle (End-to-End)

```
1. ARRIVAL
   WhatsAppDaemon receives encrypted message.
   → If media: MediaPipeline saves to disk, replaces payload with file path.
   → Blocked/status messages dropped.

2. BUFFERING
   Message enters TumblingWindow.
   HeuristicGate assigns weight (0=noise, 1=signal).
   Window flushes on 15s timeout OR 10 signal-weight accumulation.

3. EDGE TRIAGE
   Batched payload → EdgeRouter (local 4B SLM via Ollama).
   → is_spam: true → Mark processed, abort. Cost: 0 tokens.
   → requires_reasoning: false → Track A.
   → requires_reasoning: true → Track B.

4. CONTEXT BUILDING
   ContextBuilder assembles RequestContext (badges, cohorts, mutual groups).
   Formats prompt with numbered history, [You] tags, isolation line.

5. EXECUTION
   Track A (ReAct) or Track B (Planner → Actor Loop).
   LLM requests tool → ToolDispatcher intercepts:
     → SecurityDAC runs 3-Tier cascade on output.
     → ContextExtractor truncates if needed.
     → PerformanceGov tracks call count & errors.

6. PERSISTENCE
   Track B: Each step committed to active_jobs before advancing.
   Write operations: Plugins map RequestContext → row_sec.

7. DISPATCH
   Final text → WhatsAppDaemon → Stealth sequence:
   sendSeen → delay → sendStateTyping → typing delay → sendMessage.

8. FAILSAFE
   If all 7 models exhausted:
     → Group: Silent abort.
     → DM: Hardcoded fallback message.
     → Dashboard: SYSTEM_FAILURE alert.
```

---

## 15. Design Decisions Log

These decisions were explicitly made during the design phase and should not be revisited without the admin's approval:

| Decision | Rationale |
|----------|-----------|
| Manual execution loop, no LangChain/LangGraph | Full control over state, routing, and JSON parsing |
| Cloud-first, not local-first | 6GB VRAM insufficient for reliable agentic tool-calling with sub-10B models |
| Gemini 3.1 Flash-Lite as primary | 250K TPM, dynamic thinking, native tool calling, 1M context |
| Single flat fallback array, not categorized routing | Cleaner architecture; TPM cascade naturally self-filters by payload size |
| whatsapp-web.js over Baileys | Lower protocol detection risk, SIM-binding compliance |
| Single SQLite database, not 6 separate DBs | Avoids synchronization nightmares |
| Shadow Schema (_sec columns) per cell | Most rigid, auditable, zero-JSON-parsing approach |
| Per-table column defaults in SchemaRegistry | Domain isolation — same column name can have different defaults in different tables |
| Cohorts decoupled from WhatsApp groups | Supports sharing with custom groups of people who don't share a WhatsApp group |
| Local 4B SLM as edge router AND triage | Eliminates cloud dependency for spam filtering and reasoning classification |
| FTS5 for long-term memory, no vector DB | Sufficient for keyword recall, simpler architecture |
| ContextExtractor as V1.0 stub (pass-through/truncate) | Reserves architectural space for future smart summarization |
| Gemini 3 Flash Live excluded | WebSocket-based, useless for text-only WhatsApp daemon |

---

*End of Final Architecture Specification.*
