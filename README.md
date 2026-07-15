<![CDATA[<div align="center">

# 🧠 WhatsApp AI Kernel

### A Microkernel Edge-AI Proxy Gateway for WhatsApp

*An operating-system-grade AI assistant that acts as your digital proxy on WhatsApp — managing conversations, enforcing military-grade data access controls, evading bot detection, and orchestrating multi-model AI agents — all from a single Node.js process.*

[![Node.js](https://img.shields.io/badge/Node.js-v18+-339933?logo=nodedotjs&logoColor=white)](https://nodejs.org/)
[![SQLite](https://img.shields.io/badge/SQLite-WAL_Mode-003B57?logo=sqlite&logoColor=white)](https://www.sqlite.org/)
[![Gemini](https://img.shields.io/badge/Gemini_3.1-Flash_Lite-4285F4?logo=google&logoColor=white)](https://ai.google.dev/)
[![License](https://img.shields.io/badge/License-ISC-blue.svg)](LICENSE)

---

**[Architecture](#-architecture-overview) · [Security](#-security-architecture) · [Anti-Detection](#-anti-detection--stealth-system) · [Multi-Agent System](#-multi-agent-execution-engine) · [Token Optimization](#-token-optimization-strategies) · [Setup](#-getting-started)**

</div>

---

## 📋 Table of Contents

- [Overview](#-overview)
- [Why This Project Exists](#-why-this-project-exists)
- [Architecture Overview](#-architecture-overview)
- [Tech Stack](#-tech-stack)
- [Anti-Detection & Stealth System](#-anti-detection--stealth-system)
- [Security Architecture](#-security-architecture)
- [Multi-Agent Execution Engine](#-multi-agent-execution-engine)
- [Ingestion Pipeline & Edge Firewall](#-ingestion-pipeline--edge-firewall)
- [Plugin System (Loadable Kernel Modules)](#-plugin-system-loadable-kernel-modules)
- [Token Optimization Strategies](#-token-optimization-strategies)
- [Real-Time Dashboard](#-real-time-dashboard)
- [Database Design](#-database-design)
- [Message Lifecycle (End-to-End)](#-message-lifecycle-end-to-end)
- [Project Structure](#-project-structure)
- [Getting Started](#-getting-started)
- [Key Design Decisions](#-key-design-decisions)
- [Future Roadmap](#-future-roadmap)

---

## 🌐 Overview

WhatsApp AI Kernel is a **self-hosted, privacy-first AI assistant** that operates as a transparent proxy for your WhatsApp account. It doesn't just respond to messages — it operates like a microkernel OS:

- **Silently observes** group conversations, extracting intel and flagging interesting events
- **Actively represents** the owner in personal DMs, handling scheduling, Q&A, and knowledge recall
- **Enforces granular data access control** at the database cell level, so the AI *physically cannot* leak private data even if it tries
- **Mimics human behavior** with typing indicators, read receipts, and variable response delays to evade WhatsApp's bot detection
- **Orchestrates multi-model AI agents** across 8+ LLMs with automatic failover cascading
- **Costs $0 in API fees** by leveraging free tiers across Google AI Studio and Groq

---

## 💡 Why This Project Exists

Most WhatsApp bots are simple request-response scripts. This project tackles fundamentally harder problems:

| Problem | How This Project Solves It |
|---|---|
| WhatsApp actively detects and bans bots | Full human-behavior simulation with stealth Puppeteer, typing jitter, and read receipts |
| LLMs can hallucinate and leak private data | Zero-trust architecture where security is enforced at the *software level*, not via prompts |
| API rate limits kill sustained usage | 8-model fallback cascade across 2 providers with circular retry and telemetry tracking |
| Group chats are noisy and expensive | 3-stage pre-LLM filtering pipeline (Heuristic Gate → Tumbling Window → Edge Router) eliminates noise at zero token cost |
| Complex tasks require multi-step planning | Dual-track execution engine with DAG-based task planning and crash-recoverable durable execution |
| LLMs don't know what time it is | Tool-augmented architecture with 11 loadable plugins for real-world actions |

---

## 🏗 Architecture Overview

The system follows a **Microkernel architecture** — identical in philosophy to an operating system kernel:

```
┌──────────────────────────────────────────────────────────────────────┐
│                        DASHBOARD (Admin Terminal)                     │
│            Real-time WebSocket monitoring + REST control              │
├──────────────────────────────────────────────────────────────────────┤
│                                                                      │
│  ┌─────────────┐    ┌──────────────┐    ┌──────────────────────────┐ │
│  │  WhatsApp    │    │  Ingestion   │    │  Execution Engine        │ │
│  │  I/O Layer   │───▶│  Pipeline    │───▶│  ┌────────┐ ┌────────┐  │ │
│  │             │    │              │    │  │Track A │ │Track B │  │ │
│  │ • Stealth   │    │ • Heuristic  │    │  │(ReAct) │ │(DAG    │  │ │
│  │   Dispatch  │    │   Gate       │    │  │ Loop   │ │ Plan)  │  │ │
│  │ • Media     │    │ • Tumbling   │    │  └────┬───┘ └───┬────┘  │ │
│  │   Pipeline  │    │   Window     │    │       │         │       │ │
│  │ • Session   │    │ • Edge       │    │  ┌────▼─────────▼────┐  │ │
│  │   Monitor   │    │   Router     │    │  │  Tool Dispatcher  │  │ │
│  └─────────────┘    └──────────────┘    │  └────────┬──────────┘  │ │
│                                          │           │             │ │
│  ┌───────────────────────────────────────┼───────────┼───────────┐ │ │
│  │              KERNEL CORE              │           │           │ │ │
│  │  ┌──────────────┐ ┌──────────────┐   │  ┌────────▼────────┐  │ │ │
│  │  │ Context      │ │ Performance  │   │  │  Security DAC   │  │ │ │
│  │  │ Builder      │ │ Governor     │   │  │  (3-Tier        │  │ │ │
│  │  │ (Skeleton    │ │ (Kill Switch)│   │  │   Cascade)      │  │ │ │
│  │  │  Key)        │ │              │   │  └────────┬────────┘  │ │ │
│  │  └──────────────┘ └──────────────┘   │           │           │ │ │
│  └───────────────────────────────────────┼───────────┼───────────┘ │ │
│                                          │           │             │ │
│  ┌───────────────────────────────────────┼───────────▼───────────┐ │ │
│  │              PLUGINS (Loadable Kernel Modules)                │ │ │
│  │  Calendar · Notes · Memo Search · Reminders · Web Search     │ │ │
│  │  Deep Search · Contact Lookup · Self-Ping · Cohort Manager   │ │ │
│  └──────────────────────────────────────────────────────────────┘ │ │
│                                                                      │
│  ┌──────────────────────────────────────────────────────────────┐   │
│  │              SQLite (WAL Mode) — Single Source of Truth       │   │
│  │  kernel.sqlite with Shadow Schema + FTS5 Full-Text Search    │   │
│  └──────────────────────────────────────────────────────────────┘   │
└──────────────────────────────────────────────────────────────────────┘
```

| Component | OS Analogy | Role |
|---|---|---|
| **Central Engine** | The Kernel | Routing, security enforcement, I/O, lifecycle |
| **Tool Plugins** | Loadable Kernel Modules | Business logic, DB operations, return raw data |
| **Security DAC** | File-permission subsystem | Enforces Cell→Row→Column access control |
| **Edge Router** | Hardware firewall | Classifies traffic before it reaches the cloud |
| **Dashboard** | Admin terminal | Out-of-band observation, configuration, override |

> **Core Design Principle:** The LLM is treated as an **unprivileged user-space application**. It never queries databases directly, never builds its own security context, and never decides what data it can see. All access control is enforced by the Kernel at the software level, not by prompt instructions.

---

## 🔧 Tech Stack

| Layer | Technology | Purpose |
|---|---|---|
| Runtime | **Node.js v18+** | Single language across all layers |
| Database | **better-sqlite3** | WAL mode for concurrent read/writes |
| Full-Text Search | **SQLite FTS5** | Long-term memory recall, no vector DB needed |
| WhatsApp I/O | **whatsapp-web.js** + Puppeteer | Executes official WhatsApp Web code |
| Stealth | **puppeteer-extra-plugin-stealth** | Evades headless browser detection |
| Cloud AI (Primary) | **Google AI Studio** — Gemini 3.1 Flash-Lite | Dynamic thinking, native tool calling, 1M context |
| Cloud AI (Fallback) | **Groq** — Llama 3.3 70B, Llama 3.1 8B | High-speed inference fallback |
| Dashboard | **Express + Socket.io** | Real-time WebSocket admin panel |
| Media Pipeline | **Node.js fs + Buffer** | Stream-to-disk, zero RAM bloat |

---

## 🥷 Anti-Detection & Stealth System

WhatsApp actively hunts and bans bot accounts. This system employs multiple layers of deception:

### Why whatsapp-web.js Over Baileys

Most bot frameworks use **Baileys** (raw WebSocket protocol reimplementation), which is trivially detectable:

| Detection Vector | Baileys | whatsapp-web.js (This Project) |
|---|---|---|
| WAM telemetry heartbeats | ❌ Missing | ✅ Built into official code |
| Socket fingerprinting | ❌ Anomalous patterns | ✅ Matches real browser |
| SIM reverification (2026) | ❌ Fails | ✅ Handled by Session Monitor |
| "Hollow client" detection | ❌ Missing DOM/JS engine | ✅ Full Chromium execution |
| `navigator.webdriver` flag | ❌ Exposed | ✅ Patched by stealth plugin |

### Human Behavior Simulation

Every outgoing message passes through a **Stealth Dispatch Sequence** that mimics human reading and typing patterns:

```
1. 📖 Read Receipt     → chat.sendSeen() after 500-1500ms random delay
2. ⌨️  Typing Indicator → chat.sendStateTyping() 
3. ⏱️  Typing Duration  → ~50ms per character, capped at 8 seconds
4. 🎲 Random Jitter    → ±15% added to ALL delays (never identical)
5. 📤 Dispatch          → chat.sendMessage() → chat.clearState()
```

```javascript
// From WhatsAppDaemon.js — stealthReply()
async stealthReply(chatId, textReply) {
    const chat = await this.client.getChatById(chatId);
    await chat.sendSeen();                                         // Step 1
    await new Promise(r => setTimeout(r, MIN_READ_DELAY_MS + Math.random() * 500));
    await chat.sendStateTyping();                                  // Step 2
    const typingDuration = Math.min(
        textReply.length * TYPING_SPEED_MS_PER_CHAR,               // Step 3
        MAX_TYPING_DURATION_MS
    );
    await new Promise(r => setTimeout(r, typingDuration));
    await chat.sendMessage(textReply);                             // Step 5
    await chat.clearState();
}
```

### Additional Stealth Measures

- **Puppeteer Stealth Plugin:** Patches `navigator.webdriver`, WebGL fingerprinting, Chrome runtime detection, and 10+ other headless browser tells
- **`--disable-blink-features=AutomationControlled`:** Removes the Blink automation flag
- **Session Persistence:** `LocalAuth` strategy eliminates repeated QR scans (which would be suspicious)
- **Group Observer Doctrine:** In group chats, the bot silently processes messages without replying (unless explicitly @mentioned), avoiding the "always-online" detection pattern
- **Variable Response Timing:** All delays include random jitter, so the bot never responds with machine-precision timing

---

## 🔒 Security Architecture

> **Problem:** LLMs are unpredictable. If you ask an LLM "don't share private data," it will eventually hallucinate and share it anyway. Prompt-based security is not security.

> **Solution:** This system enforces access control **structurally at the software level**. The LLM physically never sees restricted data — it's filtered out before reaching the model's context.

### Zero-Trust, Single-Database Model

All data lives in one SQLite database (`kernel.sqlite`). Security is enforced via a **Shadow Schema** — dedicated security columns that shadow every data column — and a **3-Tier Cascade** evaluated by the SecurityDAC interceptor.

### The 4-Tier Parallel-Branch Security Model

```
┌─────────────────────────────────────────────────────────┐
│  Tier 1: GLOBAL (Anyone can see)                         │
│  Example: "Busy at 10 AM" (time slot visibility)         │
├─────────────────────────┬───────────────────────────────┤
│  Branch A: GROUP DOMAIN │  Branch B: PERSONAL DOMAIN     │
│  ┌─────────────────┐    │  ┌───────────────────────┐     │
│  │ All Groups      │    │  │ All Persons            │     │
│  │ (Broad/Free)    │    │  │ (Broad/Free)           │     │
│  ├─────────────────┤    │  ├───────────────────────┤     │
│  │ Group-Specific  │    │  │ Person-Specific        │     │
│  │ (Restrictive)   │    │  │ (Restrictive)          │     │
│  └─────────────────┘    │  └───────────────────────┘     │
├─────────────────────────┴───────────────────────────────┤
│  Tier 4: INTERNAL (Black Box)                            │
│  Never visible to the LLM. API keys, job plans, etc.     │
└─────────────────────────────────────────────────────────┘
```

> Tiers 2 and 3 are **horizontally parallel** — a data field can be "All Groups" without being "All Persons" and vice versa. This is NOT a simple vertical privilege ladder.

### Shadow Schema

For every sensitive data column `[x]`, there is a corresponding `[x]_sec` shadow column. Every table also has a `row_sec` column:

```sql
CREATE TABLE calendar_events (
    id TEXT PRIMARY KEY,
    
    -- Data Columns
    time TEXT,       title TEXT,       notes TEXT,
    
    -- Shadow Security Columns (per-cell ACL)
    time_sec TEXT DEFAULT NULL,
    title_sec TEXT DEFAULT NULL,
    notes_sec TEXT DEFAULT NULL,
    
    -- Row-Level Security
    row_sec TEXT DEFAULT NULL
);
```

### The 3-Tier Security Cascade Algorithm

When any plugin requests data, the `SecurityDAC.js` interceptor evaluates **every column** against the requesting user's badges:

```
STEP 1: CELL-LEVEL CHECK (Highest Priority)
  → Look at [column]_sec for this specific row.
  → If NOT NULL: evaluate badges via Set Intersection. FINAL.

STEP 2: ROW-LEVEL CHECK (Fallback 1)
  → If cell_sec was NULL, look at row_sec.
  → If NOT NULL: evaluate badges. FINAL.

STEP 3: COLUMN-LEVEL CHECK (Fallback 2 — Schema Registry)
  → If BOTH cell_sec and row_sec are NULL, look up column
    defaults in the SchemaRegistry for this SPECIFIC table.
  → "global" → everyone sees it.
  → "internal" → admin only.
  → "@cohort_tag" → set intersection with user badges.
```

### What the LLM Sees (Output Strategy)

The SecurityDAC uses **Redacted Fields** instead of complete omission, enabling natural conversational responses:

| Scenario | What the LLM Receives | How It Responds |
|---|---|---|
| Field passes | `"title": "Coffee with Rahul"` | "You have coffee with Rahul at 10 AM" |
| Field fails | `"title": "[REDACTED]"` | "You have something at 10 AM but the details are private" |
| Entire row blocked | `{"system_flag": "ACCESS_DENIED"}` | "That document is restricted, I can't access it" |

### Cohort-Based Access Control

Permissions use **custom Cohorts** (like `@close_friends`, `@kros_devs`) managed through the Dashboard, completely decoupled from WhatsApp's group infrastructure. Access is determined by **set intersection** between the user's badges and the data's required badges:

```javascript
// RequestContext (built by the kernel, NEVER by the LLM)
const RequestContext = {
    sender_id: "+919999999999",
    chat_id: "group_mnnit_study",
    is_admin: false,
    badges: [
        "+919999999999",       // Their phone number
        "group_mnnit_study",   // Current group
        "@kros_devs",          // Assigned cohort
        "global"               // Everyone gets this
    ]
};
```

### Write-Operation Security (Context-Binding)

When data is *saved*, the system automatically binds it to the originating context:

| Origin | Default `row_sec` | Effect |
|---|---|---|
| Admin private message | `null` → falls to column defaults (internal) | Completely private |
| Personal DM | `requestContext.sender_id` | Only that person can read it back |
| Group Chat | `requestContext.chat_id` | Only that group's members can access it |

**Privilege escalation is blocked** — only the admin can elevate data to Global/All-Groups tier.

---

## 🤖 Multi-Agent Execution Engine

The system uses a **dual-track execution model** inspired by Daniel Kahneman's "Thinking, Fast and Slow":

### Track A: Fast Autonomous ReAct Loop (System 1)

- **Trigger:** Edge Router classifies `requires_reasoning: false`
- **Model:** Gemini 3.1 Flash-Lite (minimal thinking mode)
- **Behavior:** Implicit tool-calling loop — the model reads the message, optionally uses tools, and generates a reply
- **Limits:** 6 tool calls max, 5 syntax errors max before Termination Protocol

```
User Message → LLM → [Tool Call?] → SecurityDAC → Plugin → [Repeat?] → Final Reply
```

### Track B: DAG-Based Planner (System 2)

- **Trigger:** Edge Router classifies `requires_reasoning: true`
- **Phase 1 — The Planner:** Generates a **Directed Acyclic Graph (DAG)** of simple steps
- **Phase 2 — The Actor Loop:** Executes each step, routing to fast or heavy models per-step

```json
{
  "plan": [
    { "step": 1, "task": "Read the PDF file", "requires_reasoning": false },
    { "step": 2, "task": "Analyze and extract dates", "requires_reasoning": true },
    { "step": 3, "task": "Save to calendar", "requires_reasoning": false }
  ]
}
```

Each step's output is committed to SQLite **before advancing**, enabling crash recovery.

### Self-Ping Continuation

A novel mechanism allowing the LLM to send an **immediate acknowledgment** and queue a **follow-up task** for itself:

```
User: "What's on my schedule tomorrow?"
Bot:  "Let me check your calendar, one sec..."  ← Immediate reply
      [calls get_datetime → query_calendar]
Bot:  "You have a meeting at 2 PM with Rahul."  ← Follow-up reply
```

This creates natural, human-like multi-turn responses with depth-limited recursion (max 3 self-pings).

### Model Fallback Cascade

If the primary model hits rate limits, the system cascades through **7 models across 2 providers** with circular retry:

| Rank | Model | Provider | Strengths |
|---|---|---|---|
| 1 (Primary) | Gemini 3.1 Flash-Lite | Google | Dynamic thinking, native tool calling |
| 2 | Gemma 4 31B | Google | Strong reasoning/thinking |
| 3 | Gemini 2.5 Flash | Google | Fast and capable |
| 4 | Gemini 2.0 Flash | Google | Stable fallback |
| 5 | Llama 3.3 70B | Groq | Strong instruction following |
| 6 (Safety Net) | Llama 3.1 8B | Groq | High-bandwidth, last resort |
| 7 (Failsafe) | **App Trigger** | Local | Hardcoded "cannot fulfill" message |

The **circular retry** mechanism loops back to the first model after exhausting the list, with a 2-second cooldown between passes, effectively handling transient rate limits.

### Performance Governor & Kill Switch

Two telemetry counters track every job:

| Track | Cognitive Limit | Syntax Error Limit |
|---|---|---|
| Track A | 6 total tool calls | 5 total errors |
| Track B | 3 per step | 3 per step |

On limit breach → **Termination Protocol:**
1. Sever API connection (stop spending tokens)
2. Audit log to `system_logs` table with full context
3. Context-aware response (silent in groups, fallback message in DMs)
4. Dashboard CRITICAL alert via WebSocket

---

## 🛡 Ingestion Pipeline & Edge Firewall

A 3-stage filter eliminates noise **before** any cloud API call, saving potentially thousands of tokens per day:

```
Incoming        ┌──────────────┐     ┌─────────────┐     ┌──────────────┐
Message ──────▶ │ Heuristic    │────▶│  Tumbling    │────▶│  Edge Router │──▶ Execution
                │ Gate         │     │  Window      │     │  (Gemini)    │    Engine
                │ (0ms, zero   │     │  (5s batch   │     │  (Binary     │
                │  compute)    │     │   or 10-wt)  │     │   classify)  │
                └──────────────┘     └─────────────┘     └──────────────┘
                    │                                          │
                    ▼                                          ▼
                Weight 0 = Noise                         is_spam: true
                (logged, doesn't                         → Abort. Cost: 0
                 advance counter)                          cloud tokens
```

### Stage 1: Heuristic Gate (Zero-Compute)

A pure JavaScript filter running in 0ms that assigns signal weight:

| Rule | Condition | Weight |
|---|---|---|
| Noise | < 3 words, pure emojis, filler ("ok", "k", "hmm", "lol", "👍") | 0 |
| Signal | Everything else | 1 |

Weight-0 messages are logged for context but don't advance the batch counter.

### Stage 2: Tumbling Window Batcher

Messages are **never** sent to the LLM individually. They're batched using a **dual-trigger** window:

- **Time trigger:** 5 seconds since the first unprocessed message (new messages do NOT reset the timer)
- **Count trigger:** Accumulated signal weight reaches 10

This collapses rapid-fire group chat into a single efficient LLM call.

### Stage 3: Edge Router (AI Classification)

The batched payload goes to a fast Gemini model for binary classification:

```json
{
  "is_spam": false,
  "requires_reasoning": true,
  "is_directed_at_bot": false
}
```

- Uses **few-shot prompting** with hardcoded examples for reliable classification
- Forced JSON output via `responseMimeType: "application/json"` and `temperature: 0.0`
- Has its own 3-model fallback cascade (independent of the execution engine)
- **Personal DMs are NEVER classified as spam** — the system overrides the Edge Router for DMs

---

## 🧩 Plugin System (Loadable Kernel Modules)

Plugins are self-contained tools that the LLM can invoke. They follow a strict interface contract and are auto-loaded at boot:

### Available Plugins

| Plugin | Description | Security Model |
|---|---|---|
| `save_calendar_event` | Save events with time, title, notes | Auto-bound `row_sec` from context |
| `query_calendar` | Search calendar by date/keyword | SecurityDAC auto-filters results |
| `save_note` | Persist knowledge to long-term memory | Context-bound row security |
| `search_memo` | FTS5 keyword search across saved notes | SecurityDAC auto-filters results |
| `deep_search_history` | AI-powered semantic search across entire chat history | Chunked processing for large histories |
| `web_search` | DuckDuckGo Lite scraper (no API key needed) | No DB access |
| `set_reminder` | Schedule future WhatsApp messages | Time-validated, auto-dispatched |
| `get_datetime` | Current date/time/timezone | Pure utility |
| `contact_lookup` | Search contacts by name/number | SecurityDAC strips internal fields |
| `manage_cohort` | Add/remove cohort tags from contacts | **Admin-only** with hard enforcement |
| `self_ping` | Send immediate reply + queue follow-up | Depth-limited recursion (max 3) |

### Plugin Interface Contract

```javascript
module.exports = {
    schema: {
        name: "tool_name",
        description: "What this tool does",
        db_table: "table_name",           // Optional: enables auto SecurityDAC filtering
        parameters: {
            type: "object",
            properties: { /* JSON Schema */ },
            required: ["arg1"]
        }
    },
    execute: async (args, requestContext, kernel) => {
        // Business logic ONLY — no security logic
        // kernel.db for database access
        // kernel.SecurityDAC for explicit filtering (optional, auto-done if db_table set)
        // MUST throw Error() on invalid args (caught by PerformanceGov)
        return { success: true, data: "..." };
    }
};
```

### Centralized Security Pipeline

Plugins **never** handle security themselves. The `ToolDispatcher` enforces a strict pipeline:

```
LLM Tool Call → Validate → Plugin.execute() → SecurityDAC.filter() → ContextExtractor → Return
```

1. **Validate:** Tool exists in registered plugins
2. **Execute:** Plugin runs business logic, returns raw data
3. **Security Intercept:** If plugin declares `db_table`, every row is filtered through SecurityDAC's 3-tier cascade
4. **Context Truncate:** If payload > 60,000 chars (~15K tokens), hard-truncate with warning
5. **Return:** Sanitized, right-sized JSON back to the LLM

---

## 💰 Token Optimization Strategies

The system aggressively minimizes API token consumption:

### 1. Three-Stage Pre-LLM Filtering
- **Heuristic Gate** kills noise at zero compute cost
- **Tumbling Window** batches multiple messages into single LLM calls
- **Edge Router** aborts spam before it reaches the execution engine

### 2. Dual-Track Routing
- Simple messages → Fast model with minimal thinking (fewer output tokens)
- Complex tasks → DAG decomposition (each sub-step uses the minimum model needed)

### 3. Context Extraction & Truncation
- Tool outputs exceeding 60,000 characters are truncated before entering the LLM context
- Array results are iteratively shrunk (items popped) until they fit within bounds
- Prevents context overflow while preserving maximum useful information

### 4. Prompt Formatting with Recency Bias
- Conversation history is formatted with **numbered chronological messages** and an **isolation line**
- New (unprocessed) messages are physically separated at the bottom, exploiting LLM recency bias for accurate targeting
- Bot's own messages tagged with `[You]` to prevent identity confusion

### 5. Observer Mode Suppression
- In group chats, the LLM may process messages and use tools, but **reply suppression** prevents unnecessary output generation
- The `[SILENT]` directive allows the LLM to process context without generating a response

### 6. Per-Table Column Defaults
- The Schema Registry means the system doesn't need to store per-cell security metadata for columns with predictable access patterns — only exceptions need explicit `_sec` values

### 7. Free-Tier Aggregation
- All 7 models across 2 providers operate on **free tiers**, providing an aggregate capacity of:
  - Up to **255 RPM** across all models
  - Up to **322K TPM** combined
  - Up to **19,900 RPD** total daily requests

---

## 📊 Real-Time Dashboard

A full-featured admin command center served on `localhost:3000`:

| Module | Function |
|---|---|
| **Status Bar** | WhatsApp connection state (Connected / Auth Required / Disconnected) |
| **Live Logic Log** | Real-time streaming of all console output via WebSocket |
| **Model Telemetry** | Per-model success rate, latency, request counts, fallback tracking |
| **Calendar Manager** | CRUD operations with security tier controls |
| **Knowledge Base** | Notes editor with row/cell security overrides |
| **Contact Manager** | Create/manage contacts and assign cohort badges |
| **Reminder Manager** | View and delete scheduled reminders |
| **Prompt Lab** | 3-level cascading guidelines editor (Global → Domain → Entity) |
| **Security Editor** | Per-cell `_sec` and `_alias` column overrides |
| **QR Display** | Re-link WhatsApp session when auth expires |
| **Kill Switch** | Panic button to pause/resume the engine |

### Dashboard Guidelines (3-Level Priority Cascade)

The admin can set behavioral directives that the LLM **must** follow, organized by priority:

```
[PRIORITY 1 — GLOBAL GUARDRAIL]        → Applies to ALL conversations
[PRIORITY 2 — DOMAIN RULE]             → Applies to groups or DMs
[PRIORITY 3 — ENTITY OVERRIDE]         → Applies to a specific chat (HIGHEST PRIORITY)
```

Higher priority rules override lower ones, giving fine-grained behavioral control.

---

## 🗄 Database Design

Single SQLite database (`kernel.sqlite`) with WAL mode, Shadow Schema, and FTS5:

### Core Tables

| Table | Purpose | Security Model |
|---|---|---|
| `messages` | Every WhatsApp message (incoming + outgoing) | `row_sec` bound to chat context |
| `calendar_events` | Schedule entries | Shadow Schema (cell + row + column defaults) |
| `user_notes` | Long-term memory / knowledge base | Shadow Schema with FTS5 index |
| `contact_manager` | Contacts with cohort badge assignments | `name` = global, rest = internal |
| `reminders` | Scheduled future messages | All columns internal |
| `active_jobs` | Crash recovery for in-flight Track B DAGs | All columns internal |
| `system_logs` | Audit trail, errors, termination records | All columns internal |
| `dashboard_guidelines` | Admin behavioral directives for the LLM | Priority-cascaded |

### FTS5 Full-Text Search

Both `user_notes` and `messages` have companion FTS5 virtual tables with automatic sync triggers:

```sql
CREATE VIRTUAL TABLE user_notes_fts USING fts5(
    topic, content,
    content='user_notes',
    content_rowid='rowid'
);

-- Auto-sync triggers for INSERT, UPDATE, DELETE
CREATE TRIGGER user_notes_ai AFTER INSERT ON user_notes BEGIN
    INSERT INTO user_notes_fts(rowid, topic, content)
    VALUES (new.rowid, new.topic, new.content);
END;
```

---

## 🔄 Message Lifecycle (End-to-End)

```
1. ARRIVAL
   WhatsApp Web receives encrypted message via Puppeteer.
   → If media: MediaPipeline saves to disk, replaces blob with file path.
   → Status messages and empty events are dropped.

2. LOGGING
   Every message is persisted to the messages table immediately.
   → row_sec bound to sender (DM) or group (group chat).

3. GROUP OBSERVER CHECK
   If group message: check for @mention or reply-to-bot.
   → Set group_engaged flag for engagement/silence decision.

4. BUFFERING
   Message enters TumblingWindow.
   → HeuristicGate assigns weight (0=noise, 1=signal).
   → Window flushes on 5s timeout OR 10 signal-weight accumulation.

5. EDGE TRIAGE
   Batched payload → EdgeRouter (Gemini classification).
   → is_spam: true → Drop. Cost: 0 execution tokens.
   → is_directed_at_bot: true/false → Sets engagement.
   → requires_reasoning → Selects Track A or B.

6. CONTEXT BUILDING
   ContextBuilder assembles RequestContext (badges, cohorts).
   → Formats prompt with numbered history, [You] tags, isolation line.
   → Loads Dashboard Guidelines (3-level priority cascade).

7. EXECUTION
   Track A (ReAct loop) or Track B (DAG Planner → Actor Loop).
   → LLM requests tool → ToolDispatcher intercepts:
     → SecurityDAC runs 3-Tier cascade on output.
     → ContextExtractor truncates if needed.
     → PerformanceGov tracks call count & errors.

8. PERSISTENCE
   Track B: Each step committed to active_jobs before advancing.
   Write operations: Plugins map RequestContext → row_sec.

9. STEALTH DISPATCH
   Final text → WhatsAppDaemon → Stealth Sequence:
   → sendSeen → delay → sendStateTyping → typing delay → sendMessage.

10. FAILSAFE
    If all models exhausted:
    → Group: Silent abort (no message sent).
    → DM: Hardcoded fallback message.
    → Dashboard: CRITICAL WebSocket alert.
```

---

## 📁 Project Structure

```
/whatsapp-ai-kernel
├── package.json
├── .env                           # API keys, admin number, Ollama URL
├── /config
│   ├── SchemaRegistry.js          # Per-table column-level security defaults
│   ├── RouterPolicy.js            # System prompts, model cascade, persona config
│   └── HardwareConfig.js          # Batch limits, payload caps, jitter timings
├── /src
│   ├── index.js                   # Bootloader: WAL init, crash recovery, daemon start
│   ├── /io                        # Layer 1: Physical I/O
│   │   ├── WhatsAppDaemon.js      # Puppeteer wrapper, stealth dispatch, session monitor
│   │   ├── MediaPipeline.js       # Intercept → decode → stream to disk → return path
│   │   └── ReminderDaemon.js      # 30s interval background reminder dispatcher
│   ├── /ingestion                 # Layer 2: Edge Firewall (Pre-LLM)
│   │   ├── HeuristicGate.js       # Zero-compute noise filter
│   │   ├── TumblingWindow.js      # 5s OR 10-signal-weight batcher
│   │   └── EdgeRouter.js          # Gemini classifier → {spam, reasoning, directed}
│   ├── /kernel                    # Layer 3-4: Core Engine + Security
│   │   ├── ContextBuilder.js      # Builds RequestContext (badges), formats LLM prompt
│   │   ├── SecurityDAC.js         # 3-Tier cascade interceptor (Cell → Row → Column)
│   │   ├── PerformanceGov.js      # Execution governor (tool call limits, kill switch)
│   │   ├── ContextExtractor.js    # Payload truncator (60K char limit)
│   │   ├── ModelTelemetry.js      # Per-model performance tracking singleton
│   │   └── Database.js            # SQLite init, WAL mode, schema provisioning
│   ├── /execution                 # Layer 5: Orchestration
│   │   ├── TrackA_ReAct.js        # Fast autonomous loop with circular model rotation
│   │   ├── TrackB_Planner.js      # DAG generator + step-by-step executor
│   │   └── ToolDispatcher.js      # Plugin loader, security pipeline, error handling
│   ├── /plugins                   # Layer 6: Loadable Kernel Modules
│   │   ├── _PluginInterface.js    # Base interface template
│   │   ├── Calendar.js            # Save calendar events
│   │   ├── ReadCalendar.js        # Query calendar with SecurityDAC
│   │   ├── SaveNote.js            # Persist notes to long-term memory
│   │   ├── MemoSearch.js          # FTS5-powered keyword search
│   │   ├── DeepSearchHistory.js   # AI-powered semantic history search
│   │   ├── WebSearch.js           # DuckDuckGo Lite scraper
│   │   ├── SetReminder.js         # Schedule future messages
│   │   ├── GetDateTime.js         # Current date/time utility
│   │   ├── ContactLookup.js       # Contact search with SecurityDAC
│   │   ├── ManageCohort.js        # Admin-only cohort badge manager
│   │   └── SelfPing.js            # Immediate reply + follow-up task
│   └── /dashboard
│       ├── DashboardServer.js     # Express + Socket.io server, REST API, console hijack
│       └── dashboard.html         # Full admin GUI (single-file SPA)
├── /data                          # Local persistence (git-ignored)
│   ├── kernel.sqlite              # Single source of truth database
│   ├── /whatsapp_auth             # Puppeteer session persistence
│   └── /media                     # Raw media buffers
│       ├── /groups
│       └── /personal
└── /logs
    └── system_crashes.log
```

---

## 🚀 Getting Started

### Prerequisites

- **Node.js** v18 or higher
- **Google AI Studio** API key ([Get one free](https://aistudio.google.com/))
- **Groq** API key ([Get one free](https://console.groq.com/)) — optional, for fallback
- A **WhatsApp account** linked to a phone with an active SIM

### Installation

```bash
# Clone the repository
git clone https://github.com/yourusername/whatsapp-ai-kernel.git
cd whatsapp-ai-kernel

# Install dependencies
npm install
```

### Configuration

Create a `.env` file in the project root:

```env
# WhatsApp AI Kernel Configuration
OLLAMA_URL=http://127.0.0.1:1234
MASTER_ADMIN_NUMBER=+91XXXXXXXXXX
MASTER_ADMIN_NAME=YourName
GEMINI_API_KEY=your_gemini_api_key_here
GROQ_API_KEY=your_groq_api_key_here
```

### Run

```bash
# Start the kernel
node src/index.js
```

1. The Dashboard will launch at `http://localhost:3000`
2. A QR code will appear in the terminal — scan it with WhatsApp
3. Once authenticated, the kernel is live and processing messages

### First Boot Sequence

```
[Bootloader] Initializing WhatsApp AI Kernel...
[Dashboard] 🌐 Command Center live at http://localhost:3000
[Bootloader] Running Crash Recovery Sweep...
[Bootloader] No active jobs. Clean state.
[ToolDispatcher] Loaded Plugin: save_calendar_event
[ToolDispatcher] Loaded Plugin: query_calendar
[ToolDispatcher] Loaded Plugin: save_note
[ToolDispatcher] Loaded Plugin: search_memo
...
[WhatsAppDaemon] Client Object Ready & Authenticated!
[ReminderDaemon] ⏰ Background reminder service started (30s interval)
```

---

## 🧭 Key Design Decisions

These decisions were explicitly made during the design phase and should not be revisited without careful consideration:

| Decision | Rationale |
|---|---|
| **Manual execution loop, no LangChain** | Full control over state, routing, JSON parsing, and retry logic |
| **Cloud-first, not local-first** | 6GB VRAM insufficient for reliable agentic tool-calling with sub-10B models |
| **Gemini 3.1 Flash-Lite as primary** | 250K TPM, dynamic thinking, native tool calling, 1M context window |
| **Single flat fallback array** | Cleaner than categorized routing; TPM limits naturally self-filter by payload size |
| **whatsapp-web.js over Baileys** | Lower protocol detection risk, SIM-binding compliance |
| **Single SQLite database** | Avoids synchronization nightmares across multiple DB files |
| **Shadow Schema (`_sec` columns)** | Most rigid, auditable, zero-JSON-parsing security approach |
| **Per-table column defaults** | Domain isolation — same column name can have different defaults in different tables |
| **Cohorts decoupled from WhatsApp groups** | Supports custom access groups that don't map to physical WhatsApp groups |
| **FTS5 for long-term memory** | Sufficient for keyword recall, far simpler than vector databases |
| **DM context inheritance** | DMs inherit group-level permissions via mutual group badge injection |

---

## 🔮 Future Roadmap

- [ ] **Smart Context Extraction (V2.0)** — Replace hard-truncation with AI-powered summarization for oversized tool outputs
- [ ] **Vision/Audio AI Pipeline** — Process images and voice notes using multimodal models (media paths already captured)
- [ ] **Ollama Edge Router** — Restore local SLM classification to eliminate all cloud dependency for routing
- [ ] **React Dashboard Rewrite** — Migrate from single-file HTML to a proper Next.js/Vite application
- [ ] **Scheduled Jobs** — Cron-like recurring tasks (daily summaries, weekly reports)
- [ ] **Multi-admin Support** — Multiple admin phone numbers with role-based permissions

---

<div align="center">

**Built with obsessive attention to security, stealth, and efficiency.**

*This is not a chatbot. It's an operating system for your WhatsApp identity.*

</div>
]]>
