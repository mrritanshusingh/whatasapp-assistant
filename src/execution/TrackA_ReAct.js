const { GoogleGenerativeAI } = require('@google/generative-ai');
const ContextBuilder = require('../kernel/ContextBuilder');
const ToolDispatcher = require('./ToolDispatcher');
const { TRACK_A_PRIMARY, TRACK_FALLBACK_MODELS } = require('../../config/RouterPolicy');
const { TRACK_A_MAX_TOOL_CALLS, TRACK_A_MAX_SYNTAX_ERRORS } = require('../../config/HardwareConfig');
const PerformanceGov = require('../kernel/PerformanceGov');
const ModelTelemetry = require('../kernel/ModelTelemetry');
const db = require('../kernel/Database');

const MAX_SELF_PING_DEPTH = 3; // Safety: max recursive self-ping iterations

class TrackA {
    static async execute(chat_id, messagesArray, systemCallbacks, newMessageCount = 1, _selfPingDepth = 0) {
        // systemCallbacks { sendReply: (text) => void, onTerminate: (error) => void }
        const { GEMINI_API_KEY } = process.env;
        const genAI = new GoogleGenerativeAI(GEMINI_API_KEY);

        const latestMsg = messagesArray[messagesArray.length - 1];
        const requestContext = ContextBuilder.buildRequestContext(latestMsg.sender_id, chat_id, latestMsg.chat_type);
        const prompt = ContextBuilder.formatPrompt(messagesArray, requestContext.is_admin, chat_id, latestMsg.chat_type, !!latestMsg.group_engaged, newMessageCount);

        const toolsSchema = ToolDispatcher.getAvailableToolsSchema();
        
        console.log(`\n${'='.repeat(60)}`);
        console.log(`[TrackA] 🚀 Starting ReAct loop for chat: ${chat_id.substring(0, 12)}...`);
        console.log(`[TrackA] 👤 Sender: ${latestMsg.sender_id} | Admin: ${requestContext.is_admin} | Badges: [${requestContext.badges.join(', ')}]`);
        console.log(`[TrackA] 🧠 Available tools: [${toolsSchema.map(t => t.name).join(', ')}]`);
        console.log(`${'='.repeat(60)}`);

        let contextLog = [{ role: 'user', parts: [{ text: prompt }] }];
        let governor = new PerformanceGov('TrackA', chat_id);

        while (true) {
            try {
                // Give direct instructions on when to use tools or reply
                const instruction = `If you need to use a tool, output STRICTLY a JSON object with this schema: {"tool": "tool_name", "args": { ... }}. If you have enough info to reply to the user, output the final reply text. Available tools: ${JSON.stringify(toolsSchema)}`;
                
                contextLog.push({ role: 'user', parts: [{ text: instruction }] });
                
                let responseText = "";
                
                // --- SMART ROUTER (Circular Google Model Rotation) ---
                const allModels = [TRACK_A_PRIMARY, ...TRACK_FALLBACK_MODELS];
                const MAX_PASSES = 2; // Circular: if last model fails, loop back to first
                let routerSuccess = false;

                for (let pass = 0; pass < MAX_PASSES && !routerSuccess; pass++) {
                    if (pass > 0) {
                        console.log(`[Router] 🔄 Circular retry — pass ${pass + 1}/${MAX_PASSES}, cooldown 2s...`);
                        await new Promise(r => setTimeout(r, 2000));
                    }
                    for (const modelName of allModels) {
                        try {
                            const model = genAI.getGenerativeModel({ model: modelName });
                            console.log(`[Router] 🎯 Trying: ${modelName} (pass ${pass + 1})`);
                            const startTime = Date.now();
                            const result = await model.generateContent({ contents: contextLog });
                            responseText = result.response.text().trim();
                            const latency = Date.now() - startTime;
                            ModelTelemetry.record(modelName, { success: true, latencyMs: latency });
                            console.log(`[Router] ✅ ${modelName} responded (${responseText.length} chars, ${latency}ms)`);
                            routerSuccess = true;
                            break;
                        } catch (apiError) {
                            console.error(`[Router] ❌ ${modelName} failed:`, apiError.message);
                            ModelTelemetry.record(modelName, { success: false });
                        }
                    }
                }
                if (!routerSuccess) throw new Error("All models exhausted after circular retry.");

                contextLog.push({ role: 'model', parts: [{ text: responseText }] });
                console.log(`[TrackA] 💬 LLM Output: "${responseText.substring(0, 200)}${responseText.length > 200 ? '...' : ''}"`);

                // Parse Tool Call if JSON
                let toolCall = null;
                let prefixText = ""; // Any natural language text BEFORE the JSON tool call
                try {
                    let jsonStr = responseText.trim();
                    const mdMatch = jsonStr.match(/```(?:json)?\n([\s\S]*?)\n```/);
                    
                    if (mdMatch) {
                        prefixText = jsonStr.substring(0, jsonStr.indexOf(mdMatch[0])).trim();
                        jsonStr = mdMatch[1].trim();
                    } else {
                        // Find the FIRST '{' that starts a tool call JSON
                        const jsonStartIndex = jsonStr.search(/\{"tool"\s*:/);
                        if (jsonStartIndex > 0) {
                            // There's text BEFORE the JSON — capture it
                            prefixText = jsonStr.substring(0, jsonStartIndex).trim();
                            jsonStr = jsonStr.substring(jsonStartIndex).trim();
                        } else if (jsonStartIndex === -1) {
                            // No tool call pattern found — try the old aggressive match as fallback
                            const bracketMatch = jsonStr.match(/\{[\s\S]*\}/);
                            if (bracketMatch) jsonStr = bracketMatch[0].trim();
                        }
                    }
                    
                    if (jsonStr.startsWith('{') && jsonStr.includes('"tool":')) {
                        toolCall = JSON.parse(jsonStr);
                    }
                } catch (e) {
                    // Not valid JSON, assume it's a final text reply
                }

                if (toolCall && toolCall.tool) {
                    // If there was text before the tool call, send it as an immediate reply
                    if (prefixText.length > 10) { // Ignore trivial fragments
                        console.log(`[TrackA] 💬 MIXED OUTPUT — sending prefix text as immediate reply: "${prefixText.substring(0, 100)}..."`);
                        if (systemCallbacks.sendReply) await systemCallbacks.sendReply(prefixText);
                        
                        // Log the prefix reply to DB so it appears in history
                        try {
                            db.prepare(
                                `INSERT INTO messages (chat_id, sender_id, sender_name, chat_type, body, from_me, timestamp, row_sec)
                                 VALUES (?, ?, ?, ?, ?, 1, ?, ?)`
                            ).run(
                                chat_id,
                                'bot',
                                process.env.MASTER_ADMIN_NAME || 'Bot',
                                latestMsg.chat_type,
                                prefixText,
                                Date.now(),
                                latestMsg.chat_type === 'personal' ? latestMsg.sender_id : chat_id
                            );
                        } catch(e) {
                            console.error(`[TrackA] Failed to log prefix reply:`, e.message);
                        }
                    }

                    console.log(`[TrackA] 🔧 TOOL CALL detected: ${toolCall.tool}(${JSON.stringify(toolCall.args)})`);
                    governor.incrementValidCall();
                    if (governor.isCognitiveLimitReached(TRACK_A_MAX_TOOL_CALLS)) {
                        contextLog.push({ role: 'user', parts: [{ text: "[SYSTEM: MAXIMUM CONTEXT GATHERED. YOU MUST GENERATE A FINAL REPLY NOW.]" }] });
                        continue;
                    }

                    const toolResult = await ToolDispatcher.executeTool(toolCall.tool, toolCall.args, requestContext);
                    console.log(`[TrackA] 💳 Tool Result: ${JSON.stringify(toolResult).substring(0, 200)}`);

                    // ═══ Self-Ping Continuation Handler ═══
                    if (toolResult && toolResult.__self_ping) {
                        const { immediate_reply, followup_task } = toolResult;
                        
                        // 1. Send the immediate reply to WhatsApp
                        console.log(`[TrackA] 🏓 SELF-PING (depth ${_selfPingDepth + 1}/${MAX_SELF_PING_DEPTH}): Sending immediate reply...`);
                        if (systemCallbacks.sendReply) await systemCallbacks.sendReply(immediate_reply);

                        // 2. Log the bot's reply to the messages table
                        try {
                            db.prepare(
                                `INSERT INTO messages (chat_id, sender_id, sender_name, chat_type, body, from_me, timestamp, row_sec)
                                 VALUES (?, ?, ?, ?, ?, 1, ?, ?)`
                            ).run(
                                chat_id,
                                'bot',
                                process.env.MASTER_ADMIN_NAME || 'Bot',
                                latestMsg.chat_type,
                                immediate_reply,
                                Date.now(),
                                latestMsg.chat_type === 'personal' ? latestMsg.sender_id : chat_id
                            );
                        } catch(e) {
                            console.error(`[TrackA] Failed to log self-ping reply:`, e.message);
                        }

                        // 3. Check depth limit
                        if (_selfPingDepth + 1 >= MAX_SELF_PING_DEPTH) {
                            console.warn(`[TrackA] ⚠️  Self-ping depth limit (${MAX_SELF_PING_DEPTH}) reached. Processing followup as final iteration.`);
                        }

                        // 4. Build a synthetic message for the followup task
                        const syntheticFollowup = {
                            chat_id: chat_id,
                            sender_id: 'bot',
                            sender_name: `[SELF-PING from your previous iteration]`,
                            chat_type: latestMsg.chat_type,
                            text: followup_task,
                            fromMe: true,
                            timestamp: Date.now(),
                            group_engaged: latestMsg.group_engaged
                        };

                        // 5. Reload latest history from DB and append the synthetic followup
                        const { CONTEXT_HISTORY_LIMIT } = require('../../config/HardwareConfig');
                        let continuationMessages = [...messagesArray];
                        try {
                            const freshHistory = db.prepare(
                                `SELECT chat_id, sender_id, sender_name, chat_type, body AS text, media_path, from_me AS fromMe, timestamp
                                 FROM messages WHERE chat_id = ? ORDER BY timestamp DESC LIMIT ?`
                            ).all(chat_id, CONTEXT_HISTORY_LIMIT || 100).reverse();
                            if (freshHistory.length > 0) {
                                continuationMessages = freshHistory.map(row => ({
                                    ...row,
                                    fromMe: !!row.fromMe,
                                    group_engaged: latestMsg.group_engaged
                                }));
                            }
                        } catch(e) {
                            console.error(`[TrackA] Failed to reload history for self-ping:`, e.message);
                        }
                        continuationMessages.push(syntheticFollowup);

                        // 6. Re-invoke TrackA with the followup as a new single target message
                        console.log(`[TrackA] 🔄 Re-invoking TrackA for followup: "${followup_task.substring(0, 80)}..."`);
                        console.log(`${'='.repeat(60)}\n`);
                        await TrackA.execute(chat_id, continuationMessages, systemCallbacks, 1, _selfPingDepth + 1);
                        return; // Exit current loop — continuation handles the rest
                    }

                    contextLog.push({ role: 'user', parts: [{ text: `[TOOL OUTPUT]\n${JSON.stringify(toolResult)}` }] });
                } else {
                    // Final reply text
                    const isGroupObserver = latestMsg.chat_type === 'group' && !latestMsg.group_engaged;
                    
                    // GROUP OBSERVER: If LLM outputs [SILENT], suppress reply
                    if (responseText.trim() === '[SILENT]' || responseText.trim().startsWith('[SILENT]')) {
                        console.log(`[TrackA] 🤫 SILENT — LLM chose not to reply`);
                        console.log(`${'='.repeat(60)}\n`);
                        break;
                    }
                    
                    if (isGroupObserver) {
                        // Observer mode: LLM processed & used tools, but we suppress the spoken reply as a failsafe
                        console.log(`[TrackA] 👁️  OBSERVER MODE — processed but reply suppressed: "${responseText.substring(0, 100)}"`);
                        console.log(`${'='.repeat(60)}\n`);
                        break;
                    }
                    
                    console.log(`[TrackA] 💨 FINAL REPLY: "${responseText.substring(0, 150)}"`);
                    console.log(`${'='.repeat(60)}\n`);
                    if (systemCallbacks.sendReply) await systemCallbacks.sendReply(responseText);
                    break;
                }

            } catch (error) {
                console.error("[TrackA] Execution Error:", error.message);
                governor.incrementSyntaxError();
                
                if (governor.isSyntaxLimitReached(TRACK_A_MAX_SYNTAX_ERRORS)) {
                    governor.triggerTermination(error, contextLog, systemCallbacks.onTerminate);
                    break;
                }
                
                contextLog.push({ role: 'user', parts: [{ text: `[SYSTEM ERROR: ${error.message}. Please retry.]` }] });
            }
        }
    }
}

module.exports = TrackA;
