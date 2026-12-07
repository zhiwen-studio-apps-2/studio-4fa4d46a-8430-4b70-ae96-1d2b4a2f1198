/**
 * @typedef {'info' | 'success' | 'error'} NoticeLevel
 */

/**
 * @typedef {Object} Notice
 * @property {number} id        Unique, ascending id.
 * @property {NoticeLevel} level Severity used for the indicator dot.
 * @property {string} message   Plain text message (render with textContent only).
 * @property {number} at        Creation time, epoch milliseconds.
 */

/**
 * @typedef {Object} NoticeStore
 * @property {(level: NoticeLevel, message: string, now?: number) => Notice | null} add  Returns null when rejected or de-duplicated.
 * @property {() => void} clear
 * @property {() => Notice[]} list  Newest first.
 * @property {(fn: () => void) => () => void} subscribe  Returns an unsubscribe function.
 */

export const MAX_NOTICES = 20;
const MAX_MESSAGE_LENGTH = 140;
const DEDUPE_WINDOW_MS = 2000;
const LEVELS = ['info', 'success', 'error'];

/**
 * In-memory notification store for in-widget feedback.
 * @param {number} [max]
 * @returns {NoticeStore}
 */
export function createNoticeStore(max = MAX_NOTICES) {
  let seq = 0;
  /** @type {Notice[]} */
  let items = [];
  /** @type {Set<() => void>} */
  const subscribers = new Set();

  const emit = () => {
    subscribers.forEach((fn) => {
      try {
        fn();
      } catch {
        /* a failing subscriber must not break the store */
      }
    });
  };

  return {
    add(level, message, now = Date.now()) {
      if (!LEVELS.includes(level)) return null;
      if (typeof message !== 'string') return null;
      const text = message.trim().slice(0, MAX_MESSAGE_LENGTH);
      if (!text) return null;
      if (typeof now !== 'number' || !Number.isFinite(now)) return null;
      const latest = items[0];
      if (latest && latest.level === level && latest.message === text && now - latest.at < DEDUPE_WINDOW_MS) {
        return null;
      }
      seq += 1;
      /** @type {Notice} */
      const notice = { id: seq, level, message: text, at: now };
      items = [notice, ...items].slice(0, max);
      emit();
      return notice;
    },
    clear() {
      if (items.length === 0) return;
      items = [];
      emit();
    },
    list() {
      return items.slice();
    },
    subscribe(fn) {
      subscribers.add(fn);
      return () => subscribers.delete(fn);
    },
  };
}
