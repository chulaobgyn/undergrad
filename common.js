/* Shared by every page: starts LINE, talks to the server, small display helpers. */
const $ = (id) => document.getElementById(id);
const esc = (s) => String(s == null ? '' : s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const wait = (ms) => new Promise(r => setTimeout(r, ms));
const BASE = new URL('.', document.currentScript.src); // the folder this file is in = the app's main address

function show(html) { $('view').innerHTML = html; window.scrollTo(0, 0); }
function spinner(text) { show('<p class="muted" style="text-align:center;padding:32px 0">' + esc(text) + '</p>'); }
function dayBar(ymd, isToday) {
  const n = new Date(ymd + 'T12:00:00Z').getUTCDay();
  return '<div class="day" data-dow="' + n + '">' + ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'][n] + ' ' +
    ymd.split('-').reverse().join('/') + (isToday ? ' <small>Today</small>' : '') + '</div>';
}
const bangkokToday = () => new Date(Date.now() + 7 * 3600000).toISOString().slice(0, 10);

/** This page's own link inside LINE. */
function lineUrl() {
  const q = new URLSearchParams(location.search), next = q.get('liff.state'); // on the way to another page
  if (next) return 'https://miniapp.line.me/' + LIFF_ID + '/' + next.replace(/^\/+/, '');
  const path = location.pathname.startsWith(BASE.pathname) ? location.pathname.slice(BASE.pathname.length) : '';
  const a = q.get('a');
  return 'https://miniapp.line.me/' + LIFF_ID + (path ? '/' + path : '') + (a ? '?a=' + encodeURIComponent(a) : '');
}

function tooLong() {
  show('<div class="note warn"><b>This page was open too long.</b></div><p>Nothing was saved from this page. Close it, then scan the QR code or open the link again.</p>' +
    '<a class="btn line" href="' + esc(lineUrl()) + '">Open again</a>');
}

/** Starts LINE. Returns true when the page can go on. */
async function startLine() {
  if (!window.liff) { show('<div class="note err"><b>LINE did not load.</b> Check your internet connection, then open the page again.</div>'); return false; }
  try { await liff.init({ liffId: LIFF_ID }); }
  catch (e) {
    show('<div class="note err"><b>LINE could not start.</b> Close this page and scan the QR code again.</div><p class="muted">' + esc(e.code || '') + ' ' + esc(e.message || e) + '</p>');
    return false;
  }
  if (!liff.isInClient()) {
    show('<h2>Open this page in LINE</h2><p>This page works only inside the LINE app.</p><a class="btn big" href="' + esc(lineUrl()) + '">Open in LINE</a>');
    return false;
  }
  if (!liff.getIDToken()) {
    show('<div class="note err"><b>LINE did not share your account.</b> Close this page, scan again, and tap Allow if LINE asks.</div><p class="muted">Admin: tick "openid" in LINE Developers → Web app settings → Scopes.</p>');
    return false;
  }
  // LINE's login lasts one hour and is sometimes kept from an earlier visit: ask once for a new one
  if (liff.getDecodedIDToken().exp * 1000 < Date.now() + 120000) {
    let tried = 0;
    try { tried = Number(sessionStorage.getItem('relogin')) || 0; sessionStorage.setItem('relogin', Date.now()); } catch (e) { tried = Date.now(); }
    if (Date.now() - tried < 60000) { tooLong(); return false; }
    spinner('Loading…');
    try { liff.logout(); } catch (e) {}
    location.replace(lineUrl());
    return false;
  }
  return true;
}

/**
 * Calls the server. If it is busy or the connection drops, waits a moment and tries again.
 * Safe to repeat: the server saves the same check-in or form only once.
 */
async function call(fn, ...args) {
  if (!/^https:\/\/script\.google\.com\/.+\/exec$/.test(WEB_APP_URL)) throw new Error('config.js: the Web app URL is missing');
  let problem;
  for (let i = 0; i < 5; i++) {
    if (i) await wait(1000 * i + Math.random() * 3000);
    const stop = new AbortController(), timer = setTimeout(() => stop.abort(), 60000);
    try {
      // Sent as plain text on purpose: Apps Script cannot answer the browser's extra check for other types
      const res = await fetch(WEB_APP_URL, { method: 'POST', body: JSON.stringify({ fn: fn, idToken: liff.getIDToken(), args: args }), signal: stop.signal });
      const r = JSON.parse(await res.text());
      if ($('test')) $('test').hidden = !r.test;
      if (r.msg === 'BUSY') { problem = new Error('busy'); continue; }
      if (r.msg === 'EXPIRED' || r.msg === 'NOLINE') { tooLong(); return new Promise(() => {}); }
      return r;
    } catch (e) {
      problem = e;
      if (fn === 'requestCode') break; // each request may send an email, so never repeat it unasked
    } finally { clearTimeout(timer); }
  }
  throw problem;
}

// Text size buttons (A− / A+), remembered on this phone
(function () {
  let size = 17;
  try { size = Number(localStorage.getItem('obgyn_text')) || 17; } catch (e) {}
  function set(n) { size = Math.min(23, Math.max(15, n)); document.documentElement.style.fontSize = size + 'px'; try { localStorage.setItem('obgyn_text', size); } catch (e) {} }
  set(size);
  document.addEventListener('DOMContentLoaded', () => { $('smaller').onclick = () => set(size - 2); $('larger').onclick = () => set(size + 2); });
})();
