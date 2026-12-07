import { connect } from '@here-io/studio';
import './styles.css';
import { parseToolPayload, extractSupertabs, isSuccess } from './supertabs.js';
import { initSidePanel, notify } from './side-panel.js';

/** @typedef {import('./supertabs.js').Supertab} Supertab */

/** Stable id of the built-in HERE Platform MCP connector. */
const PLATFORM_CONNECTOR_ID = 'a0000001-0000-4000-8000-000000000001';
const STALE_AFTER_MS = 5 * 60 * 1000;

const $ = (id) => document.getElementById(id);
const panels = {
  loading: $('loading'),
  empty: $('empty'),
  error: $('error'),
  connect: $('connect'),
  data: $('data'),
};
const listEl = $('list');
const statusEl = $('status');
const countEl = $('count');
const staleEl = $('stale');
const errorTextEl = $('error-text');

/** @type {any} */
let connectors = null;
/** @type {Supertab[]} */
let tabs = [];
let loadedAt = 0;
let staleNotified = false;
/** @type {{ type: string, id?: Record<string, string>, name?: string } | null} */
let instrumentContext = null;
let opening = false;

function showState(state) {
  Object.entries(panels).forEach(([key, el]) => {
    el.classList.toggle('is-visible', key === state);
  });
}

function showError(message) {
  errorTextEl.textContent = message;
  showState('error');
  notify('error', message);
}

function handleRefusal(error) {
  const code = error && error.code;
  if (code === 'ERROR_STUDIO_CONNECTOR_USER_NOT_AUTHORIZED') {
    showState('connect');
    notify('error', 'HERE Platform is not connected.');
    return;
  }
  if (code === 'ERROR_STUDIO_CONNECTORS_UNAVAILABLE') return showError('Open this app in HERE Enterprise Browser.');
  if (code === 'ERROR_STUDIO_CONNECTORS_NOT_ENABLED') return showError('This app is not set up to use connectors.');
  if (code === 'ERROR_STUDIO_CONNECTOR_NOT_ASSIGNED') return showError("You don't have access to HERE Platform.");
  showError('Could not load supertabs. Please try again.');
}

async function connectToHere() {
  try {
    return await connect();
  } catch (error) {
    handleRefusal(error);
    return undefined;
  }
}

function setStatus(text) {
  statusEl.textContent = text;
}

function renderList() {
  listEl.replaceChildren();
  tabs.forEach((tab) => {
    const li = document.createElement('li');
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = 'tab-btn';
    btn.dataset.id = String(tab.id);

    const name = document.createElement('span');
    name.className = 'tab-name';
    name.textContent = tab.title;

    const go = document.createElement('span');
    go.className = 'tab-go';
    go.textContent = 'Open \u2192';
    go.setAttribute('aria-hidden', 'true');

    btn.append(name, go);
    btn.setAttribute('aria-label', 'Open supertab ' + tab.title);
    btn.addEventListener('click', () => openTab(tab));
    li.append(btn);
    listEl.append(li);
  });
  countEl.textContent = String(tabs.length);
  countEl.hidden = false;
}

function updateStale() {
  const isStale = loadedAt > 0 && Date.now() - loadedAt > STALE_AFTER_MS;
  staleEl.hidden = !isStale;
  if (isStale && !staleNotified) {
    staleNotified = true;
    notify('info', 'Supertab list is over 5 minutes old. Refresh to update.');
  }
}

async function load() {
  showState('loading');
  setStatus('');
  countEl.hidden = true;
  staleEl.hidden = true;
  staleNotified = false;

  if (!connectors) connectors = await connectToHere();
  if (!connectors) return;

  try {
    const available = await connectors.list();
    if (!Array.isArray(available) || !available.some((c) => c.connectorId === PLATFORM_CONNECTOR_ID)) {
      showError("You don't have access to HERE Platform.");
      return;
    }
    const result = await connectors.callTool(PLATFORM_CONNECTOR_ID, 'list-supertabs', { source: 'published' });
    if (result.isError) {
      showError('Could not load supertabs. Please try again.');
      return;
    }
    const rows = extractSupertabs(parseToolPayload(result));
    if (rows === null) {
      showError('Unexpected response while loading supertabs.');
      return;
    }
    tabs = rows;
    loadedAt = Date.now();
    if (tabs.length === 0) {
      showState('empty');
      notify('info', 'No published supertabs found.');
      return;
    }
    showState('data');
    renderList();
    notify('success', 'Loaded ' + tabs.length + (tabs.length === 1 ? ' supertab.' : ' supertabs.'));
  } catch (error) {
    handleRefusal(error);
  }
}

async function openTab(tab) {
  if (opening || !connectors) return;
  opening = true;
  listEl.classList.add('is-busy');
  setStatus('Opening ' + tab.title + '\u2026');
  try {
    /** @type {Record<string, unknown>} */
    const args = { id: tab.id, source: 'published' };
    if (instrumentContext) args.context = instrumentContext;
    const result = await connectors.callTool(PLATFORM_CONNECTOR_ID, 'open-supertab', args);
    if (result.isError || !isSuccess(parseToolPayload(result))) {
      setStatus('Could not open ' + tab.title + '.');
      notify('error', 'Could not open ' + tab.title + '.');
    } else {
      setStatus('Opened ' + tab.title + '.');
      notify('success', 'Opened ' + tab.title + '.');
    }
  } catch (error) {
    if (error && error.code === 'ERROR_STUDIO_CONNECTOR_USER_NOT_AUTHORIZED') {
      showState('connect');
      notify('error', 'HERE Platform is not connected.');
    } else {
      setStatus('Could not open ' + tab.title + '.');
      notify('error', 'Could not open ' + tab.title + '.');
    }
  } finally {
    opening = false;
    listEl.classList.remove('is-busy');
  }
}

/** FDC3: listen for instrument context and pass it along when opening a supertab. */
function initFdc3() {
  if (typeof window.fdc3 === 'undefined') return;
  try {
    window.fdc3.addContextListener('fdc3.instrument', (context) => {
      try {
        const ticker = context && context.id && context.id.ticker;
        if (typeof ticker !== 'string' || !ticker) return;
        if (instrumentContext && instrumentContext.id && instrumentContext.id.ticker === ticker) return;
        instrumentContext = { type: 'fdc3.instrument', id: { ticker: ticker.slice(0, 24) } };
        if (typeof context.name === 'string') instrumentContext.name = context.name.slice(0, 80);
        setStatus('Supertabs will open with ' + ticker.slice(0, 24) + ' in context.');
        notify('info', 'Instrument in context: ' + ticker.slice(0, 24));
      } catch {
        /* ignore callback errors */
      }
    });
  } catch {
    /* widget stays usable without interop */
  }
}

function wire() {
  $('refresh').addEventListener('click', load);
  $('empty-retry').addEventListener('click', load);
  $('error-retry').addEventListener('click', load);
  $('connect-retry').addEventListener('click', load);
  setInterval(updateStale, 30000);
}

showState('loading');
initSidePanel();
initFdc3();
wire();
load();
