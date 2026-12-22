/* NWL Stats – link previews. Discord, X and others read these tags; people are sent straight on into the site. */
import { ensure, getBattle, getMeta } from './db.js';

const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const fmt = n => Number(n || 0).toLocaleString('en-US');
const fmtDate = d => { const t = new Date(String(d || '') + 'T12:00:00Z'); return isNaN(t) ? '' : t.toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric', timeZone: 'UTC' }); };
const okPath = p => typeof p === 'string' && /^(img|flags)\/[\w./-]+\.(png|jpe?g|webp|gif)$/i.test(p) ? p : '';
/* every flag also exists as a PNG, which every chat app shows */
const flagPng = p => okPath(p).replace(/^(flags\/[\w-]+)\.webp$/i, '$1.png');

export function page(origin, { title, desc, image, big, target, color }) {
  const url = origin + target;
  const img = image ? origin + '/' + image : origin + '/img/logo.png';
  return new Response(`<!DOCTYPE html>
<html lang="en"><head><meta charset="utf-8">
<title>${esc(title)} · NWL Stats</title>
<meta name="description" content="${esc(desc)}">
<meta property="og:site_name" content="NWL Stats">
<meta property="og:type" content="website">
<meta property="og:title" content="${esc(title)}">
<meta property="og:description" content="${esc(desc)}">
<meta property="og:image" content="${esc(img)}">
<meta property="og:url" content="${esc(url)}">
<meta name="twitter:card" content="${big ? 'summary_large_image' : 'summary'}">
<meta name="twitter:title" content="${esc(title)}">
<meta name="twitter:description" content="${esc(desc)}">
<meta name="twitter:image" content="${esc(img)}">
<meta name="theme-color" content="${esc(color || '#f6b40e')}">
<meta http-equiv="refresh" content="0;url=${esc(url)}">
<link rel="canonical" href="${esc(url)}">
<script>location.replace(${JSON.stringify(url)})</script>
</head><body style="background:#1c1c1b;color:#eee;font-family:sans-serif"><p><a href="${esc(url)}" style="color:#f6b40e">Open ${esc(title)} on NWL Stats</a></p></body></html>`,
    { headers: { 'content-type': 'text/html; charset=utf-8', 'cache-control': 'public, max-age=300' } });
}

async function snapshot(env) {
  try { const s = await getMeta(env.DB, 'snap'); return s ? JSON.parse(s) : {}; } catch (e) { return {}; }
}

export async function battlePreview({ request, env, params }) {
  const origin = new URL(request.url).origin, id = String(params.id || '');
  const target = '/#battle-' + encodeURIComponent(id);
  try {
    if (!env.DB) throw 0;
    await ensure(env.DB);
    const m = await getBattle(env.DB, id);
    if (!m || m.status === 'pending') return page(origin, { title: 'Battle', desc: 'Battle results and SR changes on NWL Stats.', target });
    const snap = await snapshot(env), L = snap.lines || {};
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
    return page(origin, { title: `${name} — ${head}`, desc, image, big, target });
  } catch (e) {
    return page(origin, { title: 'Battle', desc: 'Battle results and SR changes on NWL Stats.', target });
  }
}

export async function linePreview({ request, env, params }) {
  const origin = new URL(request.url).origin, id = String(params.id || '');
  const target = '/#' + encodeURIComponent(id);
  try {
    if (!env.DB) throw 0;
    await ensure(env.DB);
    const x = ((await snapshot(env)).lines || {})[id];
    if (!x) return page(origin, { title: 'Line profile', desc: 'SR, record and battle history on NWL Stats.', target });
    const rank = x.placed ? `${x.top ? `Top ${x.topN} · ` : ''}#${x.pos} ${x.rg} · ${x.tier}` : x.fus ? 'Fusilier line · not ranked' : `Unranked · ${x.g}/${x.place || 8} placement battles`;
    const bits = [rank, [x.nat, x.c].filter(Boolean).join(' · '), x.par ? `Line of ${x.par}` : '', x.g ? `Record ${x.w}–${x.l}${x.d ? '–' + x.d : ''} · ${x.g} battle${x.g === 1 ? '' : 's'}${x.mvp ? ` · ${x.mvp} MVP` : ''}` : 'No battles yet'].filter(Boolean);
    return page(origin, {
      title: x.placed ? `${x.n} — ${x.sr} SR` : x.n, desc: bits.join(' · '),
      image: okPath(x.img) || flagPng(x.flag), target, color: x.top ? '#f6b40e' : x.color
    });
  } catch (e) {
    return page(origin, { title: 'Line profile', desc: 'SR, record and battle history on NWL Stats.', target });
  }
}

export async function nationPreview({ request, env, params }) {
  const origin = new URL(request.url).origin, slug = String(params.slug || '');
  const target = '/#nation-' + encodeURIComponent(slug);
  try {
    if (!env.DB) throw 0;
    await ensure(env.DB);
    const n = ((await snapshot(env)).nations || {})[slug];
    if (!n) return page(origin, { title: 'Nation', desc: 'Lines, corps and battles on NWL Stats.', target });
    const bits = [n.full, n.avg ? `Average SR ${n.avg}` : '', `${n.ranked} ranked of ${n.lines} lines`, n.best ? `Best: ${n.best.n} (${n.best.sr} SR)` : '', n.battles ? `${n.battles} battle${n.battles === 1 ? '' : 's'} fought` : ''].filter(Boolean);
    return page(origin, { title: n.n, desc: bits.join(' · '), image: flagPng(n.flag), target });
  } catch (e) {
    return page(origin, { title: 'Nation', desc: 'Lines, corps and battles on NWL Stats.', target });
  }
}
