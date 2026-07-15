const SchemaRegistry = require('../../config/SchemaRegistry');

class SecurityDAC {
    /**
     * Determines if the user context has access to the specific security tag string
     * @param {string} secString - Comma separated tags (e.g., '@close_friends,+919999999999')
     * @param {Array<string>} userBadges - Array of badges the user holds
     */
    static hasAccess(secString, userBadges) {
        if (!secString) return false;
        const requiredBadges = secString.split(',').map(b => b.trim());
        return requiredBadges.some(badge => userBadges.includes(badge));
    }

    /**
     * Evaluates access for a specific field based on the 3-Tier cascade
     */
    static evaluateFieldAccess(columnName, rawRow, requestContext, tableName) {
        const shadowCol = `${columnName}_sec`;
        const userBadges = requestContext.badges;

        // STEP 1: Cell-Level Check (Highest Priority)
        if (rawRow[shadowCol] !== undefined && rawRow[shadowCol] !== null) {
            return this.hasAccess(rawRow[shadowCol], userBadges);
        }

        // Setup DB Default via Registry
        const tableRegistry = SchemaRegistry[tableName];
        if (!tableRegistry) return false; // Failsafe deny if table unregistered
        const columnDefault = tableRegistry[columnName];
        if (!columnDefault) return false; // Failsafe deny

        // STEP 1.5: Global columns bypass row_sec restrictions
        if (columnDefault === "global") return true;

        // STEP 2: Row-Level Check (Fallback 1)
        if (rawRow['row_sec'] !== undefined && rawRow['row_sec'] !== null) {
            return this.hasAccess(rawRow['row_sec'], userBadges);
        }

        // STEP 3: Column-Level Check
        if (columnDefault === "internal") return requestContext.is_admin;
        
        return this.hasAccess(columnDefault, userBadges);
    }

    /**
     * 3-Tier Security Filter with Redacted Fields
     * 
     * Evaluates each data column via the Cell → Row → Column cascade.
     * - If access is GRANTED: the real value is included.
     * - If access is DENIED: the key is kept but the value is replaced
     *   with "[REDACTED]" so the LLM knows the field exists but is
     *   restricted, enabling natural responses like "He has something
     *   at 10 AM but the details are private."
     * - If the ENTIRE row is blocked (zero fields passed): returns a
     *   Semantic Omission object so the LLM can explain why it can't help.
     * 
     * @param {Object} rawRow - The raw database row from SQLite
     * @param {Object} requestContext - The Skeleton Key object
     * @param {string} tableName - The name of the table
     * @returns {Object} The sanitized row with real values or "[REDACTED]"
     */
    static filter(rawRow, requestContext, tableName) {
        // Identify data columns (exclude _sec shadow columns)
        const dataCols = Object.keys(rawRow).filter(col => 
            !col.endsWith('_sec')
        );
        
        const secureJSON = {};
        let anyFieldPassed = false;

        for (const col of dataCols) {
            if (this.evaluateFieldAccess(col, rawRow, requestContext, tableName)) {
                // ACCESS GRANTED — show real value
                secureJSON[col] = rawRow[col];
                anyFieldPassed = true;
            } else {
                // ACCESS DENIED — keep the key with "[REDACTED]" marker
                secureJSON[col] = "[REDACTED]";
            }
        }

        // If the entire row resulted in 0 readable fields, return semantic omission
        if (!anyFieldPassed) {
            return {
                system_flag: "ACCESS_DENIED",
                reason: "This document is restricted."
            };
        }

        return secureJSON;
    }
}

module.exports = SecurityDAC;
