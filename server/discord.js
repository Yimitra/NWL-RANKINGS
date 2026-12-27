/* NWL Stats – Discord battle inbox.
 *
 * Every minute (Cloudflare cron) the Worker looks at one Discord channel (DISCORD_CHANNEL_ID) with the
 * NWL Stats bot (DISCORD_BOT_TOKEN). Each new battle post from the game's bot (posted there directly,
 * through "Follow", or forwarded by hand) is turned into the same shape the screenshot reader gives,
 * and kept in the "Discord inbox" in Admin, where an admin reviews and saves it.
 */
import { ApiError, ensure } from './db.js';

const API = 'https://discord.com/api/v10';
const KEEP = 60; /* inbox items kept */

async function dc(env, path, opt = {}) {
  const res = await fetch(API + path, {
    ...opt,
    headers: {
      authorization: 'Bot ' + env.DISCORD_BOT_TOKEN,
      'content-type': 'application/json',
      'user-agent': 'NWLStats (https://nwlstats.com, 1)'
    }
  });
  if (res.status === 401)
    throw new ApiError('Discord did not accept the bot token (DISCORD_BOT_TOKEN).', 'discord_auth');
  if (res.status === 403)
    throw new ApiError(
      'The bot cannot see that channel. Check it is in the server and the channel lets it View Channel and Read Message History.',
      'discord_perm'
    );
  if (res.status === 404)
    throw new ApiError('Discord could not find that channel. Check DISCORD_CHANNEL_ID.', 'discord_404');
  if (res.status === 429)
    throw new ApiError('Discord asked to slow down; it will try again next minute.', 'rate_limited');
  if (!res.ok && res.status !== 204) throw new ApiError(`Discord error ${res.status}`);
  return res.status === 204 ? null : res.json();
}

/* ---------- reading one bot post ---------- */

const plain = s =>
  String(s || '')
    .replace(/<a?:([A-Za-z0-9_~]+):\d+>/g, ' :$1: ') /* custom emoji -> :name: */
    .replace(/\*\*|__|~~|\|\|/g, '')
    .replace(/\u200b/g, '');
const num = s => +String(s || '').replace(/[^\d]/g, '') || 0;
const STARWORD = /star/i;
const ISO = {
  FR: 'France',
  GB: 'British Army',
  AT: 'Austria',
  RU: 'Russia',
  DE: 'Prussia',
  ES: 'Spain',
  PT: 'Portugal',
  SE: 'Sweden',
  NL: 'Netherlands',
  IT: 'Italy',
  PL: 'Poland',
  US: 'United States'
};

function starsIn(text) {
  const em = [...text.matchAll(/:([A-Za-z0-9_~]+):/g)].map(m => m[1]).filter(n => STARWORD.test(n));
  if (!em.length) {
    const u = (text.match(/[★⭐✪✯✭]/g) || []).length;
    return u ? Math.min(6, u) : null;
  }
  const d = em.map(n => (n.match(/(\d+)/) || [])[1]).filter(Boolean);
  if (d.length) return Math.min(6, Math.max(...d.map(Number)));
  return Math.min(6, em.length);
}

function lineFrom(row) {
  const raw = row,
    t = plain(row);
  const codes = [...t.matchAll(/`+([^`]+)`+/g)].map(m => m[1].trim()).filter(Boolean);
  const scoreM = t.replace(/`+[^`]*`+/g, ' ').match(/(\d{1,3}(?:[,.\s]\d{3})+|\d+)\s*$/);
  let players = 0,
    name = '';
  const nums = codes.filter(c => /^\d{1,3}$/.test(c)),
    words = codes.filter(c => !/^\d{1,3}$/.test(c));
  if (nums.length) players = +nums[0];
  if (words.length) name = words.sort((a, b) => b.length - a.length)[0];
  if (!name) {
    /* no code boxes: "24 :inf: :flag: Name :stars5: 5,191" */
    const m = t
      .replace(/:[A-Za-z0-9_~]+:/g, ' ')
      .replace(/[★⭐✪✯✭]/g, ' ')
      .trim()
      .match(/^(\d{1,3})\s+(.+?)\s+(\d{1,3}(?:[,.\s]\d{3})+|\d+)$/);
    if (!m) return null;
    players = +m[1];
    name = m[2].trim();
  }
  const kindEm = [...t.matchAll(/:([A-Za-z0-9_~]+):/g)].map(m => m[1].toLowerCase()).join(' ');
  return {
    name,
    players,
    cap: 0,
    stars: starsIn(raw.replace(/<a?:([A-Za-z0-9_~]+):\d+>/g, ':$1:')) ?? 0,
    score: scoreM ? num(scoreM[1]) : 0,
    kind: /horse|cav|hussar|lancer|dragoon/.test(kindEm) ? 'cav' : /cannon|art|gun/.test(kindEm) ? 'art' : ''
  };
}

const textOf = e =>
  [e.title, e.description, ...(e.fields || []).flatMap(f => [f.name, f.value])].filter(Boolean).join('\n');

/* the embeds of a post, or of the post it forwards */
export function embedsOf(msg) {
  const own = msg.embeds || [];
  if (own.length) return own;
  const snap = (msg.message_snapshots || [])[0];
  return (snap && snap.message && snap.message.embeds) || [];
}

export function parseBattlePost(msg) {
  const embeds = embedsOf(msg);
  if (embeds.length < 2) return null;
  const head =
    embeds.find(e => /battle is over|·/i.test(textOf(e)) && !/players/i.test(e.title || '')) || embeds[0];
  const sideEmbeds = embeds.filter(
    e => /players/i.test(e.title || '') || /players/i.test((e.author && e.author.name) || '')
  );
  if (sideEmbeds.length < 2) return null;
  const [map, server] = String(head.title || '')
    .split(/\s*[·|•-]\s*/)
    .map(s => s.trim());
  /* "flag **Army name** · laurel 21,248" */
  const armies = String(head.description || '')
    .split('\n')
    .map(row => {
      const flag =
        [...row.matchAll(/<a?:([A-Za-z0-9_~]+):\d+>/g)]
          .map(m => m[1])
          .find(n => !/laurel|ticket|wreath|score/i.test(n)) || '';
      const uf = (row.match(/[\u{1F1E6}-\u{1F1FF}]{2}/u) || [])[0] || '';
      const iso = uf ? [...uf].map(c => String.fromCharCode(c.codePointAt(0) - 0x1f1e6 + 65)).join('') : '';
      const uniFlag = ISO[iso] || iso;
      const name = (row.match(/\*\*(.+?)\*\*/) || [])[1] || '';
      const score = (plain(row).match(/(\d{1,3}(?:[,.\s]\d{3})+|\d{4,})\s*$/) || [])[1];
      return name && score ? { army: name.trim(), nation: uniFlag || flag, score: num(score) } : null;
    })
    .filter(Boolean);
  const sides = sideEmbeds.slice(0, 2).map((e, i) => {
    const title = plain(e.title || (e.author && e.author.name) || '');
    const rows = [e.description, ...(e.fields || []).map(f => f.value)]
      .filter(Boolean)
      .join('\n')
      .split('\n')
      .filter(r => r.trim());
    const lines = rows
      .map(lineFrom)
      .filter(l => l && l.name)
      .slice(0, 12);
    const a = armies[i] || {};
    return {
      role: (title.match(/^\s*(\w+)/) || [])[1] || '',
      players: num((title.match(/(\d+)\s*players/i) || [])[1]),
      nation: a.nation || '',
      army: a.army || '',
      score: a.score || 0,
      lines
    };
  });
  if (!sides.some(s => s.lines.length)) return null;
  return { map: map || '', server: server || '', sides, over: /battle is over/i.test(textOf(head)) };
}

/* ---------- the inbox ---------- */

const getMeta = async (db, k) =>
  ((await db.prepare(`SELECT v FROM meta WHERE k = ?`).bind(k).first()) || {}).v || '';
const setMeta = (db, k, v) =>
  db
    .prepare(`INSERT INTO meta (k, v) VALUES (?, ?) ON CONFLICT(k) DO UPDATE SET v = excluded.v`)
    .bind(k, String(v))
    .run();

async function ensureInbox(db) {
  await ensure(db);
  await db
    .prepare(
      `CREATE TABLE IF NOT EXISTS dinbox (id TEXT PRIMARY KEY, at TEXT, status TEXT NOT NULL DEFAULT 'new', data TEXT, raw TEXT, note TEXT)`
    )
    .run();
}

/* look for new posts; returns how many battles were added */
export async function pollDiscord(env) {
  if (!env.DB || !env.DISCORD_BOT_TOKEN || !env.DISCORD_CHANNEL_ID) return { skipped: true };
  const db = env.DB,
    ch = String(env.DISCORD_CHANNEL_ID).trim();
  await ensureInbox(db);
  const last = await getMeta(db, 'discord_last:' + ch);
  /* first time: look back over the last 25 posts */
  const list = await dc(
    env,
    `/channels/${ch}/messages?limit=${last ? 50 : 25}${last ? '&after=' + last : ''}`
  );
  const msgs = (list || []).slice().sort((a, b) => (BigInt(a.id) < BigInt(b.id) ? -1 : 1));
  let added = 0,
    newest = last;
  for (const m of msgs) {
    newest = m.id;
    const parsed = parseBattlePost(m);
    const embeds = embedsOf(m);
    if (!parsed && !embeds.length) continue; /* ordinary chat message */
    const raw = JSON.stringify({
      id: m.id,
      author: m.author && { name: m.author.username, bot: !!m.author.bot },
      content: m.content,
      embeds,
      forwarded: !m.embeds?.length && !!m.message_snapshots?.length
    }).slice(0, 60000);
    await db
      .prepare(`INSERT OR IGNORE INTO dinbox (id, at, status, data, raw, note) VALUES (?, ?, ?, ?, ?, ?)`)
      .bind(
        m.id,
        m.timestamp || new Date().toISOString(),
        parsed ? 'new' : 'unread',
        parsed ? JSON.stringify(parsed) : null,
        raw,
        parsed ? '' : 'Not recognised as a battle post'
      )
      .run();
    if (parsed) {
      added++;
      if (env.DISCORD_REACT !== 'off') {
        try {
          await dc(env, `/channels/${ch}/messages/${m.id}/reactions/${encodeURIComponent('✅')}/@me`, {
            method: 'PUT'
          });
        } catch (e) {}
      }
    }
  }
  if (newest && newest !== last) await setMeta(db, 'discord_last:' + ch, newest);
  /* only write to the database when something changed, or every 15 minutes so Admin can still see the bot is alive */
  const prev = Date.parse(await getMeta(db, 'discord_checked')) || 0;
  if (msgs.length || Date.now() - prev > 15 * 60000)
    await setMeta(db, 'discord_checked', new Date().toISOString());
  if (added)
    await db
      .prepare(`DELETE FROM dinbox WHERE id NOT IN (SELECT id FROM dinbox ORDER BY at DESC LIMIT ${KEEP})`)
      .run();
  return { added, seen: msgs.length };
}

export async function inboxList(env) {
  const db = env.DB;
  await ensureInbox(db);
  const rows = (
    await db.prepare(`SELECT id, at, status, data, note FROM dinbox ORDER BY at DESC LIMIT ${KEEP}`).all()
  ).results;
  return {
    setup: { token: !!env.DISCORD_BOT_TOKEN, channel: !!env.DISCORD_CHANNEL_ID },
    checked: await getMeta(db, 'discord_checked'),
    error: await getMeta(db, 'discord_error'),
    items: rows.map(r => ({
      id: r.id,
      at: r.at,
      status: r.status,
      note: r.note,
      data: r.data ? JSON.parse(r.data) : null
    }))
  };
}

export async function inboxRaw(env, id) {
  await ensureInbox(env.DB);
  const r = await env.DB.prepare(`SELECT raw FROM dinbox WHERE id = ?`).bind(String(id)).first();
  return { raw: r ? JSON.parse(r.raw) : null };
}

export async function inboxSet(env, id, status) {
  if (!['new', 'done', 'dismissed'].includes(status)) throw new ApiError('Bad status');
  await ensureInbox(env.DB);
  await env.DB.prepare(`UPDATE dinbox SET status = ? WHERE id = ?`).bind(status, String(id)).run();
  return { ok: true };
}

/* the automatic check runs only over the weekend: Friday 12:00 UTC to Monday 06:00 UTC
 * (Friday 7 AM to Monday 1 AM in Detroit, and the whole Saturday/Sunday in Asia and Oceania).
 * Set DISCORD_SCHEDULE to "always" to check every minute, every day.
 * Nothing is missed on weekdays: the first weekend check picks up every post since the last one. */
export function inWindow(env, now = new Date()) {
  if (String(env.DISCORD_SCHEDULE || '').toLowerCase() === 'always') return true;
  const d = now.getUTCDay(),
    h = now.getUTCHours();
  return (d === 5 && h >= 12) || d === 6 || d === 0 || (d === 1 && h < 6);
}

/* run by the cron trigger and by "Check now"; remembers the last problem so Admin can show it */
export async function pollAndRecord(env) {
  try {
    const r = await pollDiscord(env);
    if (env.DB && !r.skipped && (await getMeta(env.DB, 'discord_error')))
      await setMeta(env.DB, 'discord_error', '');
    return r;
  } catch (e) {
    try {
      await ensureInbox(env.DB);
      await setMeta(env.DB, 'discord_error', String(e.message || e).slice(0, 300));
    } catch (x) {}
    throw e;
  }
}
