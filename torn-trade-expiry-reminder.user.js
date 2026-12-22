// ==UserScript==
// @name         Torn Trade Expiry Reminder
// @namespace    https://www.torn.com/
// @author       St3elz
// @version      1.15.2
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
  const DEFAULTS = {
    durationMin: 360, // Maximum trade duration (6 h), used as a fallback if the countdown cannot be read
    warnMin: 10,     // Warn this many minutes BEFORE expiry
    sound: true,
    vibrate: true,
    notify: true,    // Browser notification (if available)
    apiKey: '',      // Torn API key (Tampermonkey only; Torn PDA supplies it automatically)
    settingsOpen: false, // "Settings" section expanded?
    manualOpen: false,   // "Manual timer" section expanded?
    panelOpen: false,    // timer list (panel) open?
    hlOpen: false,       // "Highlighting" section expanded?
    hlMoneyIn: false,    // highlight trades where money was received
    hlMoneyOut: false,   // highlight trades where money was sent
    autoFetch: true,     // read the money of listed trades in the background (same request the trade page makes)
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
      stErr: 'API error {0}', stBadKey: 'API error {0} (invalid key)', stUnreach: 'API unreachable',
      restart: 'Restart current trade', noTradeOpen: 'No trade open', diag: 'Copy diagnostics',
      addTimer: 'Add timer', name: 'Name', minutes: 'Minutes', defaultName: 'Trade',
      bannerSoon: '{0} expires in {1}!', bannerGone: '{0} has expired!', openTrade: 'Open trade',
      notifBody: '{0} is about to expire!', notifState: 'Notifications', nsGranted: 'allowed', nsDenied: 'blocked – allow them in the browser site settings or system settings', nsDefault: 'not allowed yet', nsNone: 'not available in this browser / in Torn PDA (banner, sound and vibration still work)', nsAllow: 'Allow', nsTest: 'Send test', nsTestBody: 'Test notification – it works!', playerFallback: 'Player [{0}]', tradeFallback: 'Trade #{0}',
      version: 'Version', verCheck: 'Check for updates', verChecking: 'Checking ...', verUpToDate: 'Up to date', verFailed: 'Check failed', updateAvail: 'New version available: {0}', autoFetch: 'Read money automatically', highlight: 'Highlighting', moneyIn: 'Money received', moneyOut: 'Money sent', colGhost: 'Ghost Trade (GT)',
      colWarn: 'Warning', colExp: 'Expired', colBanner: 'Banner', resetColors: 'Reset colours',
      info: 'Info', author: 'Author', license: 'License', changelog: 'Changelog', fullChangelog: 'Full changelog'
    }
  };
  const T = (k, ...args) => {
    let s = I18N.en[k] !== undefined ? I18N.en[k] : k;
    args.forEach((v, i) => { s = s.replace('{' + i + '}', v); });
    return s;
  };

  // ---------- Helpers ----------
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
    const m = location.hash.match(/ID=(\d+)/i);
    return m ? m[1] : null;
  }

  // Reads the countdown after "Exp:" on the trade page.
  // Supports "Exp: 2 hrs 6 mins", "Exp: 05:59:12", "Exp: 59:12" and "Exp: 5h 59m 12s" (as well as "expires in ...").
  const MAX_TRADE_MS = 6 * 3600000;
  const parseExpiryFromPage = () => parseExpiry((document.body && document.body.innerText) || '');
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
  const VERSION = '1.15.2';         // keep identical to @version in the header
  const VERSION_URL = 'https://raw.githubusercontent.com/st3elz/torn-trade-expiry-reminder/main/torn-trade-expiry-reminder.user.js';
  const RELEASES_URL = 'https://github.com/st3elz/torn-trade-expiry-reminder/releases/latest';
  const REPO_URL = 'https://github.com/st3elz/torn-trade-expiry-reminder';
  // Shown in the "Info" section (opened with the info symbol; latest versions only, the full list is in CHANGELOG.md)
  const CHANGES = [
    ['1.15.2', ['The info is now opened with the \u24D8 symbol at the top of the panel.']],
    ['1.15.1', ['The warning banner stays after a page change until you press OK or the timer is gone.', 'The hourglass button no longer jumps when pages change.', 'New Info section with author, license and changelog.']],
    ['1.14.0', ['English only, language selector removed.']]
  ];
  const KEY_VER = 'ttr_ver_v1';     // { at, latest }: result of the last version check
  const KEY_NAMES = 'ttr_names_v1'; // Cache: Torn ID -> name
  const KEY_OWN = 'ttr_own_v1';     // Cache: own Torn ID (to exclude it)
  const PDA_KEY = '###PDA-APIKEY###'; // Torn PDA replaces this placeholder with your API key automatically
  const validKey = (k) => /^[a-zA-Z0-9]{16}$/.test(k || '');
  const apiKey = () => (validKey(PDA_KEY) ? PDA_KEY : (validKey(cfg.apiKey) ? cfg.apiKey : ''));

  let apiStatus = null; // { k: translation key, a: argument }
  let apiBackoffUntil = 0;

  // Single request
  async function apiGet(path) {
    const key = apiKey();
    if (!key) { apiStatus = { k: 'stNoKey' }; throw new Error('nokey'); }
    const r = await fetch('https://api.torn.com/' + path + (path.includes('?') ? '&' : '?') + 'key=' + key);
    const j = await r.json();
    if (j && j.error) { const e = new Error('api' + j.error.code); e.code = j.error.code; throw e; }
    return j;
  }

  // Tries several paths in turn (API v1, then v2) and pauses for 60 s after a failure
  async function apiTry(paths) {
    if (Date.now() < apiBackoffUntil) throw new Error('backoff');
    let last = null;
    for (const p of paths) {
      try { const j = await apiGet(p); apiStatus = { k: 'stOk' }; return j; }
      catch (e) { last = e; if (e.message === 'nokey' || e.code === 2) break; }
    }
    if (last && last.message !== 'nokey') {
      apiBackoffUntil = Date.now() + 60000;
      apiStatus = last.code ? { k: last.code === 2 ? 'stBadKey' : 'stErr', a: last.code } : { k: 'stUnreach' };
    }
    throw last || new Error('api');
  }

  async function nameForId(xid) {
    const names = load(KEY_NAMES, {});
    if (names[xid]) return names[xid];
    const j = await apiTry(['user/' + xid + '?selections=basic', 'v2/user/' + xid + '/basic']);
    const name = j && (j.name || (j.profile && j.profile.name));
    if (name) { names[xid] = name; save(KEY_NAMES, names); return name; }
    return null;
  }

  async function ownId() {
    const key = apiKey();
    const c = load(KEY_OWN, null);
    if (c && c.k === key && c.id) return c.id;
    const j = await apiTry(['user/?selections=basic', 'v2/user/basic']);
    const id = j && (j.player_id || (j.profile && j.profile.id));
    if (id) { save(KEY_OWN, { k: key, id: String(id) }); return String(id); }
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

  // Single trade view: the partner is the name after "For" in the trade area (your own side comes first).
  function partnerFromTradePage() {
    const box = document.querySelector('#trade-container');
    if (!box) return null;
    const lines = (box.innerText || '').split('\n').map((x) => x.trim()).filter(Boolean);
    const fi = lines.findIndex((l) => /^for$/i.test(l));
    const name = fi >= 0 ? lines[fi + 1] : '';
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
      const dup = Object.keys(timers).find((k) => k !== tradeId && timers[k].fromList &&
        ((xid && timers[k].partnerId === xid) || (!xid && String(timers[k].label).toLowerCase() === label.toLowerCase())));
      if (dup && !t.fromList) { delete timers[tradeId]; viewSkip.add(tradeId); saveTimers(); return; }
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

  // Colours (configurable in the settings)
  const hexOk = (v) => /^#[0-9a-f]{6}$/i.test(v || '');
  const colOf = (k) => (hexOk(cfg[k]) ? cfg[k] : DEFAULTS[k]);
  const rgbOf = (h) => { const n = parseInt(h.slice(1), 16); return [(n >> 16) & 255, (n >> 8) & 255, n & 255]; };
  const rgba = (h, a) => 'rgba(' + rgbOf(h).join(',') + ',' + a + ')';
  const lighten = (h, k) => 'rgb(' + rgbOf(h).map((v) => Math.round(v + (255 - v) * k)).join(',') + ')';
  function applyColors() {
    let st = document.getElementById('ttr-colors');
    if (!st) { st = el('style', { id: 'ttr-colors' }); document.head.append(st); }
    const hl = (cls, c) =>
      '.ttr-row.' + cls + '{background:' + rgba(c, 0.22) + ';border-left:3px solid ' + c + ';padding-left:5px}' +
      '.ttr-row.' + cls + ' .ttr-sub{color:' + lighten(c, 0.6) + ';font-weight:bold}' +
      '.ttr-banner.' + cls + '{background:' + c + '}.ttr-banner.' + cls + ' button{color:' + c + '}';
    st.textContent =
      '.ttr-row.warn{color:' + colOf('colWarn') + '}.ttr-row.exp{color:' + colOf('colExp') + '}' +
      '.ttr-banner{background:' + colOf('colBanner') + '}.ttr-banner button{color:' + colOf('colBanner') + '}' +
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
    out.push('--- Trade requests made by the page (open a trade first) ---');
    netLog.forEach((l) => out.push(l));
    out.push('--- Read money automatically: ' + (cfg.autoFetch ? 'on' : 'off') + ' ---');
    Object.keys(fetchState).forEach((k) => { const i = fetchState[k]; out.push('#' + k + ': status=' + i.status + ' raw=' + i.raw + ' lines=' + i.lines + ' inTrade=' + i.hasInTrade + ' added=' + i.hasAdded + ' -> ' + i.result); });
    const smp = Object.keys(fetchState).map((k) => fetchState[k]).filter((i) => i.sample).sort((a, b) => a.lines - b.lines)[0];
    if (smp) { out.push('--- Sample of one response (first lines) ---'); out.push(smp.sample); }
    out.push('--- Text of the trade area ---');
    out.push(((document.querySelector('#trade-container') || {}).innerText || '').split('\n').map((x) => x.trim()).filter(Boolean).slice(0, 40).join('\n'));
    out.push('--- Text (start) ---');
    out.push((main.innerText || '').split('\n').map((x) => x.trim()).filter(Boolean).slice(0, 40).join('\n'));
    return out.join('\n');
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

  function scanTradeList() {
    const now = Date.now();
    if (now - lastList < 4000) return;
    lastList = now;
    const rows = tradeRows();
    if (!rows) return;
    // List not rendered yet (e.g. right after F5): do not treat timers as missing
    if (!rows.length && !document.querySelector('#trade-container ul.trades-cont > li')) return;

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
      if (tid && !timers[tid] && timers[pkey] && timers[pkey].fromList) {
        timers[tid] = timers[pkey]; timers[tid].id = tid; delete timers[pkey]; changed = true;
      }
      seen.add(key);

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

      // The page shows the remaining time only to the minute and statically: recalculate only when the value changes
      const remaining = rowRemaining(row);
      if (remaining != null && (t.src !== 'page' || t.lastRem !== remaining)) {
        const newExp = now + remaining;
        t.expiresAt = newExp; t.src = 'page'; t.lastRem = remaining;
        t.warned = newExp - now <= (cfg.warnMin + 1) * 60000 ? t.warned : false; // +1 min: the page only shows full minutes
        changed = true;
      }
    });

    // The overview is authoritative: trades that were missing from the list on two consecutive scans
    // (completed/cancelled/old single-view timers) are removed. Manual timers stay.
    Object.keys(timers).forEach((k) => {
      const t = timers[k];
      if (t.src === 'manual' || seen.has(k)) return;
      t.miss = (t.miss || 0) + 1; changed = true;
      if (t.miss >= 2) delete timers[k];
    });
    if (changed) saveTimers();
    autoFetchMoney(rows.map(rowTradeId).filter(Boolean));
  }

  // Money flags from the open trade; stored on the timer of this trade (kept when you return to the overview)
  let lastMoney = 0;
  function syncMoney(id) {
    const now = Date.now();
    if (now - lastMoney < 3000) return;
    lastMoney = now;
    const t = timers[id];
    let mon = null;
    try { mon = parseTradeMoney(t && t.label); } catch (e) { /* ignore */ }
    if (!mon) return; // money lines not loaded (yet): keep the old status
    setMoney(id, mon);
  }

  function setMoney(id, mon) {
    money = load(KEY_MONEY, money);
    const old = money[id] || {};
    if (!!old.in !== mon.in || !!old.out !== mon.out) {
      money[id] = { in: mon.in, out: mon.out, ts: Date.now() };
      save(KEY_MONEY, money);
    }
  }

  // Reads the money of a listed trade in the background with the same request the trade page makes itself
  // (POST trade.php?rfcv=...  body: step=view&ID=<id>&ajax). Needs Torn's request token; without it nothing is sent.
  const fetchState = {}; // tradeId -> { at, status, lines, result }
  let fetching = false;
  const rfcToken = () => {
    try { if (typeof window.getRFC === 'function') { const v = window.getRFC(); if (v) return v; } } catch (e) { /* ignore */ }
    const m = (document.cookie || '').match(/(?:^|;\s*)rfc_v=([^;]+)/);
    return m ? decodeURIComponent(m[1]) : '';
  };
  const textLines = (raw) => {
    let html = String(raw);
    try { // the answer may be JSON with HTML inside
      const j = JSON.parse(html);
      const parts = [];
      const walk = (v) => { if (typeof v === 'string') parts.push(v); else if (v && typeof v === 'object') Object.keys(v).forEach((k) => walk(v[k])); };
      walk(j); html = parts.join('\n');
    } catch (e) { /* plain HTML */ }
    const tx = document.createElement('textarea');
    return html.replace(/<(script|style)[\s\S]*?<\/\1>/gi, ' ').replace(/<[^>]+>/g, '\n')
      .split('\n').map((x) => { tx.innerHTML = x; return tx.value.replace(/\s+/g, ' ').trim(); }).filter(Boolean);
  };
  async function autoFetchMoney(ids) {
    if (!cfg.autoFetch || fetching || !/trade\.php/i.test(location.pathname)) return;
    const now = Date.now();
    const id = ids.find((i) => !fetchState[i] || now - fetchState[i].at > 120000);
    if (!id) return;
    const doFetch = rawFetch || (typeof window.fetch === 'function' ? window.fetch.bind(window) : null);
    const rfc = rfcToken();
    const info = fetchState[id] = { at: now };
    if (!doFetch || !rfc) { info.result = 'no request token / fetch available'; return; }
    fetching = true;
    const ctl = typeof AbortController !== 'undefined' ? new AbortController() : null;
    const to = setTimeout(() => { if (ctl) ctl.abort(); }, 10000);
    try {
      const r = await doFetch('/trade.php?rfcv=' + encodeURIComponent(rfc), {
        method: 'POST', credentials: 'same-origin', signal: ctl ? ctl.signal : undefined,
        headers: { 'Content-Type': 'application/x-www-form-urlencoded; charset=UTF-8', 'X-Requested-With': 'XMLHttpRequest' },
        body: 'step=view&ID=' + encodeURIComponent(id) + '&ajax'
      });
      info.status = r.status;
      const raw = await r.text();
      info.raw = raw.length; info.hasInTrade = /in trade/i.test(raw); info.hasAdded = /added\s*\$/i.test(raw);
      const lines = textLines(raw);
      info.lines = lines.length;
      info.sample = lines.slice(0, 45).map((x) => x.slice(0, 70)).join(' | ');
      const t = timers[id];
      const mon = parseTradeMoney(t && t.label, lines);
      info.result = mon ? 'received=' + mon.inAmt + ' sent=' + mon.outAmt : 'no money lines in response';
      if (mon) setMoney(id, mon);
    } catch (e) {
      info.result = 'error: ' + (e && e.name ? e.name : e);
    } finally { clearTimeout(to); fetching = false; }
  }

  // Network log (for diagnostics): trade-related requests the Torn page itself makes (URL, method, parameter names and
  // the structure of the response, no tokens and no personal data). Helps to find where the money data comes from.
  const netLog = [];
  let rawFetch = null; // unwrapped fetch (own requests are not logged)
  const NET_KEEP = /^(step|id|tradeid|action|sid)$/i;
  function netSummary(text) {
    try {
      const j = JSON.parse(text);
      if (j && typeof j === 'object') {
        const k = (o) => Object.keys(o).slice(0, 14).join(',');
        return 'JSON keys: ' + k(j) + (j.data && typeof j.data === 'object' ? ' | data keys: ' + k(j.data) : '');
      }
    } catch (e) { /* not JSON */ }
    return 'text, ' + String(text).length + ' chars';
  }
  function logNet(method, url, body, text) {
    const u = String(url).replace(/([?&](?:rfcv|token|key|api[_-]?key)=)[^&#]*/gi, '$1...');
    const b = String(body || '').split('&').filter(Boolean).slice(0, 12)
      .map((p) => { const [n, v] = p.split('='); return NET_KEEP.test(n) ? n + '=' + v : n; }).join('&');
    netLog.push(method + ' ' + u.slice(0, 120) + (b ? ' body: ' + b.slice(0, 120) : '') + ' -> ' + netSummary(text));
    if (netLog.length > 12) netLog.shift();
  }
  try {
    const origFetch = window.fetch;
    if (origFetch) {
      rawFetch = origFetch.bind(window);
      window.fetch = function (input, init) {
        const p = origFetch.apply(this, arguments);
        try {
          const url = typeof input === 'string' ? input : ((input && input.url) || '');
          const body = init && typeof init.body === 'string' ? init.body : '';
          if (/trade/i.test(url) || /trade/i.test(body)) {
            const method = (init && init.method) || (input && input.method) || 'GET';
            p.then((r) => r.clone().text().then((tx) => logNet(method, url, body, tx)).catch(() => {})).catch(() => {});
          }
        } catch (e) { /* never break the page */ }
        return p;
      };
    }
    const XO = window.XMLHttpRequest && window.XMLHttpRequest.prototype;
    if (XO) {
      const open = XO.open, send = XO.send;
      XO.open = function (m, u) { this.__ttr = { m, u }; return open.apply(this, arguments); };
      XO.send = function (body) {
        try {
          const meta = this.__ttr;
          const b = typeof body === 'string' ? body : '';
          if (meta && (/trade/i.test(meta.u) || /trade/i.test(b))) {
            this.addEventListener('load', () => { try { logNet(meta.m, meta.u, b, this.responseText || ''); } catch (e) { /* ignore */ } });
          }
        } catch (e) { /* never break the page */ }
        return send.apply(this, arguments);
      };
    }
  } catch (e) { /* ignore */ }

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
        const f = rawFetch || (typeof window.fetch === 'function' ? window.fetch.bind(window) : null);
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
  const viewSkip = new Set(); // single views already covered by a list timer
  function syncFromPage(id) {
    if (viewSkip.has(id)) return;
    const now = Date.now();
    if (now - lastParse < 5000) return;
    lastParse = now;

    const remaining = parseExpiryFromPage();
    let t = timers[id];
    if (remaining == null) {
      // No countdown = completed/cancelled trade (or page not loaded yet)
      if (t && !t.fromList) {
        t.noCd = (t.noCd || 0) + 1;
        if (t.noCd >= 3 || t.src !== 'page') delete timers[id];
        saveTimers();
      }
      return;
    }
    if (!t) { registerTrade(id); t = timers[id]; }
    t.noCd = 0;

    // Determine the partner name until it is confirmed via the API
    if (!t.nameFinal) resolvePartner(id);

    // Take over the trade title
    let title = null;
    try { title = findTradeTitle(); } catch (e) { /* ignore invalid selectors in old WebViews */ }
    if (title && title !== t.title) { t.title = title; saveTimers(); }

    // Take over the remaining time from "Exp:"
    const newExp = now + remaining;
    if (t.src !== 'page' || t.lastRem !== remaining) {
      t.expiresAt = newExp;
      t.src = 'page';
      t.lastRem = remaining;
      t.warned = newExp - now <= (cfg.warnMin + 1) * 60000 ? t.warned : false; // +1 min: the page only shows full minutes
    }
    saveTimers();
  }

  // ---------- UI ----------
  const css = `
    #ttr-root{font:13px/1.35 Arial,sans-serif;color:#eee}
    #ttr-fab{width:40px;height:40px;border-radius:50%;border:1px solid #555;background:#2b2b2b;color:#fff;font-size:20px;cursor:pointer;position:fixed;z-index:2147483646;touch-action:none;user-select:none;-webkit-user-select:none;opacity:.9}
    #ttr-badge{position:absolute;top:-4px;right:-4px;background:#d33;color:#fff;border-radius:9px;font-size:11px;padding:0 5px;display:none}
    #ttr-panel{display:none;position:fixed;z-index:2147483646;width:270px;max-width:90vw;max-height:75vh;overflow-y:auto;overflow-anchor:none;background:#2b2b2b;border:1px solid #555;border-radius:8px;padding:10px}
    .ttr-list{max-height:220px;overflow-y:auto;padding-right:4px}
    #ttr-panel h4{margin:0 0 6px;font-size:13px;color:#fff}
    #ttr-panel label{display:flex;justify-content:space-between;align-items:center;margin:4px 0}
    #ttr-panel input[type=number],#ttr-panel input[type=text],#ttr-panel input[type=password]{width:80px;background:#1b1b1b;color:#eee;border:1px solid #555;border-radius:4px;padding:2px 4px}
    #ttr-panel button{background:#444;color:#fff;border:1px solid #666;border-radius:4px;padding:3px 8px;cursor:pointer;margin-top:4px}
    .ttr-row{display:flex;justify-content:space-between;align-items:center;margin:3px 0;padding:3px 0;border-bottom:1px solid #3a3a3a}
    .ttr-main{flex:1;min-width:0;margin-right:6px}
    .ttr-time{margin:0 14px 0 10px;white-space:nowrap}
    #ttr-panel .ttr-row button{margin:0 0 0 4px;padding:3px 9px;flex:none}
    #ttr-panel select{background:#1b1b1b;color:#eee;border:1px solid #555;border-radius:4px;padding:2px 4px;max-width:130px}
    .ttr-sub{font-size:10px;color:#aaa;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
    #ttr-panel input[type=color]{width:38px;height:24px;padding:0;border:1px solid #555;border-radius:4px;background:#1b1b1b;cursor:pointer}
    #ttr-panel input.ttr-secret{-webkit-text-security:disc;text-security:disc}
    .ttr-ver{font-size:11px;color:#aaa;margin:8px 0 2px}
    .ttr-ver .cur{padding:1px 6px;border-radius:8px}
    .ttr-ver.new .cur{background:#ff9800;color:#000;font-weight:bold}
    .ttr-ver a,#ttr-info a{color:#ffb74d}
    .ttr-head{display:flex;justify-content:space-between;align-items:center;margin-bottom:6px}
    #ttr-panel .ttr-head h4{margin:0}
    #ttr-panel #ttr-info-btn{width:26px;height:26px;margin:0;padding:0;border-radius:50%;font:italic bold 15px/1 Georgia,serif;flex:none}
    #ttr-panel #ttr-info-btn[aria-expanded=true]{background:#ffb74d;color:#000}
    #ttr-info{border:1px solid #555;border-radius:6px;padding:4px 8px;margin-bottom:8px;background:#232323}
    #ttr-info[hidden]{display:none}
    .ttr-log{margin:6px 0;font-size:12px}
    .ttr-log ul{margin:2px 0 6px;padding-left:16px;list-style:disc}
    .ttr-ver button{margin-left:8px;font-size:11px;padding:1px 6px}
    .ttr-ver .msg{margin-left:6px}
    .ttr-pair{display:flex;align-items:center;gap:8px}
    #ttr-diag{width:100%;box-sizing:border-box;height:90px;margin-top:4px;background:#1b1b1b;color:#eee;border:1px solid #555;font-size:10px}
    .ttr-hr{border:0;border-top:1px solid #444;margin:8px 0}
    #ttr-panel summary{cursor:pointer;font-weight:bold;color:#fff;margin:8px 0 4px;padding:6px 0;border-top:1px solid #444;font-size:13px}
    #ttr-banners{position:fixed;left:8px;right:8px;top:8px;z-index:2147483647;display:flex;flex-direction:column;gap:6px;pointer-events:none}
    .ttr-banner{pointer-events:auto;color:#fff;border-radius:8px;padding:10px 12px;font:14px/1.35 Arial,sans-serif;box-shadow:0 2px 10px rgba(0,0,0,.5);display:flex;justify-content:space-between;align-items:center;gap:10px}
    .ttr-banner button{background:#fff;border:0;border-radius:4px;padding:4px 10px;font-weight:bold;cursor:pointer}
    .ttr-banner a{color:#fff;text-decoration:underline}
  `;

  let root, fab, badge, panel, list, banners, apiStatusEl, verEl, notifEl;
  const notifPerm = () => ('Notification' in window ? Notification.permission : 'none'); // granted | denied | default | none
  let resizeBound = false;

  function buildUI() {
    if (!document.getElementById('ttr-style')) document.head.append(el('style', { id: 'ttr-style', textContent: css }));
    applyColors();

    banners = banners || el('div', { id: 'ttr-banners' });
    badge = el('span', { id: 'ttr-badge' });
    fab = el('button', { id: 'ttr-fab', title: T('fabTitle'), textContent: '\u23F3' }, [badge]);
    list = el('div', { className: 'ttr-list' });

    const numInput = (key, min, max) => {
      const i = el('input', { type: 'number', min, max, value: cfg[key] });
      i.addEventListener('change', () => {
        const v = Math.max(min, Math.min(max, parseInt(i.value, 10) || DEFAULTS[key]));
        cfg[key] = v; i.value = v; saveCfg();
      });
      return i;
    };
    const chk = (key) => {
      const i = el('input', { type: 'checkbox', checked: !!cfg[key] });
      i.addEventListener('change', () => {
        cfg[key] = i.checked; saveCfg();
        if (key === 'notify' && i.checked && 'Notification' in window && Notification.permission === 'default') {
          try { Notification.requestPermission(); } catch (e) { /* ignore */ }
        }
      });
      return i;
    };

    // Text field that is masked with CSS (not type="password"), so password managers do not offer to save the key
    const keyInput = el('input', {
      type: 'text',
      className: 'ttr-secret',
      name: 'ttr-api-key-field',
      autocomplete: 'off',
      spellcheck: false,
      autocapitalize: 'off',
      placeholder: validKey(PDA_KEY) ? T('apiKeyPhPda') : T('apiKeyPh'),
      value: cfg.apiKey || '',
      disabled: validKey(PDA_KEY)
    });
    keyInput.addEventListener('change', () => {
      cfg.apiKey = keyInput.value.trim(); saveCfg();
      apiBackoffUntil = 0;
      lastParse = 0; // determine the partner name again immediately
    });
    ['data-lpignore', 'data-1p-ignore', 'data-bwignore', 'data-form-type'].forEach((a) => keyInput.setAttribute(a, a === 'data-form-type' ? 'other' : 'true'));
    verEl = el('div', { className: 'ttr-ver' });
    notifEl = el('div', { style: 'font-size:11px;color:#aaa;margin:2px 0 4px' });
    apiStatusEl = el('div', { style: 'font-size:11px;color:#aaa;margin:2px 0 4px' });

    const addLabel = el('input', { type: 'text', placeholder: T('name'), value: T('defaultName') });
    const addMin = el('input', { type: 'number', min: 1, max: 10080, value: cfg.durationMin });
    const addBtn = el('button', { textContent: T('addTimer') });
    addBtn.addEventListener('click', () => {
      const id = 'm' + Date.now();
      const mins = Math.max(1, parseInt(addMin.value, 10) || cfg.durationMin);
      timers[id] = { id, label: addLabel.value || 'Trade', expiresAt: Date.now() + mins * 60000, src: 'manual', warned: false };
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
      delete timers[id]; registerTrade(id); render();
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
      list,
      section(T('settings'), 'settingsOpen', [
        el('label', {}, [T('duration'), numInput('durationMin', 1, 10080)]),
        el('label', {}, [T('warn'), numInput('warnMin', 1, 1440)]),
        el('label', {}, [T('sound'), chk('sound')]),
        el('label', {}, [T('vibrate'), chk('vibrate')]),
        el('label', {}, [T('notify'), chk('notify')]),
        notifEl,
        el('label', {}, [T('apiKey'), keyInput]),
        apiStatusEl,
        resetBtn,
        diagBtn,
        diagBox
      ]),
      section(T('highlight'), 'hlOpen', [
        el('label', {}, [T('colGhost'), colInput('colGhost')]),
        el('label', {}, [T('moneyIn'), el('span', { className: 'ttr-pair' }, [chk('hlMoneyIn'), colInput('colIn')])]),
        el('label', {}, [T('moneyOut'), el('span', { className: 'ttr-pair' }, [chk('hlMoneyOut'), colInput('colOut')])]),
        el('label', {}, [T('autoFetch'), chk('autoFetch')]),
        el('label', {}, [T('colWarn'), colInput('colWarn')]),
        el('label', {}, [T('colExp'), colInput('colExp')]),
        el('label', {}, [T('colBanner'), colInput('colBanner')]),
        colReset
      ]),
      section(T('manual'), 'manualOpen', [
        el('label', {}, [T('name'), addLabel]),
        el('label', {}, [T('minutes'), addMin]),
        addBtn
      ]),
      verEl
    ]);

    // Button can be dragged with finger/mouse (position is saved); a short tap opens the panel
    let drag = null;
    let moved = false;
    fab.addEventListener('pointerdown', (e) => {
      const r = fab.getBoundingClientRect();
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
      if (drag && drag.pos) save(KEY_POS, drag.pos);
      drag = null;
    });
    // Interrupted by the system (page change, gesture): back to the saved position
    fab.addEventListener('pointercancel', () => { drag = null; moved = false; applyFabPos(load(KEY_POS, null)); });
    fab.addEventListener('click', (e) => {
      if (moved) { moved = false; e.preventDefault(); return; } // it was a drag, not a tap
      panel.style.display = panel.style.display === 'block' ? 'none' : 'block';
      cfg.panelOpen = panel.style.display === 'block';
      saveCfg();
      placePanel();
      render();
    });

    root = el('div', { id: 'ttr-root' }, [panel, fab]);
    document.body.append(banners, root);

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
  const FAB = 40;

  const clampPos = (x, y) => ({
    x: Math.max(0, Math.min(window.innerWidth - FAB, x)),
    y: Math.max(0, Math.min(window.innerHeight - FAB, y))
  });
  // The browser itself keeps the button on screen (CSS min). The saved position is only changed by dragging,
  // so a window that is briefly smaller while a page loads can no longer move the button.
  function applyFabPos(pos) {
    const ok = pos && isFinite(pos.x) && isFinite(pos.y);
    fab.style.left = ok ? 'min(' + pos.x + 'px, calc(100% - ' + FAB + 'px))' : 'auto';
    fab.style.top = ok ? 'min(' + pos.y + 'px, calc(100% - ' + FAB + 'px))' : 'auto';
    fab.style.right = ok ? 'auto' : '8px';
    fab.style.bottom = ok ? 'auto' : '70px';
    placePanel();
  }

  // Panel opens above (button in the lower half) or below the button, aligned left/right
  function placePanel() {
    if (!panel || panel.style.display !== 'block') return;
    const vw = window.innerWidth;
    const vh = window.innerHeight;
    const fr = fab.getBoundingClientRect();
    const fx = fr.left;
    const fy = fr.top;
    const w = Math.min(270, vw * 0.9);
    const left = fx + FAB / 2 < vw / 2 ? fx : fx + FAB - w;
    panel.style.left = Math.max(8, Math.min(vw - w - 8, left)) + 'px';
    panel.style.right = 'auto';
    if (fy > vh / 2) {
      panel.style.top = 'auto';
      panel.style.bottom = (vh - fy + 6) + 'px';
      panel.style.maxHeight = Math.max(120, fy - 14) + 'px';
    } else {
      panel.style.bottom = 'auto';
      panel.style.top = (fy + FAB + 6) + 'px';
      panel.style.maxHeight = Math.max(120, vh - fy - FAB - 14) + 'px';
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
        const mk = (txt, fn) => { const b = el('button', { type: 'button', textContent: txt, style: 'margin-left:8px;font-size:11px;padding:1px 6px' }); b.addEventListener('click', fn); return b; };
        if (np === 'default') notifEl.append(mk(T('nsAllow'), () => { try { Promise.resolve(Notification.requestPermission()).then(() => { notifEl.dataset.k = ''; }); } catch (e) { /* ignore */ } }));
        if (np === 'granted') notifEl.append(mk(T('nsTest'), () => { try { new Notification('Torn Trade', { body: T('nsTestBody') }); } catch (e) { /* ignore */ } }));
      }
      apiStatusEl.textContent = T('nameLookup', apiStatus ? T(apiStatus.k, apiStatus.a) : (apiKey() ? T('stReady') : T('stNoKey')));
      list.textContent = '';
      if (!ids.length) list.append(el('div', { textContent: T('noTimers') }));
      ids.sort((a, b) => timers[a].expiresAt - timers[b].expiresAt).forEach((id) => {
        const t = timers[id];
        const rem = t.expiresAt - now;
        const cls = (rem <= 0 ? 'exp' : rem <= warnMs ? 'warn' : '') + ' ' + hlClass(t);
        const del = el('button', { textContent: '\u2715', title: T('remove') });
        del.addEventListener('click', () => { delete timers[id]; saveTimers(); render(); });
        const name = t.label + (t.src === 'page' ? ' \u2713' : '');
        const mainCol = el('div', { className: 'ttr-main' }, [el('div', { textContent: name })]);
        const icons = (isGhost(t.title) ? '\uD83D\uDC7B ' : '') + (cfg.hlMoneyIn && (money[t.id] || {}).in ? '\uD83D\uDCB0 ' : '') + (cfg.hlMoneyOut && (money[t.id] || {}).out ? '\uD83D\uDCB8 ' : '');
        if (t.title || icons) mainCol.append(el('div', { className: 'ttr-sub', textContent: icons + (t.title || '') }));
        list.append(el('div', { className: 'ttr-row ' + cls }, [
          mainCol,
          el('span', { className: 'ttr-time', textContent: rem <= 0 ? T('expired') : fmt(rem) }),
          del
        ]));
      });
    }

    ids.forEach((id) => { const r = timers[id].expiresAt - now; if (r <= warnMs && r > -3600000) alerts++; });
    badge.style.display = alerts ? 'block' : 'none';
    badge.textContent = alerts;
  }

  // ---------- Alert ----------
  function beep() {
    try {
      const Ctx = window.AudioContext || window.webkitAudioContext;
      if (!Ctx) return;
      const ctx = new Ctx();
      [0, 0.25, 0.5].forEach((d) => {
        const o = ctx.createOscillator(); const g = ctx.createGain();
        o.frequency.value = 880; g.gain.value = 0.15;
        o.connect(g); g.connect(ctx.destination);
        o.start(ctx.currentTime + d); o.stop(ctx.currentTime + d + 0.18);
      });
    } catch (e) { /* autoplay may be blocked */ }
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
    cfg = Object.assign({}, cfg, load(KEY_CFG, {}));

    const id = currentTradeId();
    if (id) { syncFromPage(id); syncMoney(id); }
    else if (/trade\.php/i.test(location.pathname)) scanTradeList();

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
    // Money status of trades without a timer is dropped after 12 h (trades last 6 h at most)
    const mk = Object.keys(money).filter((k) => !timers[k] && now - (money[k].ts || 0) > 12 * 3600000);
    if (mk.length) { mk.forEach((k) => delete money[k]); save(KEY_MONEY, money); }
    syncBanners();
    updateBannerText();
    render();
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
