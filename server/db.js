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
export const LIMITS = { read: 40, submit: 20, react: 300, readq: 3000, report: 30 };
const DEFAULT_MODELS = ['gemini-flash-latest', 'gemini-2.5-flash'];

let ready = false;
export async function ensure(db) {
  if (ready) return;
  await db.batch([
    db.prepare(
      `CREATE TABLE IF NOT EXISTS battles (id TEXT PRIMARY KEY, status TEXT NOT NULL DEFAULT 'approved', date TEXT, data TEXT NOT NULL, saved_at TEXT)`
    ),
    db.prepare(`CREATE TABLE IF NOT EXISTS lines (id TEXT PRIMARY KEY, data TEXT NOT NULL, saved_at TEXT)`),
    db.prepare(
      `CREATE TABLE IF NOT EXISTS reactions (battle TEXT NOT NULL, line TEXT NOT NULL, emoji TEXT NOT NULL, voter TEXT NOT NULL, at TEXT, PRIMARY KEY (battle, line, emoji, voter))`
    ),
    db.prepare(
      `CREATE TABLE IF NOT EXISTS rl (k TEXT PRIMARY KEY, n INTEGER NOT NULL, exp INTEGER NOT NULL)`
    ),
    db.prepare(`CREATE TABLE IF NOT EXISTS meta (k TEXT PRIMARY KEY, v TEXT)`),
    /* the screenshot-reading queue: waiting tickets, and recent Gemini calls */
    db.prepare(
      `CREATE TABLE IF NOT EXISTS gq (id TEXT PRIMARY KEY, t INTEGER NOT NULL, seen INTEGER NOT NULL, slot INTEGER NOT NULL DEFAULT 0, tries INTEGER NOT NULL DEFAULT 0)`
    ),
    db.prepare(`CREATE TABLE IF NOT EXISTS gcalls (t INTEGER NOT NULL, tk TEXT)`),
    /* scoreboard screenshots sent in with battles, kept apart so the battle list stays small */
    db.prepare(`CREATE TABLE IF NOT EXISTS shots (battle TEXT PRIMARY KEY, mime TEXT NOT NULL, data TEXT NOT NULL, at TEXT)`),
    /* indexes: let the database jump straight to the rows it needs as the tables grow */
    db.prepare(`CREATE INDEX IF NOT EXISTS battles_status_date ON battles (status, date)`),
    db.prepare(`CREATE INDEX IF NOT EXISTS reactions_battle ON reactions (battle)`),
    db.prepare(`CREATE INDEX IF NOT EXISTS rl_exp ON rl (exp)`),
    db.prepare(`CREATE INDEX IF NOT EXISTS gcalls_t ON gcalls (t)`)
  ]);
  ready = true;
}

export class ApiError extends Error {
  constructor(msg, code) {
    super(msg);
    this.code = code;
  }
}

export const json = (obj, status = 200) =>
  new Response(JSON.stringify(obj), {
    status,
    headers: {
      'content-type': 'application/json; charset=utf-8',
      'cache-control': 'no-store',
      'access-control-allow-origin': '*'
    }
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
  const now = Date.now(),
    win = Math.floor(now / 600000);
  const row = await db
    .prepare(`INSERT INTO rl (k, n, exp) VALUES (?, 1, ?) ON CONFLICT(k) DO UPDATE SET n = n + 1 RETURNING n`)
    .bind(kind + ':' + win, now + 700000)
    .first();
  if (Math.random() < 0.05) await db.prepare(`DELETE FROM rl WHERE exp < ?`).bind(now).run();
  if ((row?.n || 0) > LIMITS[kind])
    throw new ApiError('Too many requests right now. Try again in a few minutes.', 'rate_limited');
}

const parse = s => {
  try {
    return JSON.parse(s);
  } catch (e) {
    return null;
  }
};

/* ---------- battles ---------- */

export async function listBattles(db, withPending) {
  const { results } = await db
    .prepare(
      `SELECT data, saved_at FROM battles ${withPending ? '' : "WHERE status <> 'pending'"} ORDER BY rowid`
    )
    .all();
  return results
    .map(r => {
      const b = parse(r.data);
      if (b && withPending && !b.sent && r.saved_at) b.sent = r.saved_at;
      return b;
    })
    .filter(Boolean)
    .map(b => {
      if (!withPending) {
        delete b.srv;
        delete b.contact;
        delete b.by;
      }
      return b;
    }); /* the server name, the sender's name and Discord contact are for admins; the send time is shown to everyone */
}

export async function getBattle(db, id) {
  const r = await db.prepare(`SELECT data FROM battles WHERE id = ?`).bind(String(id)).first();
  return r ? parse(r.data) : null;
}

function checkBattle(b) {
  if (!b || !b.id || !Array.isArray(b.sides) || b.sides.length !== 2)
    throw new ApiError('Battle is missing information');
  if (JSON.stringify(b).length > 60000) throw new ApiError('Battle is too large');
  if (b.sides.some(s => !Array.isArray(s.lines) || s.lines.length > 12))
    throw new ApiError('Battle has too many lines');
}

const putBattle = (db, b) =>
  db
    .prepare(
      `INSERT INTO battles (id, status, date, data, saved_at) VALUES (?, ?, ?, ?, ?)
   ON CONFLICT(id) DO UPDATE SET status = excluded.status, date = excluded.date, data = excluded.data, saved_at = excluded.saved_at`
    )
    .bind(
      String(b.id),
      b.status === 'pending' ? 'pending' : 'approved',
      String(b.date || ''),
      JSON.stringify(b),
      new Date().toISOString()
    );

/* proof of a battle: a link to the Discord message with the screenshot, or the screenshot itself */
const DISCORD_LINK = /^https:\/\/(?:(?:ptb|canary)\.)?discord(?:app)?\.com\/channels\/\d+\/\d+(?:\/\d+)?\/?$/;
const SHOT_MAX = 1500000; /* characters of base64, about 1.1 MB of picture */
function checkShot(shot) {
  if (!shot) return null;
  if (!/^image\/(jpeg|png|webp)$/.test(String(shot.mime)) || typeof shot.data !== 'string')
    throw new ApiError('The screenshot is not a picture');
  if (shot.data.length > SHOT_MAX) throw new ApiError('The screenshot is too large');
  if (!/^[A-Za-z0-9+/]+=*$/.test(shot.data)) throw new ApiError('The screenshot is not a picture');
  return shot;
}
const putShot = (db, id, shot) =>
  db
    .prepare(
      `INSERT INTO shots (battle, mime, data, at) VALUES (?, ?, ?, ?)
   ON CONFLICT(battle) DO UPDATE SET mime = excluded.mime, data = excluded.data, at = excluded.at`
    )
    .bind(String(id), shot.mime, shot.data, new Date().toISOString());

export async function getShot(db, id) {
  return db.prepare(`SELECT mime, data FROM shots WHERE battle = ?`).bind(String(id)).first();
}

/* anyone: always saved as pending, never overwrites an existing battle */
export async function submitBattle(db, b, shot) {
  checkBattle(b);
  shot = checkShot(shot);
  if (b.link && !DISCORD_LINK.test(String(b.link).trim())) delete b.link;
  if (!shot && !b.link)
    throw new ApiError('Add the scoreboard screenshot, or a Discord link to the message with it.');
  b.status = 'pending';
  b.sent = new Date().toISOString(); /* when it was sent in, by the server's clock */
  b.id = 'p' + Date.now().toString(36) + Math.random().toString(36).slice(2, 6);
  (b.newRegs || []).forEach(r => {
    if (!/^n/.test(String(r.id))) throw new ApiError('Bad line id');
  });
  if (shot) b.hasShot = 1;
  else delete b.hasShot;
  await db.batch(shot ? [putBattle(db, b), putShot(db, b.id, shot)] : [putBattle(db, b)]);
  return { ok: true, id: b.id, pending: true };
}

/* admins: add or replace a battle */
export async function writeBattle(db, b, status, shot) {
  checkBattle(b);
  shot = checkShot(shot);
  if (shot) b.hasShot = 1;
  if (status) b.status = status;
  if (b.status !== 'pending') delete b.status;
  const had = await db.prepare(`SELECT 1 AS x FROM battles WHERE id = ?`).bind(String(b.id)).first();
  if (!had && !b.sent) b.sent = new Date().toISOString();
  await db.batch(shot ? [putBattle(db, b), putShot(db, b.id, shot)] : [putBattle(db, b)]);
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
    db.prepare(`DELETE FROM shots WHERE battle = ?`).bind(String(id)),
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
  const now = new Date().toISOString(),
    st = [];
  for (const l of list) {
    if (!l || !l.id || JSON.stringify(l).length > 45000) continue;
    if (
      l.pic &&
      !/^data:image\/(png|jpeg|webp);base64,[A-Za-z0-9+/=]+$/.test(l.pic) &&
      String(l.pic).length > 200
    )
      continue;
    st.push(
      db
        .prepare(
          `INSERT INTO lines (id, data, saved_at) VALUES (?, ?, ?) ON CONFLICT(id) DO UPDATE SET data = excluded.data, saved_at = excluded.saved_at`
        )
        .bind(String(l.id), JSON.stringify(l), now)
    );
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
    const b = parse(r.data);
    if (!b) continue;
    let hit = false;
    b.sides.forEach(s =>
      s.lines.forEach(l => {
        if (l.reg === from) {
          l.reg = to;
          hit = true;
        }
      })
    );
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
  const { results } = await db
    .prepare(`SELECT battle, line, emoji, COUNT(*) AS n FROM reactions GROUP BY battle, line, emoji`)
    .all();
  const out = {};
  results.forEach(r => {
    if (EMOJIS.indexOf(r.emoji) < 0) return;
    const k = r.battle + '|' + r.line;
    (out[k] = out[k] || {})[r.emoji] = r.n;
  });
  return out;
}

export async function react(db, b) {
  const battle = String(b.battle || ''),
    line = String(b.line || ''),
    emoji = String(b.emoji || ''),
    voter = String(b.voter || '');
  if (
    !/^[\w-]{1,40}$/.test(battle) ||
    !/^[\w-]{1,40}$/.test(line) ||
    !/^[\w-]{8,40}$/.test(voter) ||
    EMOJIS.indexOf(emoji) < 0
  )
    throw new ApiError('Bad reaction');
  const m = await getBattle(db, battle);
  if (!m || m.status === 'pending' || !m.sides.some(s => s.lines.some(l => String(l.reg) === line)))
    throw new ApiError('That line was not in that battle');
  if (b.on)
    await db
      .prepare(`INSERT OR IGNORE INTO reactions (battle, line, emoji, voter, at) VALUES (?, ?, ?, ?, ?)`)
      .bind(battle, line, emoji, voter, new Date().toISOString())
      .run();
  else
    await db
      .prepare(`DELETE FROM reactions WHERE battle = ? AND line = ? AND emoji = ? AND voter = ?`)
      .bind(battle, line, emoji, voter)
      .run();
  const { results } = await db
    .prepare(`SELECT emoji, COUNT(*) AS n FROM reactions WHERE battle = ? AND line = ? GROUP BY emoji`)
    .bind(battle, line)
    .all();
  const counts = {};
  results.forEach(r => (counts[r.emoji] = r.n));
  return { ok: true, counts };
}

/* ---------- restoring and downloading backups, link-preview stats ---------- */

export async function importAll(db, body) {
  const battles = Array.isArray(body.battles) ? body.battles : [],
    lines = Array.isArray(body.lines) ? body.lines : [];
  const have = await db.prepare(`SELECT COUNT(*) AS n FROM battles`).first();
  if ((have?.n || 0) > 0 && !body.replace)
    throw new ApiError(
      'This database already has battles. Import again with "replace" to overwrite them.',
      'not_empty'
    );
  const st = [];
  if (body.replace) {
    st.push(
      db.prepare(`DELETE FROM battles`),
      db.prepare(`DELETE FROM lines`),
      db.prepare(`DELETE FROM reactions`)
    );
  }
  for (const b of battles) {
    if (b && b.id && Array.isArray(b.sides)) st.push(putBattle(db, b));
  }
  const now = new Date().toISOString();
  for (const l of lines) {
    if (l && l.id)
      st.push(
        db
          .prepare(`INSERT OR REPLACE INTO lines (id, data, saved_at) VALUES (?, ?, ?)`)
          .bind(String(l.id), JSON.stringify(l), now)
      );
  }
  /* a backup keeps reaction counts only, so each counted reaction is restored under a placeholder voter */
  const rx = body.reactions && typeof body.reactions === 'object' ? body.reactions : {};
  for (const k of Object.keys(rx)) {
    const [battle, line] = k.split('|');
    for (const e of Object.keys(rx[k] || {})) {
      if (EMOJIS.indexOf(e) < 0) continue;
      const n = Math.min(500, Number(rx[k][e]) || 0);
      for (let i = 0; i < n; i++)
        st.push(
          db
            .prepare(
              `INSERT OR IGNORE INTO reactions (battle, line, emoji, voter, at) VALUES (?, ?, ?, ?, ?)`
            )
            .bind(battle, line, e, 'imported-' + i, now)
        );
    }
  }
  for (let i = 0; i < st.length; i += 90) await db.batch(st.slice(i, i + 90));
  return { ok: true, battles: battles.length, lines: lines.length };
}

export async function setMeta(db, k, v) {
  await db
    .prepare(`INSERT INTO meta (k, v) VALUES (?, ?) ON CONFLICT(k) DO UPDATE SET v = excluded.v`)
    .bind(k, v)
    .run();
}
export async function getMeta(db, k) {
  const r = await db.prepare(`SELECT v FROM meta WHERE k = ?`).bind(k).first();
  return r ? r.v : null;
}

/* ---------- Gemini ---------- */

/* ---------- reading a scoreboard screenshot: Gemini first, then backups ----------
   Gemini (GEMINI_API_KEY), waiting in a queue when its per-minute limit is reached. Only if Gemini is down or
   out for the day: Mistral (if MISTRAL_API_KEY is set), then Cloudflare Workers AI (needs no key). */

const tidyJson = t =>
  JSON.parse(
    String(t || '')
      .replace(/^\s*```(?:json)?\s*|\s*```\s*$/g, '')
      .trim()
  );

async function readGemini(env, key, b) {
  const models = env.GEMINI_MODEL ? [env.GEMINI_MODEL] : DEFAULT_MODELS;
  let lastErr = '';
  for (const model of models) {
    for (const think of [true, false]) {
      const payload = {
        contents: [
          { role: 'user', parts: [{ text: b.prompt }, { inline_data: { mime_type: b.mime, data: b.data } }] }
        ],
        generationConfig: {
          temperature: 0,
          responseMimeType: 'application/json',
          ...(think ? { thinkingConfig: { thinkingLevel: 'low' } } : {})
        }
      };
      const res = await fetch(
        `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(model)}:generateContent`,
        {
          method: 'POST',
          headers: { 'content-type': 'application/json', 'x-goog-api-key': key },
          body: JSON.stringify(payload)
        }
      );
      const text = await res.text();
      if (res.status === 400 && think && /think/i.test(text))
        continue; /* this model doesn't take a thinking level: ask again without it */
      if (res.status === 404) {
        lastErr = `model ${model} not found`;
        break;
      }
      if (res.status === 429) {
        const er = new ApiError('Gemini is busy or its free limit was reached', 'rate_limited');
        er.daily = /per\s*day|PerDay|daily/i.test(text);
        throw er;
      }
      if (res.status !== 200) throw new ApiError(`Gemini error ${res.status}: ${text.slice(0, 200)}`);
      const parts = ((((JSON.parse(text).candidates || [])[0] || {}).content || {}).parts || []).filter(
        p => !p.thought
      );
      return tidyJson(parts.map(p => p.text || '').join(''));
    }
  }
  throw new ApiError(
    `Gemini: ${lastErr}. Set GEMINI_MODEL in the Cloudflare settings to a current model id.`
  );
}

async function readMistral(env, b) {
  const res = await fetch('https://api.mistral.ai/v1/chat/completions', {
    method: 'POST',
    headers: { 'content-type': 'application/json', authorization: 'Bearer ' + env.MISTRAL_API_KEY },
    body: JSON.stringify({
      model: env.MISTRAL_MODEL || 'mistral-small-latest',
      temperature: 0,
      response_format: { type: 'json_object' },
      messages: [
        {
          role: 'user',
          content: [
            { type: 'text', text: b.prompt },
            { type: 'image_url', image_url: `data:${b.mime};base64,${b.data}` }
          ]
        }
      ]
    })
  });
  const text = await res.text();
  if (res.status === 429) throw new ApiError('Mistral is busy or its free limit was reached', 'rate_limited');
  if (res.status !== 200) throw new ApiError(`Mistral error ${res.status}: ${text.slice(0, 200)}`);
  return tidyJson((((JSON.parse(text).choices || [])[0] || {}).message || {}).content);
}

async function readWorkersAI(env, b) {
  const model = env.WORKERS_AI_MODEL || '@cf/meta/llama-4-scout-17b-16e-instruct';
  const out = await env.AI.run(model, {
    max_tokens: 2500,
    temperature: 0,
    response_format: { type: 'json_object' },
    messages: [
      {
        role: 'user',
        content: [
          { type: 'text', text: b.prompt },
          { type: 'image_url', image_url: { url: `data:${b.mime};base64,${b.data}` } }
        ]
      }
    ]
  });
  const r = out && out.response;
  if (r && typeof r === 'object') return r;
  return tidyJson(r);
}

/* ---------- the queue ----------
   Gemini's free tier allows only a few reads a minute. Instead of being refused, each read takes a ticket.
   Tickets go in arrival order; a ticket may read once a slot is free in the last 60 seconds. A page that
   stops checking in (closed tab) loses its place after 20 seconds. */

const gemRpm = env => Math.max(1, Math.min(60, +env.GEMINI_RPM || 4));
const newTicket = () =>
  crypto.randomUUID ? crypto.randomUUID() : String(Date.now()) + Math.random().toString(36).slice(2);

export async function queueTurn(db, env, ticket) {
  const now = Date.now(),
    rpm = gemRpm(env);
  await db.batch([
    db.prepare(`DELETE FROM gcalls WHERE t < ?`).bind(now - 120000),
    db.prepare(`DELETE FROM gq WHERE seen < ?`).bind(now - 20000)
  ]);
  ticket = String(ticket || '').slice(0, 64) || newTicket();
  await db.batch([
    db.prepare(`INSERT OR IGNORE INTO gq (id, t, seen) VALUES (?, ?, ?)`).bind(ticket, now, now),
    db.prepare(`UPDATE gq SET seen = ? WHERE id = ?`).bind(now, ticket)
  ]);
  const me = await db.prepare(`SELECT t, slot FROM gq WHERE id = ?`).bind(ticket).first();
  if (me.slot && now - me.slot < 45000) return { go: true, ticket };
  const ahead = (
    await db
      .prepare(`SELECT COUNT(*) AS n FROM gq WHERE slot = 0 AND (t < ? OR (t = ? AND id < ?))`)
      .bind(me.t, me.t, ticket)
      .first()
  ).n;
  const pos = ahead + 1;
  const times = (
    await db
      .prepare(`SELECT t FROM gcalls WHERE t > ? ORDER BY t`)
      .bind(now - 60000)
      .all()
  ).results.map(r => r.t);
  const free = rpm - times.length;
  if (pos <= free) {
    const got = await db
      .prepare(
        `INSERT INTO gcalls (t, tk) SELECT ?, ? WHERE (SELECT COUNT(*) FROM gcalls WHERE t > ?) < ? RETURNING t`
      )
      .bind(now, ticket, now - 60000, rpm)
      .first();
    if (got) {
      await db.prepare(`UPDATE gq SET slot = ? WHERE id = ?`).bind(now, ticket).run();
      return { go: true, ticket };
    }
  }
  const need = pos - Math.max(0, free); /* how many slots must free up before it's our turn */
  const k = Math.min(times.length - 1, Math.max(0, need - 1));
  const wait = times.length ? times[k] + 60000 - now + Math.floor((need - 1) / rpm) * 60000 : 5000;
  return { queued: true, ticket, pos, wait: Math.max(1500, Math.min(180000, wait + 300)) };
}

/* Gemini said "too many" even though the queue let us through: everyone waits for the minute to pass */
async function queueBackOff(db, env, ticket) {
  const now = Date.now(),
    rpm = gemRpm(env);
  const st = [db.prepare(`UPDATE gq SET slot = 0, tries = tries + 1 WHERE id = ?`).bind(ticket)];
  for (let i = 0; i < rpm; i++) st.push(db.prepare(`INSERT INTO gcalls (t, tk) VALUES (?, '')`).bind(now));
  await db.batch(st);
  return ((await db.prepare(`SELECT tries FROM gq WHERE id = ?`).bind(ticket).first()) || {}).tries || 0;
}

const doneTicket = (db, ticket) =>
  db
    .prepare(`DELETE FROM gq WHERE id = ?`)
    .bind(ticket)
    .run()
    .catch(() => {});

export async function readScreenshot(env, body, db) {
  const b = {
    prompt: String(body.prompt || '').slice(0, 8000),
    mime: String(body.mime || ''),
    data: String(body.data || '')
  };
  const backups = [];
  if (env.MISTRAL_API_KEY) backups.push({ by: 'mistral', name: 'Mistral', run: () => readMistral(env, b) });
  if (env.AI && env.WORKERS_AI !== 'off')
    backups.push({ by: 'workers-ai', name: 'Cloudflare AI', run: () => readWorkersAI(env, b) });
  const fails = [];
  let ticket = '';

  if (env.GEMINI_API_KEY) {
    /* wait our turn (no image needed for that: action "readq" checks in without one) */
    const turn = await queueTurn(db, env, body.ticket);
    ticket = turn.ticket;
    if (!turn.go) return turn;
    if (!b.data || !b.mime) return { go: true, ticket };
    if (b.data.length > 8000000) {
      await doneTicket(db, ticket);
      throw new ApiError('Screenshot is too large');
    }
    await limit(db, 'read');
    try {
      const result = await readGemini(env, env.GEMINI_API_KEY, b);
      if (!result || !Array.isArray(result.sides)) throw new ApiError('answer was not a scoreboard');
      await doneTicket(db, ticket);
      return { result, by: 'gemini', name: 'Gemini', fallback: [] };
    } catch (e) {
      const daily = e.code === 'rate_limited' && e.daily;
      if (e.code === 'rate_limited' && !daily) {
        const tries = await queueBackOff(db, env, ticket);
        /* a few minutes of "too many" in a row: Gemini is probably out for the day, so try a backup */
        if (tries < 4 || !backups.length) return { queued: true, ticket, pos: 1, wait: 30000, busy: true };
      }
      fails.push({ name: 'Gemini', code: e.code, msg: String(e.message || e).slice(0, 200) });
    }
  } else if (!b.data || !b.mime) throw new ApiError('No screenshot was sent');
  else await limit(db, 'read');

  /* Gemini is down, out for the day, or not set up: backups */
  for (const r of backups) {
    try {
      const result = await r.run();
      if (!result || !Array.isArray(result.sides)) throw new ApiError('answer was not a scoreboard');
      if (ticket) await doneTicket(db, ticket);
      return { result, by: r.by, name: r.name, fallback: fails.map(f => f.name) };
    } catch (e) {
      fails.push({ name: r.name, code: e.code, msg: String(e.message || e).slice(0, 200) });
    }
  }
  if (ticket) await doneTicket(db, ticket);
  if (!fails.length)
    throw new ApiError('No AI reader is set up: add GEMINI_API_KEY in the Cloudflare settings');
  if (fails.every(f => f.code === 'rate_limited'))
    throw new ApiError(
      'Gemini has used up its free reads for today. Try again tomorrow, or fill the battle in by hand.',
      'rate_limited'
    );
  throw new ApiError(fails.map(f => `${f.name}: ${f.msg}`).join(' · '));
}

/* ---------- wrong admin passwords: 8 tries per 10 minutes from one connection ---------- */
export async function pwBlocked(db, ip) {
  const win = Math.floor(Date.now() / 600000);
  const row = await db
    .prepare(`SELECT n FROM rl WHERE k = ?`)
    .bind('pw:' + ip + ':' + win)
    .first();
  return (row?.n || 0) >= 8;
}
export async function pwFailed(db, ip) {
  const now = Date.now(),
    win = Math.floor(now / 600000);
  await db
    .prepare(`INSERT INTO rl (k, n, exp) VALUES (?, 1, ?) ON CONFLICT(k) DO UPDATE SET n = n + 1`)
    .bind('pw:' + ip + ':' + win, now + 700000)
    .run();
}

/* ---------- reported problems (from "Report a problem" on a battle) ---------- */
const REASONS = [
  'Wrong winner',
  'Wrong scores or tickets',
  'Wrong or missing line',
  'Duplicate battle',
  'Wrong date or map',
  'Something else'
];
async function ensureReports(db) {
  await db
    .prepare(
      `CREATE TABLE IF NOT EXISTS reports (id TEXT PRIMARY KEY, battle TEXT, at TEXT, status TEXT NOT NULL DEFAULT 'open', data TEXT NOT NULL)`
    )
    .run();
  await db.prepare(`CREATE INDEX IF NOT EXISTS reports_status_at ON reports (status, at)`).run();
}
export async function addReport(db, r) {
  if (!r || typeof r !== 'object') throw new ApiError('Bad report');
  const battle = String(r.battle || '').slice(0, 80),
    why = REASONS.includes(r.why) ? r.why : 'Something else';
  const txt = String(r.txt || '').slice(0, 600),
    who = String(r.who || '').slice(0, 60);
  if (!battle) throw new ApiError('Bad report');
  if (why === 'Something else' && !txt.trim()) throw new ApiError('Say what is wrong in Details.');
  const exists = await db.prepare(`SELECT 1 FROM battles WHERE id = ?`).bind(battle).first();
  if (!exists) throw new ApiError('That battle is not on the site.');
  await ensureReports(db);
  const id = 'rp' + Date.now().toString(36) + Math.random().toString(36).slice(2, 6),
    at = new Date().toISOString();
  await db
    .prepare(`INSERT INTO reports (id, battle, at, status, data) VALUES (?, ?, ?, 'open', ?)`)
    .bind(id, battle, at, JSON.stringify({ why, txt, who }))
    .run();
  await db
    .prepare(`DELETE FROM reports WHERE id NOT IN (SELECT id FROM reports ORDER BY at DESC LIMIT 300)`)
    .run();
  return { ok: true };
}
export async function listReports(db) {
  await ensureReports(db);
  const { results } = await db
    .prepare(`SELECT id, battle, at, data FROM reports WHERE status = 'open' ORDER BY at DESC LIMIT 100`)
    .all();
  return { reports: results.map(x => ({ id: x.id, battle: x.battle, at: x.at, ...(parse(x.data) || {}) })) };
}
export async function setReport(db, id, status) {
  if (!['open', 'done'].includes(status)) throw new ApiError('Bad status');
  await ensureReports(db);
  await db.prepare(`UPDATE reports SET status = ? WHERE id = ?`).bind(status, String(id)).run();
  return { ok: true };
}
