require('dotenv').config({ path: require('path').resolve(__dirname, '../../.env') });
const { GoogleGenerativeAI } = require('@google/generative-ai');

async function test() {
    console.log("GEMINI_API_KEY:", process.env.GEMINI_API_KEY ? "Present" : "Missing");
    if (!process.env.GEMINI_API_KEY) return;
    
    const genAI = new GoogleGenerativeAI(process.env.GEMINI_API_KEY);
    
    // We'll test with gemini-2.0-flash-lite-preview-09-2025 or gemini-2.0-flash-lite
    // as well as gemini-3.1-flash-lite-preview
    const models = ["gemini-2.0-flash-lite", "gemini-2.5-flash", "gemini-3.1-flash-lite-preview"];
    
    for (const modelName of models) {
        try {
            console.log(`Testing model: ${modelName}...`);
            const model = genAI.getGenerativeModel({ model: modelName });
            const result = await model.generateContent("Hello, respond in one short sentence.");
            console.log(`[Success] Response from ${modelName}:`, result.response.text().trim());
        } catch (e) {
            console.error(`[Error] Model ${modelName} failed:`, e.message);
        }
    }
}

test();
