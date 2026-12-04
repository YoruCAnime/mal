// ==UserScript==
// @name         MAL AniList Look
// @namespace    yoruc.mal.anilistlook
// @author       YoruC
// @version      1.2.2
// @updateURL    https://raw.githubusercontent.com/YoruCAnime/mal/main/myanimelist/mal-anilist-look.user.js
// @downloadURL  https://raw.githubusercontent.com/YoruCAnime/mal/main/myanimelist/mal-anilist-look.user.js
// @description  MyAnimeList in AniList's design: navy / blue colours, one slim top bar that slides away while you scroll, rounded cards, bigger clean text, profile tabs. Only the look changes: every MAL page, button and feature stays. Colours are made from MAL's own dark stylesheet and kept, so pages open in the new look at once.
// @match        https://myanimelist.net/*
// @match        https://anilist.co/*
// @grant        GM_getValue
// @grant        GM_setValue
// @grant        unsafeWindow
// @run-at       document-start
// ==/UserScript==
// BUILT by _dev\look\build.py from _dev\look\src. Do not edit by hand.
(function () {
  'use strict';
  // ---------- recolour: MAL's dark stylesheet -> AniList's navy / blue ----------
  // Takes the text of MAL's dark-*.css and returns ONLY the colour declarations, re-tinted, under stronger
  // selectors (html.dark-mode ...), so the result wins over MAL's own rules wherever it sits in the page.
  const RECOLOR_VERSION = 4;

  // grey level (0-255) -> AniList navy ramp
  const RAMP = [
    [0, 6, 12, 19], [18, 11, 22, 34], [24, 15, 27, 41], [36, 21, 31, 46], [53, 26, 39, 56], [65, 33, 48, 68],
    [102, 71, 91, 114], [119, 92, 114, 138], [163, 133, 150, 165], [187, 146, 162, 179], [224, 159, 173, 189],
    [240, 205, 213, 222], [255, 237, 241, 245],
  ];
  const BLUES = {
    'abc4ed': '3db4f2', '4f74c8': '3db4f2', '6a8fe3': '5cc3f7', '5676c2': '3db4f2', '799ef3': '6fcaf8',
    '4065ba': '2b9fdd', '2e51a2': '2b9fdd', '2d4276': '3d8ee0', '1d439b': '2b9fdd', '8baaf0': '6fcaf8',
  };

  function ramp(g) {
    for (let i = 1; i < RAMP.length; i++) {
      const a = RAMP[i - 1], b = RAMP[i];
      if (g <= b[0]) {
        const t = (g - a[0]) / (b[0] - a[0]);
        return [1, 2, 3].map(k => Math.round(a[k] + (b[k] - a[k]) * t));
      }
    }
    return [237, 241, 245];
  }

  function hslToRgb(h, s, l) {
    const f = n => {
      const k = (n + h / 30) % 12, a = s * Math.min(l, 1 - l);
      return Math.round(255 * (l - a * Math.max(-1, Math.min(k - 3, 9 - k, 1))));
    };
    return [f(0), f(8), f(4)];
  }

  // [r,g,b] -> [r,g,b] or null when the colour stays as it is
  function mapRgb(r, g, b) {
    const mx = Math.max(r, g, b), mn = Math.min(r, g, b);
    if (mx - mn <= 18) return ramp(Math.round((r + g + b) / 3));
    const hex = ((1 << 24) | (r << 16) | (g << 8) | b).toString(16).slice(1);
    if (BLUES[hex]) { const v = parseInt(BLUES[hex], 16); return [v >> 16, (v >> 8) & 255, v & 255]; }
    const l = (mx + mn) / 510, d = (mx - mn) / 255;
    const s = d / (1 - Math.abs(2 * l - 1) || 1);
    let h;
    if (mx === r) h = ((g - b) / (mx - mn)) % 6; else if (mx === g) h = (b - r) / (mx - mn) + 2; else h = (r - g) / (mx - mn) + 4;
    h = (h * 60 + 360) % 360;
    if (h >= 208 && h <= 245 && s >= 0.2) {                 // MAL's royal blues -> AniList's sky blue
      if (l < 0.3) return hslToRgb(212, Math.min(s, 0.5), l);   // dark blue backgrounds stay calm
      return hslToRgb(201, Math.max(s, 0.8), Math.min(l, 0.68));
    }
    return null;
  }

  const hex2 = v => (v < 16 ? '0' : '') + v.toString(16);
  const COLOR_RE = /url\([^)]*\)|#([0-9a-fA-F]{3,8})\b|rgba?\(\s*(\d+)\s*,\s*(\d+)\s*,\s*(\d+)\s*(?:,\s*([\d.]+)\s*)?\)|\b(white|black)\b/g;

  function mapValue(val) {
    let changed = false;
    const out = val.replace(COLOR_RE, (m, hx, r, g, b, a, word) => {
      if (m.charCodeAt(0) === 117) return m;          // url(...): never touch file names
      let rgb, alpha = null;
      if (word) rgb = word === 'white' ? [255, 255, 255] : [0, 0, 0];
      else if (hx) {
        if (hx.length === 3 || hx.length === 4) {
          rgb = [0, 1, 2].map(i => parseInt(hx[i] + hx[i], 16));
          if (hx.length === 4) alpha = parseInt(hx[3] + hx[3], 16) / 255;
        } else if (hx.length === 6 || hx.length === 8) {
          rgb = [0, 2, 4].map(i => parseInt(hx.substr(i, 2), 16));
          if (hx.length === 8) alpha = parseInt(hx.substr(6, 2), 16) / 255;
        } else return m;
      } else { rgb = [+r, +g, +b]; if (a !== undefined) alpha = +a; }
      const n = mapRgb(rgb[0], rgb[1], rgb[2]);
      if (!n) return m;
      changed = true;
      if (alpha !== null) return 'rgba(' + n[0] + ',' + n[1] + ',' + n[2] + ',' + (Math.round(alpha * 100) / 100) + ')';
      return '#' + hex2(n[0]) + hex2(n[1]) + hex2(n[2]);
    });
    return changed ? out : null;
  }

  const PROP_RE = /^(?:color|background|background-color|background-image|border(?:-(?:top|right|bottom|left))?(?:-color)?|outline(?:-color)?|box-shadow|text-shadow|fill|stroke|caret-color|text-decoration(?:-color)?|column-rule(?:-color)?|scrollbar-color)$/;

  function splitTop(s, ch) {           // split on ch outside ( ) and quotes
    const out = []; let depth = 0, q = '', start = 0;
    for (let i = 0; i < s.length; i++) {
      const c = s[i];
      if (q) { if (c === q && s[i - 1] !== '\\') q = ''; continue; }
      if (c === '"' || c === "'") q = c;
      else if (c === '(') depth++;
      else if (c === ')') depth--;
      else if (c === ch && depth === 0) { out.push(s.slice(start, i)); start = i + 1; }
    }
    out.push(s.slice(start));
    return out;
  }

  function boost(sel) {
    return splitTop(sel, ',').map(s => {
      s = s.trim();
      if (!s) return '';
      if (s.startsWith('.dark-mode')) return 'html' + s;
      if (/^(html|:root)/.test(s)) return s;
      return 'html ' + s;
    }).filter(Boolean).join(',');
  }

  function recolorBlock(css, base, out) {
    let i = 0; const n = css.length;
    while (i < n) {
      const open = css.indexOf('{', i);
      if (open < 0) break;
      let head = css.slice(i, open).trim();
      const semi = head.lastIndexOf(';');           // "@charset ...;" before a rule
      if (semi >= 0) head = head.slice(semi + 1).trim();
      let depth = 1, j = open + 1;
      while (j < n && depth) { const c = css.charCodeAt(j); if (c === 123) depth++; else if (c === 125) depth--; j++; }
      const body = css.slice(open + 1, j - 1);
      i = j;
      if (head[0] === '@') {
        if (/^@(media|supports)/.test(head)) {
          const inner = [];
          recolorBlock(body, base, inner);
          if (inner.length) out.push(head + '{' + inner.join('') + '}');
        }
        continue;                                   // fonts, keyframes, -moz-document: nothing to tint
      }
      if (body.indexOf('#') < 0 && body.indexOf('rgb') < 0 && body.indexOf('white') < 0 && body.indexOf('black') < 0) continue;
      const decls = [];
      for (const d of splitTop(body, ';')) {
        const c = d.indexOf(':');
        if (c < 0) continue;
        const prop = d.slice(0, c).trim().toLowerCase();
        if (!PROP_RE.test(prop)) continue;
        let val = d.slice(c + 1).trim();
        if (val.indexOf('var(--fa') >= 0) continue;
        let nv = mapValue(val);
        if (nv === null) continue;
        if (nv.indexOf('url(') >= 0) {
          nv = nv.replace(/url\(\s*(['"]?)(?!data:|https?:|\/\/)([^)'"]+)\1\s*\)/g, (m, q, u) => {
            try { return 'url(' + new URL(u, base).href + ')'; } catch (e) { return m; }
          });
        }
        decls.push(prop + ':' + nv);
      }
      if (decls.length) out.push(boost(head) + '{' + decls.join(';') + '}');
    }
  }

  function recolor(css, base) {
    css = css.replace(/\/\*[\s\S]*?\*\//g, '');
    const out = [];
    recolorBlock(css, base, out);
    return out.join('\n');
  }

  const LOOK_CSS = `@font-face { font-family: 'Verdana'; font-style: normal; font-weight: 100 900; font-display: swap; src: url(https://fonts.gstatic.com/s/roboto/v51/KFO7CnqEu92Fr1ME7kSn66aGLdTylUAMa3yUBA.woff2) format('woff2'); unicode-range: U+0000-00FF, U+0131, U+0152-0153, U+02BB-02BC, U+02C6, U+02DA, U+02DC, U+0304, U+0308, U+0329, U+2000-206F, U+20AC, U+2122, U+2191, U+2193, U+2212, U+2215, U+FEFF, U+FFFD; size-adjust: 106%; }
  @font-face { font-family: 'Verdana'; font-style: normal; font-weight: 100 900; font-display: swap; src: url(https://fonts.gstatic.com/s/roboto/v51/KFO7CnqEu92Fr1ME7kSn66aGLdTylUAMa3KUBGEe.woff2) format('woff2'); unicode-range: U+0100-02BA, U+02BD-02C5, U+02C7-02CC, U+02CE-02D7, U+02DD-02FF, U+1D00-1DBF, U+1E00-1E9F, U+1EF2-1EFF, U+2020, U+20A0-20AB, U+20AD-20C0, U+2113, U+2C60-2C7F, U+A720-A7FF; size-adjust: 106%; }
  @font-face { font-family: 'Verdana'; font-style: italic; font-weight: 100 900; font-display: swap; src: url(https://fonts.gstatic.com/s/roboto/v51/KFOKCnqEu92Fr1Mu53ZEC9_Vu3r1gIhOszmOClHrs6ljXfMMLoHQuAj-kw.woff2) format('woff2'); unicode-range: U+0000-00FF, U+0131, U+0152-0153, U+02BB-02BC, U+02C6, U+02DA, U+02DC, U+0304, U+0308, U+0329, U+2000-206F, U+20AC, U+2122, U+2191, U+2193, U+2212, U+2215, U+FEFF, U+FFFD; size-adjust: 106%; }
  @font-face { font-family: 'Verdana'; font-style: italic; font-weight: 100 900; font-display: swap; src: url(https://fonts.gstatic.com/s/roboto/v51/KFOKCnqEu92Fr1Mu53ZEC9_Vu3r1gIhOszmOClHrs6ljXfMMLoHQuAb-k2Qn.woff2) format('woff2'); unicode-range: U+0100-02BA, U+02BD-02C5, U+02C7-02CC, U+02CE-02D7, U+02DD-02FF, U+1D00-1DBF, U+1E00-1E9F, U+1EF2-1EFF, U+2020, U+20A0-20AB, U+20AD-20C0, U+2113, U+2C60-2C7F, U+A720-A7FF; size-adjust: 106%; }
  @font-face { font-family: 'Arial'; font-style: normal; font-weight: 100 900; font-display: swap; src: url(https://fonts.gstatic.com/s/roboto/v51/KFO7CnqEu92Fr1ME7kSn66aGLdTylUAMa3yUBA.woff2) format('woff2'); unicode-range: U+0000-00FF, U+0131, U+0152-0153, U+02BB-02BC, U+02C6, U+02DA, U+02DC, U+0304, U+0308, U+0329, U+2000-206F, U+20AC, U+2122, U+2191, U+2193, U+2212, U+2215, U+FEFF, U+FFFD; }
  @font-face { font-family: 'Arial'; font-style: normal; font-weight: 100 900; font-display: swap; src: url(https://fonts.gstatic.com/s/roboto/v51/KFO7CnqEu92Fr1ME7kSn66aGLdTylUAMa3KUBGEe.woff2) format('woff2'); unicode-range: U+0100-02BA, U+02BD-02C5, U+02C7-02CC, U+02CE-02D7, U+02DD-02FF, U+1D00-1DBF, U+1E00-1E9F, U+1EF2-1EFF, U+2020, U+20A0-20AB, U+20AD-20C0, U+2113, U+2C60-2C7F, U+A720-A7FF; }
  @font-face { font-family: 'Arial'; font-style: italic; font-weight: 100 900; font-display: swap; src: url(https://fonts.gstatic.com/s/roboto/v51/KFOKCnqEu92Fr1Mu53ZEC9_Vu3r1gIhOszmOClHrs6ljXfMMLoHQuAj-kw.woff2) format('woff2'); unicode-range: U+0000-00FF, U+0131, U+0152-0153, U+02BB-02BC, U+02C6, U+02DA, U+02DC, U+0304, U+0308, U+0329, U+2000-206F, U+20AC, U+2122, U+2191, U+2193, U+2212, U+2215, U+FEFF, U+FFFD; }
  @font-face { font-family: 'Arial'; font-style: italic; font-weight: 100 900; font-display: swap; src: url(https://fonts.gstatic.com/s/roboto/v51/KFOKCnqEu92Fr1Mu53ZEC9_Vu3r1gIhOszmOClHrs6ljXfMMLoHQuAb-k2Qn.woff2) format('woff2'); unicode-range: U+0100-02BA, U+02BD-02C5, U+02C7-02CC, U+02CE-02D7, U+02DD-02FF, U+1D00-1DBF, U+1E00-1E9F, U+1EF2-1EFF, U+2020, U+20A0-20AB, U+20AD-20C0, U+2113, U+2C60-2C7F, U+A720-A7FF; }
  @font-face { font-family: 'Roboto'; font-style: normal; font-weight: 100 900; font-display: swap; src: url(https://fonts.gstatic.com/s/roboto/v51/KFO7CnqEu92Fr1ME7kSn66aGLdTylUAMa3yUBA.woff2) format('woff2'); unicode-range: U+0000-00FF, U+0131, U+0152-0153, U+02BB-02BC, U+02C6, U+02DA, U+02DC, U+0304, U+0308, U+0329, U+2000-206F, U+20AC, U+2122, U+2191, U+2193, U+2212, U+2215, U+FEFF, U+FFFD; }
  @font-face { font-family: 'Roboto'; font-style: normal; font-weight: 100 900; font-display: swap; src: url(https://fonts.gstatic.com/s/roboto/v51/KFO7CnqEu92Fr1ME7kSn66aGLdTylUAMa3KUBGEe.woff2) format('woff2'); unicode-range: U+0100-02BA, U+02BD-02C5, U+02C7-02CC, U+02CE-02D7, U+02DD-02FF, U+1D00-1DBF, U+1E00-1E9F, U+1EF2-1EFF, U+2020, U+20A0-20AB, U+20AD-20C0, U+2113, U+2C60-2C7F, U+A720-A7FF; }
  @font-face { font-family: 'Roboto'; font-style: italic; font-weight: 100 900; font-display: swap; src: url(https://fonts.gstatic.com/s/roboto/v51/KFOKCnqEu92Fr1Mu53ZEC9_Vu3r1gIhOszmOClHrs6ljXfMMLoHQuAj-kw.woff2) format('woff2'); unicode-range: U+0000-00FF, U+0131, U+0152-0153, U+02BB-02BC, U+02C6, U+02DA, U+02DC, U+0304, U+0308, U+0329, U+2000-206F, U+20AC, U+2122, U+2191, U+2193, U+2212, U+2215, U+FEFF, U+FFFD; }
  @font-face { font-family: 'Roboto'; font-style: italic; font-weight: 100 900; font-display: swap; src: url(https://fonts.gstatic.com/s/roboto/v51/KFOKCnqEu92Fr1Mu53ZEC9_Vu3r1gIhOszmOClHrs6ljXfMMLoHQuAb-k2Qn.woff2) format('woff2'); unicode-range: U+0100-02BA, U+02BD-02C5, U+02C7-02CC, U+02CE-02D7, U+02DD-02FF, U+1D00-1DBF, U+1E00-1E9F, U+1EF2-1EFF, U+2020, U+20A0-20AB, U+20AD-20C0, U+2113, U+2C60-2C7F, U+A720-A7FF; }
  @font-face { font-family: 'Avenir'; font-style: normal; font-weight: 100 900; font-display: swap; src: url(https://fonts.gstatic.com/s/overpass/v19/qFdH35WCmI96Ajtm81GlU9s.woff2) format('woff2'); unicode-range: U+0000-00FF, U+0131, U+0152-0153, U+02BB-02BC, U+02C6, U+02DA, U+02DC, U+0304, U+0308, U+0329, U+2000-206F, U+20AC, U+2122, U+2191, U+2193, U+2212, U+2215, U+FEFF, U+FFFD; }
  @font-face { font-family: 'Avenir'; font-style: normal; font-weight: 100 900; font-display: swap; src: url(https://fonts.gstatic.com/s/overpass/v19/qFdH35WCmI96Ajtm81GrU9vyww.woff2) format('woff2'); unicode-range: U+0100-02BA, U+02BD-02C5, U+02C7-02CC, U+02CE-02D7, U+02DD-02FF, U+1D00-1DBF, U+1E00-1E9F, U+1EF2-1EFF, U+2020, U+20A0-20AB, U+20AD-20C0, U+2113, U+2C60-2C7F, U+A720-A7FF; }
  @font-face { font-family: 'Overpass'; font-style: normal; font-weight: 100 900; font-display: swap; src: url(https://fonts.gstatic.com/s/overpass/v19/qFdH35WCmI96Ajtm81GlU9s.woff2) format('woff2'); unicode-range: U+0000-00FF, U+0131, U+0152-0153, U+02BB-02BC, U+02C6, U+02DA, U+02DC, U+0304, U+0308, U+0329, U+2000-206F, U+20AC, U+2122, U+2191, U+2193, U+2212, U+2215, U+FEFF, U+FFFD; }
  @font-face { font-family: 'Overpass'; font-style: normal; font-weight: 100 900; font-display: swap; src: url(https://fonts.gstatic.com/s/overpass/v19/qFdH35WCmI96Ajtm81GrU9vyww.woff2) format('woff2'); unicode-range: U+0100-02BA, U+02BD-02C5, U+02C7-02CC, U+02CE-02D7, U+02DD-02FF, U+1D00-1DBF, U+1E00-1E9F, U+1EF2-1EFF, U+2020, U+20A0-20AB, U+20AD-20C0, U+2113, U+2C60-2C7F, U+A720-A7FF; }
  html.mal-al {
  --bg: #0b1622; --fg: #151f2e; --fg2: #1a2738; --nav: #152232; --line: #1f2d40;
  --text: #9fadbd; --dim: #728aa1; --bright: #edf1f5; --blue: #3db4f2; --blue2: #6fcaf8;
  --red: #e85d75; --green: #7bd555; --orange: #f79a63;
  --r: 4px; --shadow: 0 14px 30px rgba(0, 5, 15, .15), 0 4px 4px rgba(0, 5, 15, .05);
  --head: Overpass, Roboto, -apple-system, 'Segoe UI', Helvetica, Arial, sans-serif;
  --body: Verdana, Roboto, -apple-system, 'Segoe UI', Helvetica, sans-serif;
  background: var(--bg);
  scrollbar-color: #2b3d55 var(--bg);
  }
  html.mal-al body:not(.ownlist) {
  background: var(--bg); color: var(--text); font-family: var(--body);
  -webkit-font-smoothing: antialiased; text-rendering: optimizeLegibility;
  }
  html.mal-al ::selection { background: rgba(61, 180, 242, .35); color: #fff; }
  html.mal-al ::-webkit-scrollbar { width: 10px; height: 10px; }
  html.mal-al ::-webkit-scrollbar-track { background: var(--bg); }
  html.mal-al ::-webkit-scrollbar-thumb { background: #223248; border-radius: 6px; border: 2px solid var(--bg); }
  html.mal-al ::-webkit-scrollbar-thumb:hover { background: #2f4563; }
  html.mal-al body:not(.ownlist) :is(h1, h2, h3, h4, h5, .h1, .h1 :is(span, strong, p, a), .widget-header, .normal_header, #nav > li > a, .malal-tabs a, #horiznav_nav a) { font-family: var(--head); }
  html.mal-al body:not(.ownlist) a { color: var(--blue); transition: color .15s; }
  html.mal-al body:not(.ownlist) a:hover { color: var(--blue2); text-decoration: none; }
  html.mal-al body:not(.ownlist) :is(a:visited) { color: var(--blue); }
  html.mal-al img { image-rendering: auto; }
  html.mal-al body:not(.ownlist) #myanimelist .wrapper { background: transparent; box-shadow: none; border: 0; padding-top: 60px; }
  html.mal-al body:not(.ownlist) #contentWrapper { background: transparent; border: 0; box-shadow: none; padding-bottom: 30px; }
  html.mal-al body:not(.ownlist) #content { background: transparent; border: 0; padding: 14px 0 0; }
  html.mal-al .ad-skin-side-outer, html.mal-al .header-mini-banner, html.mal-al [id^="D_"][class*="ad-sas"]:empty { display: none !important; }
  html.mal-al body:not(.ownlist)::before {
  content: ''; position: fixed; top: 0; left: 0; right: 0; height: 60px; background: var(--nav); z-index: 990;
  transition: transform .25s ease; will-change: transform;
  }
  html.mal-al body:not(.ownlist) #headerSmall {
  position: fixed; top: 0; left: 50%; margin-left: -530px; width: 1060px; height: 60px; padding: 0; background-color: transparent; background-position: 0 14px;
  z-index: 995; transition: transform .25s ease; border: 0; box-shadow: none;
  }
  html.mal-al body:not(.ownlist) #headerSmall .link-mal-logo { margin: 12px 0 0 0; opacity: .95; }
  html.mal-al body:not(.ownlist) #headerSmall #header-menu { top: 15px; right: 0; }
  html.mal-al body:not(.ownlist) #header-menu .border { visibility: hidden; width: 6px; }
  html.mal-al body:not(.ownlist) #header-menu .header-menu-unit > a,
  html.mal-al body:not(.ownlist) #header-menu .header-profile-link { color: var(--text); }
  html.mal-al body:not(.ownlist) #header-menu .header-menu-unit > a:hover { color: var(--bright); }
  html.mal-al body:not(.ownlist) #header-menu .header-menu-dropdown {
  background: var(--fg); border: 0; border-radius: 6px; box-shadow: var(--shadow), 0 0 0 1px rgba(255, 255, 255, .03);
  }
  html.mal-al body:not(.ownlist) #header-menu .header-menu-dropdown a { color: var(--text); }
  html.mal-al body:not(.ownlist) #header-menu .header-menu-dropdown li a:hover { background: var(--fg2); color: var(--blue); }
  html.mal-al body:not(.ownlist) #header-menu .header-menu-login > .btn-mal-service { display: none; }
  html.mal-al body:not(.ownlist) #header-menu .header-menu-login { width: auto; }
  html.mal-al body:not(.ownlist) #menu {
  position: fixed; top: 0; left: 50%; margin-left: -334px; width: 604px; height: 60px; background-color: transparent;
  z-index: 996; transition: transform .25s ease; border: 0; box-shadow: none;
  }
  html.malal-navhide.mal-al body:not(.ownlist)::before,
  html.malal-navhide.mal-al body:not(.ownlist) #headerSmall,
  html.malal-navhide.mal-al body:not(.ownlist) #menu { transform: translateY(-64px); }
  html.mal-al body:not(.ownlist) #menu #menu_left { float: left; width: auto; height: 60px; position: relative; z-index: 1; }
  html.mal-al body:not(.ownlist) #nav { height: 60px; width: auto; display: flex; align-items: center; background: transparent; margin: 0; padding: 0; }
  html.mal-al body:not(.ownlist) #nav > li { float: none; height: 60px; width: auto; position: relative; background: transparent; }
  html.mal-al body:not(.ownlist) #nav > li > a {
  height: 60px; line-height: 60px; padding: 0 11px; font-size: 13.5px; font-weight: 600; color: #b9c7d6; background: transparent;
  width: auto; text-shadow: none; letter-spacing: .01em;
  }
  html.mal-al body:not(.ownlist) #nav > li:hover > a { color: var(--blue); background: transparent; }
  html.mal-al body:not(.ownlist) #nav > li > ul {
  top: 52px; left: -6px; background: var(--fg); border: 0; border-radius: 6px; padding: 6px 0; min-width: 190px;
  box-shadow: var(--shadow), 0 0 0 1px rgba(255, 255, 255, .03);
  }
  html.mal-al body:not(.ownlist) #nav > li > ul li { background: transparent; width: auto; float: none; }
  html.mal-al body:not(.ownlist) #nav > li > ul li a {
  background: transparent; color: var(--text); font-size: 13px; padding: 7px 16px; line-height: 1.3; width: auto; height: auto; display: block;
  font-weight: 500;
  }
  html.mal-al body:not(.ownlist) #nav > li > ul li a:hover { background: var(--fg2); color: var(--blue); }
  html.mal-al body:not(.ownlist) #menu #menu_right {
  position: absolute; right: 0; top: 13px; float: none; width: 110px; height: 34px; overflow: hidden; border-radius: 6px;
  background-color: rgba(11, 22, 34, .55); transition: width .2s ease, background-color .2s; z-index: 3000;
  }
  html.mal-al body:not(.ownlist) #menu #menu_right:is(:hover, :focus-within) { width: 604px; overflow: visible; background-color: var(--bg); box-shadow: 0 0 0 1px var(--line); }
  html.mal-al body:not(.ownlist) #top-search-bar { width: 604px; height: 34px; background: transparent; border: 0; }
  html.mal-al body:not(.ownlist) #searchBar { display: flex; width: 604px; height: 34px; background: transparent; border: 0; }
  html.mal-al body:not(.ownlist) #searchBar #topSearchButon {
  order: 1; flex: 0 0 34px; width: 34px; height: 34px; background: transparent; border: 0; color: var(--text); font-size: 14px; cursor: pointer;
  }
  html.mal-al body:not(.ownlist) #searchBar #topSearchText {
  order: 2; flex: 1; min-width: 0; height: 34px; background: transparent; border: 0; color: var(--bright); font-size: 13px; padding: 0 8px 0 2px; width: auto;
  box-shadow: none; outline: 0;
  }
  html.mal-al body:not(.ownlist) #searchBar .form-select-outer { order: 3; flex: 0 0 100px; height: 34px; background: transparent; border: 0; }
  html.mal-al body:not(.ownlist) #searchBar #topSearchValue { height: 34px; width: 100px; background: transparent; border: 0; color: var(--dim); font-size: 12px; box-shadow: none; }
  html.mal-al body:not(.ownlist) #topSearchResultList {
  top: 40px; left: 0; width: 604px; background: var(--fg); border: 0; border-radius: 6px; box-shadow: var(--shadow); overflow: hidden;
  }
  html.mal-al body:not(.ownlist) #contentWrapper > div:first-child :is(h1.h1, .h1) {
  background: transparent; border: 0; color: var(--bright); font-size: 24px; font-weight: 800; padding: 22px 0 6px; height: auto; line-height: 1.25;
  text-shadow: none;
  }
  html.mal-al body:not(.ownlist) .h1 .title-name { font-size: 24px; font-weight: 800; }
  html.mal-al body:not(.ownlist) .h1 .title-english { color: var(--dim); font-size: 14px; font-weight: 600; }
  html.mal-al body:not(.ownlist) :is(h2, .normal_header, .widget-header, h5) { border-color: var(--line); color: #adc0d2; }
  html.mal-al body:not(.ownlist) #content :is(h2, .normal_header) { font-size: 15px; font-weight: 700; border-bottom: 1px solid var(--line); padding: 4px 0 7px; }
  html.mal-al body:not(.ownlist) :is(.floatRightHeader, .header-right) { font-family: var(--body); font-weight: 400; font-size: 12px; }
  html.mal-al body:not(.ownlist) :is(.borderClass, .borderDark, .borderLight, .border_top, .border_bottom, .border_solid, .border-top, td, th, hr) { border-color: var(--line); }
  html.mal-al body:not(.ownlist) .breadcrumb { color: var(--dim); font-size: 11.5px; }
  html.mal-al body:not(.ownlist) #horiznav_nav { border: 0; margin: 4px 0 12px; background: transparent; }
  html.mal-al body:not(.ownlist) #horiznav_nav ul { border: 0; border-bottom: 1px solid var(--line); padding: 0; margin: 0; background: transparent; display: flex; flex-wrap: wrap; }
  html.mal-al body:not(.ownlist) #horiznav_nav ul li { float: none; margin: 0; }
  html.mal-al body:not(.ownlist) #horiznav_nav ul li a {
  display: block; padding: 9px 12px; font-size: 13px; font-weight: 600; color: var(--text); background: transparent; border: 0;
  border-bottom: 2px solid transparent; border-radius: 0; margin-bottom: -1px;
  }
  html.mal-al body:not(.ownlist) #horiznav_nav ul li a:hover { color: var(--blue); background: transparent; }
  html.mal-al body:not(.ownlist) #horiznav_nav ul li a.horiznav_active { color: var(--blue); background: transparent; border-bottom-color: var(--blue); }
  html.mal-al body:not(.ownlist) :is(.inputButton, .btn-form-submit, .btn-profile-submit, input[type="submit"], input[type="button"], .link-blue-box, .btn-recaptcha-submit, .btn-middle, .button_form, .button_add, .btn-addEdit-large) {
  background: var(--blue); color: #fff; border: 0; border-radius: var(--r); font-weight: 600; text-shadow: none; box-shadow: none;
  transition: background .15s, transform .1s; cursor: pointer;
  }
  html.mal-al body:not(.ownlist) :is(.inputButton, .btn-form-submit, .btn-profile-submit, input[type="submit"], input[type="button"], .link-blue-box, .btn-recaptcha-submit, .btn-middle, .button_form, .button_add, .btn-addEdit-large):hover { background: #5cc3f7; color: #fff; }
  html.mal-al body:not(.ownlist) :is(input[type="text"], input[type="password"], input[type="email"], input[type="number"], input[type="search"], input:not([type]), textarea, select, .inputtext) {
  background: #101b2a; color: var(--text); border: 1px solid var(--line); border-radius: var(--r); outline: 0; transition: border-color .15s, box-shadow .15s;
  }
  html.mal-al body:not(.ownlist) :is(input[type="text"], input[type="password"], input[type="email"], input[type="number"], input:not([type]), textarea, select, .inputtext):focus { border-color: var(--blue); box-shadow: 0 0 0 2px rgba(61, 180, 242, .18); }
  html.mal-al body:not(.ownlist) textarea { padding: 8px 10px; font-size: 13px; line-height: 1.5; }
  html.mal-al body:not(.ownlist) select option { background: var(--fg); color: var(--text); }
  html.mal-al body:not(.ownlist) #content img:not([src*="/images/"]):not(.emoji) { border-radius: 3px; }
  html.mal-al body.profile #contentWrapper > div:first-child {
  position: relative; height: 170px; margin-top: 14px; border-radius: 6px; overflow: hidden;
  background: linear-gradient(135deg, #1d3350, #101c2c 70%);
  }
  html.mal-al body.profile #contentWrapper > div:first-child::before {
  content: ''; position: absolute; inset: -50px; background: var(--malal-av, none) center / cover no-repeat;
  filter: blur(34px) brightness(.62) saturate(1.35); opacity: 0; transition: opacity .5s;
  }
  html.mal-al body.profile #contentWrapper > div.malal-av-on:first-child::before { opacity: 1; }
  html.mal-al body.profile #contentWrapper > div:first-child::after {
  content: ''; position: absolute; inset: 0; background: linear-gradient(180deg, rgba(6, 12, 19, 0) 35%, rgba(6, 12, 19, .7)); pointer-events: none;
  }
  html.mal-al body.profile #contentWrapper > div:first-child :is(h1.h1, .h1) {
  position: absolute; left: 128px; right: 16px; bottom: 16px; z-index: 2; padding: 0; margin: 0; font-size: 26px; line-height: 1.2;
  text-shadow: 0 1px 6px rgba(0, 5, 15, .5);
  }
  html.mal-al body.profile #contentWrapper > div:first-child .h1 :is(.header-right, a.header-right) { margin-top: 10px; text-shadow: none; }
  html.mal-al body.profile #contentWrapper > div:first-child .h1 a { color: #dbe6f1; }
  html.mal-al .malal-av {
  position: absolute; left: 18px; bottom: 14px; width: 92px; height: 92px; object-fit: cover; border-radius: var(--r); z-index: 2;
  background: rgba(21, 31, 46, .6); box-shadow: 0 4px 14px rgba(0, 5, 15, .4);
  }
  html.mal-al body.profile #contentWrapper > div:first-child + .malal-tabs { margin-top: 0; border-radius: 0 0 6px 6px; }
  html.mal-al body.profile #contentWrapper > div.malal-banner-tabs:first-child { border-radius: 6px 6px 0 0; }
  html.mal-al .malal-tabs {
  display: flex; flex-wrap: wrap; gap: 2px; background: var(--fg); border-radius: var(--r); padding: 0 8px; margin: 10px 0 6px;
  }
  html.mal-al .malal-tabs a { padding: 13px 13px; font-size: 13.5px; font-weight: 600; color: var(--text) !important; }
  html.mal-al .malal-tabs a:hover, html.mal-al .malal-tabs a.on { color: var(--blue) !important; }
  html.mal-al body.profile .user-profile .user-image img { border-radius: var(--r); }
  html.mal-al body.profile .user-profile .user-function .icon-user-function { border-radius: var(--r); background: var(--fg2); border: 0; }
  html.mal-al body.profile .user-profile .user-status li { border-color: var(--line); }
  html.mal-al body.profile .user-profile .user-status li.link a:hover { color: var(--blue); }
  html.mal-al body.profile .user-friends .icon-friend { border-radius: var(--r); }
  html.mal-al body.profile .user-statistics-stats > div {
  background: var(--fg); border-radius: var(--r); padding: 14px; box-sizing: border-box; border: 0;
  }
  html.mal-al body.profile .stats-graph { border-radius: 6px; overflow: hidden; }
  html.mal-al body.profile .statistics-updates { border-color: var(--line); }
  html.mal-al body.profile .statistics-updates .graph-content .graph { border-radius: 6px; overflow: hidden; }
  html.mal-al body.profile .user-comments .comment { background: var(--fg); border: 0; border-radius: var(--r); padding: 12px; margin-bottom: 10px; }
  html.mal-al body.profile .user-comments .comment .image img { border-radius: var(--r); }
  html.mal-al body.profile .user-comments .comment-text { font-size: 13.5px; line-height: 1.6; color: #adb9c8; }
  html.mal-al body.profile .user-comments .comment-text img { max-width: 100%; height: auto; border-radius: var(--r); }
  html.mal-al body:not(.ownlist) footer { background: #11161d; }
  html.mal-al body:not(.ownlist) footer :is(#footer-block, .footer-ranking, .footer-link-block) { background: transparent; border-color: var(--line); }
  html.mal-al body:not(.ownlist) .sceditor-outer { background: var(--fg); border-radius: 6px; padding: 8px 10px 10px; box-sizing: border-box; }
  html.mal-al body:not(.ownlist) .sceditor-outer .sceditor-tabs { border: 0; background: transparent; margin: 0 0 6px; height: auto; }
  html.mal-al body:not(.ownlist) .sceditor-outer .sceditor-tabs li { background: transparent; border: 0; }
  html.mal-al body:not(.ownlist) .sceditor-outer .sceditor-tabs a.item {
  background: transparent; border: 0; border-bottom: 2px solid transparent; color: var(--text); font-weight: 600; padding: 4px 10px; border-radius: 0;
  }
  html.mal-al body:not(.ownlist) .sceditor-outer .sceditor-tabs a.item.active { color: var(--blue); border-bottom-color: var(--blue); background: transparent; }
  html.mal-al body:not(.ownlist) .sceditor-container { background: #101b2a; border: 1px solid var(--line); border-radius: 6px; overflow: hidden; box-sizing: border-box; max-width: 100%; }
  html.mal-al body:not(.ownlist) .sceditor-container:focus-within { border-color: var(--blue); box-shadow: 0 0 0 2px rgba(61, 180, 242, .18); }
  html.mal-al body:not(.ownlist) .sceditor-container .sceditor-toolbar { background: var(--fg2); border: 0; border-bottom: 1px solid var(--line); padding: 4px 6px; }
  html.mal-al body:not(.ownlist) .sceditor-container .sceditor-group { background: transparent; border: 0; margin: 1px 6px 1px 0; }
  html.mal-al body:not(.ownlist) .sceditor-container a.sceditor-button { border-radius: 4px; box-shadow: none; transition: background-color .12s; }
  html.mal-al body:not(.ownlist) .sceditor-container a.sceditor-button:hover { background-color: rgba(61, 180, 242, .16); }
  html.mal-al body:not(.ownlist) .sceditor-container textarea {
  background: transparent; border: 0; box-shadow: none; color: #d3dce6; font-size: 13.5px; line-height: 1.55; padding: 10px 12px; border-radius: 0;
  }
  html.mal-al body:not(.ownlist) .sceditor-outer .preview-content { padding: 10px 12px; font-size: 13.5px; line-height: 1.6; }
  html.mal-al body:not(.ownlist) .sceditor-outer .preview-content img { max-width: 100%; height: auto; border-radius: var(--r); }
  html.mal-al body:not(.ownlist) .comment-form { margin-top: 12px; }
  html.mal-al body:not(.ownlist) .comment-form .btn-form-submit { padding: 8px 18px; font-size: 13px; height: auto; }
  html.mal-al body:not(.ownlist) :is(.comment-text, .comtocom-text, .forum-topic-message .content, .message-text, .dialog-text, .profile-about-user) img { max-width: 100%; height: auto; }
  html.mal-al body:not(.ownlist) :is(#content .comment, .comtocom-text) { line-height: 1.6; }
  html.mal-al body:not(.ownlist) table[id^="comBox"] td, html.mal-al body:not(.ownlist) div[id^="comBox"] { border-color: var(--line); }
  html.mal-al body:not(.ownlist) .horiznav-nav-seasonal .horiznav_active,
  html.mal-al body:not(.ownlist) .navi-seasonal .on { background: var(--blue); color: #fff; border-radius: var(--r); }
  html.mal-al body:not(.ownlist) :is(.pagination a, .pagination span, .link-blue-box) { border-radius: var(--r); }
  html.mal-al body:not(.ownlist) :is(.hoverinfo, .tooltipBody, #fancybox-outer, .ui-dialog, .mal-modal) { border-radius: 6px; box-shadow: var(--shadow); }
  html.mal-al body:not(.ownlist) .seasonal-anime, html.mal-al body:not(.ownlist) .widget-slide .btn-anime { border-radius: var(--r); overflow: hidden; }
  html.mal-al body:not(.ownlist) .ranking-digest .ranking-header, html.mal-al body:not(.ownlist) .widget-header { border-radius: var(--r) var(--r) 0 0; }
  html.mal-al body:not(.ownlist) .top-ranking-table tr.ranking-list:hover td { background-color: rgba(61, 180, 242, .04); }
  html.mal-al.malal-frame body::before { display: none; }
  html.mal-al.malal-frame body:not(.ownlist) #myanimelist .wrapper { padding-top: 0; }
  html.mal-al body:not(.ownlist) #content > div.comment:has(> table) { background: var(--fg); border-radius: 6px; padding: 8px 12px; margin: 0 0 10px; border: 0; }
  html.mal-al body:not(.ownlist) #content > div.comment:has(> table) > table { width: 100%; }
  html.mal-al body:not(.ownlist) #content > div.comment:has(> table) td { border: 0; }
  html.mal-al body:not(.ownlist) #content > div.comment:has(> table) .picSurround { border: 0; background: transparent; padding: 0; }
  html.mal-al body:not(.ownlist) #content > div.comment:has(> table) .picSurround img { border-radius: var(--r); }
  html.mal-al body:not(.ownlist) #content > div.comment:has(> table) .dark_text > a { font-size: 14px; font-weight: 600; }
  html.mal-al body:not(.ownlist) #content > div.comment:has(> table) .dark_text small { font-size: 12px; color: var(--dim); }
  html.mal-al body:not(.ownlist) #content > div.comment:has(> table) .comment-text { font-size: 14px; line-height: 1.6; color: #b5c1ce; padding-top: 4px; }
  html.mal-al body:not(.ownlist) #content > div.comment:has(> table) td > div:last-child:not(.comment-text) { font-size: 12px; }
  html.mal-al body:not(.ownlist) #header-menu .header-notification-dropdown .arrow_box { border-radius: 6px; box-shadow: var(--shadow); }
  html.mal-al .malal-box { margin: 0 0 22px; }
  html.mal-al .malal-box.home { margin: 0 0 26px; }
  html.mal-al .malal-sec { margin: 0 0 20px; }
  html.mal-al .malal-sec > h2 { display: flex; align-items: center; justify-content: space-between; margin: 0 0 12px; font-size: 16px !important; }
  html.mal-al .malal-reload { cursor: pointer; color: var(--dim); font-size: 13px; padding: 2px 6px; border-radius: var(--r); }
  html.mal-al .malal-reload:hover { color: var(--blue); }
  html.mal-al .malal-reload.spin i { animation: malal-spin .8s linear infinite; }
  @keyframes malal-spin { to { transform: rotate(360deg); } }
  html.mal-al .malal-sub { font-family: var(--head); font-weight: 700; font-size: 13px; color: #adc0d2; margin: 14px 0 8px; }
  html.mal-al .malal-sub em { font-style: normal; font-weight: 600; color: var(--dim); margin-left: 6px; font-size: 12px; }
  html.mal-al .malal-empty { background: var(--fg); border-radius: var(--r); padding: 16px; color: var(--dim); }
  html.mal-al .malal-cv {
  display: block; flex: 0 0 auto; width: 56px; height: 80px; border-radius: 3px 0 0 3px; background: #1a2738 center / cover no-repeat;
  }
  html.mal-al .malal-act-grid { display: grid; grid-template-columns: 1fr 1fr; gap: 12px; }
  html.mal-al .malal-act { display: flex; background: var(--fg); border-radius: var(--r); overflow: hidden; min-height: 80px; position: relative; }
  html.mal-al .malal-act-tx { flex: 1; min-width: 0; padding: 12px 14px; display: flex; flex-direction: column; justify-content: center; }
  html.mal-al .malal-act-when { position: absolute; top: 9px; right: 12px; font-size: 11px; color: var(--dim); }
  html.mal-al .malal-act-line { font-size: 13px; color: var(--text); padding-right: 74px; }
  html.mal-al .malal-act-line b { color: var(--bright); font-weight: 600; }
  html.mal-al .malal-act-title { font-size: 14px; font-weight: 600; margin-top: 3px; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
  html.mal-al .malal-done { color: var(--green); font-weight: 600; }
  html.mal-al .malal-more { text-align: center; margin-top: 10px; }
  html.mal-al .malal-more span { display: inline-block; cursor: pointer; color: var(--dim); font-weight: 600; font-size: 12.5px; padding: 6px 14px; border-radius: var(--r); background: var(--fg); }
  html.mal-al .malal-more span:hover { color: var(--blue); }
  html.mal-al .malal-air-grid { display: grid; grid-template-columns: repeat(3, 1fr); gap: 10px; }
  html.mal-al .malal-air { display: flex; background: var(--fg); border-radius: var(--r); overflow: hidden; min-height: 66px; }
  html.mal-al .malal-air .malal-cv { width: 46px; height: 66px; }
  html.mal-al .malal-air-tx { flex: 1; min-width: 0; padding: 8px 10px; display: flex; flex-direction: column; justify-content: center; gap: 2px; }
  html.mal-al .malal-air-title { color: var(--text); font-weight: 600; font-size: 12.5px; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
  html.mal-al .malal-air:hover .malal-air-title { color: var(--blue); }
  html.mal-al .malal-air-ep { color: var(--text); font-size: 12px; }
  html.mal-al .malal-air-ep b { color: var(--blue); font-weight: 600; }
  html.mal-al .malal-air-day { color: var(--dim); font-size: 11px; }
  html.mal-al .malal-behind { font-style: normal; color: #ff6b81; font-weight: 600; margin-left: 4px; }
  html.mal-al .malal-air-me { color: var(--dim); font-size: 11px; }
  html.mal-al .malal-air-me b { color: var(--bright); font-weight: 600; }
  html.mal-al .malal-air { position: relative; align-items: center; transition: opacity .15s; }
  html.mal-al .malal-air.busy { opacity: .55; pointer-events: none; }
  html.mal-al .malal-air button.malal-plus { margin: 0 8px 0 0; flex: none; }
  html.mal-al .malal-air.behind, html.mal-al .malal-prog.behind { box-shadow: inset 3px 0 0 #e8475f; background: linear-gradient(90deg, rgba(232, 71, 95, .22), rgba(232, 71, 95, .07)), var(--fg); }
  html.mal-al .malal-air.behind button.malal-plus, html.mal-al .malal-prog.behind button.malal-plus { background: #e8475f; color: #fff; }
  html.mal-al .malal-prog-grid { display: grid; grid-template-columns: repeat(3, 1fr); gap: 10px; }
  html.mal-al .malal-prog { display: flex; background: var(--fg); border-radius: var(--r); overflow: hidden; min-height: 72px; transition: opacity .15s; }
  html.mal-al .malal-prog.busy { opacity: .55; pointer-events: none; }
  html.mal-al .malal-prog .malal-cv { width: 50px; height: 72px; }
  html.mal-al .malal-prog-tx { flex: 1; min-width: 0; padding: 8px 10px 0; display: flex; flex-direction: column; }
  html.mal-al .malal-prog-title { color: var(--text) !important; font-weight: 600; font-size: 12.5px; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
  html.mal-al .malal-prog-title:hover { color: var(--blue) !important; }
  html.mal-al .malal-prog-row { display: flex; align-items: center; gap: 6px; margin-top: 6px; }
  html.mal-al .malal-prog-n { font-size: 12px; color: var(--dim); }
  html.mal-al .malal-prog-n b { color: var(--bright); font-weight: 600; }
  html.mal-al .malal-box button.malal-plus {
  width: 24px; height: 24px; line-height: 22px; padding: 0; border: 0; border-radius: var(--r); background: rgba(61, 180, 242, .14); color: var(--blue);
  font-size: 16px; font-weight: 700; cursor: pointer; transition: background-color .12s, color .12s;
  }
  html.mal-al .malal-box button.malal-plus:hover { background: var(--blue); color: #fff; }
  html.mal-al .malal-score { margin-left: auto; display: flex; align-items: center; gap: 3px; color: #f7bf63; font-size: 11px; }
  html.mal-al .malal-box .malal-score select { height: 24px; padding: 0 2px; font-size: 12px; background: #101b2a; border: 1px solid var(--line); border-radius: var(--r); color: var(--text); }
  html.mal-al .malal-bar { margin-top: auto; height: 3px; background: #101b2a; margin-left: -10px; margin-right: -10px; }
  html.mal-al .malal-bar span { display: block; height: 3px; background: var(--blue); }
  html.mal-al .malal-box.home .malal-air-grid, html.mal-al .malal-box.home .malal-prog-grid { grid-template-columns: repeat(3, 1fr); }
  html.mal-al .malal-toast {
  position: fixed; left: 50%; bottom: 28px; transform: translate(-50%, 20px); background: var(--fg2); color: var(--bright); padding: 10px 18px; border-radius: 6px;
  box-shadow: var(--shadow); font-size: 13px; font-weight: 600; opacity: 0; pointer-events: none; transition: opacity .2s, transform .2s; z-index: 5000;
  border-left: 3px solid var(--blue);
  }
  html.mal-al .malal-toast.on { opacity: 1; transform: translate(-50%, 0); }
  html.mal-al .malal-toast.bad { border-left-color: var(--red); }
  html.mal-al.malal-pmain:not(.malal-stats-open) body.profile #statistics .user-statistics-stats { display: none; }
  html.mal-al.malal-pmain body.profile #statistics > h2 { cursor: pointer; user-select: none; }
  html.mal-al.malal-pmain body.profile #statistics > h2::after {
  content: 'Show'; float: right; font-family: var(--body); font-size: 12px; font-weight: 600; color: var(--dim); background: var(--fg); padding: 3px 10px; border-radius: var(--r);
  }
  html.mal-al.malal-pmain.malal-stats-open body.profile #statistics > h2::after { content: 'Hide'; }
  html.mal-al.malal-pmain body.profile #statistics > h2:hover::after { color: var(--blue); }
  html.mal-al.malal-pmain:not(.malal-stats-open) body.profile #statistics { margin-bottom: 10px; }
  html.mal-al .malal-box h2 .malal-alname { float: right; margin-right: 12px; font: 400 11px Roboto, sans-serif; color: var(--dim); cursor: default; }
  html.mal-al .malal-box h2 span.malal-alname:hover { color: var(--blue); }
  html.mal-al .malal-box h2 input.malal-alname { width: 150px; height: 22px; padding: 0 8px; cursor: text; color: var(--text); }
  html.mal-al .malal-tag { font-style: normal; font-size: 10.5px; font-weight: 600; padding: 1px 7px; border-radius: 9px; margin-left: 6px; white-space: nowrap; }
  html.mal-al .malal-tag.ok { background: rgba(76, 202, 81, .18); color: #7bd555; }
  html.mal-al .malal-tag.no { background: #e8475f; color: #fff; }
  html.mal-al .malal-tag.soon { background: rgba(255, 255, 255, .07); color: var(--dim); }
  html.mal-al .malal-air-day b { color: var(--bright); font-weight: 600; }
  html.mal-al .malal-air-ep { white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
  html.mal-al .malal-box button.malal-minus { opacity: .7; }
  html.mal-al .malal-prog.behind button.malal-minus { background: var(--bg); color: var(--dim); }
  html.mal-al .malal-box a.malal-edit { margin-left: 2px; margin-right: 2px; color: var(--dim); font-size: 11px; padding: 3px 5px; border-radius: var(--r); }
  html.mal-al .malal-box a.malal-edit:hover { color: var(--blue); background: var(--bg); }
  html.mal-al .malal-prog-top { display: flex; align-items: center; min-width: 0; padding-right: 8px; }
  html.mal-al .malal-prog-top .malal-prog-title { flex: 1; min-width: 0; }
  html.mal-al .malal-prog-n { white-space: nowrap; }
  html.mal-al .malal-prog-row { gap: 5px; padding-right: 4px; }`;

  // ---------- Activity / Airing / In Progress (your own profile + the home page) ----------
  // Activity = one line per title with ONE range that never resets: "Watched episode 1 - 20 of X",
  // "Read chapter 50 - 70 of Y". Built from MAL's own History page and kept in Tampermonkey's storage, so it
  // keeps growing after MAL's History has forgotten the old rows.
  const GMOK = typeof GM_getValue === 'function' && typeof GM_setValue === 'function';
  const db = {
    get(k, d) {
      try {
        if (GMOK) { const v = GM_getValue(k); return v === undefined ? d : v; }
        const v = localStorage.getItem('malal:' + k); return v == null ? d : JSON.parse(v);
      } catch (e) { return d; }
    },
    set(k, v) {
      try { if (GMOK) GM_setValue(k, v); else localStorage.setItem('malal:' + k, JSON.stringify(v)); } catch (e) {}
    },
  };
  const AL_MS = 5 * 60 * 1000, REFRESH_MS = 60 * 1000, AIR_MS = 60 * 60 * 1000;
  const esc = s => String(s == null ? '' : s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  let ME = '', S = null, actShown = 8, progOpen = { a: false, m: false }, airTimer = 0;

  function whoAmI() {
    const a = document.querySelector('#header-menu .header-profile-link');
    let n = a ? a.textContent.trim() : '';
    if (!n) { try { n = localStorage.getItem('malal:me') || ''; } catch (e) {} }   // dev mirror only
    return n;
  }
  function loadState() {
    S = db.get('act:' + ME.toLowerCase(), null);
    if (!S || S.v !== 1) S = { v: 1, items: {}, last: 0, anime: [], manga: [], air: { t: 0, map: {} } };
  }
  function saveState() { db.set('act:' + ME.toLowerCase(), S); }

  // "Dec 1, 10:21 AM", "Today, 8:21 AM", "Yesterday, 8:32 AM", "3 hours ago" -> ms
  const MONTHS = { Jan: 0, Feb: 1, Mar: 2, Apr: 3, May: 4, Jun: 5, Jul: 6, Aug: 7, Sep: 8, Oct: 9, Nov: 10, Dec: 11 };
  function parseWhen(txt, now) {
    txt = txt.replace(/ /g, ' ').trim();
    let m = txt.match(/(\d+)\s+(second|minute|hour|day)s?\s+ago/i);
    if (m) return now - m[1] * { second: 1e3, minute: 6e4, hour: 36e5, day: 864e5 }[m[2].toLowerCase()];
    const clock = (d, h, mi, ap) => { h = +h % 12 + (/pm/i.test(ap) ? 12 : 0); d.setHours(h, +mi, 0, 0); return d.getTime(); };
    m = txt.match(/^(Today|Yesterday),\s*(\d+):(\d+)\s*(AM|PM)/i);
    if (m) { const d = new Date(now); if (/yes/i.test(m[1])) d.setDate(d.getDate() - 1); return clock(d, m[2], m[3], m[4]); }
    m = txt.match(/^([A-Z][a-z]{2})\s+(\d+),\s*(?:(\d{4}),?\s*)?(\d+):(\d+)\s*(AM|PM)/);
    if (m && MONTHS[m[1]] !== undefined) {
      const d = new Date(now); d.setDate(1);
      if (m[3]) d.setFullYear(+m[3]);
      d.setMonth(MONTHS[m[1]], +m[2]);
      let t = clock(d, m[4], m[5], m[6]);
      if (!m[3] && t > now + 864e5) { d.setFullYear(d.getFullYear() - 1); t = d.getTime(); }
      return t;
    }
    return 0;
  }

  // MAL's History page -> rows newest first: {key:'a123'|'m45', num, t, title}
  function parseHistory(htmlText, now) {
    const doc = new DOMParser().parseFromString(htmlText, 'text/html');
    const out = [];
    doc.querySelectorAll('tr').forEach(tr => {
      const a = tr.querySelector('a[href*="anime.php?id="], a[href*="manga.php?id="]');
      const st = tr.querySelector('strong');
      if (!a || !st) return;
      const id = (a.getAttribute('href').match(/id=(\d+)/) || [])[1];
      const num = parseInt(st.textContent, 10);
      if (!id || !(num >= 0)) return;
      const tds = tr.querySelectorAll('td'), when = tds[tds.length - 1].textContent;
      out.push({
        key: (a.getAttribute('href').indexOf('manga') >= 0 ? 'm' : 'a') + id, num,
        t: parseWhen(when, now), abs: !/\bago\b/i.test(when), day: /^[^A-Za-z]*(Today|Yesterday)/i.test(when), title: a.textContent.trim(),
      });
    });
    return out;
  }

  // MAL prints History times in the time zone of your MAL settings, which need not be this PC's. The anime list
  // carries exact update times, so the difference is measured there and taken out of every printed time.
  function fixClock(rows, anime, now) {
    const upd = {}, seen = {}, votes = {};
    for (const x of anime) if (x.upd) upd['a' + x.id] = x.upd * 1000;
    for (const r of rows) {
      if (seen[r.key]) continue;
      seen[r.key] = 1;
      if (!r.abs || !r.t || !upd[r.key]) continue;
      let d = Math.round((upd[r.key] - r.t) / 9e5) * 9e5;            // quarter hours
      if (r.day) { while (d > 14 * 36e5) d -= 864e5; while (d < -12 * 36e5) d += 864e5; }   // "Today" is MAL's day, maybe not yours
      if (Math.abs(d) <= 14 * 36e5) votes[d] = (votes[d] || 0) + 1;
    }
    let off = 0, best = 0;
    for (const d in votes) if (votes[d] > best) { best = votes[d]; off = +d; }
    if (best < 2) off = 0;                                           // one match proves nothing
    const day0 = t => { const x = new Date(t); x.setHours(0, 0, 0, 0); return x.getTime(); };
    const dayShift = Math.round((day0(now - off) - day0(now)) / 864e5) * 864e5;    // MAL's "today" against this PC's
    for (const r of rows) {
      if (r.abs && r.t) r.t += off + (r.day ? dayShift : 0);
      if (r.t > now) r.t = now;
    }
    return off;
  }

  // Rows -> the log. One range per title; the start only ever moves down, the end follows the newest row.
  function mergeHistory(items, rows, now) {
    const by = {};
    for (const r of rows) (by[r.key] = by[r.key] || []).push(r);       // each list stays newest first
    let changed = false;
    for (const key in by) {
      const list = by[key], newest = list[0];
      let lo = Infinity;
      for (const r of list) if (r.num > 0 && r.num < lo) lo = r.num;
      if (lo === Infinity) continue;
      let it = items[key];
      if (!it) {
        items[key] = it = { start: lo, end: Math.max(newest.num, lo), t: newest.t || now, title: newest.title };
        changed = true;
        continue;
      }
      if (lo < it.start && !it.al) { it.start = lo; changed = true; }
      if (newest.num > 0 && newest.num !== it.end && (newest.t || now) >= it.t - 36e5) {
        it.end = newest.num;
        if (it.end < it.start) it.start = it.end;
        it.t = Math.max(newest.t || now, it.t);
        changed = true;
      } else if (newest.num === it.end && newest.t && Math.abs(newest.t - it.t) > (newest.abs ? 6e4 : 36e5)) {
        it.t = newest.t;                                               // History knows the time better
        changed = true;
      }
    }
    return changed;
  }

  // AniList's own activity lines ("read chapter 50 - 70") are the better source where a title has them: the range
  // starts where AniList says, and from then on it only grows.
  function applyAniList(items, acts) {
    const by = {};
    for (const a of acts) {
      const m = a && a.media, pr = String(a && a.progress || '').match(/(\d+)(?:\s*-\s*(\d+))?/);
      if (!m || !m.idMal || !pr) continue;
      const lo = +pr[1], hi = +(pr[2] || pr[1]), key = (m.type === 'MANGA' ? 'm' : 'a') + m.idMal;
      if (!(lo > 0) || hi < lo) continue;
      const g = by[key] || (by[key] = { lo, hi, t: 0, title: m.title && m.title.english });
      if (lo < g.lo) g.lo = lo;
      if (a.createdAt * 1000 >= g.t) { g.t = a.createdAt * 1000; g.hi = hi; }
    }
    let changed = false;
    for (const key in by) {
      const g = by[key];
      let it = items[key];
      if (!it) { items[key] = { start: g.lo, end: g.hi, t: g.t, title: g.title || '', al: 1 }; changed = true; continue; }
      if (!it.al) { it.al = 1; if (it.start !== g.lo) it.start = g.lo; changed = true; }
      else if (g.lo < it.start) { it.start = g.lo; changed = true; }
      if (g.hi !== it.end && g.t >= it.t - 36e5) { it.end = g.hi; it.t = Math.max(g.t, it.t); changed = true; }
      if (it.end < it.start) { it.start = it.end; changed = true; }
      if (!it.title && g.title) it.title = g.title;
    }
    return changed;
  }
  const alAsk = (query, variables) => fetch('https://graphql.anilist.co', {
    method: 'POST', headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
    body: JSON.stringify({ query, variables }),
  }).then(r => r.ok ? r.json() : Promise.reject(r.status));
  // Your AniList activity arrives through Tampermonkey's storage: the script's small AniList half (alCollect, below)
  // reads it in your own logged-in anilist.co tab, so a private profile works and no password / token is kept.
  function refreshAniList() {
    const feed = db.get('alfeed', null);
    if (!feed || !feed.acts || S.alSeen === feed.t) return;
    applyAniList(S.items, feed.acts.map(a => ({ progress: a.p, createdAt: a.c, media: { idMal: a.m, type: a.y === 'm' ? 'MANGA' : 'ANIME', title: { english: a.e } } })));
    S.alSeen = feed.t;
  }
  function alCollect() {
    let busy = false;
    const run = () => {
      if (busy || document.hidden) return;
      let me = null;
      try { me = JSON.parse(localStorage.getItem('auth')); } catch (e) {}
      const tok = (typeof unsafeWindow !== 'undefined' ? unsafeWindow : window).al_token;
      if (!me || !me.id || !tok) return;                              // not logged in
      let feed = db.get('alfeed', null);
      if (!feed || feed.uid !== me.id) feed = { uid: me.id, t: 0, acts: [] };
      const now = Date.now();
      if (now - feed.t < AL_MS) return;
      busy = true;
      const q = 'query($id:Int,$p:Int){Page(page:$p,perPage:50){activities(userId:$id,type:MEDIA_LIST,sort:ID_DESC){...on ListActivity{progress createdAt media{idMal type title{english romaji}}}}}}';
      const pages = feed.acts.length ? [1] : [1, 2, 3, 4, 5, 6];       // the first time: the last 300 lines
      Promise.all(pages.map(pg => fetch('/graphql', {
        method: 'POST', credentials: 'same-origin',
        headers: { 'Content-Type': 'application/json', Accept: 'application/json', 'X-CSRF-Token': tok },
        body: JSON.stringify({ query: q, variables: { id: me.id, p: pg } }),
      }).then(r => r.ok ? r.json() : Promise.reject(r.status)))).then(res => {
        const seen = {}, acts = [];
        const add = a => { const k = a.c + '|' + a.y + a.m; if (!seen[k]) { seen[k] = 1; acts.push(a); } };
        for (const r of res) for (const a of (r.data && r.data.Page && r.data.Page.activities) || []) {
          if (a && a.progress && a.media && a.media.idMal) add({ p: a.progress, c: a.createdAt, m: a.media.idMal, y: a.media.type === 'MANGA' ? 'm' : 'a', e: (a.media.title && (a.media.title.english || a.media.title.romaji)) || '' });
        }
        feed.acts.forEach(add);
        acts.sort((x, y) => y.c - x.c);
        db.set('alfeed', { uid: me.id, name: me.name, t: now, acts: acts.slice(0, 800) });
      }).catch(() => {}).then(() => { busy = false; });
    };
    if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', run); else run();
    document.addEventListener('visibilitychange', run);
    setInterval(run, AL_MS);
  }

  function slimAnime(x) {
    return { id: x.anime_id, st: x.status, sc: x.score | 0, n: x.num_watched_episodes | 0, tot: x.anime_num_episodes | 0,
      title: String(x.anime_title_eng || x.anime_title), img: x.anime_image_path, url: x.anime_url, air: x.anime_airing_status, upd: x.updated_at | 0 };
  }
  function slimManga(x) {
    return { id: x.manga_id, st: x.status, sc: x.score | 0, n: x.num_read_chapters | 0, vol: x.num_read_volumes | 0,
      tot: x.manga_num_chapters | 0, title: String(x.manga_english || x.manga_title), img: x.manga_image_path, url: x.manga_url };
  }

  let refreshing = false;
  const getJson = url => fetch(url, { credentials: 'same-origin' }).then(r => r.ok ? r.json() : Promise.reject(r.status));
  function refresh(force) {
    const now = Date.now();
    if (refreshing || (!force && now - S.last < REFRESH_MS)) return Promise.resolve(false);
    refreshing = true;
    const u = encodeURIComponent(ME);
    return Promise.all([
      getJson('/animelist/' + u + '/load.json?status=1&offset=0&order=5'),       // watching, newest update first
      getJson('/mangalist/' + u + '/load.json?status=1&offset=0&order=5'),       // reading
      fetch('/history/' + u, { credentials: 'same-origin' }).then(r => r.ok ? r.text() : Promise.reject(r.status)),
    ]).then(([aj, mj, hist]) => {
      loadState();                                   // another tab may have saved meanwhile
      S.anime = aj.map(slimAnime);
      S.manga = mj.map(slimManga);
      const rows = parseHistory(hist, now);
      fixClock(rows, S.anime, now);
      mergeHistory(S.items, rows, now);
      refreshAniList();
      describe(S.anime, 'a');
      describe(S.manga, 'm');
      S.last = now;
      saveState();
      return Promise.all([refreshAiring(), fillCovers(now)]);
    }).then(() => true).catch(() => false).then(ok => { refreshing = false; if (ok) render(); return ok; });
  }
  function describe(list, type) {
    for (const x of list) {
      const it = S.items[type + x.id];
      if (it) { it.title = x.title; it.img = x.img; it.url = x.url; it.tot = x.tot; it.done = x.st === 2; }
    }
  }
  // Titles in the log that are no longer "watching" (finished, on hold) get their cover from the whole list,
  // asked only when one of the newest 40 lines has no picture, at most once an hour.
  function fillCovers(now) {
    const top = Object.keys(S.items).sort((p, q) => S.items[q].t - S.items[p].t).slice(0, 40).filter(k => !S.items[k].img);
    if (S.eng && (!top.length || now - (S.coverT || 0) < AIR_MS)) return Promise.resolve();   // once for the English names
    S.coverT = now; S.eng = 1;
    const u = encodeURIComponent(ME), want = [];
    if (Object.keys(S.items).some(k => k[0] === 'a')) want.push(getJson('/animelist/' + u + '/load.json?status=7&offset=0&order=5').then(j => describe(j.map(slimAnime), 'a')));
    if (Object.keys(S.items).some(k => k[0] === 'm')) want.push(getJson('/mangalist/' + u + '/load.json?status=7&offset=0&order=5').then(j => describe(j.map(slimManga), 'm')));
    return Promise.all(want).catch(() => {}).then(saveState);
  }

  // Next episode times from AniList's public schedule, asked by MAL id (once an hour, only for airing shows you watch).
  function refreshAiring() {
    const now = Date.now();
    const ids = S.anime.filter(x => x.st === 1 && x.air === 1).map(x => x.id);
    const stale = Object.keys(S.air.map).some(k => S.air.map[k].at * 1000 < now);
    if (!ids.length || (S.air.v === 2 && now - S.air.t < AIR_MS && !stale && ids.every(i => i in S.air.map))) return Promise.resolve();
    const chunks = [];
    for (let i = 0; i < ids.length && chunks.length < 3; i += 50) chunks.push(ids.slice(i, i + 50));
    const q = 'query($ids:[Int]){Page(perPage:50){media(idMal_in:$ids,type:ANIME){id idMal nextAiringEpisode{airingAt episode}}}}';
    return Promise.all(chunks.map(c => fetch('https://graphql.anilist.co', {
      method: 'POST', headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
      body: JSON.stringify({ query: q, variables: { ids: c } }),
    }).then(r => r.ok ? r.json() : Promise.reject(r.status)))).then(res => {
      const map = {}, byAl = {};
      for (const id of ids) map[id] = { at: 0, ep: 0 };            // asked, nothing scheduled
      for (const r of res) for (const m of (r.data && r.data.Page && r.data.Page.media) || []) {
        if (!m.idMal) continue;
        byAl[m.id] = m.idMal;
        if (m.nextAiringEpisode) map[m.idMal] = { at: m.nextAiringEpisode.airingAt, ep: m.nextAiringEpisode.episode };
      }
      // what already aired today (AniList's "next" has moved on to next week by then)
      const from = new Date(now); from.setHours(0, 0, 0, 0);
      const q2 = 'query($m:[Int],$a:Int,$b:Int){Page(perPage:50){airingSchedules(mediaId_in:$m,airingAt_greater:$a,airingAt_lesser:$b,sort:TIME){mediaId episode airingAt}}}';
      return alAsk(q2, { m: Object.keys(byAl).slice(0, 150).map(Number), a: Math.floor(from.getTime() / 1000) - 1, b: Math.floor(now / 1000) + 1 }).catch(() => null).then(j => {
        for (const e of (j && j.data && j.data.Page && j.data.Page.airingSchedules) || []) {
          const id = byAl[e.mediaId];
          if (id && map[id]) map[id].last = { at: e.airingAt, ep: e.episode };
        }
        S.air = { v: 2, t: now, map };
        saveState();
      });
    }).catch(() => {});
  }

  // ---------- saving to your list: the same request MAL's own Update button sends ----------
  function saveEntry(type, x) {
    const meta = document.querySelector('meta[name="csrf_token"]');
    const body = type === 'a'
      ? { anime_id: x.id, status: x.st, score: x.sc, num_watched_episodes: x.n }
      : { manga_id: x.id, status: x.st, score: x.sc, num_read_volumes: x.vol | 0, num_read_chapters: x.n };
    body.csrf_token = meta ? meta.getAttribute('content') : '';
    return fetch('/ownlist/' + (type === 'a' ? 'anime' : 'manga') + '/edit.json', {
      method: 'POST', credentials: 'same-origin',
      headers: { 'Content-Type': 'application/x-www-form-urlencoded; charset=UTF-8', 'X-Requested-With': 'XMLHttpRequest' },
      body: JSON.stringify(body),
    }).then(r => { if (!r.ok) throw new Error('MAL said ' + r.status); return true; });
  }

  function toast(msg, bad) {
    let t = document.querySelector('.malal-toast');
    if (!t) { t = document.createElement('div'); t.className = 'malal-toast'; document.body.appendChild(t); }
    t.textContent = msg;
    t.classList.toggle('bad', !!bad);
    t.classList.add('on');
    clearTimeout(t._h);
    t._h = setTimeout(() => t.classList.remove('on'), 2600);
  }

  function onAction(e) {
    const el = e.target.closest('[data-act]');
    if (!el) return;
    const act = el.dataset.act;
    if (act === 'more') { actShown += 12; return render(); }
    if (act === 'all') { progOpen[el.dataset.type] = !progOpen[el.dataset.type]; return render(); }
    if (act === 'reload') { el.classList.add('spin'); return void refresh(true).then(ok => toast(ok ? 'Up to date' : 'MAL did not answer', !ok)); }
    if (e.type === 'click' && act === 'minus') { e.preventDefault(); return change(el.dataset.type, +el.dataset.id, x => { x.n = Math.max(0, x.n - 1); }); }
    if (e.type === 'click' && act === 'plus') { e.preventDefault(); return change(el.dataset.type, +el.dataset.id, x => { x.n += 1; }); }
    if (e.type === 'change' && act === 'score') return change(el.dataset.type, +el.dataset.id, x => { x.sc = +el.value; });
  }

  function change(type, id, fn) {
    const list = type === 'a' ? S.anime : S.manga;
    const x = list.find(v => v.id === id);
    if (!x || x.busy) return;
    const old = { n: x.n, sc: x.sc, st: x.st };
    fn(x);
    if (x.tot > 0 && x.n > x.tot) x.n = x.tot;
    const finished = x.tot > 0 && x.n === x.tot && old.n !== x.n;
    if (finished) x.st = 2;
    if (x.n === old.n && x.sc === old.sc) return;
    x.busy = true;
    render();
    saveEntry(type, x).then(() => {
      delete x.busy;
      if (x.n !== old.n) {
        const key = type + id, now = Date.now();
        const it = S.items[key] || (S.items[key] = { start: x.n, end: x.n, t: now });
        it.end = x.n; it.t = now; it.title = x.title; it.img = x.img; it.url = x.url; it.tot = x.tot; it.done = x.st === 2;
        if (it.end < it.start) it.start = it.end;
      }
      saveState();
      render();
      toast(finished ? 'Completed: ' + x.title : x.n !== old.n ? (type === 'a' ? 'Episode ' : 'Chapter ') + x.n + ' saved' : 'Score saved');
    }).catch(err => {
      delete x.busy; x.n = old.n; x.sc = old.sc; x.st = old.st;
      render();
      toast('Not saved (' + err.message + ')', true);
    });
  }

  // ---------- drawing ----------
  function ago(t, now) {
    const s = Math.max(0, (now - t) / 1000);
    if (s < 60) return 'just now';
    if (s < 3600) return Math.floor(s / 60) + ' min ago';
    if (s < 86400) { const h = Math.floor(s / 3600); return h + (h === 1 ? ' hour ago' : ' hours ago'); }
    if (s < 86400 * 30) { const d = Math.floor(s / 86400); return d + (d === 1 ? ' day ago' : ' days ago'); }
    return new Date(t).toLocaleDateString(undefined, { day: 'numeric', month: 'short', year: 'numeric' });
  }
  function until(sec) {
    if (sec <= 0) return 'airing now';
    const d = Math.floor(sec / 86400), h = Math.floor(sec % 86400 / 3600), m = Math.floor(sec % 3600 / 60);
    return 'in ' + (d ? d + 'd ' + h + 'h' : h ? h + 'h ' + m + 'm' : m + 'm');
  }
  const cover = (img, cls) => '<span class="malal-cv ' + (cls || '') + '"' + (img ? ' style="background-image:url(&quot;' + esc(img) + '&quot;)"' : '') + '></span>';

  function activityHtml(now) {
    const all = Object.keys(S.items).map(k => Object.assign({ key: k }, S.items[k])).sort((a, b) => b.t - a.t);
    if (!all.length) return '<div class="malal-empty">Nothing yet. Episodes and chapters you mark on MAL show up here.</div>';
    let h = '<div class="malal-act-grid">';
    for (const it of all.slice(0, actShown)) {
      const an = it.key[0] === 'a';
      const range = it.start === it.end ? it.end : it.start + ' - ' + it.end;
      const url = it.url || ('/' + (an ? 'anime' : 'manga') + '/' + it.key.slice(1));
      h += '<div class="malal-act">' + '<a href="' + esc(url) + '">' + cover(it.img) + '</a><div class="malal-act-tx">' +
        '<div class="malal-act-when">' + ago(it.t, now) + '</div>' +
        '<div class="malal-act-line">' + (it.done ? '<span class="malal-done">Completed</span> ' : '') +
        (an ? 'Watched episode ' : 'Read chapter ') + '<b>' + range + '</b> of</div>' +
        '<a class="malal-act-title" href="' + esc(url) + '">' + esc(it.title || 'Unknown') + '</a></div></div>';
    }
    h += '</div>';
    if (all.length > actShown) h += '<div class="malal-more"><span data-act="more">Show more (' + (all.length - actShown) + ')</span></div>';
    return h;
  }

  function airingHtml(now) {
    const rows = [], midnight = new Date(now); midnight.setHours(0, 0, 0, 0);
    const endOfToday = midnight.getTime() + 864e5 - 1;
    for (const x of S.anime) {
      const a = S.air.map[x.id];
      if (x.st !== 1 || !a) continue;
      const aired = a.last && a.last.at * 1000 >= midnight.getTime() && a.last.at * 1000 <= now ? a.last : null;
      if (aired) rows.push({ x, at: aired.at, ep: aired.ep, sec: aired.at - now / 1000, aired: true, today: true, behind: aired.ep - x.n });
      if (!a.at) continue;
      const sec = a.at - now / 1000;
      if (sec > 7 * 86400 || sec < -3600) continue;
      const today = a.at * 1000 <= endOfToday;
      if (aired && !today) continue;                                  // one card per show
      rows.push({ x, at: a.at, ep: a.ep, sec, aired: sec <= 0, today, behind: a.ep - (sec <= 0 ? 0 : 1) - x.n });
    }
    if (!rows.length) return '';
    rows.sort((p, q) => p.at - q.at);
    let h = '', group = '';
    for (const r of rows) {
      const g = r.today ? 'Today' : 'This week';
      if (g !== group) { h += (group ? '</div>' : '') + '<div class="malal-sub">' + g + '</div><div class="malal-air-grid">'; group = g; }
      const behind = r.behind, day = new Date(r.at * 1000), red = behind > 0;
      const tag = !r.today ? '' : r.aired ? (r.x.n >= r.ep ? '<i class="malal-tag ok">Watched</i>' : '<i class="malal-tag no">Not watched yet</i>') : '';
      h += '<a class="malal-air' + (red ? ' behind' : '') + (r.x.busy ? ' busy' : '') + '" href="' + esc(r.x.url) + '">' + cover(r.x.img) + '<div class="malal-air-tx">' +
        '<div class="malal-air-title">' + esc(r.x.title) + '</div>' +
        '<div class="malal-air-ep">Ep ' + r.ep + ' <b' + (r.aired ? '>aired ' + ago(r.at * 1000, now) : ' data-air="' + r.at + '">' + until(r.sec)) + '</b>' + tag + '</div>' +
        '<div class="malal-air-day">' + day.toLocaleDateString(undefined, { weekday: 'short' }) + ' ' +
        day.toLocaleTimeString(undefined, { hour: 'numeric', minute: '2-digit' }) + ' &middot; you: Ep <b>' + r.x.n + '</b>' + (r.x.tot ? ' / ' + r.x.tot : '') +
        (red ? ' <i class="malal-behind">' + behind + ' to watch</i>' : '') + '</div></div>' +
        '<button type="button" class="malal-plus" title="Watched one more episode" data-act="plus" data-type="a" data-id="' + r.x.id + '">+</button></a>';
    }
    return h + '</div>';
  }

  function progressHtml(type) {
    const all = (type === 'a' ? S.anime : S.manga).filter(x => x.st === 1);
    if (!all.length) return '';
    const behindOf = x => { const air = type === 'a' && S.air.map[x.id]; return air && air.ep ? air.ep - 1 - x.n : air && air.last ? air.last.ep - x.n : 0; };
    const late = all.filter(x => behindOf(x) > 0), rest = all.filter(x => !(behindOf(x) > 0));
    const list = late.concat(rest.filter(x => x.n > 0), rest.filter(x => !(x.n > 0)));   // episodes waiting first, then started ones
    const open = progOpen[type], shown = open ? list : list.slice(0, 6);
    let h = '<div class="malal-sub">' + (type === 'a' ? 'Anime' : 'Manga') + ' in progress <em>' + list.length + '</em></div><div class="malal-prog-grid">';
    for (const x of shown) {
      let opts = '';
      for (let s = 0; s <= 10; s++) opts += '<option value="' + s + '"' + (s === x.sc ? ' selected' : '') + '>' + (s ? s : '-') + '</option>';
      const behind = behindOf(x);
      h += '<div class="malal-prog' + (x.busy ? ' busy' : '') + (behind > 0 ? ' behind' : '') + '"><a href="' + esc(x.url) + '">' + cover(x.img) + '</a><div class="malal-prog-tx">' +
        '<div class="malal-prog-top"><a class="malal-prog-title" href="' + esc(x.url) + '">' + esc(x.title) + '</a>' +
        (behind > 0 ? '<i class="malal-tag no">' + behind + ' to watch</i>' : '') + '</div>' +
        '<div class="malal-prog-row"><button type="button" class="malal-plus malal-minus" title="One back" data-act="minus" data-type="' + type + '" data-id="' + x.id + '">&minus;</button><span class="malal-prog-n">' + (type === 'a' ? 'Ep ' : 'Ch ') + '<b>' + x.n + '</b>' + (x.tot ? ' / ' + x.tot : '') + '</span>' +
        '<button type="button" class="malal-plus" title="' + (type === 'a' ? 'Watched one more episode' : 'Read one more chapter') + '" data-act="plus" data-type="' + type + '" data-id="' + x.id + '">+</button>' +
        '<label class="malal-score" title="Your score"><i class="fa-solid fa-star"></i><select data-act="score" data-type="' + type + '" data-id="' + x.id + '">' + opts + '</select></label>' +
        '<a class="malal-edit" href="/ownlist/' + (type === 'a' ? 'anime' : 'manga') + '/' + x.id + '/edit" title="Edit everything: status, dates, rewatches, notes (MAL\'s own edit page)"><i class="fa-solid fa-pen"></i></a></div>' +
        (x.tot ? '<div class="malal-bar"><span style="width:' + Math.min(100, Math.round(x.n / x.tot * 100)) + '%"></span></div>' : '') +
        '</div></div>';
    }
    h += '</div>';
    if (list.length > 6) h += '<div class="malal-more"><span data-act="all" data-type="' + type + '">' + (open ? 'Show fewer' : 'Show all ' + list.length) + '</span></div>';
    return h;
  }

  let box = null, homeOrder = false;
  function alLabel(now) {
    const feed = db.get('alfeed', null);
    return feed && feed.t ? 'AniList: ' + esc(feed.name || 'on') + ' &middot; ' + ago(feed.t, now) : 'AniList: open anilist.co once';
  }
  function render() {
    if (!box || !S) return;
    if (box.contains(document.activeElement) && /^(SELECT|INPUT)$/.test(document.activeElement.tagName)) return;   // a score list is open
    const now = Date.now();
    const act = '<div class="malal-sec"><h2>Activity<span class="malal-reload" data-act="reload" title="Check MAL now"><i class="fa-solid fa-rotate"></i></span>' +
      '<span class="malal-alname" title="Chapter / episode ranges come from your AniList activity. It is read whenever you have anilist.co open (logged in).">' + alLabel(now) + '</span></h2>' + activityHtml(now) + '</div>';
    const air = airingHtml(now);
    const airS = air ? '<div class="malal-sec"><h2>Airing</h2>' + air + '</div>' : '';
    const prog = progressHtml('a') + progressHtml('m');
    const progS = prog ? '<div class="malal-sec"><h2>In Progress</h2>' + prog + '</div>' : '';
    box.innerHTML = homeOrder ? airS + progS + act : act + airS + progS;
    clearInterval(airTimer);
    if (air) airTimer = setInterval(() => {
      if (document.hidden) return;
      const n = Date.now() / 1000;
      box.querySelectorAll('[data-air]').forEach(b => { b.textContent = until(+b.dataset.air - n); });
    }, 60000);
  }

  function activityInit() {
    ME = whoAmI();
    if (!ME) return;
    let host = null, before = null;
    const pm = PATH.match(/^\/profile\/([^/]+)\/?$/);
    if (pm && decodeURIComponent(pm[1]).toLowerCase() === ME.toLowerCase()) {
      host = document.querySelector('#content .container-right');
      before = host && host.querySelector('#statistics');
    } else if (PATH === '/' && document.body.classList.contains('index')) {
      host = document.querySelector('#content .left-column');
      before = host && host.firstElementChild;
      homeOrder = true;
    }
    if (!host) return;
    loadState();
    box = document.createElement('div');
    box.className = 'malal-box' + (homeOrder ? ' home' : '');
    box.addEventListener('click', onAction);
    box.addEventListener('change', onAction);
    host.insertBefore(box, before);
    render();
    refresh(false);
    document.addEventListener('visibilitychange', () => { if (!document.hidden) refresh(false); });
  }

  // Profile statistics start folded; a click on the heading opens them (remembered).
  function statsFold() {
    const h = document.querySelector('body.profile #statistics > h2');
    if (!h || !html.classList.contains('malal-pmain')) return;
    h.classList.add('malal-fold');
    h.title = 'Show / hide the statistics';
    h.addEventListener('click', e => {
      if (e.target.closest('a')) return;
      const open = html.classList.toggle('malal-stats-open');
      try { localStorage.setItem('malal:stats', open ? '1' : '0'); } catch (err) {}
    });
  }

  // ---------- start: styles go in before the page paints ----------
  const html = document.documentElement;
  const PATH = location.pathname;
  // Members' lists carry their owner's own theme: leave them alone.
  const SKIP = /^\/(animelist|mangalist)\//.test(PATH) || /^\/ownlist\/style/.test(PATH);
  const LS_KEY = 'malal:tint';
  const FRAME = window.top !== window.self;

  function addStyle(id, css) {
    let s = document.getElementById(id);
    if (!s) {
      s = document.createElement('style');
      s.id = id;
      (document.head || html).appendChild(s);
    }
    s.textContent = css;
    return s;
  }

  function readCache() {
    try {
      const raw = localStorage.getItem(LS_KEY);
      if (!raw) return null;
      const nl = raw.indexOf('\n');
      const meta = JSON.parse(raw.slice(0, nl));
      if (meta.v !== RECOLOR_VERSION) return null;
      return { url: meta.url, css: raw.slice(nl + 1) };
    } catch (e) { return null; }
  }

  let tintUrl = '';
  function applyTint(url, css) { tintUrl = url; addStyle('malal-tint', css); }

  let busy = false;
  function checkSheet(link) {
    const url = link.href;
    if (!url || url === tintUrl || busy) return;
    busy = true;
    fetch(url, { credentials: 'omit' }).then(r => r.ok ? r.text() : Promise.reject(r.status)).then(text => {
      const css = recolor(text, url);
      applyTint(url, css);
      try { localStorage.setItem(LS_KEY, JSON.stringify({ v: RECOLOR_VERSION, url }) + '\n' + css); } catch (e) {}
    }).catch(() => {}).then(() => { busy = false; });
  }

  function findSheet() {
    const l = document.querySelector('link[rel="stylesheet"][href*="/css/pc/dark-"]');
    if (l) checkSheet(l);
    return !!l;
  }

  const PMAIN = /^\/profile\/[^/]+\/?$/.test(PATH);
  let STATS_OPEN = false;
  try { STATS_OPEN = localStorage.getItem('malal:stats') === '1'; } catch (e) {}

  function keepDark() {
    if (PMAIN && !html.classList.contains('malal-pmain')) html.classList.add('malal-pmain');
    if (FRAME && !html.classList.contains('malal-frame')) html.classList.add('malal-frame');
    if (!html.classList.contains('dark-mode')) html.classList.add('dark-mode');
    if (!html.classList.contains('mal-al')) html.classList.add('mal-al');
  }

  function start() {
    keepDark();
    if (PMAIN && STATS_OPEN) html.classList.add('malal-stats-open');
    addStyle('malal-look', LOOK_CSS);
    const c = readCache();
    if (c) applyTint(c.url, c.css);
    // MAL's own scripts may rewrite <html class>: keep ours on it.
    new MutationObserver(keepDark).observe(html, { attributes: true, attributeFilter: ['class'] });
    if (!findSheet()) {
      const mo = new MutationObserver(() => { if (findSheet()) mo.disconnect(); });
      mo.observe(html, { childList: true, subtree: true });
      document.addEventListener('DOMContentLoaded', () => { mo.disconnect(); findSheet(); }, { once: true });
    }
    if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', ready, { once: true });
    else ready();
  }

  // ---------- after the page is there: small comforts, nothing heavy ----------
  function ready() {
    if (window.top !== window.self) return;
    moveHideAds();
    navHide();
    profileTabs();
    statsFold();
    activityInit();
  }

  // MAL's 'Hide Ads' link leaves the bar (no room next to the search) and becomes a line in the profile menu.
  function moveHideAds() {
    const a = document.querySelector('#header-menu .header-menu-login > .btn-mal-service');
    const ul = document.querySelector('#header-menu .header-profile-dropdown ul, #header-menu .header-profile .header-menu-dropdown ul');
    if (!a || !ul) return;
    const li = document.createElement('li');
    a.className = '';
    li.appendChild(a);
    ul.appendChild(li);
  }

  // AniList's top bar: slides away on the way down, comes back on the way up.
  function navHide() {
    let last = window.scrollY, hidden = false;
    window.addEventListener('scroll', () => {
      const y = window.scrollY, d = y - last;
      if (d > -6 && d < 6) return;
      last = y;
      const want = d > 0 && y > 120;
      if (want === hidden) return;
      if (want && (document.querySelector('#menu :focus') || [...document.querySelectorAll('#header-menu .header-menu-dropdown, #header-menu .header-notification-dropdown, #nav > li:hover > ul')].some(e => e.offsetParent))) return;
      hidden = want;
      html.classList.toggle('malal-navhide', hidden);
    }, { passive: true });
  }

  // Profile pages: AniList's banner (picture + name) and, on the main page, one row of tabs under it
  // (links MAL already has, gathered in one place; the sub-pages keep MAL's own row).
  function profileTabs() {
    if (!document.body.classList.contains('profile')) return;
    const box = document.querySelector('#contentWrapper > div');
    const h1 = box && box.querySelector('h1.h1, .h1');
    if (!h1 || box.querySelector('.malal-av')) return;
    const pic = document.querySelector('.user-profile .user-image img');
    const av = document.createElement('img');
    av.className = 'malal-av';
    av.alt = '';
    const src = pic && (pic.getAttribute('data-src') || pic.getAttribute('src'));
    if (src) {
      av.src = src;
      box.style.setProperty('--malal-av', 'url("' + src.replace(/["\\\s]/g, '') + '")');
      box.classList.add('malal-av-on');
    }
    box.appendChild(av);
    const m = PATH.match(/^\/profile\/([^/]+)\/?$/);
    if (!m || document.querySelector('.malal-tabs')) return;
    const u = m[1];
    const tabs = [
      ['Overview', '/profile/' + u], ['Anime List', '/animelist/' + u], ['Manga List', '/mangalist/' + u],
      ['Favorites', '/profile/' + u + '/favorites'], ['Stats', '/profile/' + u + '/statistics'],
      ['History', '/history/' + u], ['Friends', '/profile/' + u + '/friends'], ['Clubs', '/profile/' + u + '/clubs'],
      ['Reviews', '/profile/' + u + '/reviews'], ['Recommendations', '/profile/' + u + '/recommendations'],
      ['Comments', '#lastcomment'],
    ];
    const nav = document.createElement('div');
    nav.className = 'malal-tabs';
    tabs.forEach(([name, href], i) => {
      const a = document.createElement('a');
      a.textContent = name;
      a.href = href;
      if (!i) a.className = 'on';
      nav.appendChild(a);
    });
    box.classList.add('malal-banner-tabs');
    box.parentNode.insertBefore(nav, box.nextSibling);
  }

  if (location.hostname === 'anilist.co') alCollect(); else if (!SKIP) start();

})();
