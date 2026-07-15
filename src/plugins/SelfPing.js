/**
 * SelfPing — Allows the LLM to send a reply AND schedule a follow-up task for itself.
 * 
 * Flow:
 * 1. LLM calls self_ping(immediate_reply, followup_task)
 * 2. System sends immediate_reply to WhatsApp
 * 3. System re-invokes TrackA with followup_task as the new target message
 * 4. LLM processes the followup_task with full chat context and sends a second reply
 * 
 * Use case: "Let me check your calendar... one sec" → [checks calendar] → "You're free at 3 PM!"
 */

module.exports = {
    schema: {
        name: "self_ping",
        description: "Send an immediate reply to the user AND queue a follow-up task for yourself. Use this when you need to send a quick acknowledgment first (e.g., 'Let me check...') and then do more work before sending a second, detailed reply. The followup_task will be processed by you in a new iteration with full conversation context.",
        parameters: {
            type: "object",
            properties: {
                immediate_reply: {
                    type: "string",
                    description: "The message to send to the user RIGHT NOW (e.g., 'Let me look that up for you, one moment...')"
                },
                followup_task: {
                    type: "string",
                    description: "Instructions for yourself to process next (e.g., 'Search the calendar for tomorrow and tell the user their schedule'). This will become your next target message."
                }
            },
            required: ["immediate_reply", "followup_task"]
        }
    },

    execute: async (args, requestContext, kernel) => {
        if (!args.immediate_reply) throw new Error("Missing required argument: immediate_reply");
        if (!args.followup_task) throw new Error("Missing required argument: followup_task");

        // Return the self-ping marker — TrackA will intercept this and handle the continuation
        return {
            __self_ping: true,
            immediate_reply: args.immediate_reply,
            followup_task: args.followup_task
        };
    }
};
