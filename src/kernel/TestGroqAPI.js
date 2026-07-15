require('dotenv').config({ path: require('path').resolve(__dirname, '../../.env') });
const Groq = require('groq-sdk');

async function test() {
    console.log("GROQ_API_KEY:", process.env.GROQ_API_KEY ? "Present" : "Missing");
    if (!process.env.GROQ_API_KEY) return;
    
    const groq = new Groq({ apiKey: process.env.GROQ_API_KEY });
    
    const models = [
        "llama-3.3-70b-versatile",
        "llama-3.1-8b-instant",
        "mixtral-8x7b-32768"
    ];
    
    for (const modelName of models) {
        try {
            console.log(`Testing Groq model: ${modelName}...`);
            const chatCompletion = await groq.chat.completions.create({
                messages: [{ role: "user", content: "Hello, respond in one short sentence." }],
                model: modelName,
                temperature: 0.1
            });
            console.log(`[Success] Response from ${modelName}:`, chatCompletion.choices[0].message.content.trim());
        } catch (e) {
            console.error(`[Error] Model ${modelName} failed:`, e.status || e.message);
        }
    }
}

test();
