/* NWL Stats – the site's data API on Cloudflare (replaces the Google Apps Script). Lives at /api. */
import * as S from '../../server/db.js';
import * as D from '../../server/discord.js';

export async function onRequestOptions() {
  return new Response(null, { headers: {
    'access-control-allow-origin': '*', 'access-control-allow-methods': 'GET, POST, OPTIONS', 'access-control-allow-headers': 'content-type', 'access-control-max-age': '86400'
  } });
}

export async function onRequestGet({ request, env }) {
  try {
    if (!env.DB) return S.json({ error: 'The database is not connected. Add a D1 binding named DB in the Pages project settings.' });
    await S.ensure(env.DB);
    const action = new URL(request.url).searchParams.get('action') || 'list';
    if (action === 'list') {
      const [battles, lines, reactions] = await Promise.all([S.listBattles(env.DB, false), S.listLines(env.DB), S.listReactions(env.DB)]);
      return S.json({ battles, lines, reactions });
    }
    if (action === 'ping') return S.json({ ok: true });
    return S.json({ error: 'Unknown action' });
  } catch (err) {
    return S.json({ error: String(err && err.message || err), code: err && err.code });
  }
}

export async function onRequestPost({ request, env }) {
  let body;
  try { body = JSON.parse(await request.text()); } catch (e) { return S.json({ error: 'Bad request' }); }
  try {
    if (!env.DB) return S.json({ error: 'The database is not connected. Add a D1 binding named DB in the Pages project settings.' });
    const db = env.DB, a = body && body.action;
    await S.ensure(db);
    /* open to anyone */
    if (a === 'read') return S.json(await S.readScreenshot(env, body, db));
    if (a === 'readq') { await S.limit(db, 'readq'); return S.json(await S.readScreenshot(env, { ticket: body.ticket }, db)); }
    if (a === 'react') { await S.limit(db, 'react'); return S.json(await S.react(db, body)); }
    if (a === 'submit') { await S.limit(db, 'submit'); return S.json(await S.submitBattle(db, body.battle)); }
    /* admins only */
    if (!S.isAdmin(env, body.admin)) return S.json({ error: 'Wrong admin password', code: 'auth' });
    if (a === 'whoami') return S.json({ admin: true });
    /* pairs of battles an admin marked as "not a duplicate" */
    if (a === 'dupignore') {
      if (Array.isArray(body.pairs)) await S.setMeta(db, 'dupignore', JSON.stringify(body.pairs.map(String).slice(-2000)));
      let pairs = []; try { pairs = JSON.parse((await S.getMeta(db, 'dupignore')) || '[]'); } catch (e) {}
      return S.json({ pairs });
    }
    /* Discord inbox */
    if (a === 'inbox') return S.json(await D.inboxList(env));
    if (a === 'inboxraw') return S.json(await D.inboxRaw(env, body.id));
    if (a === 'inboxset') return S.json(await D.inboxSet(env, body.id, body.status));
    if (a === 'inboxcheck') { const r = await D.pollAndRecord(env); return S.json({ ...r, ...(await D.inboxList(env)) }); }
    if (a === 'list') {
      const [battles, lines, reactions] = await Promise.all([S.listBattles(db, true), S.listLines(db), S.listReactions(db)]);
      return S.json({ battles, lines, reactions });
    }
    if (a === 'save') return S.json(await S.writeBattle(db, body.battle));
    if (a === 'approve') return S.json(await S.setStatus(db, body.id, 'approved'));
    if (a === 'reject' || a === 'delete') return S.json(await S.deleteBattle(db, body.id));
    if (a === 'lines') return S.json(await S.saveLines(db, body.lines));
    if (a === 'merge') return S.json(await S.mergeLine(db, body.from, body.to));
    /* moving in from the Google Sheet, and a full backup */
    if (a === 'import') return S.json(await S.importAll(db, body));
    if (a === 'export') {
      const [battles, lines, reactions] = await Promise.all([S.listBattles(db, true), S.listLines(db), S.listReactions(db)]);
      return S.json({ exported: new Date().toISOString(), battles, lines, reactions });
    }
    /* the site sends a summary of every line's SR so link previews can show it */
    if (a === 'snap') {
      const s = JSON.stringify(body.snap || {});
      if (s.length > 900000) throw new S.ApiError('Snapshot is too large');
      await S.setMeta(db, 'snap', s);
      return S.json({ ok: true });
    }
    return S.json({ error: 'Unknown action' });
  } catch (err) {
    return S.json({ error: String(err && err.message || err), code: err && err.code });
  }
}
