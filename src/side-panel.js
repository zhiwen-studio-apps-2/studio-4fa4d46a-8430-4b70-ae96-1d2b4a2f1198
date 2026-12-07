import './side-panel.css';
import { createNoticeStore } from './notifications.js';

/** @typedef {import('./notifications.js').Notice} Notice */
/** @typedef {import('./notifications.js').NoticeLevel} NoticeLevel */

/** Default timezone when none is supplied (platform default). */
const TIMEZONE = 'Europe/London';

const store = createNoticeStore();

const timeFmt = new Intl.DateTimeFormat('en-GB', {
  timeZone: TIMEZONE,
  hour: '2-digit',
  minute: '2-digit',
  second: '2-digit',
  hour12: false,
});
const dateFmt = new Intl.DateTimeFormat('en-GB', {
  timeZone: TIMEZONE,
  weekday: 'short',
  day: 'numeric',
  month: 'short',
  year: 'numeric',
});
const zoneFmt = new Intl.DateTimeFormat('en-GB', { timeZone: TIMEZONE, timeZoneName: 'short' });

/** @param {unknown} v */
function isFiniteNumber(v) {
  return typeof v === 'number' && isFinite(v);
}

/** @param {number} ms @returns {string} */
function formatTime(ms) {
  return isFiniteNumber(ms) ? timeFmt.format(ms) : '--:--:--';
}

/** @param {number} ms @returns {string} */
function formatDate(ms) {
  return isFiniteNumber(ms) ? dateFmt.format(ms) : '';
}

/** @param {number} ms @returns {string} */
function formatZone(ms) {
  if (!isFiniteNumber(ms)) return TIMEZONE;
  const part = zoneFmt.formatToParts(ms).find((p) => p.type === 'timeZoneName');
  return TIMEZONE + (part ? ' \u00b7 ' + part.value : '');
}

/** @param {number} elapsedMs @returns {string} */
function formatAgo(elapsedMs) {
  if (!isFiniteNumber(elapsedMs) || elapsedMs < 0) return '';
  const s = Math.floor(elapsedMs / 1000);
  if (s < 10) return 'just now';
  if (s < 60) return s + 's ago';
  const m = Math.floor(s / 60);
  if (m < 60) return m + 'm ago';
  return Math.floor(m / 60) + 'h ago';
}

const $ = (id) => document.getElementById(id);

/**
 * Add an in-widget notification.
 * @param {NoticeLevel} level
 * @param {string} message
 */
export function notify(level, message) {
  store.add(level, message);
}

function tickClock() {
  const now = Date.now();
  const timeEl = $('clock-time');
  timeEl.textContent = formatTime(now);
  timeEl.setAttribute('datetime', new Date(now).toISOString());
  $('clock-date').textContent = formatDate(now);
  $('clock-tz').textContent = formatZone(now);
}

function renderNotices() {
  const listEl = $('notices-list');
  const emptyEl = $('notices-empty');
  const countEl = $('notices-count');
  const clearEl = $('notices-clear');
  const items = store.list();
  const now = Date.now();

  listEl.replaceChildren();
  items.forEach((item) => {
    const li = document.createElement('li');
    li.className = 'notice notice-' + item.level;
    li.dataset.id = String(item.id);

    const dot = document.createElement('span');
    dot.className = 'notice-dot';
    dot.setAttribute('aria-hidden', 'true');

    const body = document.createElement('div');
    body.className = 'notice-body';

    const msg = document.createElement('span');
    msg.className = 'notice-msg';
    msg.textContent = item.message;

    const ago = document.createElement('time');
    ago.className = 'notice-ago';
    ago.dataset.at = String(item.at);
    ago.setAttribute('datetime', new Date(item.at).toISOString());
    ago.textContent = formatAgo(now - item.at);

    body.append(msg, ago);
    li.append(dot, body);
    listEl.append(li);
  });

  const hasItems = items.length > 0;
  emptyEl.classList.toggle('is-visible', !hasItems);
  listEl.classList.toggle('is-visible', hasItems);
  countEl.textContent = String(items.length);
  countEl.hidden = !hasItems;
  clearEl.hidden = !hasItems;
}

function refreshAgo() {
  const now = Date.now();
  $('notices-list')
    .querySelectorAll('.notice-ago')
    .forEach((el) => {
      const at = Number(/** @type {HTMLElement} */ (el).dataset.at);
      el.textContent = formatAgo(now - at);
    });
}

/** Wire the time + notification side panel. Call once after the DOM is ready. */
export function initSidePanel() {
  tickClock();
  renderNotices();
  store.subscribe(renderNotices);
  $('notices-clear').addEventListener('click', () => store.clear());
  setInterval(tickClock, 1000);
  setInterval(refreshAgo, 15000);
}
