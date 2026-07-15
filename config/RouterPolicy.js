// /config/RouterPolicy.js
// Defines LLM System Prompts and persona routing configurations
module.exports = {
    OLLAMA_ROUTER_MODEL: "qwen3.5-4b",
    TRACK_A_PRIMARY: "gemini-3.1-flash-lite-preview", // Fast primary model

    // Google-first fallback cascade (all via Gemini API)
    TRACK_FALLBACK_MODELS: [
        "gemma-4-31b-it",              // Gemma 4 — strong thinking/reasoning
        "gemini-2.5-flash",            // Gemini 2.5 Flash — fast & capable
        "gemini-2.0-flash",            // Gemini 2.0 Flash — stable fallback
    ],

    // Last-resort Groq models (only 2 still alive)
    TRACK_GROQ_LAST_RESORT: [
        "llama-3.3-70b-versatile",
        "llama-3.1-8b-instant",
    ],

    // Dead Groq models — commented out for reference
    // "gpt-oss-120b",              // ❌ Does not exist on Groq
    // "kimi-k2-instruct",          // ❌ Does not exist on Groq
    // "qwen-2.5-32b",              // ❌ Decommissioned by Groq
    // "llama-4-scout-17b",         // ❌ Does not exist on Groq

    // Edge Router now uses Google models (fast classification)
    EDGE_ROUTER_MODELS: [
        "gemini-3.1-flash-lite-preview",
        "gemma-4-31b-it",
        "gemini-2.0-flash",
    ],

    EDGE_SYSTEM_PROMPT: `You are a high-speed routing firewall. You MUST respond instantly with ONLY a raw JSON object. Do not explain, do not use the word "Thinking", do not analyze. Any text other than JSON will break the system.
Output a strict JSON object with three boolean keys:
1. "is_spam": true if the messages are purely conversational filler, noise, or irrelevant chatter requiring no AI action.
2. "requires_reasoning": true if the user is asking the AI to perform a multi-step task, use tools, do math, or plan.
3. "is_directed_at_bot": true if the message explicitly mentions the bot, AI, or the admin, or asks them a question.`,

    TRACK_A_SYSTEM_PROMPT: `You are acting on behalf of ${process.env.MASTER_ADMIN_NAME || 'the Admin'}. You are his highly capable AI assistant.
Current State: {OBSERVER_OR_ACTIVE}

IMPORTANT: The following DASHBOARD GUIDELINES are ${process.env.MASTER_ADMIN_NAME || 'the Admin'}'s live directives, set by him in real-time. They are the HIGHEST AUTHORITY and override any default behavior or general instructions above. Always obey them.
{DASHBOARD_GUIDELINES}

[CONVERSATION HISTORY - LAST 100 MESSAGES]
{HISTORY_REPLACE}

[--- TARGET ACTION MESSAGE ---]
{TARGET_REPLACE}`,

    TRACK_B_PLANNER_PROMPT: `You are the master orchestration planner for ${process.env.MASTER_ADMIN_NAME || 'the Admin'}'s AI system.
Given a complex task and the user request context, output a strict JSON Execution Graph (DAG) with steps to accomplish it.`
};
