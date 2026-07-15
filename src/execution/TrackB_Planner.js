const { GoogleGenerativeAI } = require('@google/generative-ai');
const ContextBuilder = require('../kernel/ContextBuilder');
const { TRACK_A_PRIMARY, TRACK_FALLBACK_MODELS, TRACK_B_PLANNER_PROMPT } = require('../../config/RouterPolicy');
const db = require('../kernel/Database');
const TrackA = require('./TrackA_ReAct'); 
const ToolDispatcher = require('./ToolDispatcher');

class TrackB {
    static async execute(chat_id, messagesArray, systemCallbacks, newMessageCount = 1) {
        const { GEMINI_API_KEY } = process.env;
        const genAI = new GoogleGenerativeAI(GEMINI_API_KEY);
        
        const latestMsg = messagesArray[messagesArray.length - 1];
        const requestContext = ContextBuilder.buildRequestContext(latestMsg.sender_id, chat_id, latestMsg.chat_type);
        const userPrompt = ContextBuilder.formatPrompt(messagesArray, requestContext.is_admin, chat_id, latestMsg.chat_type, true, newMessageCount);

        const toolsSchema = ToolDispatcher.getAvailableToolsSchema();
        
        const plannerInstruction = `${TRACK_B_PLANNER_PROMPT}
You must respond with a STRICT JSON Execution Graph (DAG).
Available Tools:
${JSON.stringify(toolsSchema, null, 2)}
Format:
{
  "plan": [
    {
      "step": 1,
      "task": "Extract text from schedule.",
      "requires_reasoning": false
    }
  ]
}

User Context:
${userPrompt}`;

        try {
            // Generate DAG with Circular Google Model Rotation
            let dagResult = null;
            const allModels = [TRACK_A_PRIMARY, ...TRACK_FALLBACK_MODELS];
            const MAX_PASSES = 2; // Circular: if last model fails, loop back to first

            for (let pass = 0; pass < MAX_PASSES && !dagResult; pass++) {
                if (pass > 0) {
                    console.log(`[TrackB Router] 🔄 Circular retry — pass ${pass + 1}/${MAX_PASSES}, cooldown 2s...`);
                    await new Promise(r => setTimeout(r, 2000));
                }
                for (const modelName of allModels) {
                    try {
                        const model = genAI.getGenerativeModel({ model: modelName });
                        console.log(`[TrackB Router] 🎯 Trying planner: ${modelName} (pass ${pass + 1})`);
                        const result = await model.generateContent({
                            contents: [{ role: 'user', parts: [{ text: plannerInstruction }] }],
                            generationConfig: {
                                responseMimeType: "application/json",
                                temperature: 0.2
                            }
                        });

                        dagResult = JSON.parse(result.response.text());
                        if (!dagResult.plan || !Array.isArray(dagResult.plan)) {
                            dagResult = null;
                            throw new Error(`Invalid DAG 'plan' array from ${modelName}.`);
                        }
                        console.log(`[TrackB Router] ✅ ${modelName} generated plan.`);
                        break;
                    } catch (error) {
                        console.warn(`[TrackB Router] ❌ ${modelName} failed (${error.message}). Cascading...`);
                    }
                }
            }
            if (!dagResult) throw new Error("All models exhausted after circular retry in Track B.");

            // Create job in DB for crash recovery
            const jobId = Date.now().toString() + "_" + chat_id;
            db.prepare(`
                INSERT INTO active_jobs (id, chat_id, plan_json, current_step, status) 
                VALUES (?, ?, ?, ?, ?)
            `).run(jobId, chat_id, JSON.stringify(dagResult.plan), 0, 'in_progress');

            // Execute Linear Steps
            await this.resumeJob(jobId, systemCallbacks);

        } catch (error) {
            console.error("[TrackB Planner] Error:", error);
            if (systemCallbacks.onTerminate) systemCallbacks.onTerminate(error);
        }
    }

    static async resumeJob(jobId, systemCallbacks) {
        const jobRow = db.prepare(`SELECT * FROM active_jobs WHERE id = ?`).get(jobId);
        if (!jobRow || jobRow.status !== 'in_progress') return;

        const plan = JSON.parse(jobRow.plan_json);
        const chat_id = jobRow.chat_id;
        let current_step = jobRow.current_step;

        for (let i = current_step; i < plan.length; i++) {
            const step = plan[i];
            
            try {
                console.log(`[TrackB] Executing Step ${i + 1}/${plan.length}: ${step.task} (Thinking: ${step.requires_reasoning})`);
                
                // Wait for step completion
                if (step.requires_reasoning) {
                    // Send to Heavy Reasoner (Circular Google model rotation)
                    const { TRACK_A_PRIMARY, TRACK_FALLBACK_MODELS } = require('../../config/RouterPolicy');
                    const { GoogleGenerativeAI } = require('@google/generative-ai');
                    const reasonerAI = new GoogleGenerativeAI(process.env.GEMINI_API_KEY);
                    const reasonerModels = [TRACK_A_PRIMARY, ...TRACK_FALLBACK_MODELS];
                    const MAX_PASSES = 2;
                    
                    let success = false;
                    for (let pass = 0; pass < MAX_PASSES && !success; pass++) {
                        if (pass > 0) await new Promise(r => setTimeout(r, 2000));
                        for (const modelName of reasonerModels) {
                            try {
                                const model = reasonerAI.getGenerativeModel({ model: modelName });
                                const res = await model.generateContent(`Execute the following step using tool formatting: ${step.task}`);
                                const outputText = res.response.text() || "";
                                console.log(`[TrackB Heavy-Step] ✅ ${modelName}:`, outputText);
                                if (i === plan.length - 1 && systemCallbacks.sendReply) {
                                    await systemCallbacks.sendReply(outputText);
                                }
                                success = true; break;
                            } catch(e) {
                                console.warn(`[TrackB Heavy-Step] ❌ ${modelName} failed: ${e.message}`);
                            }
                        }
                    }
                } else {
                    // Send to standard fast Gemini TrackA
                    const TrackA = require('./TrackA_ReAct');
                    // Mock message to trigger the specific step
                    const mockedPayload = [{ sender_id: chat_id, text: `[SYSTEM DAG TASK]: ${step.task}` }];
                    
                    // Execute using fast React track
                    await TrackA.execute(chat_id, mockedPayload, {
                        sendReply: async (t) => {
                            console.log("[TrackB Fast-Step Output]", t);
                            if (i === plan.length - 1 && systemCallbacks.sendReply) {
                                await systemCallbacks.sendReply(t);
                            }
                        },
                        onTerminate: (e) => { throw e; }
                    });
                }

                // Update DB state
                db.prepare(`UPDATE active_jobs SET current_step = ? WHERE id = ?`).run(i + 1, jobId);
                
            } catch (stepError) {
                db.prepare(`UPDATE active_jobs SET status = 'failed' WHERE id = ?`).run(jobId);
                if (systemCallbacks.onTerminate) systemCallbacks.onTerminate(stepError);
                return;
            }
        }

        // Job complete
        db.prepare(`UPDATE active_jobs SET status = 'completed' WHERE id = ?`).run(jobId);
    }
}

module.exports = TrackB;
