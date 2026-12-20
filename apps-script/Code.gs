/**
 * NWL Ranking – Google Sheet backend
 *
 * This script lives inside your Google Sheet (Extensions → Apps Script).
 * It does these jobs for the GitHub version of the site:
 *   1. Lists every approved battle and line change (anyone can read).
 *   2. Reads a scoreboard screenshot with Gemini (anyone, with a rate limit).
 *   3. Takes battles from anyone as "Pending" until an admin approves them.
 *   4. Lets admins approve, reject, edit and delete battles, and edit, merge
 *      or delete lines and regiments (admin password needed).
 *
 * Secrets are kept in Project Settings → Script Properties, never in the site:
 *   GEMINI_API_KEY   your key from Google AI Studio
 *   ADMIN_PASSWORD   the password you give to admins
 *   GEMINI_MODEL     (optional) a Gemini model id, if the default stops working
 */

const SHEET_NAME = 'Battles';
const LINES_SHEET = 'Lines';
const HEADERS = ['ID', 'Status', 'Date', 'Battle', 'Map', 'Server', 'Winner', 'Left army', 'Left tickets', 'Right army', 'Right tickets',
  'Left lines', 'Right lines', 'Added by', 'Saved at', 'Data (do not edit)'];
const LINE_HEADERS = ['ID', 'Name', 'Nation', 'Regiment', 'Corps', 'Type', 'Changed at', 'Data (do not edit)'];
const DEFAULT_MODELS = ['gemini-flash-latest', 'gemini-2.5-flash'];
/* how many screenshot reads and battle submissions anyone may make, per 10 minutes, across the whole site */
const LIMITS = { read: 40, submit: 20 };

function doGet(e) {
  try {
    const action = (e && e.parameter && e.parameter.action) || 'list';
    if (action === 'list') return out({ battles: listBattles(false), lines: listLines() });
    if (action === 'ping') return out({ ok: true });
    return out({ error: 'Unknown action' });
  } catch (err) {
    return out({ error: String(err && err.message || err) });
  }
}

function doPost(e) {
  let body;
  try {
    body = JSON.parse(e.postData.contents);
  } catch (err) {
    return out({ error: 'Bad request' });
  }
  try {
    const a = body.action;
    /* open to anyone */
    if (a === 'read') { limit('read'); return out({ result: readScreenshot(body) }); }
    if (a === 'submit') { limit('submit'); return out(submitBattle(body.battle)); }
    /* admins only */
    if (!isAdmin(body.admin)) return out({ error: 'Wrong admin password', code: 'auth' });
    if (a === 'whoami') return out({ admin: true });
    if (a === 'list') return out({ battles: listBattles(true), lines: listLines() });
    if (a === 'save') return out(writeBattle(body.battle));
    if (a === 'approve') return out(setStatus(body.id, 'approved'));
    if (a === 'reject' || a === 'delete') return out(deleteBattle(body.id));
    if (a === 'lines') return out(saveLines(body.lines));
    if (a === 'merge') return out(mergeLine(body.from, body.to));
    return out({ error: 'Unknown action' });
  } catch (err) {
    return out({ error: String(err && err.message || err) });
  }
}

function out(obj) {
  return ContentService.createTextOutput(JSON.stringify(obj)).setMimeType(ContentService.MimeType.JSON);
}

function isAdmin(pw) {
  const real = PropertiesService.getScriptProperties().getProperty('ADMIN_PASSWORD');
  return !!(real && pw && String(pw) === real);
}

function limit(kind) {
  const cache = CacheService.getScriptCache();
  const key = 'rl:' + kind + ':' + Math.floor(Date.now() / 600000);
  const n = Number(cache.get(key) || 0) + 1;
  cache.put(key, String(n), 700);
  if (n > LIMITS[kind]) throw new Error('Too many requests right now. Try again in a few minutes.');
}

function sheet(name, headers) {
  const ss = SpreadsheetApp.getActiveSpreadsheet();
  let sh = ss.getSheetByName(name);
  if (!sh) {
    sh = ss.insertSheet(name);
    sh.appendRow(headers);
    sh.setFrozenRows(1);
    sh.getRange(1, 1, 1, headers.length).setFontWeight('bold');
  }
  return sh;
}
const getSheet = () => sheet(SHEET_NAME, HEADERS);
const getLines = () => sheet(LINES_SHEET, LINE_HEADERS);

function withLock(fn) {
  const lock = LockService.getScriptLock();
  lock.waitLock(20000);
  try { return fn(); } finally { lock.releaseLock(); }
}

/* ---------- battles ---------- */

function rows(sh) {
  const last = sh.getLastRow();
  if (last < 2) return [];
  return sh.getRange(2, 1, last - 1, sh.getLastColumn()).getValues();
}

function listBattles(withPending) {
  return rows(getSheet())
    .map(r => { try { return JSON.parse(r[HEADERS.length - 1]); } catch (e) { return null; } })
    .filter(b => b && (withPending || b.status !== 'pending'))
    .map(b => { if (!withPending) delete b.srv; return b; });  /* the server name is for admins */
}

function lineText(lines) {
  return (lines || []).map(l => `${l.name || l.reg} (${l.players}/${l.cap}) ${l.stars || 0}★ ${l.score}`).join('; ');
}

function rowOf(b) {
  const L = b.sides[0], R = b.sides[1];
  const winner = b.win === 0 ? (L.army || 'Left army') : b.win === 1 ? (R.army || 'Right army') : 'Draw';
  return [b.id, b.status === 'pending' ? 'Pending' : 'Approved', b.date, b.battle || '', b.map || '', b.srv || '', winner,
    L.army || '', L.tickets || '', R.army || '', R.tickets || '',
    lineText(L.lineNames), lineText(R.lineNames), b.by || '', new Date(), JSON.stringify(b)];
}

function checkBattle(b) {
  if (!b || !b.id || !Array.isArray(b.sides) || b.sides.length !== 2) throw new Error('Battle is missing information');
  if (JSON.stringify(b).length > 60000) throw new Error('Battle is too large');
  if (b.sides.some(s => !Array.isArray(s.lines) || s.lines.length > 12)) throw new Error('Battle has too many lines');
}

/* anyone: always saved as pending, never overwrites an existing battle */
function submitBattle(b) {
  checkBattle(b);
  b.status = 'pending';
  b.id = 'p' + Date.now().toString(36) + Math.random().toString(36).slice(2, 6);
  (b.newRegs || []).forEach(r => { if (!/^n/.test(String(r.id))) throw new Error('Bad line id'); });
  return withLock(() => { getSheet().appendRow(rowOf(b)); return { ok: true, id: b.id, pending: true }; });
}

/* admins: add or replace a battle */
function writeBattle(b, status) {
  checkBattle(b);
  if (status) b.status = status;
  if (b.status !== 'pending') delete b.status;
  return withLock(() => {
    const sh = getSheet();
    const data = rows(sh);
    for (let i = 0; i < data.length; i++) {
      if (String(data[i][0]) === String(b.id)) {
        sh.getRange(i + 2, 1, 1, HEADERS.length).setValues([rowOf(b)]);
        return { ok: true, updated: true };
      }
    }
    sh.appendRow(rowOf(b));
    return { ok: true };
  });
}

function setStatus(id, status) {
  const b = listBattles(true).find(x => String(x.id) === String(id));
  if (!b) throw new Error('Battle not found');
  return writeBattle(b, status);
}

function deleteBattle(id) {
  return withLock(() => {
    const sh = getSheet();
    const data = rows(sh);
    for (let i = data.length - 1; i >= 0; i--) {
      if (String(data[i][0]) === String(id)) sh.deleteRow(i + 2);
    }
    return { ok: true };
  });
}

/* ---------- lines ---------- */

function listLines() {
  return rows(getLines())
    .map(r => { try { return JSON.parse(r[LINE_HEADERS.length - 1]); } catch (e) { return null; } })
    .filter(Boolean);
}

/* each line record replaces the site's own copy of that line; del:1 removes it */
function saveLines(list) {
  if (!Array.isArray(list) || list.length > 500) throw new Error('Bad line list');
  return withLock(() => {
    const sh = getLines();
    const data = rows(sh);
    const at = {};
    data.forEach((r, i) => at[String(r[0])] = i + 2);
    list.forEach(l => {
      if (!l || !l.id || JSON.stringify(l).length > 4000) return;
      const type = l.del ? 'Deleted' : l.sup || (l.fus ? 'fus' : 'line');
      const row = [l.id, l.n || '', l.nat || '', l.par || '', l.c || '', type, new Date(), JSON.stringify(l)];
      if (at[l.id]) sh.getRange(at[l.id], 1, 1, LINE_HEADERS.length).setValues([row]);
      else { sh.appendRow(row); at[l.id] = sh.getLastRow(); }
    });
    return { ok: true };
  });
}

/* moves every battle row of one line onto another */
function mergeLine(from, to) {
  if (!from || !to || from === to) throw new Error('Pick two different lines');
  return withLock(() => {
    const sh = getSheet();
    const data = rows(sh);
    let n = 0;
    data.forEach((r, i) => {
      let b; try { b = JSON.parse(r[HEADERS.length - 1]); } catch (e) { return; }
      let hit = false;
      b.sides.forEach(s => s.lines.forEach(l => { if (l.reg === from) { l.reg = to; hit = true; } }));
      if (hit) { sh.getRange(i + 2, HEADERS.length).setValue(JSON.stringify(b)); n++; }
    });
    return { ok: true, battles: n };
  });
}

/* ---------- Gemini ---------- */

function readScreenshot(b) {
  const props = PropertiesService.getScriptProperties();
  const key = props.getProperty('GEMINI_API_KEY');
  if (!key) throw new Error('GEMINI_API_KEY is not set in Script Properties');
  if (!b.data || !b.mime) throw new Error('No screenshot was sent');
  if (String(b.data).length > 8000000) throw new Error('Screenshot is too large');
  const custom = props.getProperty('GEMINI_MODEL');
  const models = custom ? [custom] : DEFAULT_MODELS;
  const payload = {
    contents: [{ role: 'user', parts: [
      { text: String(b.prompt || '').slice(0, 6000) },
      { inline_data: { mime_type: b.mime, data: b.data } }
    ] }],
    generationConfig: { temperature: 0, responseMimeType: 'application/json' }
  };
  let lastErr = '';
  for (const model of models) {
    const res = UrlFetchApp.fetch(
      `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(model)}:generateContent`,
      { method: 'post', contentType: 'application/json', headers: { 'x-goog-api-key': key },
        payload: JSON.stringify(payload), muteHttpExceptions: true });
    const code = res.getResponseCode();
    const text = res.getContentText();
    if (code === 404) { lastErr = `Model ${model} was not found`; continue; }
    if (code === 429) throw new Error('Gemini is busy or the free limit was reached. Try again in a minute.');
    if (code !== 200) throw new Error(`Gemini error ${code}: ${text.slice(0, 300)}`);
    const json = JSON.parse(text);
    const parts = (((json.candidates || [])[0] || {}).content || {}).parts || [];
    const answer = parts.map(p => p.text || '').join('').replace(/^```(?:json)?\s*|\s*```$/g, '').trim();
    return JSON.parse(answer);
  }
  throw new Error(lastErr + '. Set GEMINI_MODEL in Script Properties to a current model id.');
}
