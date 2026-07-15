const { GoogleGenerativeAI } = require('@google/generative-ai');
const db = require('../kernel/Database');

// Gemma 4 is the dedicated deep-search model — separate from the primary model
const DEEP_SEARCH_MODEL = 'gemma-4-31b-it';
const MAX_CHUNK_WORDS = 100000; // 100K words per chunk

module.exports = {
    schema: {
        name: "deep_search_history",
        description: "Search the ENTIRE conversation history for a specific chat using AI-powered semantic understanding. Use this when the user asks about past conversations, old messages, or when search_memo returns no results. This tool sends the full chat history to an AI model that reads everything and extracts relevant information.",
        parameters: {
            type: "object",
            properties: {
                question: { 
                    type: "string", 
                    description: "The specific question to answer based on the conversation history (e.g., 'What movie did we discuss last week?', 'When did Rahul mention the project deadline?')" 
                },
                chat_id: {
                    type: "string",
                    description: "Optional: specific chat ID to search. If not provided, searches the current chat."
                }
            },
            required: ["question"]
        }
    },

    execute: async (args, requestContext, kernel) => {
        if (!args.question) throw new Error("Missing required argument: question");

        const { GEMINI_API_KEY } = process.env;
        if (!GEMINI_API_KEY) throw new Error("GEMINI_API_KEY not configured");

        const targetChatId = args.chat_id || requestContext.chat_id;

        // Fetch ALL messages for this chat from the database
        const allMessages = db.prepare(
            `SELECT sender_id, sender_name, body, from_me, timestamp
             FROM messages 
             WHERE chat_id = ? AND body IS NOT NULL AND body != ''
             ORDER BY timestamp ASC`
        ).all(targetChatId);

        if (allMessages.length === 0) {
            return { system_note: "No conversation history found for this chat." };
        }

        // Format messages into readable text
        const adminName = process.env.MASTER_ADMIN_NAME || 'the Admin';
        const formattedLines = allMessages.map(msg => {
            const time = new Date(msg.timestamp).toLocaleString();
            const sender = msg.from_me 
                ? `${adminName} [Bot]` 
                : (msg.sender_name || msg.sender_id);
            return `[${time}] ${sender}: ${msg.body}`;
        });

        const fullHistory = formattedLines.join('\n');
        const wordCount = fullHistory.split(/\s+/).length;

        console.log(`[DeepSearchHistory] 📚 Loaded ${allMessages.length} messages (${wordCount} words) for chat ${targetChatId.substring(0, 12)}...`);
        console.log(`[DeepSearchHistory] 🔍 Question: "${args.question}"`);

        // Split into chunks if exceeding MAX_CHUNK_WORDS
        const chunks = [];
        if (wordCount <= MAX_CHUNK_WORDS) {
            chunks.push(fullHistory);
        } else {
            const lines = formattedLines;
            let currentChunk = [];
            let currentWordCount = 0;

            for (const line of lines) {
                const lineWords = line.split(/\s+/).length;
                if (currentWordCount + lineWords > MAX_CHUNK_WORDS && currentChunk.length > 0) {
                    chunks.push(currentChunk.join('\n'));
                    currentChunk = [];
                    currentWordCount = 0;
                }
                currentChunk.push(line);
                currentWordCount += lineWords;
            }
            if (currentChunk.length > 0) {
                chunks.push(currentChunk.join('\n'));
            }
        }

        console.log(`[DeepSearchHistory] 📦 Split into ${chunks.length} chunk(s) for processing`);

        // Send each chunk to Gemma 4 and collect answers
        const genAI = new GoogleGenerativeAI(GEMINI_API_KEY);
        const answers = [];

        for (let i = 0; i < chunks.length; i++) {
            const chunkPrompt = chunks.length === 1
                ? `You are a conversation history analyst. Read the following chat history carefully and answer the user's question based ONLY on what is written in the history. If the answer is not found, say "Not found in this history."

[USER'S QUESTION]
${args.question}

[FULL CONVERSATION HISTORY]
${chunks[i]}

Answer the question based on the history above. Be specific — include dates, names, and exact quotes where relevant.`
                : `You are a conversation history analyst. This is chunk ${i + 1} of ${chunks.length} of a long conversation. Read it and extract ANY information relevant to the user's question. If nothing relevant is found in this chunk, say "Nothing relevant in this chunk."

[USER'S QUESTION]
${args.question}

[CONVERSATION HISTORY — CHUNK ${i + 1}/${chunks.length}]
${chunks[i]}

Extract all relevant information from this chunk.`;

            try {
                const model = genAI.getGenerativeModel({ model: DEEP_SEARCH_MODEL });
                console.log(`[DeepSearchHistory] 🧠 Sending chunk ${i + 1}/${chunks.length} to ${DEEP_SEARCH_MODEL}...`);
                const startTime = Date.now();
                const result = await model.generateContent(chunkPrompt);
                const answer = result.response.text().trim();
                const latency = Date.now() - startTime;
                console.log(`[DeepSearchHistory] ✅ Chunk ${i + 1} processed in ${latency}ms (${answer.length} chars)`);
                
                // Only collect meaningful answers
                if (!answer.toLowerCase().includes('not found') && 
                    !answer.toLowerCase().includes('nothing relevant')) {
                    answers.push(answer);
                }
            } catch (apiError) {
                console.error(`[DeepSearchHistory] ❌ Chunk ${i + 1} failed:`, apiError.message);
                // Continue with other chunks even if one fails
            }
        }

        if (answers.length === 0) {
            return { 
                system_note: `Searched ${allMessages.length} messages in the conversation history but found nothing relevant to: "${args.question}"`
            };
        }

        // If multiple chunks had answers, combine them
        const combinedAnswer = answers.length === 1 
            ? answers[0] 
            : `[Combined results from ${answers.length} history segments]\n\n${answers.join('\n\n---\n\n')}`;

        return {
            search_result: combinedAnswer,
            messages_searched: allMessages.length,
            chunks_processed: chunks.length,
            relevant_chunks: answers.length
        };
    }
};
