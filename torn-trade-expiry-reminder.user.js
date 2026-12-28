// ==UserScript==
// @name         Torn Trade Expiry Reminder
// @namespace    https://www.torn.com/
// @author       St3elz
// @version      1.19.1
// @description  Reminds you when a current trade is about to expire. Duration and warning time are configurable. Works in Tampermonkey and Torn PDA.
// @match        https://www.torn.com/*
// @run-at       document-idle
// @grant        none
// @updateURL    https://raw.githubusercontent.com/st3elz/torn-trade-expiry-reminder/main/torn-trade-expiry-reminder.user.js
// @downloadURL  https://raw.githubusercontent.com/st3elz/torn-trade-expiry-reminder/main/torn-trade-expiry-reminder.user.js
// ==/UserScript==

(function () {
  'use strict';

  // ---------- Settings & storage ----------
  const KEY_CFG = 'ttr_cfg_v1';
  const KEY_TIMERS = 'ttr_timers_v1';
  const KEY_MONEY = 'ttr_money_v1'; // money status per trade ID (kept separately, survives timer rebuilds / F5)
  const KEY_APITR = 'ttr_apitrades_v1'; // { at, mod: { tradeId: modified_at }, st }: money status via the API
  const KEY_HIDDEN = 'ttr_hidden_v1'; // trades removed from the list by the user
  const DEFAULTS = {
    durationMin: 360, // Maximum trade duration (6 h), used as a fallback if the countdown cannot be read
    warnMin: 10,     // Warn this many minutes BEFORE expiry
    sound: true,
    vibrate: true,
    notify: true,    // Browser notification (if available)
    pdaKey: null,    // Torn PDA: use the key of the app? null = not asked yet
    apiKey: '',      // Torn API key (Tampermonkey only; Torn PDA supplies it automatically)
    settingsOpen: false, // "Settings" section expanded?
    manualOpen: false,   // "Manual timer" section expanded?
    panelOpen: false,    // timer list (panel) open?
    hlOpen: false,       // "Highlighting" section expanded?
    hlMoneyIn: false,    // highlight trades where money was received
    hlMoneyOut: false,   // highlight trades where money was sent
    hlPage: false,       // colour the current trades on Torn's trade overview as well
    apiMoney: false,     // read the money of ongoing trades with the official Torn API (Limited Access key)
    colGhost: '#ab47bc', // Ghost Trade / GT
    colIn: '#43a047',    // money received
    colOut: '#fb8c00',   // money sent
    colWarn: '#ffb74d',  // timer is in the warning period
    colExp: '#ef5350',   // timer expired
    colBanner: '#b71c1c' // alert banner (no highlight)
  };

  const load = (key, fallback) => {
    try { const v = JSON.parse(localStorage.getItem(key)); return v ?? fallback; }
    catch (e) { return fallback; }
  };
  const save = (key, val) => {
    try { localStorage.setItem(key, JSON.stringify(val)); } catch (e) { /* ignore */ }
  };

  let cfg = Object.assign({}, DEFAULTS, load(KEY_CFG, {}));
  let timers = load(KEY_TIMERS, {});
  let hidden = load(KEY_HIDDEN, {}); // { tradeId: { ts, t: timer, miss } }: trades removed with the X
  let money = load(KEY_MONEY, {}); // { tradeId: { in, out, ts } }

  const saveCfg = () => save(KEY_CFG, cfg);
  const saveTimers = () => save(KEY_TIMERS, timers);

  // ---------- Texts (English) ----------
  const I18N = {
    en: {
      fabTitle: 'Trade reminder', activeTimers: 'Active trade timers', noTimers: 'No active timers.',
      expired: 'expired', remove: 'Remove', settings: 'Settings', manual: 'Manual timer',
      duration: 'Trade duration (min)', warn: 'Warn before (min)', sound: 'Sound', vibrate: 'Vibration',
      notify: 'Notification', apiKey: 'Torn API key', apiKeyPhPda: 'PDA: automatic', apiKeyPh: '16 characters',
      nameLookup: 'Name lookup: {0}',
      stReady: 'ready', stNoKey: 'No API key (name taken from the page)', stOk: 'API OK',
      stErr: 'API error {0}', stRemoved: 'the key was rejected (API error {0}) and has been removed. Please enter a valid key.', stPdaBad: 'the key from Torn PDA was rejected (API error {0}) and is not used.', stUnreach: 'API unreachable',
      restart: 'Read time again', noTimeShown: 'No time shown here', noTradeOpen: 'No trade open', diag: 'Copy diagnostics',
      addTimer: 'Add timer', name: 'Name', minutes: 'Minutes', defaultName: 'Trade',
      bannerSoon: '{0} expires in {1}!', bannerGone: '{0} has expired!', openTrade: 'Open trade',
      notifBody: '{0} is about to expire!', notifState: 'Notifications', nsGranted: 'allowed', nsDenied: 'blocked – allow them in the browser site settings or system settings', nsDefault: 'not allowed yet', nsNone: 'not available in this browser / in Torn PDA (banner, sound and vibration still work)', nsAllow: 'Allow', nsTest: 'Send test', nsTestBody: 'Test notification – it works!', playerFallback: 'Player [{0}]', tradeFallback: 'Trade #{0}',
      version: 'Version', verCheck: 'Check for updates', verChecking: 'Checking ...', verUpToDate: 'Up to date', verFailed: 'Check failed', updateAvail: 'New version available: {0}', highlight: 'Highlighting', moneyIn: 'Money received', moneyOut: 'Money sent', colGhost: 'Ghost Trade (GT)',
      colWarn: 'Warning', colExp: 'Expired', colBanner: 'Banner', resetColors: 'Reset colours',
      hlPage: 'Colour the trade overview', apiMoney: 'Read money via API', amOff: 'Needs a Torn API key with Limited Access.', amHl: 'Switch on "Money received" or "Money sent" first.', amWait: 'Money via API: waiting', amOk: 'Money via API: OK', amAccess: 'Money via API: this key is not allowed to read trades. Limited Access is required.', amErr: 'Money via API: error {0}', amNet: 'Money via API: unreachable',
      tosTitle: 'API key usage', tosStore: 'Data storage', tosStoreV: 'Only locally (in this browser): player names, your own ID, timers, money status', tosShare: 'Data sharing', tosShareV: 'Nobody', tosUse: 'Purpose of use', tosUseV: 'Other: show the names of your trade partners. Only if "Read money via API" is on: show whether money is in your ongoing trades', tosKey: 'Key storage & sharing', tosKeyV: 'Stored only locally, used only for automation / not shared', tosKeyPda: 'Not stored (supplied by Torn PDA) / not shared', tosLevel: 'Key access level', tosLevelV: 'Public. Limited only for "Read money via API"',
      keyInvalid: 'Not saved: an API key has exactly 16 letters and digits.', diagNote: 'The diagnostics contain partner names, trade descriptions and amounts, but never your API key. Check them before you post them.',
      pdaAsk: 'Use your Torn PDA API key?', pdaAskText: 'The script can use the key of the app to look up player names and, only if you switch on "Read money via API", the money status of your trades. It also works without the key: names are then read from the page. You can change this in the settings.', pdaYes: 'Use key', pdaNo: 'No, thanks', pdaSwitch: 'Use the Torn PDA key',
      hiddenTrades: '{0} removed from the list', showHidden: 'Show again', info: 'Info', author: 'Author', license: 'License', changelog: 'Changelog', fullChangelog: 'Full changelog'
    }
  };
  const T = (k, ...args) => {
    let s = I18N.en[k] !== undefined ? I18N.en[k] : k;
    args.forEach((v, i) => { s = s.replace('{' + i + '}', v); });
    return s;
  };

  // ---------- Helpers ----------
  // Short form for the hourglass button: 3h56, 12m, <1m
  const fmtShort = (ms) => { const m = Math.floor(ms / 60000); return m >= 60 ? Math.floor(m / 60) + 'h' + String(m % 60).padStart(2, '0') : m >= 1 ? m + 'm' : '<1m'; };
  const fmt = (ms) => {
    const neg = ms < 0;
    let s = Math.floor(Math.abs(ms) / 1000);
    const h = Math.floor(s / 3600); s -= h * 3600;
    const m = Math.floor(s / 60); s -= m * 60;
    const pad = (n) => String(n).padStart(2, '0');
    return (neg ? '-' : '') + (h > 0 ? h + ':' + pad(m) : m) + ':' + pad(s);
  };

  const el = (tag, props = {}, children = []) => {
    const e = document.createElement(tag);
    Object.assign(e, props);
    children.forEach((c) => e.append(c));
    return e;
  };

  // ---------- Trade detection ----------
  function currentTradeId() {
    if (!/trade\.php/i.test(location.pathname)) return null;
    const m = location.hash.match(/[#?&]ID=(\d+)/i);
    return m ? m[1] : null;
  }

  // Reads the countdown after "Exp:" on the trade page.
  // Supports "Exp: 2 hrs 6 mins", "Exp: 05:59:12", "Exp: 59:12" and "Exp: 5h 59m 12s" (as well as "expires in ...").
  const MAX_TRADE_MS = 6 * 3600000;
  // Only the trade area is read (not the chat), and only lines that start with the countdown, so comments in the trade do not count.
  function parseExpiryFromPage() {
    const area = document.querySelector('#trade-container') || document.querySelector('#mainContainer');
    const lines = ((area && area.innerText) || '').split('\n').map((l) => l.trim());
    return parseExpiry(lines.filter((l) => /^(?:this\s+trade\s+)?exp(?:ires?)?\b/i.test(l)).join('\n'));
  }
  function parseExpiry(text) {
    let total = null;

    // 1) Colon format: H:MM:SS or MM:SS
    let m = text.match(/\bExp(?:ires?)?\s*:\s*(\d{1,2}):(\d{2})(?::(\d{2}))?/i);
    if (m) {
      total = m[3] != null
        ? (+m[1] * 3600 + +m[2] * 60 + +m[3]) * 1000
        : (+m[1] * 60 + +m[2]) * 1000;
    } else {
      // 2) Units: "5h 59m 12s", "5 hours 59 minutes"
      // Covers e.g. "2 hrs 6 mins", "1 hr 1 min", "5 hours 59 minutes", "5h 59m 12s"
      const UNIT = '(?:days?|hours?|hrs?|minutes?|mins?|seconds?|secs?|d|h|m|s)';
      m = text.match(new RegExp('\\bExp(?:ires?)?\\s*(?::|\\bin\\b)\\s*[-\u2013\u2014]?\\s*((?:\\d+\\s*' + UNIT + '\\b[\\s,and]*)+)', 'i'));
      if (m) {
        const unitMs = { d: 864e5, h: 36e5, m: 6e4, s: 1e3 };
        const re = new RegExp('(\\d+)\\s*(' + UNIT + ')\\b', 'gi');
        let p;
        total = 0;
        while ((p = re.exec(m[1])) !== null) total += parseInt(p[1], 10) * unitMs[p[2][0].toLowerCase()];
      }
    }
    if (total == null || total <= 0) return null;
    return Math.min(total, MAX_TRADE_MS);
  }

  // Torn shows the remaining time as fixed text. An open page therefore gets older while other tabs show newer times.
  // For each time the moment is remembered when this page showed it first; only newer readings are used.
  const readings = {};
  function readAt(key, remaining) {
    const r = readings[key];
    if (!r || r.rem !== remaining) readings[key] = { rem: remaining, at: Date.now() };
    return readings[key].at;
  }
  // Timers that were removed because the trade is over: an older page must not create them again
  const KEY_GONE = 'ttr_gone_v1'; // { tradeId: time of removal }
  const goneAt = (id) => load(KEY_GONE, {})[id] || 0;
  function setGone(id, on) {
    const g = load(KEY_GONE, {});
    Object.keys(g).forEach((k) => { if (Date.now() - g[k] > 2 * MAX_TRADE_MS) delete g[k]; });
    if (on) g[id] = Date.now(); else delete g[id];
    save(KEY_GONE, g);
  }

  function registerTrade(id) {
    const now = Date.now();
    if (!timers[id]) {
      timers[id] = {
        id,
        label: T('tradeFallback', id),
        expiresAt: now + cfg.durationMin * 60000,
        src: 'default',
        warned: false
      };
      saveTimers();
    }
  }

  // ---------- Partner detection (Torn ID -> name via the Torn API) ----------
  const VERSION = '1.19.1';         // keep identical to @version in the header
  const VERSION_URL = 'https://raw.githubusercontent.com/st3elz/torn-trade-expiry-reminder/main/torn-trade-expiry-reminder.user.js';
  const RELEASES_URL = 'https://github.com/st3elz/torn-trade-expiry-reminder/releases/latest';
  const REPO_URL = 'https://github.com/st3elz/torn-trade-expiry-reminder';
  // Shown in the "Info" section (opened with the info symbol; latest versions only, the full list is in CHANGELOG.md)
  const CHANGES = [
    ['1.19.1', ['Fixed: an old trade page in another tab could change timers, so warnings failed or repeated.', 'Finished trades are removed when you open them.', 'Torn PDA: the script asks before it uses the API key of the app.']],
    ['1.19.0', ['New look: each timer row empties as time runs out, a ring on the button shows the next trade, larger controls.']],
    ['1.18.1', ['Fixed: money added later was not always recognised via the API.']]
  ];
  const KEY_VER = 'ttr_ver_v1';     // { at, latest }: result of the last version check
  const KEY_NAMES = 'ttr_names_v1'; // Cache: Torn ID -> name
  const KEY_OWN = 'ttr_own_v1';     // Cache: own Torn ID (to exclude it)
  const PDA_KEY = '###PDA-APIKEY###'; // Torn PDA replaces this placeholder with your API key automatically
  const validKey = (k) => /^[a-zA-Z0-9]{16}$/.test(k || '');
  const KEY_NOHEADER = 'ttr_noheader_v1'; // true: sending the key in the header does not work in this browser
  const KEY_BAD = 'ttr_badkey_v1';     // { fp, code, at }: key rejected by the API, it is not used any more
  const KEY_PAUSE = 'ttr_apipause_v1'; // no API requests before this time (applies to all pages and tabs)
  // Short checksum to recognise a key without storing it a second time
  const keyFp = (k) => { let h = 5381; for (let i = 0; i < k.length; i++) h = ((h * 33) ^ k.charCodeAt(i)) >>> 0; return 'f' + h.toString(36); };
  const BAD_KEY_CODES = [2, 10, 13, 18]; // incorrect key, owner in federal jail, owner inactive, key paused
  const hasPdaKey = () => validKey(PDA_KEY);
  const usePdaKey = () => hasPdaKey() && cfg.pdaKey === true; // only after the player has agreed
  function apiKey() {
    const k = usePdaKey() ? PDA_KEY : (validKey(cfg.apiKey) ? cfg.apiKey : '');
    if (!k) return '';
    const bad = load(KEY_BAD, null);
    // An incorrect key stays blocked until another one is entered, the other reasons are checked again after 6 hours
    if (bad && bad.fp === keyFp(k) && (bad.code === 2 || Date.now() - bad.at < 21600000)) return '';
    return k;
  }
  // Torn asks to remove invalid or disabled keys: repeated requests with them can lead to an IP ban
  function rejectKey(key, code) {
    save(KEY_BAD, { fp: keyFp(key), code, at: Date.now() });
    try { localStorage.removeItem(KEY_OWN); } catch (e) { /* ignore */ }
    if (cfg.apiKey === key) { cfg.apiKey = ''; saveCfg(); }
  }
  { // Versions up to 1.17.0 kept a copy of the key next to the own ID
    const o = load(KEY_OWN, null);
    if (o && validKey(o.k)) { try { localStorage.removeItem(KEY_OWN); } catch (e) { /* ignore */ } }
  }

  let apiStatus = null; // { k: translation key, a: argument }

  // Single request. All API requests go through here.
  async function apiGet(path) {
    const key = apiKey();
    if (!key) { if (!load(KEY_BAD, null)) apiStatus = { k: 'stNoKey' }; throw new Error('nokey'); }
    if (Date.now() < load(KEY_PAUSE, 0)) throw new Error('backoff');
    const pause = (ms) => save(KEY_PAUSE, Date.now() + ms);
    let j;
    try {
      const url = 'https://api.torn.com/' + path + (path.includes('?') ? '&' : '?') + 'comment=TradeTimer';
      const viaUrl = async () => (await fetch(url + '&key=' + key)).json();
      // API v2 takes the key in a header, so it does not appear in the address. If that does not work here, use the address.
      if (/^v2\//.test(path) && !load(KEY_NOHEADER, false)) {
        try { j = await (await fetch(url, { headers: { Authorization: 'ApiKey ' + key } })).json(); } catch (e) { j = null; }
        if (!j || (j.error && (j.error.code === 1 || j.error.code === 2))) {
          j = await viaUrl();
          if (!j.error) save(KEY_NOHEADER, true);
        }
      } else j = await viaUrl();
    } catch (e) { pause(60000); throw e; }
    if (j && j.error) {
      const c = j.error.code;
      if (BAD_KEY_CODES.includes(c)) rejectKey(key, c);
      else if (c === 8) pause(1800000); // IP blocked for a short time
      else if (c === 14) pause(3600000); // daily limit reached
      else if (c === 9 || c === 24) pause(600000); // API switched off or closed
      else if (c === 5 || c === 17 || c === 0 || c === 12) pause(90000); // too many requests, server error
      const e = new Error('api' + c); e.code = c; throw e;
    }
    return j;
  }

  // API v1 first; v2 only if the selection does not exist there
  async function apiTry(paths) {
    let last = null;
    for (const p of paths) {
      try { const j = await apiGet(p); apiStatus = { k: 'stOk' }; return j; }
      catch (e) { last = e; if (![3, 4, 23].includes(e.code)) break; }
    }
    if (last && last.message !== 'nokey' && last.message !== 'backoff') {
      if (last.code && !BAD_KEY_CODES.includes(last.code) && Date.now() >= load(KEY_PAUSE, 0)) save(KEY_PAUSE, Date.now() + 60000);
      apiStatus = last.code ? { k: 'stErr', a: last.code } : { k: 'stUnreach' };
    }
    throw last || new Error('api');
  }

  async function nameForId(xid) {
    const names = load(KEY_NAMES, {});
    const c = names[xid]; // { n: name, t: time }; plain text = saved by a version before 1.19.1
    if (c && c.n && Date.now() - c.t < 30 * 86400000) return c.n; // players can change their name
    const old = c ? c.n || c : null;
    try {
      const j = await apiTry(['user/' + xid + '?selections=basic', 'v2/user/' + xid + '/basic']);
      const name = j && (j.name || (j.profile && j.profile.name));
      if (name) { names[xid] = { n: name, t: Date.now() }; save(KEY_NAMES, names); return name; }
    } catch (e) { if (!old) throw e; }
    return old;
  }

  async function ownId() {
    const key = apiKey();
    const c = load(KEY_OWN, null);
    if (c && key && c.k === keyFp(key) && c.id) return c.id;
    const j = await apiTry(['user/?selections=basic', 'v2/user/basic']);
    const id = j && (j.player_id || (j.profile && j.profile.id));
    if (id) { save(KEY_OWN, { k: keyFp(key), id: String(id) }); return String(id); }
    return null;
  }

  // Profile links in the main area of the page: map XID -> displayed name (fallback if the API returns nothing)
  const LINKS = 'a[href*="XID="]';
  const OWN_AREA = '#sidebarroot, #sidebar, [class*="sidebar"]';
  const SKIP_AREA = OWN_AREA + ', #chatRoot, header, footer';
  const xidOf = (a) => { const m = (a.getAttribute('href') || '').match(/XID=(\d+)/i); return m ? m[1] : null; };
  const cleanName = (s) => (s || '').replace(/\[\d+\]/g, '').replace(/\s+/g, ' ').trim();

  // Name from text, attributes (data-placeholder, title, aria-label) or image titles/alt texts
  function linkName(a) {
    const cands = [
      a.getAttribute('data-placeholder'), a.getAttribute('title'), a.getAttribute('aria-label'),
      a.textContent
    ];
    a.querySelectorAll('[title], [alt], [data-placeholder]').forEach((n) => {
      cands.push(n.getAttribute('title'), n.getAttribute('alt'), n.getAttribute('data-placeholder'));
    });
    for (const c of cands) {
      const n = cleanName(c);
      if (n && !/^\d+$/.test(n) && n.length <= 30) return n;
    }
    return '';
  }

  function collectProfileLinks() {
    const own = new Set();
    const found = new Map();
    document.querySelectorAll(LINKS).forEach((a) => {
      const x = xidOf(a);
      if (!x) return;
      if (a.closest(OWN_AREA)) { own.add(x); return; }
      if (a.closest(SKIP_AREA)) return;
      const n = linkName(a);
      if (!found.has(x) || (!found.get(x) && n)) found.set(x, n);
    });
    return { own, found };
  }

  // Single trade view: "Trade between A & B" names both players, the headings below it are your side, "For", the partner's side.
  // The headings are read from the page structure: Torn PDA hides "For", so it is missing in the visible text.
  function partnerFromTradePage() {
    const box = document.querySelector('#trade-container');
    if (!box) return null;
    const heads = [...box.querySelectorAll('.title-black')].map((e) => (e.textContent || '').replace(/\s+/g, ' ').trim());
    const tb = heads.map((h) => h.match(/^trade between (\S+) & (\S+)$/i)).find(Boolean);
    let name = '';
    if (tb) {
      const low = (x) => x.toLowerCase();
      const both = [tb[1], tb[2]];
      const isPlayer = (h) => both.some((b) => low(b) === low(h));
      const forAt = heads.findIndex((h) => /^for$/i.test(h));
      const after = forAt >= 0 ? heads.slice(forAt + 1).find(isPlayer) : '';
      const me = ownName() || heads.find(isPlayer) || ''; // your own side is shown first
      name = both.find((b) => (after ? low(b) === low(after) : me && isPlayer(me) && low(b) !== low(me))) || '';
    }
    if (!name) {
      const lines = (box.innerText || '').split('\n').map((x) => x.trim()).filter(Boolean);
      const fi = lines.findIndex((l) => /^for$/i.test(l));
      name = fi >= 0 ? lines[fi + 1] : '';
    }
    if (!name || name.length > 30 || /\s/.test(name)) return null;
    let xid = null;
    box.querySelectorAll('a[href*="XID="]').forEach((a) => {
      if (!xid && (a.textContent || '').trim().toLowerCase() === name.toLowerCase()) xid = xidOf(a);
    });
    return { name, xid };
  }

  const inflight = {};
  async function resolvePartner(tradeId) {
    if (inflight[tradeId]) return;
    inflight[tradeId] = true;
    try {
      const { own, found } = collectProfileLinks();
      try { const o = await ownId(); if (o) own.add(o); } catch (e) { /* without a key, detection continues via the sidebar */ }

      let xid = null, pageName = null;
      let tp = null;
      try { tp = partnerFromTradePage(); } catch (e) { /* ignore */ }
      if (tp) { xid = tp.xid; pageName = tp.name; }
      if (!xid && !pageName) {
        const others = [...found.keys()].filter((x) => !own.has(x));
        if (others.length === 1) xid = others[0];
        else if (others.length > 1 && own.size) xid = others[0];
        if (!xid) return; // ambiguous -> better to show "Trade #ID" than a wrong name
      }

      let name = null;
      if (xid) { try { name = await nameForId(xid); } catch (e) { /* fallback: name from the page */ } }
      const label = name || pageName || found.get(xid) || T('playerFallback', xid);

      timers = load(KEY_TIMERS, timers);
      const t = timers[tradeId];
      if (!t) return;
      const dup = Object.keys(timers).find((k) => /^p/.test(k) && timers[k].fromList && // only entries without a trade ID: several trades with one partner are normal
        ((xid && timers[k].partnerId === xid) || (!xid && String(timers[k].label).toLowerCase() === label.toLowerCase())));
      if (dup) { delete timers[dup]; saveTimers(); } // the entry with the trade ID replaces it
      const fin = !!name || !!pageName; // a name from the trade page ("For <name>") is exact
      if ((xid && t.partnerId !== xid) || t.label !== label || t.nameFinal !== fin) {
        if (xid) t.partnerId = xid;
        t.label = label; t.nameFinal = fin;
        saveTimers();
      }
    } finally { inflight[tradeId] = false; }
  }

  // ---------- Trade title ----------
  const mainArea = () => document.querySelector('#mainContainer') || document.body;

  // Best effort: "Title:/Titel:/Description:/Beschreibung: ..." in the text, or elements with a matching class
  function findTradeTitle() {
    const main = mainArea();
    const text = main.innerText || '';
    const m = text.match(/^\s*(?:trade\s+)?(?:title|titel|description|beschreibung)\s*[:\-\u2013]\s*(.{1,80})$/im);
    if (m) return m[1].trim();
    const e = main.querySelector('[class*="trade-title" i], [class*="tradeTitle" i], [class*="trade-desc" i], [class*="tradeDesc" i]');
    const v = e && (e.value || e.textContent || '').replace(/\s+/g, ' ').trim();
    return v && v.length <= 80 ? v : null;
  }

  // "Ghost Trade" or "GT" as a separate word, case-insensitive
  const isGhost = (title) => /(^|[^a-z0-9])(ghost\s*trade|gt)([^a-z0-9]|$)/i.test(title || '');

  // Money in the open trade (single view). Primary source: the money line of each side ("$N in trade"). Fallback: trade log lines like
  // "St3elz added $993,168 to the trade for a total of $86,095,412." (or "... removed $X from the trade ...").
  // Money you added = "sent" (money goes out), money your partner added = "received" (money comes in).
  function ownName() {
    const a = document.querySelector('#sidebar a[class*="menuValue"][href*="XID="]');
    if (a && a.textContent.trim()) return a.textContent.trim();
    const m = ((document.body && document.body.innerText) || '').match(/^\s*Name:\s*(\S.{0,30})$/m);
    return m ? m[1].trim() : '';
  }
  function parseTradeMoney(partner, srcLines) {
    const text = srcLines ? '' : ((document.querySelector('#trade-container') || {}).innerText || '');
    const lines = srcLines || text.split('\n').map((x) => x.trim()).filter(Boolean);
    let me = ownName().toLowerCase();
    let other = (partner || '').toLowerCase();
    const num = (v) => parseInt(String(v).replace(/\D/g, ''), 10) || 0;

    // "Trade between A & B" names both players (works even if your own name cannot be read, e.g. in Torn PDA)
    const tb = lines.map((l) => l.match(/^trade between (.+?) & (.+)$/i)).find(Boolean);
    if (tb) {
      const a = tb[1].trim().toLowerCase(), b = tb[2].trim().toLowerCase();
      if (other && (a === other || b === other)) me = a === other ? b : a;
      else if (me && (a === me || b === me)) other = a === me ? b : a;
    }
    const forIdx = lines.findIndex((l) => /^for$/i.test(l)); // your side comes before "For", the partner's after it

    // 1) Money of both sides: "<name> ... $34,211,642 in trade" or "No money in trade". The owner is the nearest
    //    preceding line that is your name or the partner's name; otherwise the position relative to "For" decides.
    const sides = [];
    lines.forEach((l, i) => {
      const m = l.match(/^\$([\d.,]+)\s+in trade/i);
      if (!m && !/^no money in trade/i.test(l)) return;
      let name = '';
      for (let k = i - 1; k >= Math.max(0, i - 6); k--) {
        const c = lines[k].toLowerCase();
        if ((me && c === me) || (other && c === other)) { name = c; break; }
      }
      sides.push({ name, pos: forIdx < 0 ? '' : (i < forIdx ? 'mine' : 'theirs'), amt: m ? num(m[1]) : 0 });
    });
    const isMine = (x) => (me && x.name === me) || (!x.name && x.pos === 'mine');
    const isTheirs = (x) => (other && x.name === other) || (!x.name && x.pos === 'theirs');
    let mineS = sides.find(isMine);
    let theirsS = sides.find((x) => x !== mineS && isTheirs(x));
    if (sides.length >= 2) {
      if (!mineS) mineS = theirsS ? sides.find((x) => x !== theirsS) : sides[0]; // your own side is shown first
      if (!theirsS) theirsS = sides.find((x) => x !== mineS);
      return { in: theirsS.amt > 0, out: mineS.amt > 0, inAmt: theirsS.amt, outAmt: mineS.amt };
    }

    // Only one side shows a money line (e.g. the partner has not put anything in yet): use it for that side
    let part = null;
    if (sides.length === 1 && sides[0].amt > 0) {
      if (mineS) part = { in: false, out: true, inAmt: 0, outAmt: sides[0].amt };
      else if (theirsS) part = { in: true, out: false, inAmt: sides[0].amt, outAmt: 0 };
    }

    // 2) Fallback: trade log "X added $N to the trade ..." / "X removed $N from the trade ..." (lines joined, names may be split off)
    const esc = (x) => x.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    const names = [me, other].filter(Boolean).map(esc);
    const joined = lines.join(' ');
    const re = names.length
      ? new RegExp('(' + names.join('|') + ')\\s+(added|removed)\\s+\\$([\\d.,]+)\\s+(?:to|from)\\s+the\\s+trade', 'gi')
      : /([^\s]+)\s+(added|removed)\s+\$([\d.,]+)\s+(?:to|from)\s+the\s+trade/gi;
    let out = 0, inc = 0, found = false, m;
    while ((m = re.exec(joined)) !== null) {
      found = true;
      const amt = num(m[3]) * (/^added$/i.test(m[2]) ? 1 : -1);
      const actor = m[1].trim().toLowerCase();
      if (me ? actor === me : actor !== other) out += amt; else inc += amt;
    }
    const log = found ? { in: inc > 0, out: out > 0, inAmt: inc, outAmt: out } : null;
    if (part && log) return { in: part.in || log.in, out: part.out || log.out, inAmt: Math.max(part.inAmt, log.inAmt), outAmt: Math.max(part.outAmt, log.outAmt) };
    return part || log;
  }

  // Highlight class of a timer: Ghost Trade first, then money received, then money sent (only if enabled)
  function hlClass(t) {
    if (isGhost(t.title)) return 'hl-gt';
    const m = money[t.id] || {};
    if (cfg.hlMoneyIn && m.in) return 'hl-in';
    if (cfg.hlMoneyOut && m.out) return 'hl-out';
    return '';
  }

  // Colours the current trades on Torn's own overview (display only). A transparent layer lies on top of each row,
  // because parts of the row have their own background; it does not catch taps.
  function colourOverview() {
    const on = cfg.hlPage && /trade\.php/i.test(location.pathname) && !currentTradeId();
    const keep = new Set();
    if (on) (tradeRows() || []).forEach((row) => {
      const id = rowTradeId(row);
      const cls = hlClass({ id, title: rowTitle(row) });
      if (!cls) return;
      let o = [...row.children].find((e) => e.classList.contains('ttr-page-hl'));
      if (!o) {
        if (getComputedStyle(row).position === 'static') row.style.position = 'relative';
        o = el('span', { className: 'ttr-page-hl' });
        o.setAttribute('aria-hidden', 'true');
        row.append(o);
      }
      const c = 'ttr-page-hl ' + cls;
      if (o.className !== c) o.className = c;
      keep.add(o);
    });
    document.querySelectorAll('.ttr-page-hl').forEach((o) => { if (!keep.has(o)) o.remove(); });
  }

  // Colours (configurable in the settings)
  const hexOk = (v) => /^#[0-9a-f]{6}$/i.test(v || '');
  const colOf = (k) => (hexOk(cfg[k]) ? cfg[k] : DEFAULTS[k]);
  const rgbOf = (h) => { const n = parseInt(h.slice(1), 16); return [(n >> 16) & 255, (n >> 8) & 255, n & 255]; };
  const rgba = (h, a) => 'rgba(' + rgbOf(h).join(',') + ',' + a + ')';
  const lighten = (h, k) => 'rgb(' + rgbOf(h).map((v) => Math.round(v + (255 - v) * k)).join(',') + ')';
  function applyColors() {
    let st = document.getElementById('ttr-colors');
    if (!st) { st = el('style', { id: 'ttr-colors' }); document.head.append(st); }
    // Dark or white text, whichever is easier to read on the colour
    const onCol = (h) => { const [r, g, b] = rgbOf(h).map((v) => { v /= 255; return v <= 0.03928 ? v / 12.92 : Math.pow((v + 0.055) / 1.055, 2.4); }); return 0.2126 * r + 0.7152 * g + 0.0722 * b > 0.22 ? '#17181a' : '#fff'; };
    const hl = (cls, c) =>
      '.ttr-page-hl.' + cls + '{background:' + rgba(c, 0.25) + ';border-left:4px solid ' + c + '}' +
      '.ttr-row.' + cls + '{background:' + rgba(c, 0.14) + ';box-shadow:inset 4px 0 0 ' + c + '}' +
      '.ttr-row.' + cls + ' .ttr-sub{color:' + lighten(c, 0.7) + '}' +
      '.ttr-row.' + cls + ' .ttr-bar i{background:' + rgba(c, 0.36) + '}' +
      '.ttr-banner.' + cls + '{background:' + c + ';color:' + onCol(c) + '}';
    st.textContent =
      '.ttr-row.warn .ttr-time{color:' + colOf('colWarn') + '}.ttr-row.exp .ttr-time{color:' + lighten(colOf('colExp'), 0.25) + '}' +
      '#ttr-fab.warn{--ring:' + colOf('colWarn') + '}#ttr-next.warn{background:' + colOf('colWarn') + ';color:' + onCol(colOf('colWarn')) + '}' +
      '.ttr-banner{background:' + colOf('colBanner') + ';color:' + onCol(colOf('colBanner')) + '}' +
      hl('hl-out', colOf('colOut')) + hl('hl-in', colOf('colIn')) + hl('hl-gt', colOf('colGhost'));
  }

  // Diagnostics: compact snapshot of the trade page to share (profile links, title candidates, start of the text)
  function diagnose() {
    const main = mainArea();
    const out = ['URL: ' + location.href, '--- Profile links ---'];
    [...document.querySelectorAll(LINKS)].slice(0, 10).forEach((a) => {
      const chain = [];
      let q = a.parentElement;
      for (let i = 0; i < 4 && q; i++) {
        const cls = typeof q.className === 'string' && q.className.trim() ? '.' + q.className.trim().split(/\s+/).slice(0, 3).join('.') : '';
        chain.push(q.tagName.toLowerCase() + (q.id ? '#' + q.id : '') + cls);
        q = q.parentElement;
      }
      out.push(a.outerHTML.slice(0, 300) + '   <= ' + chain.join(' < '));
    });
    out.push('--- Title/description candidates ---');
    [...main.querySelectorAll('[class*="title" i], [class*="descr" i], [id*="title" i], [id*="descr" i], input[type="text"], textarea')]
      .filter((e) => !e.closest('#ttr-root, #ttr-banners')) // never the script's own panel (API key field)
      .slice(0, 12).forEach((e) => out.push(e.tagName + ' class="' + e.className + '" id="' + e.id + '" text="' + ((e.value || e.textContent || '').trim().replace(/\s+/g, ' ').slice(0, 80)) + '"'));
    const clean = (e) => e.outerHTML.replace(/<svg[\s\S]*?<\/svg>/gi, '<svg/>').replace(/\sstyle="[^"]*"/g, '').replace(/\s+/g, ' ').slice(0, 2500);
    out.push('--- Trade container (HTML) ---');
    const rowsD = tradeRows();
    if (rowsD && rowsD.length) rowsD.slice(0, 2).forEach((r, i) => out.push('Row ' + (i + 1) + ': ' + clean(r)));
    else { const bx = document.querySelector('#trade-container'); out.push(bx ? clean(bx) : '(no #trade-container)'); }
    let tpD = null; try { tpD = partnerFromTradePage(); } catch (e) { /* ignore */ }
    out.push('Partner from trade page: ' + (tpD ? tpD.name + (tpD.xid ? ' [' + tpD.xid + ']' : '') : '-'));
    out.push('Notifications: ' + notifPerm() + ' | Script version: ' + VERSION + ' | latest known: ' + (verInfo.latest || '-') + (verInfo.err ? ' | last check failed: ' + verInfo.err : ''));
    // Which Torn PDA bridge functions exist here? (tells whether PDA offers anything for notifications)
    let pdaNames = [];
    try { pdaNames = Object.getOwnPropertyNames(window).filter((k) => /^PDA_|flutter_inappwebview|^__PDA/i.test(k)); } catch (e) { /* ignore */ }
    out.push('Notification API: ' + ('Notification' in window ? 'yes' : 'no') + ' | PDA globals: ' + (pdaNames.join(', ') || 'none'));
    out.push('--- Money detection (open trade) ---');
    const pm = parseTradeMoney('');
    out.push('Own name: "' + ownName() + '" | ' + (pm ? 'received=' + pm.inAmt + ' sent=' + pm.outAmt : 'no money lines found'));
    out.push('Money via API: ' + (cfg.apiMoney ? 'on' : 'off') + ' | status=' + JSON.stringify(apiTr.st || null) + ' | ongoing trades=' + (apiTr.listed === undefined ? '-' : apiTr.listed) + ' | matching timers=' + (apiTr.matched === undefined ? '-' : apiTr.matched));
    const ago = (x) => (x ? Math.round((Date.now() - x) / 1000) + ' s ago' : '-');
    out.push('API round: started ' + ago(apiTr.at) + ', finished ' + ago(apiTr.done) + ' | highlight received=' + !!cfg.hlMoneyIn + ' sent=' + !!cfg.hlMoneyOut);
    Object.keys(timers).forEach((k) => {
      const m = money[k];
      out.push('Timer ' + k + ': money ' + (m ? 'received=' + !!m.in + ' sent=' + !!m.out + ' (' + ago(m.ts) + ')' : 'none') + ' | API ' + (((apiTr.chk || {})[k]) ? 'read ' + ago(apiTr.chk[k].at) + ' (' + apiTr.chk[k].info + ')' : 'not read') + ' | class=' + (hlClass(timers[k]) || '-'));
    });
    out.push('Colour the trade overview: ' + (cfg.hlPage ? 'on' : 'off') + ' | current trades found=' + (tradeRows() || []).length + ' | coloured=' + document.querySelectorAll('.ttr-page-hl').length);
    out.push('--- Button position (last changes) ---');
    load(KEY_POSLOG, []).forEach((l) => out.push(l));
    out.push('--- Text of the trade area ---');
    out.push(((document.querySelector('#trade-container') || {}).innerText || '').split('\n').map((x) => x.trim()).filter(Boolean).slice(0, 40).join('\n'));
    out.push('--- Text (start) ---');
    out.push((main.innerText || '').split('\n').map((x) => x.trim()).filter(Boolean).slice(0, 40).join('\n'));
    // Safety net: the API key must never be part of the diagnostics
    let txt = out.join('\n');
    [cfg.apiKey, apiKey(), hasPdaKey() ? PDA_KEY : ''].forEach((k) => { if (k && k.length >= 8) txt = txt.split(k).join('[API key removed]'); });
    return txt;
  }

  // ---------- Trade overview (trade.php without an open trade) ----------
  // Each row of the "Current Trades" list provides the partner, the "Exp:" countdown and, if present, the trade link.
  const pageStart = Date.now();
  let lastList = 0;

  // Only time values like "1 hrs 13 mins" (from the countdown element of a row)
  function parseUnits(str) {
    const unitMs = { d: 864e5, h: 36e5, m: 6e4, s: 1e3 };
    const re = /(\d+)\s*(days?|hours?|hrs?|minutes?|mins?|seconds?|secs?|d|h|m|s)\b/gi;
    let total = 0, p;
    while ((p = re.exec(str || '')) !== null) total += parseInt(p[1], 10) * unitMs[p[2][0].toLowerCase()];
    return total > 0 ? Math.min(total, MAX_TRADE_MS) : null;
  }

  // Remaining time of a list row: <span class="time">1 hrs 13 mins</span> directly under .desc
  function rowRemaining(row) {
    const te = row.querySelector('.desc > .time');
    if (te) { const v = parseUnits(te.textContent); if (v != null) return v; }
    return parseExpiry(row.innerText || '');
  }

  function tradeRows() {
    const box = document.querySelector('#trade-container');
    if (!box) return null;
    // Everything after the "Past Trades" heading is not a current trade
    const past = [...box.querySelectorAll('*')].find((e) => !e.children.length && /^\s*Past Trades\s*$/i.test(e.textContent));
    return [...box.querySelectorAll('ul.trades-cont > li')].filter((r) => {
      if (!r.querySelector(LINKS)) return false;
      if (past && (past.compareDocumentPosition(r) & Node.DOCUMENT_POSITION_FOLLOWING)) return false;
      return rowRemaining(r) != null; // current trades have a countdown, completed ones do not
    });
  }

  // Trade ID of the row: link with ID=..., otherwise data attributes
  function rowTradeId(row) {
    const hit = [...row.querySelectorAll('a[href]')].map((a) => (a.getAttribute('href') || '').match(/[?&#]ID=(\d+)/i)).find(Boolean);
    if (hit) return hit[1];
    const d = row.querySelector('[data-trade-id], [data-tid]');
    const v = d && (d.getAttribute('data-trade-id') || d.getAttribute('data-tid') || '').replace(/\D/g, '');
    return v || null;
  }

  // Title: <p>Description: GT #1<span class="trade-status-indicator">...</span></p>
  function rowTitle(row) {
    const p = row.querySelector('.desc > p');
    if (p) {
      const c = p.cloneNode(true);
      c.querySelectorAll('span').forEach((n) => n.remove());
      const v = (c.textContent || '').replace(/\s+/g, ' ').replace(/^\s*(?:description|beschreibung|title|titel)\s*[:\-\u2013]\s*/i, '').trim();
      return v && v !== '-' && v.length <= 80 ? v : null;
    }
    const m = (row.innerText || '').match(/^\s*(?:description|beschreibung|title|titel)\s*[:\-\u2013]\s*(.{1,80})$/im);
    return m && m[1].trim() !== '-' ? m[1].trim() : null;
  }

  let emptySince = 0;
  function scanTradeList() {
    const now = Date.now();
    if (now - lastList < 4000) return;
    lastList = now;
    const rows = tradeRows();
    if (!rows) return;
    // List not rendered yet (e.g. right after F5): do not treat timers as missing
    if (!rows.length && !document.querySelector('#trade-container ul.trades-cont > li')) {
      // Exception: the headings are there and stay without any entry, so there really are no trades
      const heads = [...document.querySelectorAll('#trade-container [class*="title"]')].some((e) => /^\s*Current Trades\s*$/i.test(e.textContent));
      emptySince = heads ? emptySince || now : 0;
      if (!emptySince || now - emptySince < 10000) return;
    } else emptySince = 0;
    // When did this page show the list in its current state first?
    const listSig = rows.map((r) => (rowTradeId(r) || xidOf(r.querySelector(LINKS))) + ':' + rowRemaining(r)).join('|');
    const listAt = readAt('list', listSig);

    timers = load(KEY_TIMERS, timers);
    const seen = new Set();
    let changed = false;

    rows.forEach((row) => {
      const link = row.querySelector(LINKS);
      const xid = xidOf(link);
      if (!xid) return;
      const tid = rowTradeId(row);
      const pkey = 'p' + xid;
      const key = tid || pkey; // without a trade ID: one entry per partner
      if (tid && hidden[tid]) { hidden[tid].miss = 0; seen.add(tid); return; } // removed by the user
      if (tid && !timers[tid] && timers[pkey] && timers[pkey].fromList) {
        timers[tid] = timers[pkey]; timers[tid].id = tid; delete timers[pkey]; changed = true;
      }
      seen.add(key);
      const remaining = rowRemaining(row);
      const at = remaining != null ? readAt('list' + key, remaining) : 0;
      if (!timers[key] && at <= goneAt(key)) return; // trade is over, this page is older

      const name = linkName(link) || T('playerFallback', xid);
      let t = timers[key];
      if (!t) {
        t = timers[key] = { id: key, label: name, expiresAt: now + cfg.durationMin * 60000, src: 'default', warned: false };
        changed = true;
      }
      if (t.label !== name || t.partnerId !== xid || !t.fromList || t.miss) {
        t.label = name; t.partnerId = xid; t.nameFinal = true; t.fromList = true; t.miss = 0; changed = true;
      }

      const title = rowTitle(row);
      if ((title || null) !== (t.title || null)) { if (title) t.title = title; else delete t.title; changed = true; }

      // Use the time only if it is newer than the last one, no matter which page or tab that came from
      if (at > (t.readAt || 0)) {
        const newExp = at + remaining;
        t.expiresAt = newExp; t.src = 'page'; t.readAt = at;
        t.warned = newExp - now <= (cfg.warnMin + 1) * 60000 ? t.warned : false; // +1 min: the page only shows full minutes
        changed = true;
      }
    });

    // The overview is authoritative: trades that were missing from the list on two consecutive scans
    // (completed/cancelled/old single-view timers) are removed. Manual timers stay.
    Object.keys(timers).forEach((k) => {
      const t = timers[k];
      if (t.src === 'manual' || seen.has(k)) return;
      if (listAt <= (t.readAt || 0)) return; // this list is older than the timer (e.g. a tab that has been open for a while)
      t.miss = (t.miss || 0) + 1; changed = true;
      if (t.miss >= 2) { delete timers[k]; setGone(k, true); }
    });
    // Forget removed trades once they are no longer listed
    const hk = Object.keys(hidden);
    hk.forEach((k) => { if (!seen.has(k) && listAt > hidden[k].ts && (hidden[k].miss = (hidden[k].miss || 0) + 1) >= 2) delete hidden[k]; });
    if (hk.length) save(KEY_HIDDEN, hidden);
    if (changed) saveTimers();
  }

  // Money flags from the open trade; stored on the timer of this trade (kept when you return to the overview)
  let lastMoney = 0;
  let moneyView = null; // { id, at, old }: trade that is open; old = text of the trade shown before
  function syncMoney(id) {
    const now = Date.now();
    const shown = (document.querySelector('#trade-container') || {}).innerText || '';
    if (!moneyView || moneyView.id !== id) moneyView = { id, at: now, old: moneyView ? shown : null };
    // Right after switching from one trade to another the page still shows the previous one
    if (moneyView.old !== null && shown === moneyView.old && now - moneyView.at < 5000) return;
    moneyView.old = null;
    if (now - lastMoney < 3000) return;
    lastMoney = now;
    const t = timers[id];
    let mon = null;
    try { mon = parseTradeMoney(t && t.label); } catch (e) { /* ignore */ }
    if (!mon) return; // money lines not loaded (yet): keep the old status
    if (setMoney(id, mon) && cfg.apiMoney) { // changed: let the API confirm it in the next round
      apiTr = load(KEY_APITR, {});
      if (apiTr.mod) { delete apiTr.mod[id]; save(KEY_APITR, apiTr); }
    }
  }

  function setMoney(id, mon) {
    money = load(KEY_MONEY, money);
    const old = money[id] || {};
    if (!!old.in !== mon.in || !!old.out !== mon.out) {
      money[id] = { in: mon.in, out: mon.out, ts: Date.now() };
      save(KEY_MONEY, money);
      return true;
    }
    return false;
  }

  // Money of ongoing trades with the official Torn API (optional, off by default; allowed by the Torn script rules because
  // it only uses api.torn.com). One request for the list at most once a minute, details only for trades that have changed.
  let apiTr = load(KEY_APITR, {});
  let apiTrBusy = false;
  async function syncMoneyApi() {
    if (!cfg.apiMoney || !(cfg.hlMoneyIn || cfg.hlMoneyOut) || !apiKey() || apiTrBusy || document.hidden) return;
    const now = Date.now();
    apiTr = load(KEY_APITR, {});
    const mod = apiTr.mod || {};
    const ids = Object.keys(timers).filter((k) => /^\d+$/.test(k) && timers[k].expiresAt > now);
    if (!ids.length) return;
    const isNew = ids.some((k) => !mod[k]);
    const onTrades = /trade\.php/i.test(location.pathname);
    // After an error the pause is longer (missing access: 30 min, unless the option or the key is changed)
    // A round that was cut off by a page change (at > done) is repeated after 8 s. On the trade page: every 30 s (the API caches for 30 s).
    const pause = apiTr.st && apiTr.st.k === 'amAccess' ? 1800000 : apiTr.st && apiTr.st.k !== 'amOk' ? 120000
      : (apiTr.at || 0) > (apiTr.done || 0) ? 8000 : isNew ? 15000 : onTrades ? 30000 : 60000;
    if (now - (apiTr.at || 0) < pause) return;
    apiTrBusy = true;
    apiTr.at = now; save(KEY_APITR, apiTr); // other tabs wait as well
    let st;
    try {
      const own = await ownId();
      const list = (await apiGet('v2/user/trades?cat=ongoing')).trades || [];
      const next = {};
      ids.forEach((k) => { next[k] = mod[k] === undefined ? 0 : mod[k]; });
      let n = 0;
      for (const tr of list) {
        const id = String(tr.id);
        const m = tr.modified_at || 1;
        if (!timers[id]) continue;
        // Read again: trade changed; once more in the next round, because the API can still deliver the old content right after a change;
        // on the trade page once a minute
        const c = (apiTr.chk || {})[id] || {};
        const age = Date.now() - (c.at || 0);
        if (next[id] === m && !(c.again && age > 25000) && !(onTrades && age > 55000)) continue;
        if (++n > 10) break; // the rest follows in the next round
        const d = (await apiGet('v2/user/' + id + '/trade?timestamp=' + Math.floor(Date.now() / 1000))).trade; // timestamp = not from the cache
        if (!d || !Array.isArray(d.items) || !own) continue;
        const sum = (mine) => d.items.filter((x) => x.type === 'Money' && (String(x.user_id) === String(own)) === mine)
          .reduce((a, x) => a + ((x.details && x.details.amount) || 0), 0);
        setMoney(id, { in: sum(false) > 0, out: sum(true) > 0 });
        const what = (mine) => [...new Set(d.items.filter((x) => (String(x.user_id) === String(own)) === mine).map((x) => x.type))].join('+') || 'nothing';
        apiTr.chk = Object.assign({}, apiTr.chk, { [id]: { at: Date.now(), again: next[id] !== m, info: 'you: ' + what(true) + ', partner: ' + what(false) } });
        next[id] = m;
        apiTr.mod = Object.assign({}, mod, next); save(KEY_APITR, apiTr); // keep each result, even if the page changes now
      }
      // Not in the list (e.g. completed): checked, so it no longer counts as new
      const listed = new Set(list.map((x) => String(x.id)));
      ids.forEach((k) => { if (!listed.has(k)) next[k] = -1; });
      apiTr.mod = next;
      Object.keys(apiTr.chk || {}).forEach((k) => { if (next[k] === undefined) delete apiTr.chk[k]; });
      apiTr.listed = list.length; apiTr.matched = list.filter((x) => timers[String(x.id)]).length;
      st = { k: 'amOk' };
    } catch (e) {
      st = e.message === 'backoff' || e.message === 'nokey' ? apiTr.st : e.code === 16 || e.code === 7 ? { k: 'amAccess' } : e.code ? { k: 'amErr', a: e.code } : { k: 'amNet' };
    }
    apiTr.st = st; apiTr.done = Date.now(); save(KEY_APITR, apiTr);
    apiTrBusy = false;
  }

  // Version check: reads @version from the script file in the GitHub repository (at most every 6 hours, retry after 1 hour)
  const verNum = (v) => String(v).split('.').map((x) => parseInt(x, 10) || 0);
  const isNewer = (a, b) => { const x = verNum(a), y = verNum(b); for (let i = 0; i < 3; i++) { if ((x[i] || 0) !== (y[i] || 0)) return (x[i] || 0) > (y[i] || 0); } return false; };
  let verInfo = load(KEY_VER, {});
  let verBusy = false;
  let verMsg = null; // result of a manual check: { k: 'verChecking' | 'verUpToDate' | 'verFailed', at }
  // The manual button only exists where a check can work: Torn PDA (own HTTP handler) or a userscript manager with GM_xmlhttpRequest.
  // Desktop Tampermonkey (@grant none) is blocked by torn.com's CSP and updates itself via @updateURL.
  const canManualCheck = () => !!(window.flutter_inappwebview && typeof window.flutter_inappwebview.callHandler === 'function') || typeof GM_xmlhttpRequest === 'function' || !!(window.GM && window.GM.xmlHttpRequest);
  async function checkVersion(force) {
    const now = Date.now();
    verInfo = load(KEY_VER, verInfo);
    if (verBusy || (!force && now - (verInfo.at || 0) < (verInfo.latest ? 6 : 1) * 3600000)) return;
    verBusy = true;
    if (force) verMsg = { k: 'verChecking', at: now };
    let ok = false, err = '';
    const url = VERSION_URL + '?t=' + (force ? now : Math.floor(now / 600000));
    const transports = [
      // 1) normal fetch (may be blocked by the Content-Security-Policy of torn.com)
      async () => {
        const f = typeof window.fetch === 'function' ? window.fetch.bind(window) : null;
        if (!f) throw new Error('no fetch');
        const r = await f(url, { cache: 'no-store' });
        if (!r.ok) throw new Error('HTTP ' + r.status);
        return r.text();
      },
      // 2) Torn PDA: the app loads the page itself (not subject to the page CSP)
      async () => {
        const h = window.flutter_inappwebview;
        if (!h || typeof h.callHandler !== 'function') throw new Error('no PDA handler');
        const r = await h.callHandler('PDA_httpGet', url, {});
        const t = r && (r.responseText != null ? r.responseText : r);
        if (typeof t !== 'string') throw new Error('PDA: bad response');
        return t;
      },
      // 3) Tampermonkey with GM_xmlhttpRequest granted (not the case with @grant none, kept as a safety net)
      () => new Promise((res, rej) => {
        const g = typeof GM_xmlhttpRequest === 'function' ? GM_xmlhttpRequest : (window.GM && window.GM.xmlHttpRequest);
        if (!g) return rej(new Error('no GM_xmlhttpRequest'));
        g({ method: 'GET', url, onload: (r) => res(r.responseText), onerror: () => rej(new Error('GM error')), ontimeout: () => rej(new Error('GM timeout')) });
      })
    ];
    for (const tr of transports) {
      try {
        const m = /@version\s+([0-9][0-9.]*)/.exec(await tr());
        if (m) { verInfo = { at: now, latest: m[1] }; ok = true; break; }
        err += 'no @version found; ';
      } catch (e) { err += String((e && e.message) || e).slice(0, 80) + '; '; }
    }
    if (!ok) verInfo = { at: now, latest: verInfo.latest, err: err.trim() };
    verBusy = false;
    if (force) verMsg = { k: ok ? 'verUpToDate' : 'verFailed', at: Date.now() };
    save(KEY_VER, verInfo);
  }

  let lastParse = 0;
  // The finished view of a trade: money lines are shown. Not the pages for adding money or items and not a page that is still loading.
  const tradeViewShown = () => {
    const step = (location.hash.match(/step=([a-z]+)/i) || [])[1];
    const text = (document.querySelector('#trade-container') || {}).innerText || '';
    // If a countdown is mentioned anywhere, the trade is not treated as finished
    return (!step || /^(log)?view$/i.test(step)) && /\bin trade\b/i.test(text) && !/^\s*(?:this\s+trade\s+)?expires?\b/im.test(text);
  };
  function syncFromPage(id) {
    if (hidden[id]) return;
    const now = Date.now();
    if (now - lastParse < 5000) return;
    lastParse = now;

    const remaining = parseExpiryFromPage();
    let t = timers[id];
    if (remaining == null) {
      // The view of the trade without a countdown = completed/cancelled
      if (t && t.src !== 'manual' && tradeViewShown()) {
        t.noCd = (t.noCd || 0) + 1;
        if (t.noCd >= 3) { delete timers[id]; setGone(id, true); }
        saveTimers();
      }
      return;
    }
    const at = readAt('view' + id, remaining);
    if (!t && at <= goneAt(id)) return; // trade is over, this page is older
    if (!t) { registerTrade(id); t = timers[id]; }
    t.noCd = 0;

    // Determine the partner name until it is confirmed via the API
    if (!t.nameFinal) resolvePartner(id);

    // Take over the trade title
    let title = null;
    try { title = findTradeTitle(); } catch (e) { /* ignore invalid selectors in old WebViews */ }
    if (title && title !== t.title) { t.title = title; saveTimers(); }

    // Take over the remaining time from "Exp:"
    if (at > (t.readAt || 0)) {
      const newExp = at + remaining;
      t.expiresAt = newExp;
      t.src = 'page';
      t.readAt = at;
      t.warned = newExp - now <= (cfg.warnMin + 1) * 60000 ? t.warned : false; // +1 min: the page only shows full minutes
    }
    saveTimers();
  }

  // ---------- UI ----------
  const css = `
    #ttr-root,#ttr-banners{--bg:#26282b;--up:#34373c;--well:#1c1e20;--line:#3f4349;--tx:#f1f2f3;--mut:#adb2b9;--sand:#e9b65c;
      font:14px/1.4 -apple-system,BlinkMacSystemFont,"Segoe UI",Roboto,"Helvetica Neue",Arial,sans-serif;color:var(--tx);text-align:left;-webkit-text-size-adjust:100%}
    #ttr-root *,#ttr-banners *{box-sizing:border-box;text-shadow:none;text-transform:none;letter-spacing:normal;float:none}
    #ttr-panel button,#ttr-panel input,#ttr-banners button{box-shadow:none}
    #ttr-panel button:hover{border-color:#7a7f87}
    #ttr-panel .ttr-row button:hover{opacity:1}
    #ttr-root :focus-visible,#ttr-banners :focus-visible{outline:2px solid var(--sand);outline-offset:2px}

    /* Hourglass button: the ring empties with the next trade */
    #ttr-fab{--p:0%;--ring:var(--sand);width:44px;height:44px;margin:0;padding:0;border:0;border-radius:50%;display:block;cursor:pointer;position:fixed;z-index:2147483646;touch-action:none;user-select:none;-webkit-user-select:none;-webkit-tap-highlight-color:transparent;
      background:conic-gradient(var(--ring) var(--p),#4a4e55 0);box-shadow:0 2px 8px rgba(0,0,0,.45)}
    #ttr-fab::before{content:"";position:absolute;left:3px;top:3px;right:3px;bottom:3px;border-radius:50%;background:var(--bg)}
    #ttr-fab svg{position:absolute;left:12px;top:9px;width:20px;height:22px;pointer-events:none}
    #ttr-badge{position:absolute;top:-4px;right:-5px;min-width:18px;background:#d8393b;color:#fff;border-radius:9px;font:600 11px/18px -apple-system,"Segoe UI",Roboto,Arial,sans-serif;padding:0 5px;display:none}
    #ttr-next{position:absolute;left:50%;bottom:-7px;transform:translateX(-50%);background:var(--well);color:var(--tx);border-radius:7px;font:600 11px/15px -apple-system,"Segoe UI",Roboto,Arial,sans-serif;font-variant-numeric:tabular-nums;padding:0 5px;white-space:nowrap;pointer-events:none;display:none}

    #ttr-panel{display:none;position:fixed;z-index:2147483646;width:304px;max-width:calc(100vw - 16px);max-height:75vh;overflow-y:auto;overflow-anchor:none;overscroll-behavior:contain;background:var(--bg);border:1px solid var(--line);border-radius:14px;padding:12px;box-shadow:0 10px 32px rgba(0,0,0,.5);scrollbar-width:thin;scrollbar-color:#555a61 transparent}
    .ttr-head{display:flex;justify-content:space-between;align-items:center;margin-bottom:10px}
    #ttr-panel .ttr-head h4{margin:0;padding:0;font-size:16px;font-weight:600;line-height:1.3;color:var(--tx)}
    #ttr-panel #ttr-info-btn{width:30px;height:30px;margin:0;padding:0;border-radius:50%;background:transparent;border:1px solid var(--line);color:var(--mut);font:italic 600 16px/1 Georgia,serif;flex:none}
    #ttr-panel #ttr-info-btn[aria-expanded=true]{background:var(--sand);border-color:var(--sand);color:#1c1e20}

    /* Timers: the row itself is the time that is left */
    .ttr-list{max-height:270px;overflow-y:auto;margin-bottom:10px}
    .ttr-row{position:relative;display:flex;align-items:stretch;min-height:52px;margin:0 0 4px;border-radius:6px;overflow:hidden;background:#2f3236}
    .ttr-row:last-child{margin-bottom:0}
    .ttr-bar{position:absolute;left:0;top:0;right:0;bottom:0;pointer-events:none}
    .ttr-bar i{display:block;height:100%;background:#43474d;transition:width .6s linear}
    #ttr-panel .ttr-open{position:relative;z-index:1;flex:1;min-width:0;display:flex;align-items:center;padding:6px 0 6px 12px;color:inherit;text-decoration:none}
    .ttr-main{flex:1;min-width:0;margin-right:8px}
    .ttr-name{font-size:14px;font-weight:600;line-height:1.35;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
    .ttr-sub{font-size:12px;line-height:1.35;color:#c3c7cd;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
    .ttr-sub:empty{display:none}
    .ttr-time{font-size:18px;font-weight:600;white-space:nowrap;font-variant-numeric:tabular-nums}
    #ttr-panel .ttr-row button{position:relative;z-index:1;flex:none;width:40px;margin:0;padding:0;background:transparent;border:0;border-radius:0;color:var(--tx);opacity:.65;font-size:14px}
    .ttr-empty{padding:10px 0 14px;color:var(--mut)}
    .ttr-hidden{justify-content:space-between;align-items:center;gap:8px;font-size:12px;color:var(--mut);margin:0 0 10px}

    /* Sections */
    #ttr-panel details{border-top:1px solid var(--line)}
    #ttr-panel details[open]{padding-bottom:12px}
    #ttr-panel summary{display:flex;justify-content:space-between;align-items:center;list-style:none;cursor:pointer;margin:0;padding:0;min-height:44px;font-size:14px;font-weight:600;color:var(--tx)}
    #ttr-panel summary::-webkit-details-marker{display:none}
    #ttr-panel summary::after{content:"";flex:none;width:7px;height:7px;margin-right:5px;border:solid var(--mut);border-width:0 2px 2px 0;transform:rotate(-45deg);transition:transform .15s}
    #ttr-panel details[open]>summary::after{transform:rotate(45deg)}
    #ttr-panel label{display:flex;justify-content:space-between;align-items:center;gap:10px;min-height:38px;margin:0;font-size:14px;color:var(--tx)}
    .ttr-note{font-size:12px;line-height:1.4;color:var(--mut);margin:0 0 6px}
    .ttr-pair{display:flex;align-items:center;gap:12px}

    /* Controls */
    #ttr-panel button{background:var(--up);color:var(--tx);border:1px solid #50545b;border-radius:8px;min-height:32px;margin:0;padding:0 12px;font-family:inherit;font-size:13px;font-weight:500;line-height:1.2;cursor:pointer;height:auto;width:auto}
    #ttr-panel input[type=number],#ttr-panel input[type=text]{width:104px;height:32px;margin:0;padding:0 10px;background:var(--well);color:var(--tx);border:1px solid var(--line);border-radius:8px;font-family:inherit;font-size:14px;line-height:1;text-align:left}
    #ttr-panel input[type=number]{width:76px;font-variant-numeric:tabular-nums}
    #ttr-panel input:disabled{opacity:.7}
    #ttr-panel input.ttr-secret{width:150px;-webkit-text-security:disc;text-security:disc}
    #ttr-panel input[type=checkbox]{-webkit-appearance:none;appearance:none;position:relative;flex:none;width:42px;height:24px;margin:0;padding:0;border:0;border-radius:12px;background:#54585f;cursor:pointer;transition:background .15s}
    #ttr-panel input[type=checkbox]::before{content:"";position:absolute;left:3px;top:3px;width:18px;height:18px;border-radius:50%;background:#fff;transition:transform .15s;margin:0;transform:none;box-shadow:none}
    #ttr-panel input[type=checkbox]::after{content:none}
    #ttr-panel input[type=checkbox]:checked{background:var(--sand)}
    #ttr-panel input[type=checkbox]:checked::before{transform:translateX(18px);background:#1c1e20}
    #ttr-panel input[type=color]{-webkit-appearance:none;appearance:none;flex:none;width:42px;height:24px;margin:0;padding:0;border:1px solid #6a6e75;border-radius:6px;background:none;overflow:hidden;cursor:pointer}
    #ttr-panel input[type=color]::-webkit-color-swatch-wrapper{padding:0}
    #ttr-panel input[type=color]::-webkit-color-swatch{border:0;border-radius:0}
    .ttr-btns{display:flex;flex-wrap:wrap;gap:8px;margin-top:10px}
    #ttr-panel .ttr-btns button{flex:1 1 auto;padding:0 8px}
    #ttr-panel .ttr-mini{min-height:26px;margin-left:8px;padding:0 9px;font-size:12px}
    #ttr-diag{width:100%;height:90px;margin-top:8px;padding:8px;background:var(--well);color:var(--tx);border:1px solid var(--line);border-radius:8px;font-size:11px}

    /* API key usage, info, version */
    .ttr-tos{margin:6px 0 0;padding:10px;background:var(--well);border-radius:8px;font-size:12px;line-height:1.4}
    .ttr-tos b{display:block;margin-bottom:4px;font-weight:600;color:var(--tx)}
    .ttr-tos table{width:100%;border-collapse:collapse;background:none}
    .ttr-tos th,.ttr-tos td{padding:4px 0;border:0;background:none;text-align:left;vertical-align:top;font-size:12px;font-weight:400;color:var(--mut)}
    .ttr-tos th{width:36%;padding-right:8px;color:var(--tx)}
    #ttr-info{margin-bottom:10px;padding:4px 12px 12px;background:var(--well);border-radius:8px}
    #ttr-info[hidden]{display:none}
    #ttr-ask{margin-bottom:12px;padding:12px;border:1px solid var(--sand);border-radius:8px;font-size:13px}
    #ttr-ask>b{display:block;margin-bottom:4px;font-size:14px;font-weight:600}
    #ttr-ask .ttr-tos{padding:8px 0 0;background:none}
    .ttr-log{font-size:12px;line-height:1.45;color:var(--mut)}
    .ttr-log b{display:block;margin:6px 0 4px;font-size:14px;font-weight:600;color:var(--tx)}
    .ttr-log ul{margin:0 0 8px;padding-left:16px;list-style:disc}
    .ttr-ver{display:flex;flex-wrap:wrap;align-items:center;gap:4px 6px;border-top:1px solid var(--line);padding-top:10px;font-size:12px;color:var(--mut)}
    .ttr-ver .cur{font-variant-numeric:tabular-nums}
    .ttr-ver.new .cur{padding:1px 8px;border-radius:9px;background:var(--sand);color:#1c1e20;font-weight:600}
    #ttr-panel .ttr-ver button{min-height:28px;margin-left:auto;padding:0 10px;font-size:12px}
    #ttr-panel .ttr-ver a,#ttr-panel #ttr-info a{color:var(--sand)}

    .ttr-page-hl{position:absolute;left:0;top:0;right:0;bottom:0;box-sizing:border-box;pointer-events:none;z-index:1}

    #ttr-banners{position:fixed;left:8px;right:8px;top:8px;z-index:2147483647;display:flex;flex-direction:column;align-items:center;gap:8px;pointer-events:none}
    .ttr-banner{pointer-events:auto;width:100%;max-width:560px;border-radius:12px;padding:12px 12px 12px 16px;font-size:15px;line-height:1.4;box-shadow:0 8px 24px rgba(0,0,0,.45);display:flex;justify-content:space-between;align-items:center;gap:12px}
    #ttr-banners .ttr-banner button{flex:none;min-width:56px;min-height:40px;margin:0;padding:0 14px;border:0;border-radius:8px;background:#fff;color:#1c1e20;font-family:inherit;font-size:15px;font-weight:600;line-height:1;cursor:pointer}
    #ttr-banners .ttr-banner a{color:inherit;font-weight:600;text-decoration:underline;text-underline-offset:2px}
    @media (prefers-reduced-motion:reduce){#ttr-root *{transition:none!important}}
  `;

  let root, fab, badge, nextEl, panel, list, emptyEl, hiddenEl, banners, apiStatusEl, apiKeyEl, apiMoneyEl, verEl, notifEl;
  const notifPerm = () => ('Notification' in window ? Notification.permission : 'none'); // granted | denied | default | none
  let resizeBound = false;
  let keyInvalid = false;

  // Hourglass symbol of the button
  function hourglass() {
    const n = (tag, attrs, kids) => {
      const e = document.createElementNS('http://www.w3.org/2000/svg', tag);
      Object.keys(attrs).forEach((k) => e.setAttribute(k, attrs[k]));
      (kids || []).forEach((k) => e.append(k));
      return e;
    };
    return n('svg', { viewBox: '0 0 20 22', 'aria-hidden': 'true' }, [
      n('path', { d: 'M4.5 2v3.2c0 2.6 4 4 4 5.8s-4 3.2-4 5.8V20h11v-3.2c0-2.6-4-4-4-5.8s4-3.2 4-5.8V2z', fill: 'none', stroke: '#f1f2f3', 'stroke-width': '1.6', 'stroke-linejoin': 'round' }),
      n('path', { d: 'M2.8 2h14.4M2.8 20h14.4', stroke: '#f1f2f3', 'stroke-width': '2', 'stroke-linecap': 'round' }),
      n('path', { d: 'M6.6 6.2h6.8c-.6 1.6-2.6 2.6-3.4 4-.8-1.4-2.8-2.4-3.4-4zM6.2 18.4c.3-2 2-3 3.8-3s3.5 1 3.8 3z', fill: '#e9b65c' })
    ]);
  }

  function buildUI() {
    if (!document.getElementById('ttr-style')) document.head.append(el('style', { id: 'ttr-style', textContent: css }));
    applyColors();

    banners = banners || el('div', { id: 'ttr-banners' });
    badge = el('span', { id: 'ttr-badge' });
    fab = el('button', { id: 'ttr-fab', title: T('fabTitle') }, [hourglass(), badge]);
    fab.setAttribute('aria-label', T('fabTitle'));
    nextEl = el('span', { id: 'ttr-next' });
    fab.append(nextEl);
    Object.keys(rowEls).forEach((k) => delete rowEls[k]);
    list = el('div', { className: 'ttr-list' });
    emptyEl = el('div', { className: 'ttr-empty', textContent: T('noTimers') });
    const showHidden = el('button', { type: 'button', textContent: T('showHidden') });
    showHidden.addEventListener('click', () => {
      timers = load(KEY_TIMERS, timers);
      Object.keys(hidden).forEach((k) => { if (!timers[k] && hidden[k].t) timers[k] = hidden[k].t; });
      hidden = {}; save(KEY_HIDDEN, hidden); saveTimers(); render();
    });
    hiddenEl = el('div', { className: 'ttr-hidden' }, [el('span'), showHidden]);

    const numInput = (key, min, max) => {
      const i = el('input', { type: 'number', min, max, value: cfg[key] });
      i.addEventListener('change', () => {
        const n = parseInt(i.value, 10);
        const v = Math.max(min, Math.min(max, isNaN(n) ? DEFAULTS[key] : n));
        cfg[key] = v; i.value = v; saveCfg();
        if (key === 'warnMin') { // banners of trades that are now outside the warning time disappear and warn again later
          timers = load(KEY_TIMERS, timers);
          Object.values(timers).forEach((t) => { if (t.warned && t.expiresAt - Date.now() > v * 60000) { t.warned = false; t.ack = false; } });
          saveTimers(); syncBanners(); render();
        }
      });
      return i;
    };
    const chk = (key) => {
      const i = el('input', { type: 'checkbox', checked: !!cfg[key] });
      i.addEventListener('change', () => {
        cfg[key] = i.checked; saveCfg();
        if (key === 'apiMoney') resetApiMoney();
        colourOverview();
        if (key === 'notify' && i.checked && 'Notification' in window && Notification.permission === 'default') {
          try { Notification.requestPermission(); } catch (e) { /* ignore */ }
        }
      });
      return i;
    };

    const resetApiMoney = () => { apiTr = {}; save(KEY_APITR, apiTr); };

    // Text field that is masked with CSS (not type="password"), so password managers do not offer to save the key
    const keyInput = el('input', {
      type: 'text',
      className: 'ttr-secret',
      name: 'ttr-api-key-field',
      autocomplete: 'off',
      spellcheck: false,
      autocapitalize: 'off',
      placeholder: usePdaKey() ? T('apiKeyPhPda') : T('apiKeyPh'),
      value: cfg.apiKey || '',
      disabled: usePdaKey()
    });
    apiKeyEl = keyInput;
    keyInput.addEventListener('change', () => {
      const v = keyInput.value.trim();
      keyInvalid = !!v && !validKey(v); // not saved, message below the field
      if (keyInvalid) { render(); return; }
      cfg.apiKey = v; saveCfg();
      try { localStorage.removeItem(KEY_BAD); localStorage.removeItem(KEY_OWN); } catch (e) { /* ignore */ }
      apiStatus = null;
      lastParse = 0; // determine the partner name again immediately
      resetApiMoney();
    });
    ['data-lpignore', 'data-1p-ignore', 'data-bwignore', 'data-form-type'].forEach((a) => keyInput.setAttribute(a, a === 'data-form-type' ? 'other' : 'true'));
    verEl = el('div', { className: 'ttr-ver' });
    notifEl = el('div', { className: 'ttr-note' });
    apiMoneyEl = el('div', { className: 'ttr-note' });
    apiStatusEl = el('div', { className: 'ttr-note' });

    const addLabel = el('input', { type: 'text', placeholder: T('name'), value: T('defaultName') });
    const addMin = el('input', { type: 'number', min: 1, max: 10080, value: cfg.durationMin });
    const addBtn = el('button', { textContent: T('addTimer') });
    addBtn.addEventListener('click', () => {
      const id = 'm' + Date.now();
      const mins = Math.max(1, parseInt(addMin.value, 10) || cfg.durationMin);
      timers[id] = { id, label: addLabel.value || 'Trade', expiresAt: Date.now() + mins * 60000, total: mins * 60000, src: 'manual', warned: false };
      saveTimers(); render();
    });

    const diagBtn = el('button', { textContent: T('diag') });
    const diagBox = el('textarea', { id: 'ttr-diag', readOnly: true, style: 'display:none' });
    diagBtn.addEventListener('click', () => {
      const txt = diagnose();
      diagBox.value = txt; diagBox.style.display = 'block'; diagBox.select();
      try { navigator.clipboard.writeText(txt); } catch (e) { /* text box for manual copying */ }
    });

    const resetBtn = el('button', { textContent: T('restart') });
    resetBtn.addEventListener('click', () => {
      const id = currentTradeId();
      if (!id) { resetBtn.textContent = T('noTradeOpen'); setTimeout(() => (resetBtn.textContent = T('restart')), 1500); return; }
      if (parseExpiryFromPage() == null) { resetBtn.textContent = T('noTimeShown'); setTimeout(() => (resetBtn.textContent = T('restart')), 2000); return; }
      delete hidden[id]; save(KEY_HIDDEN, hidden);
      setGone(id, false); delete timers[id]; saveTimers();
      lastParse = 0; syncFromPage(id); render();
    });


    const colInput = (key) => {
      const i = el('input', { type: 'color', value: colOf(key) });
      i.addEventListener('input', () => { cfg[key] = i.value; saveCfg(); applyColors(); });
      return i;
    };
    const colReset = el('button', { textContent: T('resetColors') });
    colReset.addEventListener('click', () => {
      ['colGhost', 'colIn', 'colOut', 'colWarn', 'colExp', 'colBanner'].forEach((k) => { cfg[k] = DEFAULTS[k]; });
      saveCfg(); rebuildUI();
    });

    const extLink = (href, textContent) => el('a', { href, target: '_blank', rel: 'noopener', textContent });
    // Collapsible section; its state is saved
    const section = (title, key, children) => {
      const d = el('details', { open: !!cfg[key] }, [el('summary', { textContent: title }), ...children]);
      d.addEventListener('toggle', () => { cfg[key] = d.open; saveCfg(); placePanel(); });
      return d;
    };

    // Overview of the API key usage; also part of the question about the Torn PDA key
    const tosTable = () => el('div', { className: 'ttr-tos' }, [
      el('b', { textContent: T('tosTitle') }),
      el('table', {}, [['tosStore', 'tosStoreV'], ['tosShare', 'tosShareV'], ['tosUse', 'tosUseV'], ['tosKey', hasPdaKey() && !cfg.apiKey ? 'tosKeyPda' : 'tosKeyV'], ['tosLevel', 'tosLevelV']]
        .map(([a, b]) => el('tr', {}, [el('th', { textContent: T(a) }), el('td', { textContent: T(b) })])))
    ]);
    const setPdaKey = (on) => { cfg.pdaKey = on; saveCfg(); apiStatus = null; lastParse = 0; resetApiMoney(); rebuildUI(); };
    const answer = (text, on) => { const b = el('button', { type: 'button', textContent: text }); b.addEventListener('click', () => setPdaKey(on)); return b; };
    const pdaAsk = hasPdaKey() && cfg.pdaKey == null ? el('div', { id: 'ttr-ask' }, [
      el('b', { textContent: T('pdaAsk') }), el('div', { textContent: T('pdaAskText') }), tosTable(),
      el('div', { className: 'ttr-btns' }, [answer(T('pdaYes'), true), answer(T('pdaNo'), false)])
    ]) : '';
    const pdaSwitch = el('input', { type: 'checkbox', checked: usePdaKey() });
    pdaSwitch.addEventListener('change', () => setPdaKey(pdaSwitch.checked));

    // Info box (author, license, changelog), opened with the info symbol in the panel header
    const infoBox = el('div', { id: 'ttr-info', hidden: true }, [
      el('label', {}, [T('author'), el('span', { textContent: 'St3elz' })]),
      el('label', {}, [T('license'), extLink(REPO_URL + '/blob/main/LICENSE', 'MIT \u2197')]),
      el('div', { className: 'ttr-log' }, [
        el('b', { textContent: T('changelog') }),
        ...CHANGES.map(([v, items]) => el('div', {}, [el('div', { textContent: v }), el('ul', {}, items.map((x) => el('li', { textContent: x })))])),
        extLink(REPO_URL + '/blob/main/CHANGELOG.md', T('fullChangelog') + ' \u2197')
      ])
    ]);
    const infoBtn = el('button', { id: 'ttr-info-btn', type: 'button', title: T('info'), textContent: 'i' });
    infoBtn.setAttribute('aria-label', T('info'));
    infoBtn.setAttribute('aria-expanded', 'false');
    infoBtn.addEventListener('click', () => {
      infoBox.hidden = !infoBox.hidden;
      infoBtn.setAttribute('aria-expanded', String(!infoBox.hidden));
      placePanel();
      panel.scrollTop = 0; // keep the header in view
    });

    panel = el('div', { id: 'ttr-panel' }, [
      el('div', { className: 'ttr-head' }, [el('h4', { textContent: T('activeTimers') }), infoBtn]),
      infoBox,
      pdaAsk,
      emptyEl,
      list,
      hiddenEl,
      section(T('settings'), 'settingsOpen', [
        el('label', {}, [T('duration'), numInput('durationMin', 1, 10080)]),
        el('label', {}, [T('warn'), numInput('warnMin', 1, 1440)]),
        el('label', {}, [T('sound'), chk('sound')]),
        el('label', {}, [T('vibrate'), chk('vibrate')]),
        el('label', {}, [T('notify'), chk('notify')]),
        notifEl,
        hasPdaKey() ? el('label', {}, [T('pdaSwitch'), pdaSwitch]) : '',
        el('label', {}, [T('apiKey'), keyInput]),
        apiStatusEl,
        tosTable(),
        el('div', { className: 'ttr-btns' }, [resetBtn, diagBtn]),
        el('div', { className: 'ttr-note', style: 'margin-top:8px', textContent: T('diagNote') }),
        diagBox
      ]),
      section(T('highlight'), 'hlOpen', [
        el('label', {}, [T('colGhost'), colInput('colGhost')]),
        el('label', {}, [T('moneyIn'), el('span', { className: 'ttr-pair' }, [chk('hlMoneyIn'), colInput('colIn')])]),
        el('label', {}, [T('moneyOut'), el('span', { className: 'ttr-pair' }, [chk('hlMoneyOut'), colInput('colOut')])]),
        el('label', {}, [T('hlPage'), chk('hlPage')]),
        el('label', {}, [T('apiMoney'), chk('apiMoney')]),
        apiMoneyEl,
        el('label', {}, [T('colWarn'), colInput('colWarn')]),
        el('label', {}, [T('colExp'), colInput('colExp')]),
        el('label', {}, [T('colBanner'), colInput('colBanner')]),
        el('div', { className: 'ttr-btns' }, [colReset])
      ]),
      section(T('manual'), 'manualOpen', [
        el('label', {}, [T('name'), addLabel]),
        el('label', {}, [T('minutes'), addMin]),
        el('div', { className: 'ttr-btns' }, [addBtn])
      ]),
      verEl
    ]);

    // Button can be dragged with finger/mouse (position is saved); a short tap opens the panel
    let drag = null;
    let moved = false;
    fab.addEventListener('pointerdown', (e) => {
      const r = fab.getBoundingClientRect();
      dragging = true;
      drag = { sx: e.clientX, sy: e.clientY, ox: r.left, oy: r.top };
      moved = false;
      try { fab.setPointerCapture(e.pointerId); } catch (err) { /* not critical */ }
    });
    fab.addEventListener('pointermove', (e) => {
      if (!drag) return;
      const dx = e.clientX - drag.sx;
      const dy = e.clientY - drag.sy;
      if (!moved && Math.hypot(dx, dy) < 10) return; // a slightly shaky tap is not a drag
      moved = true;
      drag.pos = clampPos(drag.ox + dx, drag.oy + dy);
      applyFabPos(drag.pos);
      e.preventDefault();
    });
    fab.addEventListener('pointerup', () => {
      if (drag && drag.pos) { save(KEY_POS, withBottom(drag.pos)); applyFabPos(load(KEY_POS, null)); }
      drag = null; dragging = false;
    });
    // Interrupted by the system (page change, gesture): back to the saved position
    fab.addEventListener('pointercancel', () => { drag = null; dragging = false; moved = false; applyFabPos(load(KEY_POS, null)); });
    fab.addEventListener('click', (e) => {
      if (moved) { moved = false; e.preventDefault(); return; } // it was a drag, not a tap
      panel.style.display = panel.style.display === 'block' ? 'none' : 'block';
      cfg.panelOpen = panel.style.display === 'block';
      saveCfg();
      placePanel();
      render();
    });

    root = el('div', { id: 'ttr-root' }, [panel, fab]);
    // Outside of <body>: a transform or filter on the body would move position:fixed elements
    document.documentElement.append(banners, root);

    applyFabPos(load(KEY_POS, null));
    if (cfg.panelOpen) { panel.style.display = 'block'; placePanel(); } // restore the open state after a reload
    if (!resizeBound) { resizeBound = true; window.addEventListener('resize', placePanel); }
  }

  // Rebuild the UI (e.g. after resetting settings; panel stays open, position is kept)
  function rebuildUI() {
    const open = panel && panel.style.display === 'block';
    if (root) root.remove();
    buildUI();
    if (open) { panel.style.display = 'block'; placePanel(); }
    render();
  }

  // ---------- Position of button and panel ----------
  const KEY_POS = 'ttr_pos_v1';
  const FAB = 44;

  const clampPos = (x, y) => ({
    x: Math.max(0, Math.min(window.innerWidth - FAB, x)),
    y: Math.max(0, Math.min(window.innerHeight - FAB, y))
  });
  // The browser itself keeps the button on screen (CSS min). The saved position is only changed by dragging,
  // so a window that is briefly smaller while a page loads can no longer move the button.
  // Torn PDA shows bars above the page on some pages (e.g. profiles). The page area then starts lower and is shorter, so the
  // same distance from the top is a different place on the screen. The lower edge stays, so PDA uses the distance from it.
  const isPda = () => !!window.flutter_inappwebview;
  const pageH = () => (document.compatMode === 'CSS1Compat' && document.documentElement.clientHeight) || window.innerHeight;
  const withBottom = (pos) => ({ x: pos.x, y: pos.y, h: pageH() });
  const BAR_MAX = 120; // a larger difference is the keyboard: the button then stays where it is, behind the keyboard
  let smallSince = 0;
  let posRaw = null; // saved position that is currently applied
  let dragging = false;
  function applyFabPos(pos) {
    posRaw = JSON.stringify(pos);
    const ok = pos && isFinite(pos.x) && isFinite(pos.y);
    fab.style.left = ok ? 'min(' + pos.x + 'px, calc(100% - ' + FAB + 'px))' : 'auto';
    fab.style.top = ok ? 'min(' + pos.y + 'px, calc(100% - ' + FAB + 'px))' : 'auto';
    if (ok && isPda() && pos.h) {
      const gap = pos.h - pos.y;
      if (smallSince >= 0) fab.style.top = 'max(0px, calc(100% - ' + gap + 'px), ' + (pos.y - BAR_MAX) + 'px)';
    }
    fab.style.right = ok ? 'auto' : '8px';
    fab.style.bottom = ok ? 'auto' : '70px';
    placePanel();
  }

  // The button may have been moved in another tab (Torn PDA keeps several tabs open)
  function syncFabPos() {
    if (dragging) return;
    let pos = load(KEY_POS, null);
    if (pos && isPda() && !pos.h && pageH() > 450) { pos = withBottom(pos); save(KEY_POS, pos); } // saved by an older version
    // Page area much smaller for 20 s and nothing is being typed: not the keyboard, so bring the button back into view
    const small = !!(pos && pos.h && isPda() && pageH() < pos.h - BAR_MAX);
    const typing = /^(input|textarea|select)$/i.test((document.activeElement || {}).tagName || '');
    let force = false;
    if (!small) { force = smallSince < 0; smallSince = 0; }
    else if (!smallSince) smallSince = Date.now();
    else if (smallSince > 0 && !typing && Date.now() - smallSince > 20000) { smallSince = -1; force = true; }
    if (force || JSON.stringify(pos) !== posRaw) applyFabPos(pos);
  }
  // Log for the diagnostics: where the button was drawn and how large the page area was. Only changes are recorded.
  const KEY_POSLOG = 'ttr_poslog_v1';
  let posLogLast = '';
  function logFabPos() {
    const v = window.visualViewport;
    if (dragging || document.hidden || (v && v.offsetTop < 0)) return; // < 0: page is being pulled down
    const r = fab.getBoundingClientRect(), d = document.documentElement;
    const line = 'button ' + Math.round(r.left) + ',' + Math.round(r.top) + ' size ' + Math.round(r.width) + ' | window ' + window.innerWidth + 'x' + window.innerHeight +
      ' page ' + d.clientWidth + 'x' + d.clientHeight + ' screen ' + screen.width + 'x' + screen.height +
      (v ? ' zoom ' + v.scale.toFixed(2) + ' offset ' + Math.round(v.offsetLeft) + ',' + Math.round(v.offsetTop) : '') + ' | saved ' + posRaw;
    if (line === posLogLast) return;
    posLogLast = line;
    const log = load(KEY_POSLOG, []);
    log.push(new Date().toTimeString().slice(0, 8) + ' ' + location.pathname + ' ' + line);
    save(KEY_POSLOG, log.slice(-20));
  }

  // Panel opens above (button in the lower half) or below the button, aligned left/right
  function placePanel() {
    if (!panel || panel.style.display !== 'block') return;
    const vw = window.innerWidth;
    const vh = window.innerHeight;
    const fr = fab.getBoundingClientRect();
    const fx = fr.left;
    const fy = Math.min(fr.top, vh - FAB); // the button can be behind the keyboard
    const w = panel.offsetWidth; // real width including padding and border
    const left = fx + FAB / 2 < vw / 2 ? fx : fx + FAB - w;
    panel.style.left = Math.max(8, Math.min(vw - w - 8, left)) + 'px';
    panel.style.right = 'auto';
    if (fy > vh / 2) {
      panel.style.top = 'auto';
      panel.style.bottom = (vh - fy + 6) + 'px';
      panel.style.maxHeight = Math.max(120, fy - 36) + 'px';
    } else {
      panel.style.bottom = 'auto';
      panel.style.top = (fy + FAB + 6) + 'px';
      panel.style.maxHeight = Math.max(120, vh - fy - FAB - 36) + 'px';
    }
  }

  function render() {
    if (!list) return;
    const now = Date.now();
    const ids = Object.keys(timers);
    const warnMs = cfg.warnMin * 60000;
    let alerts = 0;

    if (panel.style.display === 'block') {
      // Rebuild the version line only when its content changes (a rebuild every second would swallow clicks on the button)
      const latest = verInfo.latest, upd = !!latest && isNewer(latest, VERSION);
      const msgK = verMsg && (verMsg.k === 'verChecking' || now - verMsg.at < 30000) ? (verMsg.k === 'verUpToDate' && upd ? '' : verMsg.k) : '';
      const vkey = [VERSION, latest, upd, msgK, canManualCheck()].join('|');
      if (verEl.dataset.k !== vkey) {
        verEl.dataset.k = vkey;
        verEl.className = 'ttr-ver' + (upd ? ' new' : '');
        verEl.textContent = '';
        verEl.append(T('version') + ' ', el('span', { className: 'cur', textContent: VERSION }));
        if (canManualCheck()) {
          const btn = el('button', { type: 'button', textContent: '\u21BB ' + T('verCheck') });
          btn.addEventListener('click', () => { checkVersion(true); });
          verEl.append(btn);
        }
        if (msgK) verEl.append(el('span', { className: 'msg', textContent: T(msgK) }));
        if (msgK === 'verFailed') verEl.append(el('div', {}, [el('a', { href: RELEASES_URL, target: '_blank', rel: 'noopener', textContent: 'GitHub \u2197' })]));
        if (upd) verEl.append(el('div', {}, [el('a', { href: RELEASES_URL, target: '_blank', rel: 'noopener', textContent: T('updateAvail', latest) })]));
      }
      const np = notifPerm(), nkey = np;
      if (notifEl.dataset.k !== nkey) {
        notifEl.dataset.k = nkey;
        notifEl.textContent = '';
        const col = np === 'granted' ? '#81c784' : np === 'default' ? '#ffb74d' : '#ef9a9a';
        const sk = { granted: 'nsGranted', denied: 'nsDenied', default: 'nsDefault', none: 'nsNone' }[np];
        notifEl.append(T('notifState') + ': ', el('span', { style: 'color:' + col + ';font-weight:bold', textContent: T(sk) }));
        const mk = (txt, fn) => { const b = el('button', { type: 'button', className: 'ttr-mini', textContent: txt }); b.addEventListener('click', fn); return b; };
        if (np === 'default') notifEl.append(mk(T('nsAllow'), () => { try { Promise.resolve(Notification.requestPermission()).then(() => { notifEl.dataset.k = ''; }); } catch (e) { /* ignore */ } }));
        if (np === 'granted') notifEl.append(mk(T('nsTest'), () => { try { new Notification('Torn Trade', { body: T('nsTestBody') }); } catch (e) { /* ignore */ } }));
      }
      const am = !cfg.apiMoney || !apiKey() ? { k: 'amOff' } : !(cfg.hlMoneyIn || cfg.hlMoneyOut) ? { k: 'amHl' } : (apiTr.st || { k: 'amWait' });
      setText(apiMoneyEl, T(am.k, am.a));
      apiMoneyEl.style.color = am.k === 'amOk' ? '#81c784' : /^am(Access|Err|Net)$/.test(am.k) || (cfg.apiMoney && /^am(Off|Hl)$/.test(am.k)) ? '#ffb74d' : '';
      const bad = !apiKey() && load(KEY_BAD, null);
      if (!keyInvalid && apiKeyEl !== document.activeElement && apiKeyEl.value !== (cfg.apiKey || '')) apiKeyEl.value = cfg.apiKey || '';
      apiStatusEl.style.color = bad || keyInvalid ? '#ef9a9a' : '';
      apiStatusEl.textContent = keyInvalid ? T('keyInvalid') : bad ? T('apiKey') + ': ' + T(usePdaKey() ? 'stPdaBad' : 'stRemoved', bad.code) : T('nameLookup', apiStatus ? T(apiStatus.k, apiStatus.a) : (apiKey() ? T('stReady') : T('stNoKey')));
      renderList(ids, now, warnMs);
    }

    ids.forEach((id) => { const r = timers[id].expiresAt - now; if (r <= warnMs && r > -3600000) alerts++; });
    badge.style.display = alerts ? 'block' : 'none';
    badge.textContent = alerts;

    // Time of the next expiring trade on the hourglass button
    const next = ids.map((id) => timers[id].expiresAt - now).filter((r) => r > 0).sort((a, b) => a - b)[0];
    nextEl.style.display = next ? 'block' : 'none';
    if (next) { nextEl.textContent = fmtShort(next); nextEl.className = next <= warnMs ? 'warn' : ''; }
    // Ring of the button: time left of the trade that expires next
    const nt = next && ids.map((id) => timers[id]).find((t) => t.expiresAt - now === next);
    fab.style.setProperty('--p', nt ? Math.max(2, Math.min(100, next / (nt.total || MAX_TRADE_MS) * 100)).toFixed(1) + '%' : '0%');
    fab.classList.toggle('warn', !!next && next <= warnMs);
  }

  // The rows stay in place and only their content is updated: rebuilding them every second could swallow a tap
  const rowEls = {}; // timer id -> elements
  const setText = (e, v) => { if (e.textContent !== v) e.textContent = v; };
  function makeRow(id) {
    const r = { name: el('div', { className: 'ttr-name' }), sub: el('div', { className: 'ttr-sub' }), time: el('span', { className: 'ttr-time' }), bar: el('i') };
    const isTrade = /^\d+$/.test(id);
    const body = el(isTrade ? 'a' : 'div', { className: 'ttr-open' }, [el('div', { className: 'ttr-main' }, [r.name, r.sub]), r.time]);
    if (isTrade) { body.href = 'https://www.torn.com/trade.php#step=view&ID=' + id; body.title = T('openTrade'); }
    const del = el('button', { type: 'button', textContent: '\u2715', title: T('remove') });
    del.addEventListener('click', () => {
      timers = load(KEY_TIMERS, timers);
      if (isTrade && timers[id]) { hidden[id] = { ts: Date.now(), t: timers[id] }; save(KEY_HIDDEN, hidden); }
      delete timers[id]; saveTimers(); syncBanners(); render();
    });
    r.row = el('div', {}, [body, del, el('div', { className: 'ttr-bar' }, [r.bar])]);
    return r;
  }
  function renderList(ids, now, warnMs) {
    Object.keys(rowEls).forEach((id) => { if (!timers[id]) { rowEls[id].row.remove(); delete rowEls[id]; } });
    ids.sort((a, b) => timers[a].expiresAt - timers[b].expiresAt).forEach((id, i) => {
      const t = timers[id];
      const r = rowEls[id] || (rowEls[id] = makeRow(id));
      const rem = t.expiresAt - now;
      const cls = 'ttr-row ' + (rem <= 0 ? 'exp' : rem <= warnMs ? 'warn' : '') + ' ' + hlClass(t);
      if (r.row.className !== cls) r.row.className = cls;
      const mon = money[id] || {};
      const icons = (isGhost(t.title) ? '\uD83D\uDC7B ' : '') + (cfg.hlMoneyIn && mon.in ? '\uD83D\uDCB0 ' : '') + (cfg.hlMoneyOut && mon.out ? '\uD83D\uDCB8 ' : '');
      setText(r.name, t.label + (t.src === 'page' ? ' \u2713' : ''));
      setText(r.sub, icons + (t.title || ''));
      setText(r.time, rem <= 0 ? T('expired') : fmt(rem));
      r.bar.style.width = Math.max(0, Math.min(100, rem / (t.total || MAX_TRADE_MS) * 100)).toFixed(1) + '%';
      if (list.children[i] !== r.row) list.insertBefore(r.row, list.children[i] || null);
    });
    emptyEl.style.display = ids.length ? 'none' : 'block';
    const n = Object.keys(hidden).length;
    hiddenEl.style.display = n ? 'flex' : 'none';
    if (n) setText(hiddenEl.firstChild, T('hiddenTrades', n));
  }

  // ---------- Alert ----------
  // Browsers can block sound until the page has been tapped. The alarm is then played with the first tap, if a warning is still open.
  let beepWaiting = false;
  function beep() {
    try {
      const Ctx = window.AudioContext || window.webkitAudioContext;
      if (!Ctx) return;
      const ctx = new Ctx();
      const play = () => [0, 0.25, 0.5].forEach((d) => {
        const o = ctx.createOscillator(); const g = ctx.createGain();
        o.frequency.value = 880; g.gain.value = 0.15;
        o.connect(g); g.connect(ctx.destination);
        o.start(ctx.currentTime + d); o.stop(ctx.currentTime + d + 0.18);
      });
      if (ctx.state !== 'suspended') { play(); return; }
      Promise.resolve(ctx.resume()).catch(() => {});
      setTimeout(() => {
        if (ctx.state === 'running') { play(); return; }
        if (beepWaiting) return;
        beepWaiting = true;
        const first = () => {
          beepWaiting = false;
          ['pointerup', 'keydown'].forEach((n) => document.removeEventListener(n, first, true));
          if (!banners.children.length || !cfg.sound) return;
          Promise.resolve(ctx.resume()).then(play).catch(() => {});
        };
        ['pointerup', 'keydown'].forEach((n) => document.addEventListener(n, first, true));
      }, 300);
    } catch (e) { /* no sound available */ }
  }

  function showBanner(t) {
    if (document.getElementById('ttr-b-' + t.id)) return;
    const link = /^\d+$/.test(t.id)
      ? el('a', { href: 'https://www.torn.com/trade.php#step=view&ID=' + t.id, textContent: T('openTrade') })
      : el('span');
    const msg = el('span');
    msg.id = 'ttr-msg-' + t.id;
    const ok = el('button', { textContent: 'OK' });
    const box = el('div', { className: 'ttr-banner ' + hlClass(t), id: 'ttr-b-' + t.id }, [
      el('div', {}, [msg, document.createElement('br'), link]), ok
    ]);
    ok.addEventListener('click', () => {
      timers = load(KEY_TIMERS, timers);
      if (timers[t.id]) { timers[t.id].ack = true; saveTimers(); } // remembered, so it stays closed after a reload
      box.remove();
    });
    banners.append(box);
  }

  function fireAlert(t) {
    if (cfg.sound) beep();
    if (cfg.vibrate && navigator.vibrate) { try { navigator.vibrate([300, 150, 300]); } catch (e) { /* ignore */ } }
    if (cfg.notify && 'Notification' in window && Notification.permission === 'granted') {
      try { new Notification('Torn Trade', { body: T('notifBody', t.label) }); } catch (e) { /* ignore */ }
    }
  }

  // A banner stays (also after a page change or reload) until it is confirmed with OK or its timer is gone
  function syncBanners() {
    const open = (t) => !!t && t.warned && !t.ack;
    [...banners.children].forEach((b) => { if (!open(timers[b.id.slice('ttr-b-'.length)])) b.remove(); });
    Object.keys(timers).forEach((id) => { if (open(timers[id])) showBanner(timers[id]); });
  }

  function updateBannerText() {
    const now = Date.now();
    Object.keys(timers).forEach((id) => {
      const m = document.getElementById('ttr-msg-' + id);
      if (!m) return;
      m.closest('.ttr-banner').className = 'ttr-banner ' + hlClass(timers[id]);
      const rem = timers[id].expiresAt - now;
      const nm = timers[id].label + (timers[id].title ? ' (' + timers[id].title + ')' : '');
      m.textContent = rem > 0
        ? '\u26A0\uFE0F ' + T('bannerSoon', nm, fmt(rem))
        : '\u26D4 ' + T('bannerGone', nm);
    });
  }

  // ---------- Main loop ----------
  function tick() {
    // Pick up changes from other tabs
    timers = load(KEY_TIMERS, timers);
    money = load(KEY_MONEY, money);
    hidden = load(KEY_HIDDEN, hidden);
    cfg = Object.assign({}, cfg, load(KEY_CFG, {}));

    const id = currentTradeId();
    if (id) { syncFromPage(id); syncMoney(id); }
    else if (/trade\.php/i.test(location.pathname)) scanTradeList();
    syncMoneyApi();
    colourOverview();

    const now = Date.now();
    const warnMs = cfg.warnMin * 60000;
    let changed = false;

    Object.keys(timers).forEach((k) => {
      const t = timers[k];
      const rem = t.expiresAt - now;
      if (rem <= -3600000) { delete timers[k]; changed = true; return; } // clean up 1 h after expiry
      if (rem <= warnMs && !t.warned) { t.warned = true; t.ack = false; changed = true; fireAlert(t); }
    });

    if (changed) saveTimers();
    // Removed trades are forgotten when they would have expired
    const old = Object.keys(hidden).filter((k) => now - hidden[k].ts > MAX_TRADE_MS);
    if (old.length) { old.forEach((k) => delete hidden[k]); save(KEY_HIDDEN, hidden); }
    // Money status of trades without a timer is dropped after 12 h (trades last 6 h at most)
    const mk = Object.keys(money).filter((k) => !timers[k] && now - (money[k].ts || 0) > 12 * 3600000);
    if (mk.length) { mk.forEach((k) => delete money[k]); save(KEY_MONEY, money); }
    syncBanners();
    updateBannerText();
    render();
    syncFabPos();
    logFabPos();
  }

  function init() {
    if (!document.body) return setTimeout(init, 300);
    buildUI();
    tick();
    setInterval(tick, 1000);
    setTimeout(checkVersion, 4000);
    setInterval(checkVersion, 600000);
    window.addEventListener('hashchange', tick);
  }

  init();
})();
