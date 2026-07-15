class EdgeRouter {
    /**
     * Sends batched messages to Google model for classification
     * @param {string} batchedMessagesString 
     * @returns {Promise<{is_spam: boolean, requires_reasoning: boolean}>}
     */
    static async classify(batchedMessagesString) {
        // Load dependencies dynamically to ensure process.env is populated by bootloader
        const { EDGE_ROUTER_MODELS, EDGE_SYSTEM_PROMPT } = require('../../config/RouterPolicy');
        const { GoogleGenerativeAI } = require('@google/generative-ai');
        
        // Ensure API key is present
        if (!process.env.GEMINI_API_KEY) {
            console.warn("[EDGE ROUTER] Missing GEMINI_API_KEY. Defaulting to safe passive routing.");
            return { is_spam: false, requires_reasoning: false, is_directed_at_bot: false };
        }

        const genAI = new GoogleGenerativeAI(process.env.GEMINI_API_KEY);

        const systemInstruction = `${EDGE_SYSTEM_PROMPT}

Rule for 'is_directed_at_bot': True if the message specifically names the bot, AI, or ${process.env.MASTER_ADMIN_NAME || 'the Admin'} directly, or asks them a question. False for general group chatter.

CRITICAL INSTRUCTION: Output ONLY the raw JSON object. Start your response exactly with '{' and end with '}'.`;

        // Few-shot examples in Gemini's contents format
        const contents = [
            { role: 'user', parts: [{ text: '[TARGET CHAT BATCH]\n"lol true", "what time is it?"\n\n[OUTPUT FORMAT]\nJSON:' }] },
            { role: 'model', parts: [{ text: '{"is_spam": false, "requires_reasoning": false, "is_directed_at_bot": false}' }] },
            { role: 'user', parts: [{ text: '[TARGET CHAT BATCH]\n"Read my project PDF, extract the dates, and add them to my calendar."\n\n[OUTPUT FORMAT]\nJSON:' }] },
            { role: 'model', parts: [{ text: '{"is_spam": false, "requires_reasoning": true, "is_directed_at_bot": true}' }] },
            { role: 'user', parts: [{ text: '[TARGET CHAT BATCH]\n"👍", "ok bro"\n\n[OUTPUT FORMAT]\nJSON:' }] },
            { role: 'model', parts: [{ text: '{"is_spam": true, "requires_reasoning": false, "is_directed_at_bot": false}' }] },
            { role: 'user', parts: [{ text: `[TARGET CHAT BATCH]\n${batchedMessagesString}\n\n[OUTPUT FORMAT]\nJSON:` }] }
        ];

        let content = null;
        for (const modelName of EDGE_ROUTER_MODELS) {
            try {
                const model = genAI.getGenerativeModel({ 
                    model: modelName,
                    systemInstruction: systemInstruction 
                });
                const result = await model.generateContent({ 
                    contents,
                    generationConfig: {
                        temperature: 0.0,
                        maxOutputTokens: 500,
                        responseMimeType: "application/json"
                    }
                });
                content = result.response.text();
                console.log(`[EdgeRouter] ⚡ Gemini (${modelName}) evaluated routing logic.`);
                break; // Success, exit fallback loop
            } catch (error) {
                console.warn(`[EdgeRouter] ⚠️ Gemini model ${modelName} failed (${error.status || error.message}). Cascading to fallback...`);
            }
        }

        if (!content) {
            console.error("[EDGE ROUTER] ❌ All Google edge models failed.");
            return { is_spam: false, requires_reasoning: false, is_directed_at_bot: false };
        }

        // Robust JSON extraction
        let result = { is_spam: false, requires_reasoning: false, is_directed_at_bot: false };
        const jsonRegex = /\{[^{}]*"is_spam"[^{}]*\}/g;
        const matches = content.match(jsonRegex);
        
        if (matches && matches.length > 0) {
            try {
                result = Object.assign(result, JSON.parse(matches[matches.length - 1]));
            } catch(e) { console.error("[EDGE ROUTER] Parse error:", e.message); }
        } else {
            // Backup in case responseMimeType gave us a perfectly formatted object missing our regex
            try {
                result = Object.assign(result, JSON.parse(content));
            } catch(e) { /* regex failed, direct parse failed */ }
        }
        
        return {
            is_spam: !!result.is_spam,
            requires_reasoning: false, // Temporarily forced to false to prevent TrackB hallucinations
            is_directed_at_bot: !!result.is_directed_at_bot
        };
    }
}

module.exports = EdgeRouter;
