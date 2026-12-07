/**
 * @typedef {Object} Supertab
 * @property {string} id     Published supertab id.
 * @property {string} title  Display title.
 */

/**
 * @typedef {Object} McpResult
 * @property {unknown[]} content
 * @property {boolean} isError
 */

/**
 * Parse the first JSON text block of an MCP tool result.
 * @param {McpResult} result
 * @returns {Record<string, unknown> | null}
 */
export function parseToolPayload(result) {
  if (!result || !Array.isArray(result.content)) return null;
  for (const item of result.content) {
    if (item && typeof item === 'object' && typeof item.text === 'string') {
      try {
        const parsed = JSON.parse(item.text);
        if (parsed && typeof parsed === 'object') return parsed;
      } catch {
        /* try next block */
      }
    }
  }
  return null;
}

/**
 * Validate shape and sanitize rows: drop rows without string id/title, dedupe by id.
 * @param {Record<string, unknown> | null} payload
 * @returns {Supertab[] | null} null when the shape is invalid
 */
export function extractSupertabs(payload) {
  if (!payload || payload.success === false) return null;
  const data = /** @type {any} */ (payload).data ?? payload;
  const rows = data && data.supertabs;
  if (!Array.isArray(rows)) return null;
  /** @type {Map<string, Supertab>} */
  const byId = new Map();
  for (const row of rows) {
    if (!row || typeof row.id !== 'string' || typeof row.title !== 'string') continue;
    const id = row.id.trim();
    const title = row.title.trim();
    if (!id || !title) continue;
    byId.set(id, { id, title });
  }
  return [...byId.values()];
}

/**
 * Whether a tool payload reports success.
 * @param {Record<string, unknown> | null} payload
 * @returns {boolean}
 */
export function isSuccess(payload) {
  return !payload || payload.success !== false;
}
