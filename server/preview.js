/* NWL Stats – link previews. Discord, X and others read these tags.
 *
 * Clean links (what the address bar shows):  /?b=<battle>  /?l=<line>  /?g=<regiment>  /?n=<nation>
 *   → the site itself, with the preview tags added to it.
 * Short links (older Copy link buttons):     /b/…  /l/…  /g/…  /n/…
 *   → a tiny page with the tags that sends people straight on into the site.
 */
import { ensure, getBattle, getMeta } from './db.js';

const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const fmt = n => Number(n || 0).toLocaleString('en-US');
const fmtDate = d => { const t = new Date(String(d || '') + 'T12:00:00Z'); return isNaN(t) ? '' : t.toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric', timeZone: 'UTC' }); };
const okPath = p => typeof p === 'string' && /^(img|flags)\/[\w./-]+\.(png|jpe?g|webp|gif)$/i.test(p) ? p : '';
/* every flag also exists as a PNG, which every chat app shows */
const flagPng = p => okPath(p).replace(/^(flags\/[\w-]+)\.webp$/i, '$1.png');

async function snapshot(env) {
  try { const s = await getMeta(env.DB, 'snap'); return s ? JSON.parse(s) : {}; } catch (e) { return {}; }
}

/* ---------- what each kind of link says ---------- */

async function battleMeta(env, id) {
  const fallback = { title: 'Battle', desc: 'Battle results and SR changes on NWL Stats.' };
  const m = await getBattle(env.DB, id);
  if (!m || m.status === 'pending') return fallback;
  const L = (await snapshot(env)).lines || {};
  const tix = s => Number(s.tickets) || s.lines.reduce((q, l) => q + (Number(l.score) || 0), 0);
  const t = m.sides.map(tix), win = Number.isInteger(m.win) ? m.win : (t[0] === t[1] ? 2 : t[0] > t[1] ? 0 : 1);
  const army = i => String(m.sides[i].army || (i ? 'Right army' : 'Left army')).trim();
  const name = [m.battle, m.map].map(x => String(x || '').trim()).filter(Boolean).join(' · ') || 'Battle';
  const head = win === 2 ? 'Draw' : `${army(win)} win`;
  const region = m.region === 'AS/OC' ? 'AS/OC' : 'EU/NA';
  const desc = `${army(0)} ${fmt(t[0])} – ${fmt(t[1])} ${army(1)} · ${m.sides[0].lines.length} v ${m.sides[1].lines.length} lines · ${region}${m.date ? ' · ' + fmtDate(m.date) : ''}`;
  /* picture: the scoreboard if there is one, else the flag of the winning army's nation */
  let image = okPath(m.img), big = !!image;
  if (!image) {
    const side = m.sides[win === 1 ? 1 : 0], c = {};
    side.lines.forEach(l => { const x = L[l.reg]; if (x && x.flag) c[x.flag] = (c[x.flag] || 0) + 1; });
    image = flagPng(Object.keys(c).sort((a, b) => c[b] - c[a])[0] || '');
  }
  return { title: `${name} — ${head}`, desc, image, big };
}

async function lineMeta(env, id) {
  const x = ((await snapshot(env)).lines || {})[id];
  if (!x) return { title: 'Line profile', desc: 'SR, record and battle history on NWL Stats.' };
  const rank = x.placed ? `${x.top ? `Top ${x.topN} · ` : ''}#${x.pos} ${x.rg} · ${x.tier}` : x.fus ? 'Fusilier line · not ranked' : `Unranked · ${x.g}/${x.place || 8} placement battles`;
  const bits = [rank, [x.nat, x.c].filter(Boolean).join(' · '), x.par ? `Line of ${x.par}` : '', x.g ? `Record ${x.w}–${x.l}${x.d ? '–' + x.d : ''} · ${x.g} battle${x.g === 1 ? '' : 's'}${x.mvp ? ` · ${x.mvp} MVP` : ''}` : 'No battles yet'].filter(Boolean);
  return { title: x.placed ? `${x.n} — ${x.sr} SR` : x.n, desc: bits.join(' · '), image: okPath(x.img) || flagPng(x.flag), color: x.top ? '#f6b40e' : x.color };
}

async function regimentMeta(env, slug) {
  const g = ((await snapshot(env)).regs || {})[slug];
  if (!g) return { title: 'Regiment', desc: 'Lines, SR and battles on NWL Stats.' };
  const bits = [
    g.sr ? `${g.pos ? '#' + g.pos + ' regiment · ' : ''}${g.tier}` : 'Not ranked yet',
    [g.nat, g.c].filter(Boolean).join(' · '),
    `${g.ranked} ranked of ${g.lines} line${g.lines === 1 ? '' : 's'}`,
    g.best ? `Best: ${g.best.n} (${g.best.sr} SR)` : '',
    g.w + g.l ? `Record ${g.w}–${g.l}` : ''
  ].filter(Boolean);
  return { title: g.sr ? `${g.n} — ${g.sr} SR` : g.n, desc: bits.join(' · '), image: okPath(g.img) || flagPng(g.flag), color: g.color };
}

async function nationMeta(env, slug) {
  const n = ((await snapshot(env)).nations || {})[slug];
  if (!n) return { title: 'Nation', desc: 'Lines, corps and battles on NWL Stats.' };
  const bits = [n.full, n.avg ? `Average SR ${n.avg}` : '', `${n.ranked} ranked of ${n.lines} lines`, n.best ? `Best: ${n.best.n} (${n.best.sr} SR)` : '', n.battles ? `${n.battles} battle${n.battles === 1 ? '' : 's'} fought` : ''].filter(Boolean);
  return { title: n.n, desc: bits.join(' · '), image: flagPng(n.flag) };
}

const KINDS = {
  b: { meta: battleMeta, hash: v => 'battle-' + encodeURIComponent(v) },
  l: { meta: lineMeta, hash: v => encodeURIComponent(v) },
  g: { meta: regimentMeta, hash: v => 'g-' + encodeURIComponent(v) },
  n: { meta: nationMeta, hash: v => 'nation-' + encodeURIComponent(v) }
};

async function metaFor(env, kind, value) {
  try {
    if (!env.DB) throw 0;
    await ensure(env.DB);
    return await KINDS[kind].meta(env, value);
  } catch (e) {
    return { title: 'NWL Stats', desc: 'Battles and regiment statistics for Napoleonic Wars.' };
  }
}

function tags(origin, url, m) {
  const img = m.image ? origin + '/' + m.image : origin + '/img/logo.png';
  return `<meta property="og:site_name" content="NWL Stats">
<meta property="og:type" content="website">
<meta property="og:title" content="${esc(m.title)}">
<meta property="og:description" content="${esc(m.desc)}">
<meta property="og:image" content="${esc(img)}">
<meta property="og:url" content="${esc(url)}">
<meta name="description" content="${esc(m.desc)}">
<meta name="twitter:card" content="${m.big ? 'summary_large_image' : 'summary'}">
<meta name="twitter:title" content="${esc(m.title)}">
<meta name="twitter:description" content="${esc(m.desc)}">
<meta name="twitter:image" content="${esc(img)}">
<meta name="theme-color" content="${esc(m.color || '#f6b40e')}">`;
}

/* ---------- clean links: the site itself, with the right tags ---------- */

export async function sitePreview({ request, env }) {
  const url = new URL(request.url);
  const page = await env.ASSETS.fetch(new Request(url.origin + '/', request));
  if (page.status !== 200) return page;
  const kind = Object.keys(KINDS).find(k => url.searchParams.get(k));
  const m = kind ? await metaFor(env, kind, url.searchParams.get(kind))
    : { title: 'NWL Stats', desc: 'Battles and regiment statistics for Napoleonic Wars: SR rankings, battle results, nations and lineups.' };
  const clean = kind ? `${url.origin}/?${kind}=${encodeURIComponent(url.searchParams.get(kind))}` : url.origin + '/';
  let html = await page.text();
  html = html.replace(/<title>[^<]*<\/title>/, `<title>${kind ? esc(m.title) + ' · NWL Stats' : 'NWL Stats'}</title>\n${tags(url.origin, clean, m)}`);
  const headers = new Headers(page.headers);
  headers.set('content-type', 'text/html; charset=utf-8');
  headers.set('cache-control', 'public, max-age=60');
  headers.delete('content-length'); headers.delete('etag');
  return new Response(html, { status: 200, headers });
}

/* ---------- short links: a tiny page that forwards into the site ---------- */

async function shortLink(request, env, kind, value) {
  const origin = new URL(request.url).origin;
  const m = await metaFor(env, kind, value);
  const url = `${origin}/?${kind}=${encodeURIComponent(value)}`;
  return new Response(`<!DOCTYPE html>
<html lang="en"><head><meta charset="utf-8">
<title>${esc(m.title)} · NWL Stats</title>
${tags(origin, url, m)}
<meta http-equiv="refresh" content="0;url=${esc(url)}">
<link rel="canonical" href="${esc(url)}">
<script>location.replace(${JSON.stringify(url)})</script>
</head><body style="background:#1c1c1b;color:#eee;font-family:sans-serif"><p><a href="${esc(url)}" style="color:#f6b40e">Open ${esc(m.title)} on NWL Stats</a></p></body></html>`,
    { headers: { 'content-type': 'text/html; charset=utf-8', 'cache-control': 'public, max-age=300' } });
}

export const battlePreview = ({ request, env, params }) => shortLink(request, env, 'b', String(params.id || ''));
export const linePreview = ({ request, env, params }) => shortLink(request, env, 'l', String(params.id || ''));
export const regimentPreview = ({ request, env, params }) => shortLink(request, env, 'g', String(params.slug || ''));
export const nationPreview = ({ request, env, params }) => shortLink(request, env, 'n', String(params.slug || ''));
