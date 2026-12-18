// ==UserScript==
// @name         AniMal Tracker
// @namespace    https://github.com/YoruCAnime/mal
// @version      2.2.2
// @description  Keeps MyAnimeList and AniList up to date from atsu.moe, comix.to, hiperdex.com and mangadex.org (manga, at 85% of a chapter) and anikototv and reanime (anime, at 80% of an episode). AniList is the main list, MyAnimeList follows (a switch turns that round). Asks before a series starts, has a small panel for status, progress, score, match fixing and undo, and runs alongside MAL-Sync.
// @author       YoruC
// @homepageURL  https://github.com/YoruCAnime/mal
// @updateURL    https://raw.githubusercontent.com/YoruCAnime/mal/main/animal-tracker/animal-tracker.user.js
// @downloadURL  https://raw.githubusercontent.com/YoruCAnime/mal/main/animal-tracker/animal-tracker.user.js
// @match        https://atsu.moe/*
// @match        https://hiperdex.com/*
// @match        https://comix.to/*
// @match        https://comix.li/*
// @include      /^https?:\/\/([a-z0-9-]+\.)*comix\.[a-z]{2,6}\//
// @match        https://mangadex.org/*
// @match        *://reanime.cz/*
// @match        *://*.reanime.cz/*
// @match        *://reanime.to/*
// @match        *://*.reanime.to/*
// @match        *://anikototv.to/*
// @match        *://*.anikototv.to/*
// @match        *://anikototv.bz/*
// @match        *://*.anikototv.bz/*
// @include      /^https?:\/\/([a-z0-9-]+\.)*anikoto(tv)?\.[a-z]{2,6}\//
// @match        *://megaplay.buzz/*
// @match        *://*.megaplay.buzz/*
// @match        *://flixcloud.cc/*
// @match        *://*.flixcloud.cc/*
// @run-at       document-idle
// @grant        GM_xmlhttpRequest
// @grant        GM_getValue
// @grant        GM_setValue
// @grant        GM_registerMenuCommand
// @connect      anilist.co
// @connect      myanimelist.net
// @connect      api.mangadex.org
// @connect      graphql.anilist.co
// ==/UserScript==

(function () {
  'use strict';

  /* ==================================================================== *
   *  How the two sites are read (checked 2026-11-12)
   *
   *  atsu.moe (manga)
   *  - Reader /read/<mangaId>/<chapterId>, a React app (no page loads).
   *    The address carries the spot: #rs=f:0.45 (long strip, 0 top .. 1 end),
   *    #rs=p:12 (page mode, 0-based), c:1 once the comments show.
   *  - /api/read/chapter -> readChapter {number, pages[]},
   *    /api/manga/page -> mangaPage {title, anilistId, malId, ...},
   *    /api/user/bookmarkIds -> your atsu list (Reading, PlanToRead, ...).
   *
   *  anikototv.to (anime)
   *  - Watch page #watch-main[data-id]; the episode list is loaded after the
   *    page: #w-episodes a.active carries data-num (episode) and data-mal
   *    (the MyAnimeList id of THAT episode's season).
   *  - The player sits in another site's frame and reports its time to the
   *    page with window messages ({channel:"megacloud", event:"time", time,
   *    duration} or {event:"PLAY_TIMING", data:{position, duration}}). The
   *    same messages are read here; inside megaplay.buzz frames this script
   *    also reports the <video> itself, in case a server sends none.
   *  - Watch-together room /watch2gether/<room> (checked 2026-12-17): no #watch-main. .w2g-room-shell[data-anime-id]
   *    is the same anime id, #w2g-meta-ep the playing episode (it changes without a page load), and
   *    /ajax/episode/list/<anime id> gives the episodes with their data-mal. Same player frame.
   *
   *  hiperdex.com (manga, added 2026-11-15)
   *  - A React app. Series /manga/<slug>, chapter /manga/<slug>/<number>.
   *    /api/trpc/series.bySlug?input={"json":{"slug":...}} -> title,
   *    alternativeTitles (a JSON list as text), type. No AniList id, so the
   *    series is found by its titles. The window scrolls; the pages are
   *    img[alt="Page N"], all in the page from the start.
   *  - Series pages get the pill as an "Add to AniList" button.
   *
   *  comix.to (manga, added 2026-11-15)
   *  - Series /title/<hid>-<slug>, chapter /title/<hid>-<slug>/<id>-chapter-<n>
   *    ("-chapter-20-5" = 20.5). The page carries <script id="syncData"> JSON
   *    (page, number, name, manga_id, anilist_id, mal_id; MAL-Sync reads the
   *    same block). The reader scrolls inside main.rpage-main: long strip =
   *    .rpage--long-strip with .rpage-page pages, page mode = the active
   *    .rpage-progress__seg.
   *
   *  MyAnimeList (the main list since 2.0.0)
   *  - Changed through myanimelist.net's own edit form with the browser's sign-in (see malLoad / malSave).
   *
   *  AniList
   *  - Uses the anilist.co sign-in of this browser (the site's own /graphql),
   *    or an API token pasted into the panel. Every save first reads your
   *    entry, so a chapter / episode another tool already saved is skipped.
   * ==================================================================== */

  const VERSION = '2.2.2';
  const TAG = 'albs1';

  /* ------------------------------------------------------------------ */
  /*  Inside a player frame: report the video's time to the page          */
  /* ------------------------------------------------------------------ */

  if (window.top !== window.self) {
    if (!/(^|\.)(megaplay\.buzz|flixcloud\.cc)$/.test(location.hostname)) return;
    setInterval(() => {
      const v = document.querySelector('video');
      if (!v || !(v.duration > 0) || v.paused) return;
      try { window.top.postMessage(JSON.stringify({ [TAG]: 1, time: v.currentTime, duration: v.duration }), '*'); } catch (e) { /* gone */ }
    }, 2000);
    return;
  }
  if (/(megaplay\.buzz|flixcloud\.cc)$/.test(location.hostname)) return;

  const ATSU = location.hostname === 'atsu.moe';
  const HIPER = /(^|\.)hiperdex\.com$/.test(location.hostname);
  const COMIX = /(^|\.)comix\.[a-z]{2,6}$/.test(location.hostname);      // comix.to moved to comix.li (2026-12)
  const MDX = location.hostname === 'mangadex.org';
  const REANIME = /(^|\.)reanime\.(cz|to)$/.test(location.hostname);
  const API = 'https://graphql.anilist.co';
  const SITE = 'https://anilist.co';

  const DEFAULTS = {
    manga: 85,       // % of a chapter read before AniList is updated
    anime: 80,       // % of an episode watched before AniList is updated
    auto: true,      // update by itself at that point
    al: true,        // AniList is updated, and is the MAIN list (pill, question, panel go by it)
    mal: true,       // MyAnimeList is updated too: it follows after every save on the main list
    malfirst: false, // MyAnimeList as the main list instead, AniList following
    putback: true,   // an update made before that point (by MAL-Sync or anything else) is put back. Only the
                     // number / status is changed back; activity posts are never deleted
    standby: false,  // old way: show nothing while MAL-Sync's own tracking bar is on the page
    verify: true,    // ... and (with standby) check afterwards that MAL-Sync's save reached AniList
    ask: true,       // ask before a series moves to Reading / Watching
    plan: true,      // Plan to Read on atsu -> Planning on AniList
    finish: true     // last chapter / episode of a finished series -> Completed
  };

  const xhr = typeof GM_xmlhttpRequest === 'function' ? GM_xmlhttpRequest
    : (typeof GM === 'object' && GM && GM.xmlHttpRequest) ? GM.xmlHttpRequest : null;

  function gv(k, d) {
    try { const v = GM_getValue(k); return v === undefined || v === null ? d : v; } catch (e) { return d; }
  }
  function sv(k, v) { try { GM_setValue(k, v); } catch (e) { /* storage blocked */ } }

  function loadCfg() {
    const o = gv('cfg', {}) || {};
    const s = {};
    Object.keys(DEFAULTS).forEach(k => { s[k] = typeof o[k] === typeof DEFAULTS[k] ? o[k] : DEFAULTS[k]; });
    ['manga', 'anime'].forEach(k => { s[k] = Math.min(100, Math.max(50, Math.round(s[k]))); });
    return s;
  }
  let cfg = loadCfg();
  const saveCfg = () => sv('cfg', cfg);

  const sleep = ms => new Promise(r => setTimeout(r, ms));
  const esc = s => String(s == null ? '' : s).replace(/[&<>"']/g, c =>
    ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const fmtNum = n => (n == null || !isFinite(n)) ? '?' : String(Math.round(n * 100) / 100);
  const numOf = c => Math.floor((c.number || 0) + 1e-6);
  const clamp = v => Math.min(1, Math.max(0, v || 0));
  const hasDate = d => !!(d && d.year);
  function today() { const d = new Date(); return { year: d.getFullYear(), month: d.getMonth() + 1, day: d.getDate() }; }
  function err(code, msg, wait) { const e = new Error(msg); e.code = code; if (wait) e.wait = wait; return e; }

  // the words for manga and for anime
  const WORDS = {
    manga: { u: 'ch', unit: 'chapter', type: 'MANGA', doing: 'Reading', start: 'Start reading', again: 'Start re-reading', re: 'Re-reading', plan: 'Plan to read', pct: 'read' },
    anime: { u: 'ep', unit: 'episode', type: 'ANIME', doing: 'Watching', start: 'Start watching', again: 'Start re-watching', re: 'Re-watching', plan: 'Plan to watch', pct: 'watched' }
  };
  const W = c => WORDS[c.kind] || WORDS.manga;
  const statusName = (kind, st) => {
    const w = WORDS[kind] || WORDS.manga;
    return { CURRENT: w.doing, PLANNING: 'Planning', COMPLETED: 'Completed', DROPPED: 'Dropped', PAUSED: 'Paused', REPEATING: w.re }[st] || st;
  };

  /* ------------------------------------------------------------------ */
  /*  AniList                                                            */
  /* ------------------------------------------------------------------ */

  const MEDIA_FIELDS = 'id idMal type siteUrl format status chapters episodes countryOfOrigin ' +
    'title { userPreferred romaji english native } coverImage { medium }';
  const ENTRY_FIELDS = 'id status progress repeat updatedAt score(format: POINT_100) startedAt { year month day } completedAt { year month day }';
  const Q_MEDIA = `query ($id: Int, $type: MediaType) { Media(id: $id, type: $type) { ${MEDIA_FIELDS} mediaListEntry { ${ENTRY_FIELDS} } } }`;
  const Q_MEDIA_PUBLIC = `query ($id: Int, $type: MediaType) { Media(id: $id, type: $type) { ${MEDIA_FIELDS} } }`;
  const Q_MAL = 'query ($mal: Int, $type: MediaType) { Media(idMal: $mal, type: $type) { id } }';
  const Q_SEARCH = `query ($s: String, $type: MediaType) { Page(perPage: 12) { media(search: $s, type: $type, sort: SEARCH_MATCH) { ${MEDIA_FIELDS} synonyms startDate { year } } } }`;
  // the same with your list entry, so a series already on your list wins over others of the same name
  const Q_SEARCH_ME = `query ($s: String, $type: MediaType) { Page(perPage: 12) { media(search: $s, type: $type, sort: SEARCH_MATCH) { ${MEDIA_FIELDS} synonyms startDate { year } mediaListEntry { status } } } }`;
  const Q_VIEWER = 'query { Viewer { id name } }';
  const M_SAVE = 'mutation ($mediaId: Int, $status: MediaListStatus, $progress: Int, $repeat: Int, $scoreRaw: Int, ' +
    '$startedAt: FuzzyDateInput, $completedAt: FuzzyDateInput) { SaveMediaListEntry(mediaId: $mediaId, ' +
    'status: $status, progress: $progress, repeat: $repeat, scoreRaw: $scoreRaw, startedAt: $startedAt, completedAt: $completedAt) ' +
    `{ ${ENTRY_FIELDS} } }`;
  const M_DEL = 'mutation ($id: Int) { DeleteMediaListEntry(id: $id) { deleted } }';

  const SIGNIN = 'Sign in on anilist.co in this browser';

  function getToken() {
    const t = gv('token', '');
    if (!t) return '';
    try {
      const p = JSON.parse(atob(t.split('.')[1].replace(/-/g, '+').replace(/_/g, '/')));
      if (p.exp && p.exp * 1000 < Date.now()) return '';
    } catch (e) { /* not a JWT we can read: let AniList decide */ }
    return t;
  }
  function saveToken(t) {
    t = String(t || '').replace(/^Bearer\s+/i, '').trim();
    if (t.length < 30) return false;
    sv('token', t); sv('viewer', null); signed = null;
    return true;
  }

  function bodyText(r) {
    try { if (typeof r.responseText === 'string' && r.responseText) return r.responseText; } catch (e) { /* responseType set */ }
    try {
      if (typeof r.response === 'string') return r.response;
      if (r.response && typeof r.response === 'object') return JSON.stringify(r.response);
    } catch (e) { /* nothing readable */ }
    return '';
  }
  function errMsg(j) {
    if (!j) return '';
    if (j.errors && j.errors[0] && j.errors[0].message) return j.errors[0].message;
    if (j.error && j.error.messages && j.error.messages[0]) return String(j.error.messages[0]);
    return j.message || '';
  }

  function request(o) {
    return new Promise((resolve, reject) => {
      if (!xhr) return reject(err('api', 'Tampermonkey did not give this script GM_xmlhttpRequest'));
      xhr(Object.assign({ timeout: 20000 }, o, {
        onload: resolve,
        onerror: () => reject(err('net', 'No connection to Ani\u2060List')),
        ontimeout: () => reject(err('net', 'Ani\u2060List did not answer'))
      }));
    });
  }

  // how = 'public' | 'token' | 'site'
  function readAnswer(r, how) {
    const text = bodyText(r);
    let j = null;
    try { j = JSON.parse(text); } catch (e) { /* not JSON */ }
    const msg = errMsg(j);
    const st = r.status;
    if (st === 200 && j && j.data && !j.errors) return j.data;
    const inner = j && j.errors && j.errors[0] && j.errors[0].status;
    if (st === 404 || inner === 404) throw err('notfound', msg || 'Not found on Ani\u2060List');
    if (st === 429) {
      const m = /retry-after:\s*(\d+)/i.exec(r.responseHeaders || '');
      throw err('rate', 'Ani\u2060List asked to slow down', m ? +m[1] : 60);
    }
    if (how !== 'public' && (st === 401 || st === 419 || inner === 401 || /invalid token|unauthori[sz]ed/i.test(msg) || (how === 'site' && st === 400))) {
      throw err('token', how === 'token' ? 'Ani\u2060List refused the saved token' : SIGNIN);
    }
    if (st === 0 || st === 403 || st >= 500) throw err('down', msg ? 'Ani\u2060List: ' + msg : 'Ani\u2060List is not answering (' + st + ')');
    throw err('api', 'Ani\u2060List error ' + st + ': ' + (msg || (text ? text.replace(/\s+/g, ' ').slice(0, 140) : 'no reason given')));
  }

  const JSON_HEAD = { 'Content-Type': 'application/json', Accept: 'application/json' };

  async function callPublic(query, variables) {
    const r = await request({ method: 'POST', url: API, headers: JSON_HEAD, anonymous: true, data: JSON.stringify({ query, variables: variables || {} }) });
    return readAnswer(r, 'public');
  }
  async function callToken(query, variables, token) {
    const r = await request({
      method: 'POST', url: API, anonymous: true, headers: Object.assign({ Authorization: 'Bearer ' + token }, JSON_HEAD),
      data: JSON.stringify({ query, variables: variables || {} })
    });
    return readAnswer(r, 'token');
  }

  // anilist.co's own session: the page carries a token its /graphql wants back
  const REMEMBER = 6 * 3600 * 1000;
  let csrf = '';
  async function siteCsrf(fresh) {
    if (csrf && !fresh) return csrf;
    const saved = fresh ? null : gv('session', null);
    if (saved && saved.token && Date.now() - saved.at < REMEMBER) return (csrf = saved.token);
    const r = await request({ method: 'GET', url: SITE + '/settings/lists', anonymous: false });
    const m = /al_token\s*=\s*["']([^"']+)["']/.exec(bodyText(r));
    csrf = m ? m[1] : '';
    sv('session', csrf ? { token: csrf, at: Date.now() } : null);
    return csrf;
  }
  async function callSite(query, variables) {
    for (let attempt = 0; ; attempt++) {
      const t = await siteCsrf(attempt > 0);
      if (!t) throw err('token', SIGNIN);
      const r = await request({
        method: 'POST', url: SITE + '/graphql', anonymous: false, headers: Object.assign({ 'X-CSRF-TOKEN': t }, JSON_HEAD),
        data: JSON.stringify({ query, variables: variables || {} })
      });
      try { return readAnswer(r, 'site'); } catch (e) {
        if (e.code === 'token' && attempt === 0) continue;      // an old session token: fetch a new one
        if (e.code === 'token') sv('session', null);
        throw e;
      }
    }
  }

  let signed = null;      // null: not known yet; true / false after a call with the login
  async function retrying(fn) {
    for (let i = 0; ; i++) {
      try { return await fn(); } catch (e) {
        if (e.code === 'rate' && i === 0 && e.wait <= 65) { await sleep(e.wait * 1000 + 500); continue; }
        throw e;
      }
    }
  }
  const pub = (q, v) => retrying(() => callPublic(q, v));
  async function authed(q, v) {
    try {
      const tok = getToken();
      const d = await retrying(() => tok ? callToken(q, v, tok) : callSite(q, v));
      signed = true;
      return d;
    } catch (e) {
      if (e.code === 'token') { signed = false; if (getToken()) sv('tokenBad', true); }
      throw e;
    }
  }
  /* ------------------------------------------------------------------ */
  /*  MyAnimeList                                                        */
  /* ------------------------------------------------------------------ */
  // No API key: the list is changed the way myanimelist.net's own "Edit" window does it, with the MyAnimeList
  // sign-in of this browser. GET /ownlist/<anime|manga>/<id>/edit?hideLayout gives the form (a series that is not on
  // the list is sent on to .../add?selected_..._id=<id>); every field of that form is sent back with the few that
  // change, plus the page's csrf_token, to .../edit or .../add. "Successfully" in the answer = saved.
  const MAL = 'https://myanimelist.net';
  const MAL_SIGNIN = 'Sign in on myanimelist.net in this browser';
  const MAL_ST = { 1: 'CURRENT', 2: 'COMPLETED', 3: 'PAUSED', 4: 'DROPPED', 6: 'PLANNING' };
  const MAL_NUM = { CURRENT: 1, COMPLETED: 2, PAUSED: 3, DROPPED: 4, PLANNING: 6, REPEATING: 2 };
  let malSigned = null;   // null: not known yet

  function malReq(o) {
    return new Promise((resolve, reject) => {
      if (!xhr) return reject(err('api', 'Tampermonkey did not give this script GM_xmlhttpRequest'));
      xhr(Object.assign({ timeout: 25000, anonymous: false }, o, {
        onload: resolve,
        onerror: () => reject(err('net', 'No connection to MyAnimeList')),
        ontimeout: () => reject(err('net', 'MyAnimeList did not answer'))
      }));
    });
  }
  const malOut = r => /login\.php/.test(String(r.finalUrl || '')) || /id="loginUserName"|name="user_name"/.test(bodyText(r)) || r.status === 401 || r.status === 403;

  // the entry as this script thinks of entries (AniList's words), from the form's fields
  function malEntry(f) {
    if (!f.onList) return null;
    const get = n => { const x = f.fields.find(y => y[0] === n); return x ? x[1] : ''; };
    const date = k => { const y = +get(f.p + '[' + k + '][year]') || null; return { year: y, month: y ? +get(f.p + '[' + k + '][month]') || null : null, day: y ? +get(f.p + '[' + k + '][day]') || null : null }; };
    return {
      id: +f.id, list: 'mal', status: get(f.p + '[' + f.re + ']') ? 'REPEATING' : (MAL_ST[+get(f.p + '[status]')] || 'CURRENT'),
      progress: +get(f.p + '[' + f.prog + ']') || 0, repeat: +get(f.p + '[' + f.times + ']') || 0, score: (+get(f.p + '[score]') || 0) * 10,
      updatedAt: 0, startedAt: date('start_date'), completedAt: date('finish_date')
    };
  }

  async function malLoad(kind, id) {
    const type = kind === 'anime' ? 'anime' : 'manga';
    const r = await malReq({ method: 'GET', url: MAL + '/ownlist/' + type + '/' + id + '/edit?hideLayout' });
    const html = bodyText(r), fin = String(r.finalUrl || '');
    if (r.status === 0 || r.status >= 500) throw err('down', 'MyAnimeList is not answering (' + r.status + ')');
    if (html.indexOf('add_' + type + '[status]') < 0) {
      if (malOut(r)) { malSigned = false; throw err('token', MAL_SIGNIN); }
      if (r.status === 404) throw err('notfound', 'Not on MyAnimeList');
      throw err('api', 'MyAnimeList gave a page this script does not know (' + r.status + ')');
    }
    malSigned = true;
    if (/pending approval/i.test(html)) throw err('api', 'This entry is waiting for approval on MyAnimeList');
    const doc = new DOMParser().parseFromString(html, 'text/html');
    const form = doc.querySelector('form[name="add_' + type + '"]') || doc.querySelector('#main-form');
    if (!form) throw err('api', 'MyAnimeList\'s edit form was not found');
    const meta = doc.querySelector('meta[name="csrf_token"]');
    const token = (meta && meta.getAttribute('content')) || (/'csrf_token'[^']*'([^']+)'/.exec(html) || [])[1] || '';
    if (!token) throw err('api', 'MyAnimeList gave no form token');
    const fields = [];                                         // what the form's own Submit would send, in order
    for (const e of form.elements) {
      if (!e.name || e.name === 'submitIt' || e.disabled) continue;
      if (/^(submit|button|image|file|reset)$/.test(e.type)) continue;
      if ((e.type === 'checkbox' || e.type === 'radio') && !e.checked) continue;
      fields.push([e.name, e.value]);
    }
    const f = {
      type, id, p: 'add_' + type, fields, token,
      re: type === 'anime' ? 'is_rewatching' : 'is_rereading', prog: type === 'anime' ? 'num_watched_episodes' : 'num_read_chapters',
      times: type === 'anime' ? 'num_watched_times' : 'num_read_times'
    };
    // On the list or not: a series that is not on it is sent on to .../add. (The form's entry_id is 0 either way.)
    // Without a final address, the Delete button tells: only an entry that exists has one.
    f.onList = fin ? !/\/ownlist\/\w+\/add/.test(fin) : /delete_submit/.test(html);
    f.entry = malEntry(f);
    return f;
  }

  // vars are in AniList's words ({status, progress, repeat, scoreRaw, startedAt, completedAt}); only those change
  async function malSave(kind, id, vars) {
    const f = await malLoad(kind, id);
    const set = (n, v) => { const x = f.fields.find(y => y[0] === n); if (x) x[1] = String(v); else f.fields.push([n, String(v)]); };
    const drop = n => { const k = f.fields.findIndex(y => y[0] === n); if (k >= 0) f.fields.splice(k, 1); };
    const p = f.p;
    if (vars.status) {
      set(p + '[status]', MAL_NUM[vars.status] || 1);
      if (vars.status === 'REPEATING') set(p + '[' + f.re + ']', 1); else drop(p + '[' + f.re + ']');
    } else if (!f.onList) set(p + '[status]', 1);
    if (vars.progress != null) set(p + '[' + f.prog + ']', Math.max(0, Math.floor(vars.progress)));
    if (vars.repeat != null) set(p + '[' + f.times + ']', Math.max(0, Math.floor(vars.repeat)));
    if (vars.scoreRaw != null) set(p + '[score]', vars.scoreRaw > 0 ? Math.min(10, Math.max(1, Math.round(vars.scoreRaw / 10))) : '');
    const putDate = (k, d) => ['year', 'month', 'day'].forEach(q => set(p + '[' + k + '][' + q + ']', d && d[q] ? d[q] : ''));
    if (vars.startedAt) putDate('start_date', vars.startedAt);
    if (vars.completedAt) putDate('finish_date', vars.completedAt);
    const url = f.onList ? MAL + '/ownlist/' + f.type + '/' + id + '/edit'
      : MAL + '/ownlist/' + f.type + '/add?' + (f.type === 'anime' ? 'selected_series_id=' : 'selected_manga_id=') + id;
    const data = f.fields.concat([['csrf_token', f.token]]).map(x => encodeURIComponent(x[0]) + '=' + encodeURIComponent(x[1])).join('&');
    const r = await malReq({ method: 'POST', url, data, headers: { 'Content-Type': 'application/x-www-form-urlencoded' } });
    if (r.status === 0 || r.status >= 500) throw err('down', 'MyAnimeList is not answering (' + r.status + ')');
    if (bodyText(r).indexOf('Successfully') < 0) {
      if (malOut(r)) { malSigned = false; throw err('token', MAL_SIGNIN); }
      // no "Successfully" in the answer: look at the entry itself before calling it a failure
      const now = (await malLoad(kind, id)).entry;
      const okP = vars.progress == null || (now && now.progress === Math.max(0, Math.floor(vars.progress)));
      const okS = !vars.status || (now && (now.status === vars.status || (vars.status === 'REPEATING' && now.status === 'COMPLETED')));
      if (now && okP && okS) return now;
      throw err('api', 'MyAnimeList did not accept the update');
    }
    f.onList = true;
    return malEntry(f);
  }

  async function malRemove(kind, id) {
    const f = await malLoad(kind, id);
    if (!f.onList) return;
    const r = await malReq({ method: 'POST', url: MAL + '/ownlist/' + f.type + '/' + id + '/delete', data: 'csrf_token=' + encodeURIComponent(f.token), headers: { 'Content-Type': 'application/x-www-form-urlencoded' } });
    if (r.status === 0 || r.status >= 400) throw err('api', 'MyAnimeList did not remove the entry (' + r.status + ')');
  }

  /* ------------------------------------------------------------------ */
  /*  The two lists                                                      */
  /* ------------------------------------------------------------------ */
  // A series is always found through AniList (its public data gives title, cover, totals and the MyAnimeList id).
  // The MAIN list decides everything on screen: AniList, unless "MyAnimeList is the main list" is on (or AniList is
  // off) and the series has a MyAnimeList id. The other one, when switched on, follows after every save (never lowered).
  const malIdOf = c => +(c.malId || (c.series && c.series.mal) || (c.media && c.media.idMal) || 0);
  async function mediaOf(c) {
    if (!c.media) c.media = (await pub(Q_MEDIA_PUBLIC, { id: c.alId, type: W(c).type })).Media;
    return c.media;
  }
  const AL = {
    key: 'al', name: 'Ani\u2060List', short: 'AniList', host: 'anilist.co', signed: () => signed, msg: () => loginMsg(),
    async read(c) { const d = await authed(Q_MEDIA, { id: c.alId, type: W(c).type }); return { media: d.Media, entry: d.Media.mediaListEntry || null }; },
    async save(c, vars) { return (await authed(M_SAVE, Object.assign({}, vars, { mediaId: c.alId }))).SaveMediaListEntry; },
    async remove(c, id) { await authed(M_DEL, { id }); }
  };
  const ML = {
    key: 'mal', name: 'MyAnimeList', short: 'MAL', host: 'myanimelist.net', signed: () => malSigned, msg: () => MAL_SIGNIN,
    async read(c) { const m = await mediaOf(c); return { media: m, entry: (await malLoad(c.kind, malIdOf(c))).entry }; },
    async save(c, vars) { return malSave(c.kind, malIdOf(c), vars); },
    async remove(c) { await malRemove(c.kind, malIdOf(c)); }
  };
  const byKey = k => (k === 'mal' ? ML : AL);
  const malOk = c => !!(cfg.mal && c && malIdOf(c));
  const malMain = () => !!(cfg.mal && (cfg.malfirst || !cfg.al));    // MyAnimeList leads when asked to, or when it is the only list
  const mainList = c => (malMain() && malOk(c) ? ML : AL);
  const secondList = c => (mainList(c) === ML ? (cfg.al ? AL : null) : (malOk(c) ? ML : null));
  const alUsed = () => cfg.al || !cfg.mal;
  // every "AniList" on screen reads "MAL" while MyAnimeList is the main list for that series
  const nm = (t, c) => (mainList(c || cur) === ML ? String(t).replace(/AniList/g, 'MAL') : t);

  // the second list follows a save on the main one: at least this chapter / episode, never lower
  let mirrorTold = false;
  async function mirror(c, want) {
    const L2 = secondList(c);
    if (!L2) return '';
    try {
      const e = (await L2.read(c)).entry;
      let v = null;
      if (want.planning) { if (!e) v = { status: 'PLANNING' }; }
      else if (!e) {
        v = { status: want.completed ? 'COMPLETED' : 'CURRENT', progress: want.n, startedAt: today() };
        if (want.completed) v.completedAt = today();
      } else if (want.n > (e.progress || 0)) {
        v = { progress: want.n };
        if (want.completed) { v.status = 'COMPLETED'; if (!hasDate(e.completedAt)) v.completedAt = today(); }
        else if (e.status !== 'CURRENT' && e.status !== 'REPEATING') { v.status = 'CURRENT'; if (!hasDate(e.startedAt)) v.startedAt = today(); }
      }
      if (!v) return '';
      await L2.save(c, v);
      return L2.name + ' too';
    } catch (e) {
      if (e.code === 'token') { if (mirrorTold) return ''; mirrorTold = true; return L2.name + ' not updated: ' + L2.msg().replace(/^Sign in/, 'sign in'); }
      return L2.name + ' not updated (' + e.message + ')';
    }
  }

  const loginMsg = () => getToken() || gv('tokenBad', false) ? 'Ani\u2060List refused the saved token - paste a new one or remove it' : SIGNIN;

  /* ------------------------------------------------------------------ */
  /*  atsu.moe                                                           */
  /* ------------------------------------------------------------------ */

  async function atsu(path) {
    const r = await fetch(location.origin + path, { credentials: 'include', headers: { Accept: 'application/json' } });
    if (!r.ok) throw err('atsu', 'atsu.moe answered ' + r.status);
    return r.json();
  }

  function prune(obj, keep) {
    const keys = Object.keys(obj);
    if (keys.length <= keep) return obj;
    keys.sort((a, b) => (obj[b].at || 0) - (obj[a].at || 0)).slice(keep).forEach(k => delete obj[k]);
    return obj;
  }

  async function atsuSeries(id) {
    const cache = gv('series', {}) || {};
    const c = cache[id];
    if (c && Date.now() - c.at < 3 * 86400000) return c;
    const j = await atsu('/api/manga/page?id=' + encodeURIComponent(id));
    const p = j.mangaPage || j;
    const s = {
      id, key: 'atsu:' + id, title: p.title || '', en: p.englishTitle || '', other: (p.otherNames || []).slice(0, 12),
      al: +p.anilistId || 0, mal: +p.malId || 0, medium: p.medium || '', at: Date.now()
    };
    cache[id] = s;
    sv('series', prune(cache, 150));
    return s;
  }

  function pagePath(s) {
    const k = s.indexOf('/static/pages/');
    return (k >= 0 ? s.slice(k) : s).split(/[?#]/)[0];
  }

  async function atsuChapter(mangaId, chapterId) {
    let c = null;
    try {
      const j = await atsu('/api/read/chapter?mangaId=' + encodeURIComponent(mangaId) + '&chapterId=' + encodeURIComponent(chapterId));
      c = j.readChapter || j;
    } catch (e) { /* novels may use another endpoint: the title still has the number */ }
    let num = c && c.number != null ? +c.number : NaN;
    const title = (c && c.title) || '';
    if (!isFinite(num)) {
      const m = /chapter\s+([\d.]+)/i.exec(title) || /chapter\s+([\d.]+)/i.exec(document.title);
      if (m) num = +m[1];
    }
    if (!isFinite(num)) throw err('atsu', 'Could not read the chapter number');
    const imgs = c && c.pages ? c.pages.map(p => String(p.image || '')).filter(s => s.indexOf('/static/pages/') >= 0) : [];
    return {
      number: num, label: title || 'Chapter ' + fmtNum(num), pages: c && c.pages ? c.pages.length : 0,
      pageSet: imgs.length ? new Set(imgs.map(pagePath)) : null
    };
  }

  function hashRs() {
    const o = {};
    const m = /rs=([^&]*)/.exec(location.hash || '');
    if (m) m[1].split(';').forEach(kv => { const i = kv.indexOf(':'); if (i > 0) o[kv.slice(0, i)] = kv.slice(i + 1); });
    return o;
  }
  function pageImgs(c) {
    const now = Date.now();
    if (c.imgs && c.imgs.length && now - c.imgsAt < 1000 && c.imgs[0].isConnected && c.imgs[c.imgs.length - 1].isConnected) return c.imgs;
    const out = [];
    for (const i of document.querySelectorAll('img[src*="/static/pages/"]')) {
      const s = i.getAttribute('src') || '';
      if (c.pageSet ? c.pageSet.has(pagePath(s)) : s.indexOf('/' + c.chapterId + '/') >= 0) out.push(i);
    }
    c.imgs = out; c.imgsAt = now;
    return out;
  }
  function stripFrac(imgs) {
    if (!imgs.length) return null;
    const a = imgs[0].getBoundingClientRect(), b = imgs[imgs.length - 1].getBoundingClientRect();
    const h = b.bottom - a.top, vh = window.innerHeight;
    if (h <= vh * 1.3) return null;   // page mode or a tiny chapter
    return -a.top / (h - vh);
  }
  function scrollFrac() {
    const se = document.scrollingElement || document.documentElement;
    const max = se.scrollHeight - window.innerHeight;
    return max > 0 ? se.scrollTop / max : 0;
  }
  function atsuMeasure(c) {
    if (Date.now() - c.openedAt < 1200 || c.number == null) return 0;
    if (c.novel) return clamp(scrollFrac());
    const rs = location.hash === c.staleHash ? {} : hashRs();   // a hash left over from the chapter before means nothing
    let v = 0, paged = false;
    if (rs.f != null && isFinite(+rs.f)) v = +rs.f;
    if (rs.p != null && isFinite(+rs.p) && c.pages > 0) { v = Math.max(v, (+rs.p + 1) / c.pages); paged = true; }
    if (rs.c === '1') v = 1;
    if (!paged) { const d = stripFrac(pageImgs(c)); if (d != null) v = Math.max(v, d); }
    return clamp(v);
  }

  const atsuSite = {
    here() {
      const m = /^\/(read|novel)\/([^/]+)\/([^/?#]+)/.exec(location.pathname);
      return m ? { kind: 'manga', novel: m[1] === 'novel', mangaId: decodeURIComponent(m[2]), chapterId: decodeURIComponent(m[3]), key: m[2] + '/' + m[3] } : null;
    },
    async load(p) {
      const [ch, s] = await Promise.all([atsuChapter(p.mangaId, p.chapterId), atsuSeries(p.mangaId)]);
      return Object.assign(ch, { series: s });
    },
    measure: atsuMeasure
  };

  /* ------------------------------------------------------------------ */
  /*  anikototv.to                                                       */
  /* ------------------------------------------------------------------ */

  let video = null;        // {t, d, at}: the player's last report

  // Watch-together rooms: opening or reloading a room can drop the player near the end of the episode, so there the
  // position alone does not count. The seconds really played are added up (kept over a reload of the tab) and at least
  // ROOM_PLAYED of the episode is needed.
  const ROOM_PLAYED = 0.5;
  let played = null;       // {key, s, saved}
  function playedOf(key) {
    if (!played || played.key !== key) {
      let s = 0;
      try { const o = JSON.parse(sessionStorage.getItem(TAG + '-played') || '{}'); if (o.key === key) s = +o.s || 0; } catch (x) { /* start at 0 */ }
      played = { key, s, saved: s };
    }
    return played;
  }
  function countPlayed(was) {
    if (!cur || !cur.room || !was || was.at < cur.openedAt + 2500 || was.d !== video.d) return;
    const dt = video.t - was.t;
    if (!(dt > 0) || dt > 30 || dt > (video.at - was.at) / 1000 * 2.1 + 1.5) return;       // a jump, not playing
    const p = playedOf(cur.key);
    p.s += dt;
    if (p.s - p.saved >= 5) { p.saved = p.s; try { sessionStorage.setItem(TAG + '-played', JSON.stringify({ key: p.key, s: p.s })); } catch (x) { /* only for a reload */ } }
  }

  function onPlayerMessage(e) {
    let o = e.data;
    if (typeof o === 'string') {
      if (o.length > 600 || o.charAt(0) !== '{') return;
      try { o = JSON.parse(o); } catch (x) { return; }
    }
    if (!o || typeof o !== 'object') return;
    for (const x of [o, o.data]) {
      if (!x || typeof x !== 'object') continue;
      const d = +x.duration;
      const t = x.time != null ? +x.time : x.position != null ? +x.position : x.currentTime != null ? +x.currentTime : NaN;
      if (d >= 30 && t >= 0 && t <= d + 5) { const was = video; video = { t, d, at: Date.now() }; countPlayed(was); return; }
    }
  }

  // the MyAnimeList id of an episode, from the site's own episode list (a room page does not carry it)
  const kotoLists = {};
  async function kotoMal(animeId, num) {
    let eps = kotoLists[animeId];
    if (!eps) {
      const r = await fetch('/ajax/episode/list/' + encodeURIComponent(animeId), { credentials: 'same-origin', headers: { 'X-Requested-With': 'XMLHttpRequest' } });
      if (!r.ok) throw err('site', 'anikoto answered ' + r.status);
      const doc = new DOMParser().parseFromString(String((await r.json()).result || ''), 'text/html');
      eps = {};
      for (const a of doc.querySelectorAll('a[data-num]')) eps[parseFloat(a.getAttribute('data-num'))] = +a.getAttribute('data-mal') || 0;
      if (!Object.keys(eps).length) throw err('site', 'anikoto gave no episode list');
      kotoLists[animeId] = eps;
    }
    return eps[num] || 0;
  }

  const kotoSite = {
    room() {
      const sh = document.querySelector('.w2g-room-shell[data-anime-id]');
      if (!sh) return null;
      const id = sh.getAttribute('data-anime-id') || '';
      const m = document.getElementById('w2g-meta-ep');
      const num = ((m && m.textContent) || '').trim() || (sh.getAttribute('data-ep-num') || '').trim();
      return id && num ? { kind: 'anime', room: true, animeId: id, mal: 0, numRaw: num, key: 'room/' + id + '/' + num } : null;
    },
    here() {
      const main = document.getElementById('watch-main');
      if (!main) return /^\/watch2gether\//.test(location.pathname) ? this.room() : null;
      const a = document.querySelector('#w-episodes a.active');
      if (!a) return null;
      const id = main.getAttribute('data-id') || location.pathname.split('/')[2] || '';
      const num = (a.getAttribute('data-num') || '').trim();
      const mal = +a.getAttribute('data-mal') || 0;
      return { kind: 'anime', animeId: id, mal, numRaw: num, key: id + '/' + mal + '/' + num };
    },
    async load(p) {
      const num = parseFloat(p.numRaw);
      if (!isFinite(num)) throw err('site', 'This episode has no number (' + (p.numRaw || '?') + ')');
      if (p.room) {
        let mal = 0;
        try { mal = await kotoMal(p.animeId, num); } catch (e) { if ((p.tries || 0) < 2) throw e.code ? e : err('site', 'anikoto did not answer'); }
        const name = ((document.querySelector('.room-info .room .name') || {}).textContent || '').trim();
        if (!mal && !name) throw err('site', 'This room does not say what it plays');
        // the same key as on the normal episode page, so a match or an answer given there counts here too
        return {
          number: num, label: 'Episode ' + fmtNum(num), pages: 0,
          series: { id: p.animeId + ':' + mal, key: 'koto:' + p.animeId + ':' + mal, title: name, en: name, other: [], al: 0, mal, medium: 'Anime' }
        };
      }
      const h = document.querySelector('#w-info h1.title') || document.querySelector('h1.title');
      const en = h ? h.textContent.trim() : document.title.replace(/^Watch\s+/i, '').replace(/\s+Anime Online.*$/i, '');
      const jp = (h && h.getAttribute('data-jp')) || '';
      const names = ((document.querySelector('#w-info .names') || {}).textContent || '').split(/[;,]/).map(s => s.trim()).filter(Boolean);
      return {
        number: num, label: 'Episode ' + fmtNum(num), pages: 0,
        series: { id: p.animeId + ':' + p.mal, key: 'koto:' + p.animeId + ':' + p.mal, title: jp || en, en, other: names.slice(0, 12), al: 0, mal: p.mal, medium: 'Anime' }
      };
    },
    measure(c) {
      if (!video || video.at < c.openedAt + 2500) return 0;     // a report from the episode before
      const at = clamp(video.t / video.d);
      if (c.room && at * 100 >= cfg.anime && playedOf(c.key).s < video.d * ROOM_PLAYED) return Math.max(0, (cfg.anime - 1) / 100);
      return at;
    }
  };

  /* ------------------------------------------------------------------ */
  /*  hiperdex.com                                                       */
  /* ------------------------------------------------------------------ */

  async function hiperSeries(slug) {
    const cache = gv('series', {}) || {};
    const k = 'hiper:' + slug;
    const c = cache[k];
    if (c && c.v === 3 && Date.now() - c.at < 3 * 86400000) return c;
    const j = await atsu('/api/trpc/series.bySlug?input=' + encodeURIComponent(JSON.stringify({ json: { slug } })));
    const p = (j && j.result && j.result.data && j.result.data.json) || {};
    if (!p.title) throw err('site', 'hiperdex did not give this series');
    let other = [];
    try { other = typeof p.alternativeTitles === 'string' ? JSON.parse(p.alternativeTitles) : (p.alternativeTitles || []); } catch (e) { /* not a list */ }
    const s = {
      id: slug, key: k, title: p.title, en: '', other: (Array.isArray(other) ? other : []).map(String).slice(0, 12),
      al: 0, mal: 0, medium: /novel/i.test(p.type || '') ? 'Novel' : '',
      year: +p.year || 0, ongoing: /ongoing|releasing|publishing/i.test(p.status || '') ? 1 : /complete|finish/i.test(p.status || '') ? -1 : 0, v: 3, at: Date.now()
    };
    cache[k] = s;
    sv('series', prune(cache, 150));
    return s;
  }

  const hiperSite = {
    here() {
      const m = /^\/manga\/([^/]+)\/(\d+(?:\.\d+)?)\/?$/.exec(location.pathname);
      return m ? { kind: 'manga', slug: decodeURIComponent(m[1]), numRaw: m[2], key: m[1] + '/' + m[2] } : null;
    },
    overview() {
      const m = /^\/manga\/([^/]+)\/?$/.exec(location.pathname);
      return m ? { kind: 'manga', overview: true, slug: decodeURIComponent(m[1]), key: 'series/' + m[1] } : null;
    },
    // the series page's own button row; the AniList button goes at its end and borrows the Favorite button's look
    buttonRow() {
      const fav = [...document.querySelectorAll('button')].find(b => /^\s*Favou?rite[ds]?\s*$/i.test(b.textContent || ''));
      return fav && fav.parentElement ? { row: fav.parentElement, like: fav } : null;
    },
    async load(p) {
      const s = await hiperSeries(p.slug);
      if (p.overview) return { number: 0, label: '', pages: 0, series: s };
      const num = parseFloat(p.numRaw);
      return { number: num, label: 'Chapter ' + fmtNum(num), pages: 0, series: s };
    },
    // hiperdex draws a box for every page at once and fills the pictures in during the first seconds, so
    // nothing is measured until every box has its picture (else the first 4 pages would count as the chapter)
    measure(c) {
      if (Date.now() - c.openedAt < 2500) return 0;            // the chapter before may still be in the page
      const first = document.querySelector('img[alt^="Page "]');
      const wrap = first && first.parentElement, list = wrap && wrap.parentElement && wrap.parentElement.parentElement;
      if (!list) return 0;
      const bs = [];
      for (const x of list.children) { const d = x.firstElementChild; if (d && d.className === wrap.className) bs.push(d); }
      if (!bs.length || !bs.every(b => b.querySelector('img[alt^="Page "]'))) return 0;
      const d = stripFrac(bs);
      return clamp(d != null ? d : 0);
    }
  };

  /* ------------------------------------------------------------------ */
  /*  comix.to                                                           */
  /* ------------------------------------------------------------------ */

  function comixSync() {
    const el = document.getElementById('syncData');
    if (!el) return null;
    try { return JSON.parse(el.textContent); } catch (e) { return null; }
  }

  const comixSite = {
    here() {
      const m = /^\/title\/([a-z0-9]+)(?:-[^/]*)?\/(\d+)-chapter-(\d+)(?:-(\d+))?/i.exec(location.pathname);
      return m ? { kind: 'manga', hid: m[1], chapterId: m[2], numRaw: m[3] + (m[4] ? '.' + m[4] : ''), key: m[1] + '/' + m[2] } : null;
    },
    overview() {
      const m = /^\/title\/([a-z0-9]+)(?:-[^/]*)?\/?$/i.exec(location.pathname);
      return m ? { kind: 'manga', overview: true, hid: m[1], key: 'series/' + m[1] } : null;
    },
    async load(p) {
      // comix fills its page info a moment after the page; wait for the block of THIS series
      let sd = null;
      for (let i = 0; i < 24; i++) {
        const d = comixSync();
        if (d && d.name && (!d.manga_id || String(d.manga_id) === p.hid)) { sd = d; break; }
        await sleep(250);
      }
      const fromTab = document.title.replace(/\s+[-|·]\s+.*$/, '').trim();
      const s = {
        id: p.hid, key: 'comix:' + p.hid, title: (sd && sd.name) || fromTab, en: '', other: [],
        al: sd ? +sd.anilist_id || 0 : 0, mal: sd ? +sd.mal_id || 0 : 0, medium: ''
      };
      if (!s.title) throw err('site', 'comix did not give this series');
      if (p.overview) return { number: 0, label: '', pages: 0, series: s };
      const num = parseFloat(p.numRaw);
      return { number: num, label: 'Chapter ' + fmtNum(num), pages: 0, series: s };
    },
    // by height like comix's own bar: 0 at the top, 1 when the last page's end reaches the bottom of the reader
    measure(c) {
      if (Date.now() - c.openedAt < 2500) return 0;
      const m = document.querySelector('main.rpage-main');
      const ps = document.querySelectorAll('.rpage-page');
      if (!m || !ps.length) return 0;
      if (document.querySelector('.rpage--long-strip')) {
        const box = m.getBoundingClientRect();
        const top = ps[0].getBoundingClientRect().top, height = ps[ps.length - 1].getBoundingClientRect().bottom - top;
        if (!(height > m.clientHeight * 1.3)) return 0;         // not laid out yet (or a one-screen chapter)
        return clamp((box.top - top) / (height - m.clientHeight));
      }
      const segs = [...document.querySelectorAll('.rpage-progress__seg')];
      const idx = segs.findIndex(x => x.classList.contains('is-active'));
      return idx < 0 || segs.length < 2 ? 0 : clamp((idx + 1) / segs.length);
    }
  };

  /* ------------------------------------------------------------------ */
  /*  mangadex.org                                                       */
  /* ------------------------------------------------------------------ */
  // Chapter /chapter/<uuid>/<page>: the reader keeps the page you are on in the address, in every reading mode.
  // MangaDex's public API gives the rest in one call: chapter number, page count, and the series with its names and
  // its AniList / MyAnimeList ids (links.al / links.mal).
  function getJson(url) {
    return new Promise((resolve, reject) => {
      if (!xhr) return reject(err('api', 'Tampermonkey did not give this script GM_xmlhttpRequest'));
      xhr({
        method: 'GET', url, timeout: 20000, anonymous: true, headers: { Accept: 'application/json' },
        onload: r => { try { if (r.status !== 200) return reject(err('site', 'MangaDex answered ' + r.status)); resolve(JSON.parse(bodyText(r))); } catch (e) { reject(err('site', 'MangaDex gave no data')); } },
        onerror: () => reject(err('site', 'No connection to MangaDex')), ontimeout: () => reject(err('site', 'MangaDex did not answer'))
      });
    });
  }
  const mdxSite = {
    here() {
      const m = /^\/chapter\/([0-9a-f]{8}-[0-9a-f-]{27})(?:\/(\d+))?/i.exec(location.pathname);
      return m ? { kind: 'manga', chapterId: m[1].toLowerCase(), key: m[1].toLowerCase() } : null;
    },
    async load(p) {
      const d = (await getJson('https://api.mangadex.org/chapter/' + p.chapterId + '?includes[]=manga')).data || {};
      const a = d.attributes || {}, mg = (d.relationships || []).find(r => r.type === 'manga') || {}, ma = mg.attributes || {};
      const num = a.chapter == null || a.chapter === '' ? NaN : parseFloat(a.chapter);
      if (!isFinite(num)) throw err('site', 'This chapter has no number on MangaDex (a oneshot?)');
      const names = t => (t ? Object.keys(t).map(k => t[k]) : []);
      const title = (ma.title && (ma.title.en || names(ma.title)[0])) || document.title.replace(/\s+-\s+MangaDex.*$/i, '');
      const other = [].concat.apply(names(ma.title), (ma.altTitles || []).map(names)).filter(x => x && x !== title).slice(0, 14);
      const links = ma.links || {};
      return {
        number: num, label: 'Chapter ' + fmtNum(num), pages: +a.pages || 0,
        series: { id: mg.id || p.chapterId, key: 'mdx:' + (mg.id || p.chapterId), title, en: '', other, al: +links.al || 0, mal: +links.mal || 0, medium: '' }
      };
    },
    // the page in the address out of the chapter's pages (the last page = the whole chapter)
    measure(c) {
      if (Date.now() - c.openedAt < 2000 || !(c.pages > 0)) return 0;
      const m = /^\/chapter\/[^/]+\/(\d+)/.exec(location.pathname);
      return m ? clamp(+m[1] / c.pages) : 0;
    }
  };

  /* ------------------------------------------------------------------ */
  /*  reanime (reanime.cz / reanime.to)                                  */
  /* ------------------------------------------------------------------ */
  // Watch page /watch/<slug>?ep=<n> (ep=latest: the playing episode is .ep-card.is-playing[data-episode]). The page's
  // own data names the series: anime:{anime_id:"<slug>",anilist_id:216895,mal_id:65009,...}. The player sits in a
  // frame (flixcloud.cc); this script reports the <video> time from inside it, like on anikoto.
  const reIds = {};
  async function reanimeIds(slug) {
    if (reIds[slug]) return reIds[slug];
    const pick = t => { const m = new RegExp('anime_id:"' + slug.replace(/[^a-z0-9-]/gi, '') + '",anilist_id:(\\d+|null),mal_id:(\\d+|null)').exec(t || ''); return m ? { al: +m[1] || 0, mal: +m[2] || 0 } : null; };
    let ids = null;
    for (const sc of document.scripts) { if (!sc.src && sc.textContent.indexOf('anilist_id') >= 0) { ids = pick(sc.textContent); if (ids) break; } }
    if (!ids) {                                                // came here without a page load: read the page's own data
      try { ids = pick(await (await fetch('/watch/' + encodeURIComponent(slug), { credentials: 'same-origin' })).text()); } catch (e) { /* by title then */ }
    }
    return (reIds[slug] = ids || { al: 0, mal: 0 });
  }
  const reanimeSite = {
    video: true,
    here() {
      const m = /^\/watch\/([^/?#]+)/.exec(location.pathname);
      if (!m) return null;
      const q = new URLSearchParams(location.search).get('ep') || '';
      const card = document.querySelector('.ep-card.is-playing[data-episode]');
      const num = /^\d+(\.\d+)?$/.test(q) ? q : (card ? (card.getAttribute('data-episode') || '').trim() : '');
      return num ? { kind: 'anime', slug: decodeURIComponent(m[1]), numRaw: num, key: m[1] + '/' + num } : null;
    },
    async load(p) {
      const num = parseFloat(p.numRaw);
      if (!isFinite(num)) throw err('site', 'This episode has no number (' + (p.numRaw || '?') + ')');
      const ids = await reanimeIds(p.slug);
      let title = '';
      for (const sc of document.querySelectorAll('script[type="application/ld+json"]')) {
        try { const j = JSON.parse(sc.textContent); if (j && j.partOfSeries && j.partOfSeries.name) { title = j.partOfSeries.name; break; } } catch (e) { /* not this one */ }
      }
      if (!title) title = document.title.replace(/^Watch\s+/i, '').replace(/\s+(Episode|Ep\.?)\s*\d.*$/i, '').replace(/\s*[|\u2014-]\s*Re:ANIME.*$/i, '').trim();
      return {
        number: num, label: 'Episode ' + fmtNum(num), pages: 0,
        series: { id: p.slug, key: 'reanime:' + p.slug, title, en: '', other: [], al: ids.al, mal: ids.mal, medium: 'Anime' }
      };
    },
    measure(c) { return kotoSite.measure(c); }
  };
  kotoSite.video = true;

  const site = ATSU ? atsuSite : HIPER ? hiperSite : COMIX ? comixSite : MDX ? mdxSite : REANIME ? reanimeSite : kotoSite;
  if (site.video) window.addEventListener('message', onPlayerMessage);

  /* ------------------------------------------------------------------ */
  /*  Matching a series to AniList                                       */
  /* ------------------------------------------------------------------ */

  const norm = s => String(s || '').toLowerCase().normalize('NFKD').replace(/[̀-ͯ]/g, '')
    .replace(/[’'`]/g, '').replace(/[^a-z0-9぀-ヿ㐀-鿿가-힯]+/g, ' ').trim();

  // Every AniList entry with one of the series' names; when several share a name (Overgeared: a 2016 webtoon of
  // 24 chapters and the 2020 manhwa), the one that fits best: not shorter than the chapter you are on, the site's
  // start year, still running when the site says ongoing. Ties keep AniList's search order.
  // names compared without spaces too: "Ijimekko-tachi" on the site is "Ijimekkotachi" on AniList
  const tight = t => norm(t).replace(/ /g, '');
  function bestMatch(list, s, kind, n) {
    const names = new Set([s.title, s.en].concat(s.other || []).map(tight).filter(Boolean));
    const novel = s.medium === 'Novel';
    let best = null, bestScore = -1e9;
    list.forEach((m, i) => {
      if (kind === 'manga' && (m.format === 'NOVEL') !== novel) return;
      const al = [m.title.userPreferred, m.title.romaji, m.title.english, m.title.native].concat(m.synonyms || []);
      if (!al.map(tight).some(x => x && names.has(x))) return;
      // never one that cannot be it: shorter than the chapter you are on, or a finished one-shot of an ongoing series
      const total = m.chapters || m.episodes || 0;
      if (n > 0 && total > 0 && n > total + 1) return;
      if (s.ongoing === 1 && m.status === 'FINISHED' && total > 0 && total <= 1) return;
      let sc = -i;
      if (m.mediaListEntry) sc += 1000;
      const y = m.startDate && m.startDate.year;
      if (s.year && y) sc += s.year === y ? 100 : Math.abs(s.year - y) === 1 ? 50 : 0;
      if (s.ongoing === 1 && m.status === 'RELEASING') sc += 20;
      if (s.ongoing === -1 && m.status === 'FINISHED') sc += 20;
      if (sc > bestScore) { best = m; bestScore = sc; }
    });
    return best;
  }

  async function searchAl(text, kind, me) {
    let d = null;
    if (me && signed !== false) { try { d = await authed(Q_SEARCH_ME, { s: text, type: WORDS[kind].type }); } catch (e) { d = null; } }
    if (!d) d = await pub(Q_SEARCH, { s: text, type: WORDS[kind].type });
    return (d.Page && d.Page.media) || [];
  }

  // -> {id, how} | {off:true} | {none:true}
  async function resolveId(s, kind, n) {
    const ov = (gv('map', {}) || {})[s.key];
    if (ov === -1) return { off: true };
    if (ov > 0) return { id: ov, how: 'you' };
    if (s.al) return { id: s.al, how: location.hostname };
    const found = (gv('found', {}) || {})[s.key];
    // hiperdex matches before 1.2.3 took the first entry of a shared name: those are looked up again
    if (found && found.id && (found.v === 3 || String(s.key).indexOf('hiper:') !== 0)) return { id: found.id, how: found.how || 'title search' };
    let id = 0, how = '';
    if (s.mal) {
      try { const d = await pub(Q_MAL, { mal: s.mal, type: WORDS[kind].type }); if (d.Media) { id = d.Media.id; how = 'MyAnimeList id'; } } catch (e) {
        if (e.code !== 'notfound') throw e;
      }
    }
    if (!id) {
      // AniList's search finds nothing for curly quotes, so the names are tidied first; the site's other
      // names are tried too (two more at most) when the main one gives no exact match
      const tidy = t => String(t || '').replace(/[\u2018\u2019`\u00b4]/g, "'").replace(/[\u201c\u201d]/g, '"').replace(/\s+/g, ' ').trim();
      const tries = [...new Set([s.title, s.en].concat(s.other || []).map(tidy).filter(Boolean))].slice(0, 3);
      for (const t of tries) {
        const m = bestMatch(await searchAl(t, kind, true), s, kind, n);
        if (m) { id = m.id; how = 'title search'; break; }
      }
    }
    if (!id) return { none: true };
    const f = gv('found', {}) || {};
    f[s.key] = { id, how, v: 3, at: Date.now() };
    sv('found', prune(f, 300));
    return { id, how };
  }

  /* ------------------------------------------------------------------ */
  /*  What to write to AniList                                           */
  /* ------------------------------------------------------------------ */

  const totalOf = (c) => (c.kind === 'anime' ? c.media.episodes : c.media.chapters) || 0;

  // Does this series need a yes before it is tracked? -> '' | 'add' | 'start' | 'again'
  function askKind(c) {
    if (!c.media || c.entry === undefined) return '';
    const e = c.entry;
    if (!e) return 'add';
    if (e.status === 'CURRENT' || e.status === 'REPEATING') return '';
    return e.status === 'COMPLETED' ? 'again' : 'start';
  }
  function declined(c) { const d = (gv('declined', {}) || {})[c.alId]; return !!d && Date.now() - d < 12 * 3600000; }
  function setDeclined(c, on) {
    const d = gv('declined', {}) || {};
    if (on) d[c.alId] = Date.now(); else delete d[c.alId];
    Object.keys(d).forEach(k => { if (Date.now() - d[k] > 12 * 3600000) delete d[k]; });
    sv('declined', d);
  }

  // Your yes to "Start reading / watching?" is only remembered (12 h per series). Nothing is written then: a status
  // saved on its own makes AniList post "read chapter 0". At the update point status + number go up in ONE save.
  function agreed(c) { const d = (gv('agreed', {}) || {})[c.alId]; return !!d && Date.now() - d < 12 * 3600000; }
  function setAgreed(c, on) {
    const d = gv('agreed', {}) || {};
    if (on) d[c.alId] = Date.now(); else delete d[c.alId];
    Object.keys(d).forEach(k => { if (Date.now() - d[k] > 12 * 3600000) delete d[k]; });
    sv('agreed', d);
  }
  const needsAsk = c => (cfg.ask && !agreed(c) ? askKind(c) : '');

  // (kept for reference: what a status-only start would send)
  function startVars(c) {
    const e = c.entry, v = { mediaId: c.alId };
    if (e && e.status === 'COMPLETED') { v.status = 'REPEATING'; v.progress = 0; return v; }
    v.status = 'CURRENT';
    if (!e || !hasDate(e.startedAt)) v.startedAt = today();
    return v;
  }

  // mode 'auto' (threshold) or 'manual' (button); force 'set' = write this number even if AniList is further.
  // -> {vars, label, done} or {skip, already?, lower?}
  function makePlan(c, mode, force) {
    const w = W(c), n = numOf(c), m = c.media, e = c.entry || null;
    if (!(n >= 1)) return { skip: (c.label || w.unit) + ' does not count on AniList' };
    const total = totalOf(c);
    const last = cfg.finish && total > 0 && n >= total && m.status === 'FINISHED';
    const t = today();
    const st = e && e.status, pr = (e && e.progress) || 0;
    const v = { mediaId: m.id };

    if (force === 'set') {
      v.progress = n;
      if (!e) { v.status = 'CURRENT'; v.startedAt = t; } else if (st !== 'CURRENT' && st !== 'REPEATING') v.status = 'CURRENT';
      return { vars: v, label: 'Set AniList to ' + w.u + ' ' + n, done: 'set to ' + w.u + ' ' + n };
    }
    if (mode === 'auto' && needsAsk(c)) return { skip: 'Waiting for your OK to track this series', wait: true };
    if (!e) {
      v.status = last ? 'COMPLETED' : 'CURRENT'; v.progress = n; v.startedAt = t;
      if (last) v.completedAt = t;
      return { vars: v, label: 'Add to AniList at ' + w.u + ' ' + n, done: last ? 'added as Completed' : 'added to ' + w.doing + ' at ' + w.u + ' ' + n };
    }
    if (st === 'COMPLETED') {
      if (mode === 'auto' && !agreed(c)) return { skip: 'Completed on your AniList' };
      v.status = 'REPEATING'; v.progress = n;
      return { vars: v, label: w.again + ' at ' + w.u + ' ' + n, done: w.re.toLowerCase() + ' at ' + w.u + ' ' + n };
    }
    if (st === 'CURRENT' || st === 'REPEATING') {
      if (n <= pr) return { skip: 'AniList already has ' + w.u + ' ' + pr, already: true, lower: n < pr };
      v.progress = n;
      if (last) {
        v.status = 'COMPLETED';
        if (st === 'REPEATING') v.repeat = (e.repeat || 0) + 1; else if (!hasDate(e.completedAt)) v.completedAt = t;
      }
      return { vars: v, label: 'Update AniList to ' + w.u + ' ' + n, done: last ? w.u + ' ' + n + ', completed' : w.u + ' ' + pr + ' → ' + n };
    }
    // PLANNING / PAUSED / DROPPED
    if (n <= pr && mode === 'auto') return { skip: statusName(c.kind, st) + ' on AniList at ' + w.u + ' ' + pr };
    v.status = last ? 'COMPLETED' : 'CURRENT'; v.progress = Math.max(n, pr);
    if (!hasDate(e.startedAt)) v.startedAt = t;
    if (last && !hasDate(e.completedAt)) v.completedAt = t;
    return {
      vars: v, label: 'Move to ' + w.doing + ' at ' + w.u + ' ' + v.progress,
      done: statusName(c.kind, st) + ' → ' + (last ? 'Completed' : w.doing) + ', ' + w.u + ' ' + v.progress
    };
  }

  /* ------------------------------------------------------------------ */
  /*  The chapter / episode on screen                                    */
  /* ------------------------------------------------------------------ */

  let cur = null;     // what is open now
  let seq = 0;        // bumps on every change; drops answers for something we left

  // MAL-Sync at work on this page: its tracking bar (#malSyncProgress), its own
  // "start?" question, or its "updated - undo" note. While any of them shows,
  // this script stands by (c.ms 'theirs'). It takes over ('ours') when none has
  // shown GRACE ms after the chapter / episode opened.
  const DEV = gv('dev', null) || {};                        // test benches shorten the waits
  const GRACE = DEV.grace || 12000, VERIFY_AFTER = DEV.verify || 45000;
  // when your AniList entry is looked at for an early update: 13 s, 30 s and 60 s after opening, then every 2 min
  const GUARD = DEV.guard || [13000, 17000, 30000];

  // A look-up that fails because a list or the site is slow, down or asks to slow down is tried again (4 times,
  // 8 s, 16 s, 24 s, 32 s apart) instead of leaving the chapter untracked. What you read meanwhile still counts:
  // the share read is kept and the save goes out as soon as the entry is known.
  function loadLater(c, e) {
    if (c !== cur || ['net', 'down', 'rate', 'atsu', 'site'].indexOf(e.code) < 0) return false;
    c.tries = (c.tries || 0) + 1;
    if (c.tries > 4) return false;
    setState(c, 'load', e.message + ' - trying again');
    setTimeout(() => {
      if (c !== cur || c.media) return;
      const go = c.series ? matchAndLoad(c) : site.load(c).then(info => { if (c !== cur) return; Object.assign(c, info); return matchAndLoad(c); });
      go.catch(x => { if (c === cur && !loadLater(c, x)) setState(c, 'err', x.message); });
    }, DEV.retry || Math.min(60000, (e.wait ? e.wait * 1000 : 8000) * c.tries));
    return true;
  }

  // Leaving a chapter / episode (the next one opens, or the page closes) that was read far enough but whose save
  // has not gone out yet: it is kept and sent with the next look at the saved items.
  function leave(c) {
    if (!c || c.overview || c.synced || c.autoTried || c.busy || !c.alId || c.state === 'off') return;
    if (!(c.peak * 100 + 1e-9 >= cfg[c.kind]) || !(numOf(c) >= 1)) return;
    if (c.media && c.entry !== undefined && needsAsk(c)) return;       // the question was never answered
    addPending(c);
    setTimeout(() => flushPending(false), 2500);
  }
  const msAlive = () => !!document.querySelector('#malSyncProgress, #flash-div-top .flash .Yes, #flashinfo-div .flash .undoButton');

  function takeOver(c) {
    c.ms = 'ours';
    if (c.series && !c.alId && !c.matching && c.state === 'load') matchAndLoad(c).catch(e => { if (!loadLater(c, e)) setState(c, 'err', e.message); });
    render();
  }

  // MAL-Sync had its bar up and the threshold passed a while ago: did the number reach AniList?
  async function verify(c) {
    try {
      const r = await resolveId(c.series, c.kind, c.number || 0);
      if (!r.id || c !== cur) return;
      const probe = Object.assign({}, c, { alId: r.id, media: null });
      if (malMain() && !malIdOf(probe)) await mediaOf(probe);
      const d = await mainList(probe).read(probe);
      if (c !== cur || c.ms !== 'theirs') return;
      probe.media = d.media; probe.entry = d.entry;
      if (makePlan(probe, 'auto').skip) return;               // it is there (or the series is not started): nothing to do
      Object.assign(c, { alId: r.id, how: r.how, media: d.media, entry: probe.entry, entryAt: Date.now(), ms: 'ours', acted: true, autoTried: true, rescued: true });
      await doSync(c, 'auto');
    } catch (e) {
      if (['net', 'down', 'rate'].indexOf(e.code) >= 0 && c.alId) addPending(c);
    }
  }

  function openItem(p) {
    const my = ++seq;
    cur = Object.assign({}, p, {
      openedAt: Date.now(), staleHash: location.hash, pct: 0, peak: 0, number: null, pages: 0,
      series: null, alId: 0, how: '', media: null, entry: undefined, entryAt: 0,
      synced: false, busy: false, autoTried: false, state: 'load', note: 'Loading...',
      ms: cfg.standby && !p.overview ? 'wait' : 'ours', acted: false,
      base: undefined, guardAt: Date.now() + GUARD[0], guardN: 0
    });
    render();
    const c = cur;
    site.load(p).then(info => {
      if (my !== seq) return;
      Object.assign(c, info);
      if (c.ms === 'ours') return matchAndLoad(c);
    }).catch(e => { if (my === seq && !loadLater(c, e)) setState(c, 'err', e.message); });
  }

  async function matchAndLoad(c) {
    c.matching = true;
    setState(c, 'load', 'Finding it on AniList...');
    const r = await resolveId(c.series, c.kind, c.number || 0);
    if (c !== cur) return;
    if (r.off) return setState(c, 'off', 'You turned tracking off for this series');
    if (r.none) return setState(c, 'warn', 'No match found - click to pick it', 'match');
    c.alId = r.id; c.how = r.how;
    await loadEntry(c);
  }

  async function loadEntry(c) {
    if (malMain() && !malIdOf(c)) await mediaOf(c);            // the MyAnimeList id comes with AniList's public data
    const L = mainList(c);
    try {
      const r = await L.read(c);
      c.media = r.media; c.entry = r.entry;
    } catch (e) {
      if (e.code !== 'token') throw e;
      await mediaOf(c);                                        // the series still shows, with a sign-in note
      c.entry = undefined;
    }
    c.list = L.key;
    c.entryAt = Date.now();
    if (c.base === undefined && c.entry !== undefined && !c.overview) setBase(c);
    refreshPlan(c);
  }

  function refreshPlan(c) {
    if (c.busy || !c.media) return;
    const w = W(c);
    if (c.overview) {
      if (c.entry === undefined) return setState(c, 'warn', mainList(c).msg(), 'connect');
      if (!c.entry) return setState(c, 'add', 'Not on your AniList yet');
      return setState(c, 'ok', statusName(c.kind, c.entry.status) + ' on your AniList, ' + w.u + ' ' + (c.entry.progress || 0));
    }
    if (c.synced) return setState(c, 'ok', 'AniList has ' + w.u + ' ' + numOf(c));
    if (c.entry === undefined) {
      return setState(c, 'warn', mainList(c).msg() + (queued(c) ? ' - this ' + w.unit + ' is saved for later' : ''), 'connect');
    }
    const ak = needsAsk(c);
    if (ak) {
      return setState(c, 'ask', declined(c) ? 'Not tracked this time - open the panel to start' : askLine(c, ak));
    }
    const plan = makePlan(c, 'auto');
    if (plan.skip) return setState(c, plan.already ? 'ok' : 'idle', plan.skip);
    if (queued(c)) return setState(c, 'warn', 'Saved for later: ' + plan.label.replace(/^\w/, x => x.toLowerCase()), 'queued');
    if (c.autoTried) return setState(c, 'ready', 'Not sent this time - open the panel to send it');
    setState(c, 'ready', cfg.auto ? plan.label + ' at ' + cfg[c.kind] + '% ' + w.pct : 'Automatic updates are off - open the panel to update');
  }

  function askLine(c, ak) {
    const w = W(c);
    return ak === 'add' ? 'Not on your AniList yet' : ak === 'again' ? 'Completed on your AniList'
      : statusName(c.kind, c.entry.status) + ' on your AniList';
  }

  function setState(c, state, note, why) {
    c.state = state; c.note = nm(note, c); c.why = why || '';
    if (c === cur) render();
  }

  const titleOf = c => (c.media && c.media.title && c.media.title.userPreferred) || (c.series && c.series.title) || 'This series';

  /* --- saving -------------------------------------------------------- */

  function remember(c, before, after, vars, title) {
    sv('undo', { mediaId: c.alId, type: W(c).type, kind: c.kind, list: mainList(c).key, mal: malIdOf(c), before, afterId: after.id, changed: Object.keys(vars), title, at: Date.now() });
  }

  /* --- updates that came too early ------------------------------------ */
  // MAL-Sync sometimes saves a chapter a few seconds after it opens (its "instant" fallback when its reading bar
  // does not track). Your entry as it was when the chapter opened is kept (c.base). While you are below the update
  // point the entry is looked at a few times (and right after MAL-Sync shows its "updated" note): if it now says
  // this chapter or later, and was changed after the chapter opened, and not by this script, it is put back.
  // At the update point this script saves the chapter itself.
  const clone = o => (o ? JSON.parse(JSON.stringify(o)) : o);
  const NODATE = { year: null, month: null, day: null };
  function noteKnown(c) {
    if (!c.alId || !c.entry) return;
    const k = gv('known', {}) || {};
    k[c.alId] = { p: c.entry.progress || 0, at: Date.now() };
    sv('known', prune(k, 300));
  }
  const lastKnown = c => { const k = (gv('known', {}) || {})[c.alId]; return k ? k.p : null; };
  // written after this chapter / episode opened, and already at or past it
  const early = (c, e) => !!e && numOf(c) >= 1 && (e.progress || 0) >= numOf(c) && (e.updatedAt || 0) * 1000 >= c.openedAt - 2000;
  function setBase(c) {
    const e = c.entry;
    if (early(c, e)) {
      // the early save got in before this script's first look: go by the number last seen here, else the one before
      const n = numOf(c), kn = lastKnown(c);
      c.base = Object.assign(clone(e), { progress: kn != null && kn < n ? kn : Math.max(0, n - 1), status: e.status === 'COMPLETED' ? 'CURRENT' : e.status, guessed: true });
      if (e.status === 'COMPLETED') c.base.completedAt = clone(NODATE);
    } else { c.base = clone(e) || null; noteKnown(c); }
  }
  // after a save of this script's own: that is the entry to keep
  function own(c) { c.base = clone(c.entry) || null; noteKnown(c); }

  // (1.3.0 also deleted the posts of an early update; removed in 1.3.1 - this script never deletes activity.)

  async function guardCheck(c) {
    if (c.checking || c.busy) return;
    c.checking = true;
    try {
      const w = W(c);
      const d = await authed(Q_MEDIA, { id: c.alId, type: w.type });
      if (c !== cur || c.busy || c.synced) return;
      const e = d.Media.mediaListEntry || null, n = numOf(c), b = c.base;
      const reached = c.peak * 100 + 1e-9 >= cfg[c.kind];
      if (reached || c.guardOff || !early(c, e) || (b ? b.progress || 0 : -1) >= n) {
        c.media = d.Media; c.entry = e; c.entryAt = Date.now();
        refreshPlan(c);
        return;
      }
      c.busy = true;
      let after = null;
      if (!b) await authed(M_DEL, { id: e.id });               // it was not on your list: off it goes again
      else {
        const v = { mediaId: c.alId, progress: b.progress || 0 };
        if (e.status !== b.status) v.status = b.status;
        if ((e.repeat || 0) !== (b.repeat || 0)) v.repeat = b.repeat || 0;
        if (hasDate(e.completedAt) && !hasDate(b.completedAt)) v.completedAt = clone(NODATE);
        if (hasDate(e.startedAt) && !hasDate(b.startedAt)) v.startedAt = clone(NODATE);
        after = (await authed(M_SAVE, v)).SaveMediaListEntry;
      }
      c.busy = false;
      c.media = d.Media; c.entry = after; c.entryAt = Date.now();
      c.reverts = (c.reverts || 0) + 1;
      if (c.reverts >= 2) c.guardOff = true;                   // never a tug of war
      sv('undo', { mediaId: c.alId, type: w.type, before: e, afterId: after ? after.id : 0, changed: ['status', 'progress', 'repeat', 'startedAt', 'completedAt'], title: titleOf(c), at: Date.now(), guard: true });
      refreshPlan(c);
      toast('<b>' + esc(titleOf(c)) + '</b><br>' + esc(w.u === 'ep' ? 'Episode ' : 'Chapter ') + (e.progress || 0) + ' was marked too early (you are at ' + Math.round(c.peak * 100) +
        '%). Put back to ' + esc(b ? w.u + ' ' + (b.progress || 0) : 'not on your list') + '; it counts at ' + cfg[c.kind] + '%.', true);
    } catch (e) { c.busy = false; } finally { c.checking = false; }
  }

  async function doSync(c, mode, force) {
    if (c.busy) return;
    c.busy = true; c.acted = true;
    setState(c, 'busy', 'Updating AniList...');
    const w = W(c), L = mainList(c);
    try {
      if (mode !== 'auto' || !c.entryAt || Date.now() - c.entryAt > 15000 || c.entry === undefined) {
        const d = await L.read(c);
        c.media = d.media; c.entry = d.entry; c.entryAt = Date.now();
      }
      const plan = makePlan(c, mode, force);
      if (plan.skip) {
        c.busy = false;
        if (plan.already) { c.synced = true; dropPending(c.alId, numOf(c)); }
        if (plan.wait) return refreshPlan(c);
        return setState(c, plan.already ? 'ok' : 'idle', plan.skip);
      }
      const before = c.entry ? JSON.parse(JSON.stringify(c.entry)) : null;
      c.entry = await L.save(c, plan.vars);
      c.entryAt = Date.now();
      c.synced = true; c.busy = false;
      own(c);
      setAgreed(c, false);
      dropPending(c.alId, numOf(c));
      remember(c, before, c.entry, plan.vars, titleOf(c));
      setState(c, 'ok', 'AniList: ' + plan.done);
      const also = await mirror(c, { n: numOf(c), completed: !!c.entry && c.entry.status === 'COMPLETED' });
      toast('<b>' + esc(titleOf(c)) + '</b><br>' + L.name + ': ' + esc(plan.done) + (also ? '<br><span style="opacity:.75">' + esc(also) + '</span>' : '') + (c.rescued ? '<br><span style="opacity:.75">MAL-Sync had not saved it</span>' : ''), true);
    } catch (e) {
      c.busy = false;
      if (e.code === 'net' || e.code === 'down' || e.code === 'rate' || e.code === 'token') {
        addPending(c);
        if (e.code === 'token') c.entry = undefined;
        setState(c, 'warn', e.message + ' - ' + w.u + ' ' + numOf(c) + ' is saved and goes up later', e.code === 'token' ? 'connect' : 'queued');
        if (mode === 'auto') toast(esc(e.message) + '<br>' + esc(w.unit.replace(/^\w/, x => x.toUpperCase())) + ' ' + numOf(c) + ' is saved and will sync later.');
      } else {
        setState(c, 'err', e.message);
      }
    }
  }

  // The yes to "Start reading / watching?": remembered, nothing is sent yet (see agreed above)
  async function doStart(c) {
    if (c.busy || !c.media) return;
    c.acted = true;
    setDeclined(c, false);
    setAgreed(c, true);
    refreshPlan(c);
    const w = W(c);
    if (!(c.peak * 100 + 1e-9 >= cfg[c.kind])) {
      toast('<b>' + esc(titleOf(c)) + '</b><br>OK. It moves to ' + esc(c.entry && c.entry.status === 'COMPLETED' ? w.re : w.doing) + ' when you reach ' + cfg[c.kind] + '%.');
    }
  }

  // status / progress / score changed by hand in the panel
  async function saveFields(c, vars) {
    if (c.busy || !c.media) return;
    c.busy = true; c.acted = true;
    setState(c, 'busy', 'Saving...');
    try {
      const before = c.entry ? JSON.parse(JSON.stringify(c.entry)) : null;
      const v = Object.assign({ mediaId: c.alId }, vars);
      if (v.status === 'CURRENT' && (!before || !hasDate(before.startedAt))) v.startedAt = today();
      if (v.status === 'COMPLETED' && (!before || !hasDate(before.completedAt))) v.completedAt = today();
      c.entry = await mainList(c).save(c, v);
      c.entryAt = Date.now();
      own(c);
      remember(c, before, c.entry, v, titleOf(c));
      if (v.status === 'PLANNING' && !before) mirror(c, { planning: true });
      c.busy = false; c.synced = false;
      refreshPlan(c);
      toast('<b>' + esc(titleOf(c)) + '</b><br>Saved on ' + mainList(c).name, true);
    } catch (e) {
      c.busy = false;
      if (e.code === 'token') { c.entry = undefined; return refreshPlan(c); }
      setState(c, 'err', e.message);
    }
  }

  async function undo() {
    const u = gv('undo', null);
    if (!u) return;
    sv('undo', null);
    hideToast();
    try {
      let after = null;
      const L = byKey(u.list);
      const ctx = { kind: u.kind || (u.type === 'ANIME' ? 'anime' : 'manga'), alId: u.mediaId, malId: u.mal || 0 };
      if (!u.before) await L.remove(ctx, u.afterId);
      else {
        const v = { mediaId: u.mediaId };
        u.changed.forEach(k => {
          if (k === 'mediaId') return;
          if (k === 'scoreRaw') v.scoreRaw = u.before.score || 0;
          else if (k === 'startedAt' || k === 'completedAt') v[k] = u.before[k] || { year: null, month: null, day: null };
          else v[k] = u.before[k] == null ? 0 : u.before[k];
        });
        after = await L.save(ctx, v);
      }
      if (cur && cur.alId === u.mediaId) {
        cur.entry = after; cur.entryAt = Date.now(); cur.synced = false; cur.autoTried = true;
        own(cur);
        if (u.guard) cur.guardOff = true;                       // you wanted the early update kept
        if (!cur.overview) setDeclined(cur, true);           // do not ask again right after an undo
        refreshPlan(cur);
      }
      toast('Undone: ' + esc(u.title) + ' is back as it was.');
    } catch (e) { toast('Undo did not work: ' + esc(e.message)); }
  }

  /* --- saved for later (offline, AniList down, signed out) ------------ */

  const pendingList = () => (gv('pending', []) || []).filter(p => Date.now() - p.at < 30 * 86400000);
  const queued = c => c.alId && pendingList().some(p => p.al === c.alId && p.n >= numOf(c));

  function addPending(c) {
    const n = numOf(c);
    if (!c.alId || !(n >= 1)) return;
    const list = pendingList();
    const old = list.find(p => p.al === c.alId);
    if (old) { if (old.n >= n) return; old.n = n; old.at = Date.now(); } else list.push({ al: c.alId, mal: malIdOf(c), n, kind: c.kind, title: titleOf(c), at: Date.now() });
    sv('pending', list.slice(-30));
  }
  function dropPending(al, n) { sv('pending', pendingList().filter(p => !(p.al === al && p.n <= n))); }

  let flushing = false;
  async function flushPending(byHand) {
    const list = pendingList();
    if (flushing || !list.length || ((malMain() ? malSigned : signed) === false && !byHand)) return;
    flushing = true;
    let ok = 0, stop = '';
    for (const p of list.slice(0, 8)) {
      try {
        const kind = p.kind || 'manga';
        const fake = { kind, number: p.n, alId: p.al, malId: p.mal || 0, media: null, entry: null };
        if (malMain() && !malIdOf(fake)) await mediaOf(fake);
        const L = mainList(fake);
        const d = await L.read(fake);
        fake.media = d.media; fake.entry = d.entry;
        // a saved chapter / episode was already agreed to (or needed no question)
        const plan = makePlan(fake, 'manual');
        if (!plan.skip && !(fake.entry && fake.entry.status === 'COMPLETED')) { await L.save(fake, plan.vars); ok++; await mirror(fake, { n: p.n }); }
        dropPending(p.al, p.n);
      } catch (e) {
        if (['net', 'down', 'rate', 'token'].indexOf(e.code) >= 0) { stop = e.message; break; }
        dropPending(p.al, p.n);
      }
    }
    flushing = false;
    if (ok) toast('Synced ' + ok + ' saved item' + (ok > 1 ? 's' : '') + ' to your list.');
    else if (byHand && stop) toast('Still waiting: ' + esc(stop));
    if (cur && cur.media && !cur.busy) loadEntry(cur).catch(() => {});
  }

  /* ------------------------------------------------------------------ */
  /*  atsu: Plan to Read -> Planning on AniList                           */
  /* ------------------------------------------------------------------ */

  let ov = null;      // the manga page that is open: {id, base}

  async function bookmarkOf(id) {
    const j = await atsu('/api/user/bookmarkIds');
    const b = (j.bookmarks || []).find(x => x.mangaId === id);
    return b ? b.status || '' : '';
  }
  function ovOpen(id) {
    const o = ov = { id, base: undefined };
    bookmarkOf(id).then(s => { o.base = s; }).catch(() => { /* signed out of atsu: nothing to watch */ });
  }
  function ovCheck(o) {
    if (ov !== o || o.base === undefined || o.asking) return;
    o.asking = true;
    bookmarkOf(o.id).then(s => {
      o.asking = false;
      if (ov !== o || s === o.base) return;
      o.base = s;
      if (s === 'PlanToRead' && cfg.plan) planAdd(o.id);
    }).catch(() => { o.asking = false; });
  }
  async function planAdd(id) {
    try {
      const s = await atsuSeries(id);
      const r = await resolveId(s, 'manga');
      if (r.off) return;
      if (r.none) return toast('<b>' + esc(s.title) + '</b><br>No match found - not added to Planning.');
      const ctx = { kind: 'manga', alId: r.id, series: s, media: null };
      if (malMain() && !malIdOf(ctx)) await mediaOf(ctx);
      const L = mainList(ctx);
      const d = await L.read(ctx);
      if (d.entry) return;                                      // already on the list: left alone
      const vars = { mediaId: r.id, status: 'PLANNING' };
      const e = await L.save(ctx, vars);
      const title = (d.media.title && d.media.title.userPreferred) || s.title;
      sv('undo', { mediaId: r.id, type: 'MANGA', kind: 'manga', list: L.key, mal: malIdOf(ctx), before: null, afterId: e.id, changed: Object.keys(vars), title, at: Date.now() });
      const also = await mirror(ctx, { planning: true });
      toast('<b>' + esc(title) + '</b><br>Added to Planning on ' + L.name + (also ? '<br><span style="opacity:.75">' + esc(also) + '</span>' : ''), true);
    } catch (e) {
      toast(e.code === 'token' ? esc(e.message) + ' to add this to Planning.' : 'Planning was not saved: ' + esc(e.message));
    }
  }

  /* ------------------------------------------------------------------ */
  /*  Screen: pill, question, panel, toasts (bottom-left)                 */
  /* ------------------------------------------------------------------ */

  const COLORS = { add: '#3db4f2', load: '#7d8aa3', ready: '#3db4f2', busy: '#3db4f2', ask: '#b48cf2', ok: '#5fd27a', idle: '#8b93a3', off: '#6b7280', warn: '#f5b041', err: '#ff6b6b' };

  const CSS = `
:host{all:initial}
*{box-sizing:border-box}
[hidden]{display:none!important}
.dock{position:fixed;left:12px;bottom:12px;display:flex;flex-direction:column;align-items:flex-start;gap:8px;pointer-events:none;
 font:13.5px/1.4 system-ui,-apple-system,"Segoe UI",Roboto,sans-serif;color:#e7ebf2}
.dock>*{pointer-events:auto}
.pill{display:flex;align-items:center;gap:6px;padding:5px 10px 5px 8px;border:1px solid rgba(255,255,255,.13);border-radius:11px;
 background:rgba(12,14,20,.86);color:#eef2f8;font:600 11.5px/1.15 system-ui,"Segoe UI",sans-serif;white-space:nowrap;cursor:pointer;transition:opacity .35s}
.pill .dot{flex:none;width:7px;height:7px;border-radius:50%;background:var(--c)}
.pill.dim{opacity:.5}
.pill:hover{opacity:1}
.busy .dot{animation:pulse 1s ease-in-out infinite}
@keyframes pulse{50%{opacity:.25}}
.card{width:330px;max-width:calc(100vw - 24px);background:#161a23;border:1px solid rgba(255,255,255,.1);border-radius:14px;
 box-shadow:0 10px 36px rgba(0,0,0,.5)}
.askc{padding:12px 14px}
.askc .q{font-weight:700;font-size:14.5px;color:#f3f6fa}
.sheet{width:350px;max-height:min(78vh,640px);overflow-y:auto;overscroll-behavior:contain;padding:14px 16px 12px}
.head{display:flex;gap:12px;align-items:center}
.cover{flex:none;width:48px;height:68px;border-radius:7px;object-fit:cover;background:#232a3a}
.t1{font-weight:700;font-size:15px;line-height:1.3;color:#f3f6fa;text-decoration:none;display:block}
.muted{color:#98a2b3;font-size:12.5px}
.grow{flex:1;min-width:0}
.link{background:none;border:0;padding:0;color:#3db4f2;font:600 12.5px system-ui,sans-serif;cursor:pointer}
.x{flex:none;align-self:flex-start;background:none;border:0;color:#98a2b3;font-size:18px;line-height:1;cursor:pointer;padding:0 2px}
.info{margin:12px 0 4px;border-top:1px solid rgba(255,255,255,.07)}
.row{display:flex;justify-content:space-between;align-items:center;gap:12px;padding:8px 0;border-bottom:1px solid rgba(255,255,255,.07)}
.row .k{color:#98a2b3}
.row .v{text-align:right;font-weight:600}
.note{margin:10px 0 0;padding:8px 11px;border-radius:10px;background:rgba(255,255,255,.05);border-left:3px solid var(--c);font-size:13px}
.btn{display:flex;align-items:center;justify-content:center;width:100%;min-height:38px;margin-top:9px;border:0;border-radius:10px;
 background:#3db4f2;color:#08131c;font:700 13.5px system-ui,"Segoe UI",sans-serif;cursor:pointer;text-decoration:none;text-align:center;padding:0 12px}
.btn:hover{filter:brightness(1.08)}
.btn.sec{background:rgba(255,255,255,.08);color:#e7ebf2}
.btn.ok{background:#5fd27a}
.btn[disabled]{opacity:.55;cursor:default}
.two{display:flex;gap:8px}.two .btn{flex:1}
h3{margin:16px 0 4px;font:700 11.5px system-ui,sans-serif;letter-spacing:.06em;text-transform:uppercase;color:#98a2b3}
.edit{display:flex;gap:8px;margin-top:10px}
.edit label{flex:1;display:flex;flex-direction:column;gap:3px;font-size:11.5px;color:#98a2b3;min-width:0}
.edit select,.edit input,input.text{width:100%;height:34px;padding:0 8px;border-radius:8px;border:1px solid rgba(255,255,255,.14);background:#0f1218;color:#e7ebf2;font:13.5px system-ui,sans-serif}
.edit .n{flex:0 0 74px}
label.sw{display:flex;justify-content:space-between;align-items:center;gap:12px;padding:8px 0;border-bottom:1px solid rgba(255,255,255,.07);cursor:pointer}
label.sw input{appearance:none;-webkit-appearance:none;flex:none;width:38px;height:22px;border-radius:11px;background:#3a4252;position:relative;transition:background .15s;margin:0;cursor:pointer}
label.sw input::after{content:"";position:absolute;top:3px;left:3px;width:16px;height:16px;border-radius:50%;background:#fff;transition:transform .15s}
label.sw input:checked{background:#3db4f2}
label.sw input:checked::after{transform:translateX(16px)}
input[type=range]{width:100%;accent-color:#3db4f2;margin:6px 0 2px}
.res{display:flex;gap:10px;align-items:center;width:100%;padding:7px;margin-top:6px;border:1px solid rgba(255,255,255,.07);border-radius:10px;background:rgba(255,255,255,.03);color:inherit;text-align:left;font:inherit;cursor:pointer}
.res img{flex:none;width:34px;height:48px;border-radius:5px;object-fit:cover;background:#232a3a}
.res.on{border-color:#3db4f2}
.foot{margin-top:14px;text-align:center;color:#6b7383;font-size:11px}
.toast{display:flex;align-items:center;gap:12px;max-width:min(420px,calc(100vw - 24px));padding:9px 12px 9px 14px;border-radius:12px;background:#1d2330;color:#eef2f8;
 border:1px solid rgba(255,255,255,.1);box-shadow:0 8px 30px rgba(0,0,0,.45)}
.toast .btn{width:auto;min-height:30px;margin:0;padding:0 12px;font-size:12.5px;flex:none}
`;

  let host = null, root = null, el = {};
  let view = 'main', sheetOpen = false, lastPillText = '', dimTimer = 0, searchRes = null, searchText = '';

  function ensureUi() {
    if (host) { if (!host.isConnected) document.body.appendChild(host); return; }
    host = document.createElement('animal-tracker');
    host.style.cssText = 'all:initial;position:fixed;left:0;top:0;width:0;height:0;z-index:2147483000';
    root = host.attachShadow({ mode: 'open' });
    root.innerHTML = '<style>' + CSS + '</style><div class="dock">' +
      '<div class="card sheet" role="dialog" aria-label="AniMal Tracker" hidden></div>' +
      '<div class="card askc" hidden></div>' +
      '<div class="toast" hidden></div>' +
      '<div class="pill" hidden title="AniMal Tracker"><span class="dot"></span><span class="txt"></span></div></div>';
    ['sheet', 'askc', 'toast', 'pill'].forEach(k => { el[k] = root.querySelector('.' + k); });
    el.txt = el.pill.querySelector('.txt');
    // clicks and keys inside our boxes stay away from the site's own shortcuts
    ['click', 'pointerdown', 'pointerup', 'mousedown', 'mouseup', 'keydown', 'keyup', 'keypress', 'wheel']
      .forEach(t => host.addEventListener(t, e => e.stopPropagation(), { passive: true }));
    el.pill.addEventListener('click', () => (sheetOpen ? closeSheet() : openSheet()));
    root.addEventListener('click', onClick);
    root.addEventListener('change', onChange);
    root.addEventListener('input', onInput);
    root.addEventListener('keydown', e => {
      if (e.key === 'Enter' && e.target.classList.contains('q')) runSearch(e.target.value);
      if (e.key === 'Escape') closeSheet();
    });
    document.body.appendChild(host);
  }

  function pillText(c, pct) { return nm(pillText0(c, pct), c); }
  function pillText0(c, pct) {
    const w = W(c), n = numOf(c);
    const pr = c.entry ? c.entry.progress || 0 : 0;
    if (c.overview) {
      switch (c.state) {
        case 'load': return 'AniList…';
        case 'busy': return 'AniList…';
        case 'add': return '＋ Add to AniList';
        case 'ok': return 'AniList: ' + statusName(c.kind, c.entry.status) + ' · ' + w.u + ' ' + pr;
        case 'off': return 'AniList off';
        case 'warn': return c.why === 'connect' ? '! Sign in to AniList' : '! Pick the AniList match';
        default: return '! AniList error';
      }
    }
    switch (c.state) {
      case 'load': return pct + '%';
      case 'busy': return 'AniList…';
      case 'ok': return '✓ AniList ' + w.u + ' ' + (c.entry ? c.entry.progress : n);
      case 'ready': return pct + '% · AniList ' + pr + '→' + n;
      case 'ask': return pct + '% · AniList: not started';
      case 'idle': return pct + '% · ' + (c.entry && c.entry.status === 'COMPLETED' ? 'AniList: completed' : 'AniList —');
      case 'off': return pct + '% · AniList off';
      case 'warn': return c.why === 'connect' ? '! Sign in to AniList' : c.why === 'match' ? '! Pick the AniList match' : '⏳ AniList ' + w.u + ' ' + n;
      default: return '! AniList error';
    }
  }

  // On series pages of sites that have a button row: a real button in that row. One click adds the series to
  // Planning (with Undo); once it is on your list the button shows status + chapter and opens the panel.
  let pageBtn = null;
  function syncPageBtn() {
    const c = cur;
    if (!(c && c.overview && c.ms === 'ours' && site.buttonRow)) {
      if (pageBtn) { pageBtn.remove(); pageBtn = null; }
      return;
    }
    if (!pageBtn || !pageBtn.isConnected) {
      const spot = site.buttonRow();
      if (!spot) return;                                     // the site has not drawn its buttons yet
      if (!pageBtn) {
        pageBtn = document.createElement('button');
        pageBtn.type = 'button'; pageBtn.id = 'albs-page-btn'; pageBtn.title = 'AniMal Tracker';
        pageBtn.addEventListener('click', e => {
          e.preventDefault(); e.stopPropagation();
          const k = cur;
          if (!k || k.busy) return;
          if (k.state === 'add') saveFields(k, { status: 'PLANNING' }); else openSheet();
        });
      }
      // the Favorite button's shape and size, without its own hover / pressed colours (red)
      pageBtn.className = String(spot.like.className).split(/\s+/)
        .filter(k => k && !/^(hover|focus|active|group-hover|aria-|data-)/.test(k) && !/red|rose|pink/.test(k)).join(' ');
      pageBtn.style.cursor = 'pointer';
      // right after the site's last button (before the views / rating that share the row)
      const kids = [...spot.row.children].filter(k => k !== pageBtn && (k.tagName === 'BUTTON' || k.querySelector('button')));
      const last = kids[kids.length - 1] || spot.like;
      spot.row.insertBefore(pageBtn, last.nextSibling);
    }
    const t = pillText(c, 0);
    if (pageBtn.textContent !== t) pageBtn.textContent = t;
  }
  const pageBtnUp = () => !!(pageBtn && pageBtn.isConnected);

  function render() {
    ensureUi();
    syncPageBtn();
    const c = cur;
    el.pill.hidden = !c || (c.ms !== 'ours' && !sheetOpen) || (pageBtnUp() && !sheetOpen);
    if (c && c.ms !== 'ours') { lastPillText = ''; el.txt.textContent = c.ms === 'theirs' ? 'MAL-Sync is tracking' : 'AniList…'; el.pill.style.setProperty('--c', COLORS.idle); }
    if (c && c.ms === 'ours') {
      el.pill.style.setProperty('--c', COLORS[c.state] || COLORS.load);
      el.pill.classList.toggle('busy', c.state === 'busy');
      const t = pillText(c, Math.round(c.peak * 100));
      if (t !== lastPillText) {
        el.txt.textContent = t; lastPillText = t;
        el.pill.classList.remove('dim');
        clearTimeout(dimTimer);
        if (!(c.overview && c.state === 'add')) dimTimer = setTimeout(() => el.pill.classList.add('dim'), 3000);
      }
    }
    renderAsk();
    if (!c && sheetOpen && view !== 'main') view = 'main';
    if (sheetOpen && view === 'main' && !editing()) renderSheet();
  }
  const editing = () => { const a = root && root.activeElement; return !!(a && /^(INPUT|SELECT)$/.test(a.tagName) && a.type !== 'checkbox'); };

  // "Start reading / watching?"
  let askKey = '';
  function renderAsk() {
    const c = cur;
    const ak = c && c.ms === 'ours' && c.state === 'ask' && !declined(c) && numOf(c) >= 1 && !sheetOpen ? needsAsk(c) : '';
    if (!ak) { el.askc.hidden = true; askKey = ''; return; }
    const key = c.key + '|' + ak;
    el.askc.hidden = false;
    if (key === askKey) return;
    askKey = key;
    const w = W(c);
    const btn = ak === 'again' ? w.again : w.start;
    el.askc.innerHTML = nm('<div class="q">' + esc(btn) + ' ' + esc(titleOf(c)) + '?</div>' +
      '<div class="muted">' + esc(askLine(c, ak)) + ' → ' + esc(ak === 'again' ? w.re : w.doing) + ' once you reach ' + cfg[c.kind] + '%. ' +
      'Nothing changes on AniList before that.</div>' +
      '<div class="two"><button class="btn" data-act="start">' + esc(btn) + '</button><button class="btn sec" data-act="notnow">Not now</button></div>', c);
  }

  /* --- the panel ------------------------------------------------------ */

  function openSheet(v) {
    ensureUi();
    view = v || (cur && cur.why === 'connect' ? 'connect' : cur && cur.why === 'match' ? 'match' : 'main');
    sheetOpen = true;
    el.sheet.hidden = false;
    renderSheet();
    renderAsk();
    if (view === 'match' && !searchRes && cur && cur.series) runSearch(cur.series.title);
    if (alUsed() && signed !== false && !gv('viewer', null)) {
      authed(Q_VIEWER, {}).then(d => { sv('viewer', { name: d.Viewer.name, at: Date.now() }); if (sheetOpen) renderSheet(); }).catch(() => { if (sheetOpen) renderSheet(); });
    }
  }
  function closeSheet() { sheetOpen = false; if (el.sheet) el.sheet.hidden = true; render(); }

  function renderSheet() {
    const html = view === 'connect' ? connectView() : view === 'connectal' ? alView() : view === 'match' ? matchView() : nm(mainView());
    el.sheet.innerHTML = html + '<div class="foot">AniMal Tracker ' + VERSION + '</div>';
  }

  // AniList calls manhwa / manhua "MANGA" and keeps the country apart
  function kindOf(m) {
    if (m.format === 'MANGA') return { KR: 'Manhwa', CN: 'Manhua', TW: 'Manhua' }[m.countryOfOrigin] || 'Manga';
    return m.format ? m.format.replace(/_/g, ' ').toLowerCase().replace(/^\w/, x => x.toUpperCase()).replace(/^Tv/, 'TV').replace(/^Ova/, 'OVA').replace(/^Ona/, 'ONA') : '';
  }
  function sw(k, label) {
    return '<label class="sw"><span>' + label + '</span><input type="checkbox" data-set="' + k + '"' + (cfg[k] ? ' checked' : '') + '></label>';
  }
  function slider(k, label, word) {
    return '<div class="row" style="display:block"><div style="display:flex;justify-content:space-between"><span>' + label + '</span><b class="thr-' + k + '">' +
      cfg[k] + '% ' + word + '</b></div><input type="range" min="50" max="100" step="5" value="' + cfg[k] + '" data-set="' + k + '" data-word="' + word + '"></div>';
  }

  function mainView() {
    const c = cur;
    let h = '';
    if (!c) {
      h += '<div class="head"><div class="grow"><div class="t1">Nothing to track on this page</div><div class="muted">Open ' +
        (site.video ? 'an episode' : 'a chapter') + ' and the AniList line shows up down here.</div></div><button class="x" data-act="close">×</button></div>';
    } else {
      const m = c.media, w = W(c), e = c.entry;
      const color = COLORS[c.state] || COLORS.load;
      h += '<div class="head">';
      h += m && m.coverImage ? '<img class="cover" src="' + esc(m.coverImage.medium) + '" alt="">' : '<div class="cover"></div>';
      h += '<div class="grow">';
      if (m) {
        const total = totalOf(c);
        h += '<a class="t1" href="' + esc(m.siteUrl) + '" target="_blank" rel="noopener">' + esc(titleOf(c)) + '</a>';
        h += '<div class="muted">' + esc([kindOf(m), total ? total + ' ' + w.unit + 's' : 'ongoing', 'matched by ' + c.how].filter(Boolean).join(' · ')) + '</div>';
      } else {
        h += '<div class="t1">' + esc(c.series ? c.series.title : 'Loading...') + '</div>';
        h += '<div class="muted">' + (c.alId ? 'Loading Ani\u2060List...' : 'Not matched to Ani\u2060List yet') + '</div>';
      }
      if (c.series) h += '<button class="link" data-act="match">' + (c.alId ? 'Change match' : 'Pick the Ani\u2060List entry') + '</button>';
      h += '</div><button class="x" data-act="close">×</button></div>';

      h += '<div class="info">';
      if (!c.overview) {
        h += '<div class="row"><span class="k">' + (c.kind === 'anime' ? 'Watching' : 'Reading') + '</span><span class="v">' + esc(c.label || '...') +
          ' · ' + Math.round(c.peak * 100) + '%</span></div>';
      }
      h += '<div class="row"><span class="k">Your ' + mainList(c).name + '</span><span class="v">' +
        (e === undefined ? (mainList(c).signed() === false ? 'not signed in' : '...') : e === null ? 'not on your list'
          : esc(statusName(c.kind, e.status)) + ' · ' + w.u + ' ' + (e.progress || 0) + (m && totalOf(c) ? ' / ' + totalOf(c) : '')) + '</span></div>';
      h += '</div>';
      if (c.ms !== 'ours') {
        h += '<div class="note" style="--c:' + COLORS.idle + '">' + (c.ms === 'theirs' ? 'MAL-Sync is tracking this one, so this script is standing by.'
          : 'Waiting a few seconds to see whether MAL-Sync tracks this one.') + '</div><button class="btn sec" data-act="takeover">Track it here anyway</button>';
      } else {
        h += '<div class="note" style="--c:' + color + '">' + esc(c.note || '') + '</div>';
        h += mainButtons(c);
      }
      if (m && e && c.ms === 'ours') {
        h += '<div class="edit"><label>Status<select data-edit="status">' +
          ['CURRENT', 'PLANNING', 'COMPLETED', 'PAUSED', 'DROPPED', 'REPEATING'].map(s =>
            '<option value="' + s + '"' + (e.status === s ? ' selected' : '') + '>' + esc(statusName(c.kind, s)) + '</option>').join('') +
          '</select></label><label class="n">' + (c.kind === 'anime' ? 'Episode' : 'Chapter') + '<input type="number" min="0" data-edit="progress" value="' + (e.progress || 0) + '"></label>' +
          '<label class="n">Score /100<input type="number" min="0" max="100" data-edit="score" value="' + (e.score || 0) + '"></label></div>';
      }
    }
    const pend = pendingList();
    if (pend.length) {
      h += '<h3>Saved for later</h3><div class="muted">' + pend.map(p => esc(p.title) + ' ' + WORDS[p.kind || 'manga'].u + ' ' + p.n).join('<br>') + '</div>';
      h += '<button class="btn sec" data-act="flush">Sync these now</button>';
    }
    h += '<h3>Settings</h3>';
    h += slider('manga', 'Manga: update at', 'read');
    h += slider('anime', 'Anime: update at', 'watched');
    h += sw('al', 'Update Ani\u2060List');
    h += sw('mal', 'Update MyAnimeList');
    h += sw('malfirst', 'MyAnimeList is the main list');
    h += sw('auto', 'Update AniList by itself');
    h += sw('putback', 'Put back updates made before that point');
    h += sw('standby', 'Stand by while MAL-Sync is tracking');
    h += sw('verify', 'Check that MAL-Sync\'s save arrived');
    h += sw('ask', 'Ask before a series starts');
    h += sw('plan', 'atsu Plan to Read → AniList Planning');
    h += sw('finish', 'Mark Completed at the last one');
    h += '<h3>Accounts</h3>';
    const who = gv('viewer', null);
    if (cfg.mal) {
      h += '<div class="row"><span>MyAnimeList: ' + (malSigned === false ? esc(MAL_SIGNIN) : malSigned ? 'signed in' : 'not checked yet') +
        '</span><button class="link" data-act="connect">' + (malSigned === false ? 'Fix' : 'Check') + '</button></div>';
    }
    if (alUsed()) {
      h += '<div class="row"><span>Ani\u2060List: ' + (signed === false ? esc(loginMsg()) : who ? 'signed in as <b>' + esc(who.name) + '</b>' : signed ? 'signed in' : 'not checked yet') +
        (getToken() ? ' <span class="muted">(token)</span>' : '') + '</span><button class="link" data-act="connectal">' + (signed === false ? 'Fix' : 'Options') + '</button></div>';
    }
    return h;
  }

  function mainButtons(c) {
    if (!c.media) {
      return c.series && !c.alId && c.state !== 'off' ? '<button class="btn" data-act="match">Pick the AniList entry</button>' : '';
    }
    if (c.entry === undefined) return '<button class="btn" data-act="connect">Sign in to AniList</button>';
    if (c.busy) return '<button class="btn" disabled>Updating...</button>';
    const w = W(c);
    if (c.overview) {
      const u0 = gv('undo', null);
      const undoBtn = u0 && u0.mediaId === c.alId && Date.now() - u0.at < 15 * 60000 ? '<button class="btn sec" data-act="undo">Undo the last change</button>' : '';
      if (c.entry) return undoBtn;
      return '<div class="two"><button class="btn" data-act="addplan">Add to Planning</button><button class="btn sec" data-act="addcur">Add as ' + w.doing + '</button></div>' + undoBtn;
    }
    const u = gv('undo', null);
    const canUndo = u && u.mediaId === c.alId && Date.now() - u.at < 15 * 60000;
    const ak = agreed(c) ? '' : askKind(c);
    let h = '';
    if (ak && numOf(c) >= 1) {
      h += '<button class="btn" data-act="start">' + esc(ak === 'again' ? w.again : w.start) + '</button>';
      if (canUndo) h += '<button class="btn sec" data-act="undo">Undo the last change</button>';
      return h;
    }
    if (c.synced && canUndo) {
      return '<div class="two"><button class="btn ok" disabled>✓ Updated</button><button class="btn sec" data-act="undo">Undo</button></div>';
    }
    const plan = makePlan(c, 'manual');
    if (plan.skip) {
      h += '<button class="btn ok" disabled>' + esc(plan.skip) + '</button>';
      if (plan.lower) h += '<button class="btn sec" data-act="set">Set AniList to ' + w.u + ' ' + numOf(c) + ' anyway</button>';
    } else {
      h += '<button class="btn" data-act="sync">' + esc(plan.label) + ' now</button>';
    }
    if (canUndo) h += '<button class="btn sec" data-act="undo">Undo the last change</button>';
    return h;
  }

  function matchView() {
    const s = cur && cur.series;
    if (!s) { view = 'main'; return mainView(); }
    let h = '<div class="head"><div class="grow"><div class="t1">Which AniList entry is this?</div><div class="muted">' + esc(s.title) + ' on ' + esc(location.hostname) +
      '</div></div><button class="x" data-act="close">×</button></div>';
    h += '<div class="two" style="margin-top:10px"><input class="text q" type="search" value="' + esc(searchText || s.title) +
      '" placeholder="Search AniList"><button class="btn" style="width:auto;margin:0;flex:none;min-height:34px" data-act="search">Search</button></div>';
    if (searchRes === 'busy') h += '<div class="muted" style="margin-top:10px">Searching...</div>';
    else if (typeof searchRes === 'string') h += '<div class="note" style="--c:#ff6b6b">' + esc(searchRes) + '</div>';
    else if (searchRes) {
      if (!searchRes.length) h += '<div class="muted" style="margin-top:10px">Nothing found - try another name.</div>';
      searchRes.forEach(m => {
        h += '<button class="res' + (cur.alId === m.id ? ' on' : '') + '" data-act="pick" data-id="' + m.id + '">' +
          '<img src="' + esc(m.coverImage && m.coverImage.medium) + '" alt=""><span class="grow"><b>' + esc(m.title.userPreferred) + '</b><br>' +
          '<span class="muted">' + esc([kindOf(m), m.startDate && m.startDate.year, m.chapters ? m.chapters + ' ch' : m.episodes ? m.episodes + ' ep' : ''].filter(Boolean).join(' · ')) +
          '</span></span></button>';
      });
    }
    h += '<button class="btn sec" data-act="sitematch">Use the automatic match</button>';
    h += '<div class="two"><button class="btn sec" data-act="notrack">Don\'t track this series</button><button class="btn sec" data-act="back">Back</button></div>';
    return h;
  }

  function connectView() {
    const L = cur && cur.alId ? mainList(cur) : (malMain() ? ML : AL);
    if (L !== ML) return alView();
    let h = '<div class="head"><div class="grow"><div class="t1">MyAnimeList account</div><div class="muted">Normally there is nothing to set up.</div></div>' +
      '<button class="x" data-act="close">×</button></div>';
    h += '<div class="note" style="--c:' + (malSigned === false ? COLORS.warn : COLORS.ok) + '">' + (malSigned === false ? esc(MAL_SIGNIN) + '.' : malSigned ? 'Signed in.' : 'Not checked yet.') + '</div>';
    h += '<div class="muted" style="margin-top:10px">This script uses the MyAnimeList sign-in of this browser. Open myanimelist.net, sign in, then press Check again.</div>';
    h += '<div class="two"><a class="btn" href="' + MAL + '/login.php" target="_blank" rel="noopener">Open myanimelist.net</a><button class="btn sec" data-act="recheck">Check again</button></div>';
    if (alUsed()) h += '<button class="btn sec" data-act="connectal">Ani\u2060List account</button>';
    h += '<button class="btn sec" data-act="back">Back</button>';
    return h;
  }

  function alView() {
    let h = '<div class="head"><div class="grow"><div class="t1">Ani\u2060List account</div><div class="muted">Normally there is nothing to set up.</div></div>' +
      '<button class="x" data-act="close">×</button></div>';
    h += '<div class="note" style="--c:' + (signed === false ? COLORS.warn : COLORS.ok) + '">' +
      (signed === false ? esc(loginMsg()) + '.' : 'Signed in' + (gv('viewer', null) ? ' as ' + esc(gv('viewer', null).name) : '') + '.') + '</div>';
    h += '<div class="muted" style="margin-top:10px">This script uses the Ani\u2060List sign-in of this browser. Open anilist.co, sign in, then press Check again.</div>';
    h += '<div class="two"><a class="btn" href="' + SITE + '/login" target="_blank" rel="noopener">Open anilist.co</a><button class="btn sec" data-act="recheck">Check again</button></div>';
    h += '<h3>Or use an API token</h3><div class="muted">Only if the sign-in way does not work for you.</div>' +
      '<input class="text tok" style="margin-top:6px" placeholder="Ani\u2060List access token">' +
      '<div class="two"><button class="btn sec" data-act="savetok">Save token</button>' +
      (gv('token', '') ? '<button class="btn sec" data-act="droptok">Remove token</button>' : '') + '</div>';
    h += '<button class="btn sec" data-act="back">Back</button>';
    return h;
  }

  async function runSearch(text) {
    searchText = text;
    searchRes = 'busy'; renderSheet();
    try { searchRes = await searchAl(text, cur ? cur.kind : (site.video ? 'anime' : 'manga')); } catch (e) { searchRes = e.message; }
    if (sheetOpen && view === 'match') renderSheet();
  }

  function recheck() {
    signed = null; csrf = ''; sv('session', null); sv('viewer', null); sv('tokenBad', false);
    const done = () => { if (sheetOpen) renderSheet(); };
    if (view !== 'connectal' && (cur && cur.alId ? mainList(cur) : (malMain() ? ML : AL)) === ML) {
      malSigned = null;
      // any edit form answers "signed in or not"; nothing is changed by reading it
      (cur && cur.alId ? loadEntry(cur) : malLoad('manga', 2)).then(() => { done(); flushPending(true); }, e => { if (e.code !== 'token') toast(esc(e.message)); done(); });
      return;
    }
    authed(Q_VIEWER, {}).then(d => {
      sv('viewer', { name: d.Viewer.name, at: Date.now() });
      if (cur && cur.alId) loadEntry(cur).then(done, done); else done();
      flushPending(true);
    }).catch(e => { if (e.code !== 'token') toast(esc(e.message)); done(); });
  }

  function onClick(e) {
    const b = e.target.closest('[data-act]');
    if (!b) return;
    const act = b.dataset.act, c = cur;
    const again = () => { if (sheetOpen) renderSheet(); };
    switch (act) {
      case 'close': closeSheet(); return;
      case 'takeover': if (c) { c.acted = true; takeOver(c); } break;
      case 'addplan': if (c) saveFields(c, { status: 'PLANNING' }).then(again); break;
      case 'addcur': if (c) saveFields(c, { status: 'CURRENT' }).then(again); break;
      case 'start': if (c) doStart(c).then(again); break;
      case 'notnow': if (c) { c.acted = true; setDeclined(c, true); refreshPlan(c); } return;
      case 'sync': if (c) doSync(c, 'manual').then(again); break;
      case 'set': if (c) doSync(c, 'manual', 'set').then(again); break;
      case 'undo': undo().then(again); break;
      case 'match': view = 'match'; searchRes = null; searchText = ''; renderSheet(); if (c && c.series) runSearch(c.series.title); return;
      case 'search': runSearch(root.querySelector('.q').value); return;
      case 'pick': setMatch(+b.dataset.id); return;
      case 'sitematch': setMatch(0); return;
      case 'notrack': setMatch(-1); return;
      case 'back': view = 'main'; break;
      case 'connect': view = 'connect'; break;
      case 'connectal': view = 'connectal'; break;
      case 'recheck': recheck(); break;
      case 'savetok':
        if (saveToken(root.querySelector('.tok').value)) { toast('Token saved.'); recheck(); } else toast('That does not look like an Ani\u2060List token.');
        break;
      case 'droptok': sv('token', ''); recheck(); break;
      case 'flush': flushPending(true); break;
    }
    if (sheetOpen) renderSheet();
  }

  function setMatch(id) {
    const c = cur;
    if (!c || !c.series) return;
    const map = gv('map', {}) || {};
    if (id) map[c.series.key] = id; else delete map[c.series.key];
    sv('map', map);
    const f = gv('found', {}) || {};
    delete f[c.series.key]; sv('found', f);
    Object.assign(c, { alId: 0, media: null, entry: undefined, synced: false, autoTried: false });
    view = 'main'; searchRes = null;
    matchAndLoad(c).then(() => { if (sheetOpen) renderSheet(); }).catch(e => setState(c, 'err', e.message));
    renderSheet();
  }

  function onChange(e) {
    const t = e.target, c = cur;
    const ed = t.dataset && t.dataset.edit;
    if (ed && c && c.entry) {
      const again = () => { if (sheetOpen) renderSheet(); };
      if (ed === 'status') saveFields(c, { status: t.value }).then(again);
      if (ed === 'progress') saveFields(c, { progress: Math.max(0, parseInt(t.value, 10) || 0) }).then(again);
      if (ed === 'score') saveFields(c, { scoreRaw: Math.min(100, Math.max(0, parseInt(t.value, 10) || 0)) }).then(again);
      return;
    }
    const k = t.dataset && t.dataset.set;
    if (!k) return;
    if (k === 'manga' || k === 'anime') cfg[k] = +t.value; else cfg[k] = !!t.checked;
    saveCfg();
    if ((k === 'mal' || k === 'al' || k === 'malfirst') && cur && cur.alId) {       // another main list: look the series up there
      Object.assign(cur, { entry: undefined, base: undefined, synced: false });
      loadEntry(cur).then(() => { if (sheetOpen) renderSheet(); }, () => {});
    }
    if (cur && cur.media) refreshPlan(cur); else render();
  }
  function onInput(e) {
    const k = e.target.dataset && e.target.dataset.set;
    if (k === 'manga' || k === 'anime') {
      const t = root.querySelector('.thr-' + k);
      if (t) t.textContent = e.target.value + '% ' + e.target.dataset.word;
    }
  }

  let toastTimer = 0;
  function toast(html, withUndo) {
    ensureUi();
    html = nm(html);
    el.toast.innerHTML = '<span>' + html + '</span>' + (withUndo ? '<button class="btn sec">Undo</button>' : '');
    el.toast.hidden = false;
    if (withUndo) el.toast.querySelector('button').addEventListener('click', () => undo().then(() => { if (sheetOpen) renderSheet(); }));
    clearTimeout(toastTimer);
    toastTimer = setTimeout(hideToast, withUndo ? 8000 : 5000);
  }
  function hideToast() { if (el.toast) el.toast.hidden = true; }

  /* ------------------------------------------------------------------ */
  /*  Main loop                                                          */
  /* ------------------------------------------------------------------ */

  let lastPath = '';
  function tick() {
    if (document.hidden && !cur && !site.here()) return;      // hidden and nothing open: nothing to do
    if (ATSU && location.pathname !== lastPath) {
      lastPath = location.pathname;
      const m = /^\/manga\/([^/]+)\/?$/.exec(lastPath);
      ov = null;
      if (m && cfg.plan) ovOpen(decodeURIComponent(m[1]));
    }
    const p = site.here() || (site.overview ? site.overview() : null);
    if (!p) { if (cur) { leave(cur); cur = null; seq++; render(); } return; }
    if (!cur || cur.key !== p.key) { leave(cur); openItem(p); }
    const c = cur;
    if (c.overview) {
      // a series page: only the button. It hides when MAL-Sync has its own panel there.
      const theirs = cfg.standby && !c.acted && !!document.querySelector('#malp, #mal-sync > *');
      if (theirs !== (c.ms === 'theirs')) { c.ms = theirs ? 'theirs' : 'ours'; render(); }
      else if (site.buttonRow && !pageBtnUp() && c.ms === 'ours') render();
      if (host && !host.isConnected) ensureUi();
      return;
    }
    const settled = c.synced || c.state === 'off' || (c.ms === 'theirs' && (c.verified || !cfg.verify));
    const v = settled ? c.pct : site.measure(c);
    // the bar keeps the furthest spot, except in a watch-together room before the update point: a reload there starts
    // the player near the end for a moment, so the bar shows where the video is now
    const follow = !!c.room && !settled && c.peak * 100 + 1e-9 < cfg[c.kind];
    if (Math.abs(v - c.pct) > 0.004 || v > c.peak || (follow && v !== c.peak)) {
      c.pct = v;
      const next = follow ? v : Math.max(c.peak, v);
      const moved = Math.round(next * 100) !== Math.round(c.peak * 100);
      c.peak = next;
      if (moved) render();
    }
    const now = Date.now(), reached = c.peak * 100 + 1e-9 >= cfg[c.kind];
    if (cfg.standby && !c.acted && c.ms !== 'theirs' && msAlive()) { c.ms = 'theirs'; render(); }
    if (c.ms === 'wait' && now - c.openedAt > GRACE) takeOver(c);
    if (c.ms === 'theirs' && cfg.verify && cfg.auto && !c.verified && c.series && reached) {
      if (!c.verifyAt) c.verifyAt = now + VERIFY_AFTER;
      else if (now >= c.verifyAt) { c.verified = true; verify(c); }
    }
    if (cfg.putback && mainList(c) === AL && c.ms === 'ours' && !reached && !c.synced && !c.busy && !c.guardOff && c.media && c.entry !== undefined && c.base !== undefined && numOf(c) >= 1 && c.guardN < 9) {
      const fl = document.querySelector('#flashinfo-div .flash .undoButton');     // MAL-Sync's "updated - undo" note
      if (fl && fl !== c.seenFlash) { c.seenFlash = fl; c.guardAt = Math.min(c.guardAt, now + 1500); }
      if (now >= c.guardAt) { c.guardN++; c.guardAt = now + (GUARD[c.guardN] || 120000); guardCheck(c); }
    }
    if (c.ms === 'ours' && cfg.auto && !c.autoTried && !c.synced && !c.busy && c.media && reached) {
      if (c.entry === undefined) { c.autoTried = true; addPending(c); refreshPlan(c); }
      else if (!needsAsk(c)) { c.autoTried = true; doSync(c, 'auto'); }
      // else: the question is still open; a yes later sends it
    }
    if (host && !host.isConnected) ensureUi();
  }

  // AniMal Tracker used to be "AniList Backup Sync". Tampermonkey keeps a renamed script as a second one, and both
  // running would track everything twice: say so once per page.
  setTimeout(() => {
    if (document.querySelector('anilist-backup-sync')) {
      toast('The old script "Ani\u2060List Backup Sync" is still switched on. Remove it in Tampermonkey: AniMal Tracker replaces it.');
    }
  }, 6000);

  setInterval(tick, 500);
  if (!site.video) {
    let scrollWait = 0;
    window.addEventListener('scroll', () => {
      if (cur && !scrollWait) scrollWait = setTimeout(() => { scrollWait = 0; tick(); }, 150);
    }, { passive: true, capture: true });
    window.addEventListener('hashchange', tick);
  }
  if (ATSU) {
    document.addEventListener('click', e => {
      const o = ov;
      if (!o || e.target === host) return;
      [1200, 4000, 10000].forEach(ms => setTimeout(() => ovCheck(o), ms));
    }, true);
  }
  document.addEventListener('visibilitychange', () => { if (!document.hidden) flushPending(false); });
  window.addEventListener('pagehide', () => leave(cur));
  window.addEventListener('online', () => flushPending(false));
  setInterval(() => { if (!document.hidden) flushPending(false); }, 2 * 60000);
  setTimeout(() => flushPending(false), 3000);
  tick();

  if (typeof GM_registerMenuCommand === 'function') {
    GM_registerMenuCommand('AniMal Tracker: open panel', () => openSheet('main'));
    GM_registerMenuCommand('AniMal Tracker: send saved items now', () => flushPending(true));
  }
})();
