/**
 * NWL Stats – shared code for the Cloudflare backend.
 *
 * Data lives in a Cloudflare D1 database, bound to the site as "DB".
 * Secrets live in the Pages project's settings (Variables and Secrets), never in the site:
 *   ADMIN_PASSWORD   the password you give to admins
 *   GEMINI_API_KEY   your key from Google AI Studio
 *   GEMINI_MODEL     (optional) a Gemini model id, if the default stops working
 */

export const EMOJIS = ['fire', 'skull', 'crown', 'clap'];
/* how many screenshot reads, battle submissions and reactions anyone may make, per 10 minutes, across the whole site */
export const LIMITS = { read: 40, submit: 20, react: 300 };
const DEFAULT_MODELS = ['gemini-flash-latest', 'gemini-2.5-flash'];

let ready = false;
export async function ensure(db) {
  if (ready) return;
  await db.batch([
    db.prepare(`CREATE TABLE IF NOT EXISTS battles (id TEXT PRIMARY KEY, status TEXT NOT NULL DEFAULT 'approved', date TEXT, data TEXT NOT NULL, saved_at TEXT)`),
    db.prepare(`CREATE TABLE IF NOT EXISTS lines (id TEXT PRIMARY KEY, data TEXT NOT NULL, saved_at TEXT)`),
    db.prepare(`CREATE TABLE IF NOT EXISTS reactions (battle TEXT NOT NULL, line TEXT NOT NULL, emoji TEXT NOT NULL, voter TEXT NOT NULL, at TEXT, PRIMARY KEY (battle, line, emoji, voter))`),
    db.prepare(`CREATE TABLE IF NOT EXISTS rl (k TEXT PRIMARY KEY, n INTEGER NOT NULL, exp INTEGER NOT NULL)`),
    db.prepare(`CREATE TABLE IF NOT EXISTS meta (k TEXT PRIMARY KEY, v TEXT)`)
  ]);
  ready = true;
}

export class ApiError extends Error { constructor(msg, code) { super(msg); this.code = code; } }

export const json = (obj, status = 200) => new Response(JSON.stringify(obj), {
  status,
  headers: { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store', 'access-control-allow-origin': '*' }
});

export function isAdmin(env, pw) {
  const real = String(env.ADMIN_PASSWORD || '');
  const got = String(pw || '');
  if (!real || !got || real.length !== got.length) return false;
  let d = 0;
  for (let i = 0; i < real.length; i++) d |= real.charCodeAt(i) ^ got.charCodeAt(i);
  return d === 0;
}

export async function limit(db, kind) {
  const now = Date.now(), win = Math.floor(now / 600000);
  const row = await db.prepare(`INSERT INTO rl (k, n, exp) VALUES (?, 1, ?) ON CONFLICT(k) DO UPDATE SET n = n + 1 RETURNING n`)
    .bind(kind + ':' + win, now + 700000).first();
  if (Math.random() < 0.05) await db.prepare(`DELETE FROM rl WHERE exp < ?`).bind(now).run();
  if ((row?.n || 0) > LIMITS[kind]) throw new ApiError('Too many requests right now. Try again in a few minutes.', 'rate_limited');
}

const parse = s => { try { return JSON.parse(s); } catch (e) { return null; } };

/* ---------- battles ---------- */

export async function listBattles(db, withPending) {
  const { results } = await db.prepare(`SELECT data FROM battles ${withPending ? '' : "WHERE status <> 'pending'"} ORDER BY rowid`).all();
  return results.map(r => parse(r.data)).filter(Boolean).map(b => { if (!withPending) delete b.srv; return b; });  /* the server name is for admins */
}

export async function getBattle(db, id) {
  const r = await db.prepare(`SELECT data FROM battles WHERE id = ?`).bind(String(id)).first();
  return r ? parse(r.data) : null;
}

function checkBattle(b) {
  if (!b || !b.id || !Array.isArray(b.sides) || b.sides.length !== 2) throw new ApiError('Battle is missing information');
  if (JSON.stringify(b).length > 60000) throw new ApiError('Battle is too large');
  if (b.sides.some(s => !Array.isArray(s.lines) || s.lines.length > 12)) throw new ApiError('Battle has too many lines');
}

const putBattle = (db, b) => db.prepare(
  `INSERT INTO battles (id, status, date, data, saved_at) VALUES (?, ?, ?, ?, ?)
   ON CONFLICT(id) DO UPDATE SET status = excluded.status, date = excluded.date, data = excluded.data, saved_at = excluded.saved_at`)
  .bind(String(b.id), b.status === 'pending' ? 'pending' : 'approved', String(b.date || ''), JSON.stringify(b), new Date().toISOString());

/* anyone: always saved as pending, never overwrites an existing battle */
export async function submitBattle(db, b) {
  checkBattle(b);
  b.status = 'pending';
  b.id = 'p' + Date.now().toString(36) + Math.random().toString(36).slice(2, 6);
  (b.newRegs || []).forEach(r => { if (!/^n/.test(String(r.id))) throw new ApiError('Bad line id'); });
  await putBattle(db, b).run();
  return { ok: true, id: b.id, pending: true };
}

/* admins: add or replace a battle */
export async function writeBattle(db, b, status) {
  checkBattle(b);
  if (status) b.status = status;
  if (b.status !== 'pending') delete b.status;
  const had = await db.prepare(`SELECT 1 AS x FROM battles WHERE id = ?`).bind(String(b.id)).first();
  await putBattle(db, b).run();
  return had ? { ok: true, updated: true } : { ok: true };
}

export async function setStatus(db, id, status) {
  const b = await getBattle(db, id);
  if (!b) throw new ApiError('Battle not found');
  return writeBattle(db, b, status);
}

export async function deleteBattle(db, id) {
  await db.batch([
    db.prepare(`DELETE FROM battles WHERE id = ?`).bind(String(id)),
    db.prepare(`DELETE FROM reactions WHERE battle = ?`).bind(String(id))
  ]);
  return { ok: true };
}

/* ---------- lines ---------- */

export async function listLines(db) {
  const { results } = await db.prepare(`SELECT data FROM lines ORDER BY rowid`).all();
  return results.map(r => parse(r.data)).filter(Boolean);
}

/* each line record replaces the site's own copy of that line; del:1 removes it */
export async function saveLines(db, list) {
  if (!Array.isArray(list) || list.length > 500) throw new ApiError('Bad line list');
  const now = new Date().toISOString(), st = [];
  for (const l of list) {
    if (!l || !l.id || JSON.stringify(l).length > 45000) continue;
    if (l.pic && !/^data:image\/(png|jpeg|webp);base64,[A-Za-z0-9+/=]+$/.test(l.pic) && String(l.pic).length > 200) continue;
    st.push(db.prepare(`INSERT INTO lines (id, data, saved_at) VALUES (?, ?, ?) ON CONFLICT(id) DO UPDATE SET data = excluded.data, saved_at = excluded.saved_at`)
      .bind(String(l.id), JSON.stringify(l), now));
  }
  if (st.length) await db.batch(st);
  return { ok: true };
}

/* moves every battle row of one line onto another */
export async function mergeLine(db, from, to) {
  if (!from || !to || from === to) throw new ApiError('Pick two different lines');
  const { results } = await db.prepare(`SELECT id, data FROM battles`).all();
  const st = [];
  for (const r of results) {
    const b = parse(r.data); if (!b) continue;
    let hit = false;
    b.sides.forEach(s => s.lines.forEach(l => { if (l.reg === from) { l.reg = to; hit = true; } }));
    if (hit) st.push(db.prepare(`UPDATE battles SET data = ? WHERE id = ?`).bind(JSON.stringify(b), r.id));
  }
  st.push(db.prepare(`UPDATE OR IGNORE reactions SET line = ? WHERE line = ?`).bind(to, from));
  st.push(db.prepare(`DELETE FROM reactions WHERE line = ?`).bind(from));
  await db.batch(st);
  return { ok: true, battles: st.length - 2 };
}

/* ---------- reactions ---------- */
/* emoji reactions to one line's performance in one battle; each browser can give each emoji once */

export async function listReactions(db) {
  const { results } = await db.prepare(`SELECT battle, line, emoji, COUNT(*) AS n FROM reactions GROUP BY battle, line, emoji`).all();
  const out = {};
  results.forEach(r => { if (EMOJIS.indexOf(r.emoji) < 0) return; const k = r.battle + '|' + r.line; (out[k] = out[k] || {})[r.emoji] = r.n; });
  return out;
}

export async function react(db, b) {
  const battle = String(b.battle || ''), line = String(b.line || ''), emoji = String(b.emoji || ''), voter = String(b.voter || '');
  if (!/^[\w-]{1,40}$/.test(battle) || !/^[\w-]{1,40}$/.test(line) || !/^[\w-]{8,40}$/.test(voter) || EMOJIS.indexOf(emoji) < 0) throw new ApiError('Bad reaction');
  const m = await getBattle(db, battle);
  if (!m || m.status === 'pending' || !m.sides.some(s => s.lines.some(l => String(l.reg) === line))) throw new ApiError('That line was not in that battle');
  if (b.on) await db.prepare(`INSERT OR IGNORE INTO reactions (battle, line, emoji, voter, at) VALUES (?, ?, ?, ?, ?)`).bind(battle, line, emoji, voter, new Date().toISOString()).run();
  else await db.prepare(`DELETE FROM reactions WHERE battle = ? AND line = ? AND emoji = ? AND voter = ?`).bind(battle, line, emoji, voter).run();
  const { results } = await db.prepare(`SELECT emoji, COUNT(*) AS n FROM reactions WHERE battle = ? AND line = ? GROUP BY emoji`).bind(battle, line).all();
  const counts = {}; results.forEach(r => counts[r.emoji] = r.n);
  return { ok: true, counts };
}

/* ---------- moving in from the Google Sheet, backups, link-preview stats ---------- */

export async function importAll(db, body) {
  const battles = Array.isArray(body.battles) ? body.battles : [], lines = Array.isArray(body.lines) ? body.lines : [];
  const have = await db.prepare(`SELECT COUNT(*) AS n FROM battles`).first();
  if ((have?.n || 0) > 0 && !body.replace) throw new ApiError('This database already has battles. Import again with "replace" to overwrite them.', 'not_empty');
  const st = [];
  if (body.replace) { st.push(db.prepare(`DELETE FROM battles`), db.prepare(`DELETE FROM lines`), db.prepare(`DELETE FROM reactions`)); }
  for (const b of battles) { if (b && b.id && Array.isArray(b.sides)) st.push(putBattle(db, b)); }
  const now = new Date().toISOString();
  for (const l of lines) { if (l && l.id) st.push(db.prepare(`INSERT OR REPLACE INTO lines (id, data, saved_at) VALUES (?, ?, ?)`).bind(String(l.id), JSON.stringify(l), now)); }
  /* the Sheet only reports reaction counts, so each counted reaction is kept under a placeholder voter */
  const rx = body.reactions && typeof body.reactions === 'object' ? body.reactions : {};
  for (const k of Object.keys(rx)) {
    const [battle, line] = k.split('|');
    for (const e of Object.keys(rx[k] || {})) {
      if (EMOJIS.indexOf(e) < 0) continue;
      const n = Math.min(500, Number(rx[k][e]) || 0);
      for (let i = 0; i < n; i++) st.push(db.prepare(`INSERT OR IGNORE INTO reactions (battle, line, emoji, voter, at) VALUES (?, ?, ?, ?, ?)`).bind(battle, line, e, 'imported-' + i, now));
    }
  }
  for (let i = 0; i < st.length; i += 90) await db.batch(st.slice(i, i + 90));
  return { ok: true, battles: battles.length, lines: lines.length };
}

export async function setMeta(db, k, v) {
  await db.prepare(`INSERT INTO meta (k, v) VALUES (?, ?) ON CONFLICT(k) DO UPDATE SET v = excluded.v`).bind(k, v).run();
}
export async function getMeta(db, k) {
  const r = await db.prepare(`SELECT v FROM meta WHERE k = ?`).bind(k).first();
  return r ? r.v : null;
}

/* ---------- Gemini ---------- */

export async function readScreenshot(env, b) {
  const key = env.GEMINI_API_KEY;
  if (!key) throw new ApiError('GEMINI_API_KEY is not set in the Cloudflare project settings');
  if (!b.data || !b.mime) throw new ApiError('No screenshot was sent');
  if (String(b.data).length > 8000000) throw new ApiError('Screenshot is too large');
  const models = env.GEMINI_MODEL ? [env.GEMINI_MODEL] : DEFAULT_MODELS;
  const payload = {
    contents: [{ role: 'user', parts: [
      { text: String(b.prompt || '').slice(0, 6000) },
      { inline_data: { mime_type: String(b.mime), data: String(b.data) } }
    ] }],
    generationConfig: { temperature: 0, responseMimeType: 'application/json' }
  };
  let lastErr = '';
  for (const model of models) {
    const res = await fetch(`https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(model)}:generateContent`, {
      method: 'POST', headers: { 'content-type': 'application/json', 'x-goog-api-key': key }, body: JSON.stringify(payload)
    });
    const text = await res.text();
    if (res.status === 404) { lastErr = `Model ${model} was not found`; continue; }
    if (res.status === 429) throw new ApiError('Gemini is busy or the free limit was reached. Try again in a minute.', 'rate_limited');
    if (res.status !== 200) throw new ApiError(`Gemini error ${res.status}: ${text.slice(0, 300)}`);
    const data = JSON.parse(text);
    const parts = (((data.candidates || [])[0] || {}).content || {}).parts || [];
    const answer = parts.map(p => p.text || '').join('').replace(/^```(?:json)?\s*|\s*```$/g, '').trim();
    return JSON.parse(answer);
  }
  throw new ApiError(lastErr + '. Set GEMINI_MODEL in the Cloudflare project settings to a current model id.');
}
