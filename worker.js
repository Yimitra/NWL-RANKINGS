/* NWL Stats on Cloudflare Workers: the data API, link previews, and every other file served as-is. */
import * as API from './functions/api/index.js';
import { pollAndRecord, inWindow } from './server/discord.js';
import {
  battlePreview,
  linePreview,
  nationPreview,
  regimentPreview,
  sitePreview,
  sitemapXml,
  robotsTxt
} from './server/preview.js';

export default {
  async fetch(request, env) {
    const path = new URL(request.url).pathname;
    if (path === '/api' || path === '/api/') {
      const handler = { GET: API.onRequestGet, POST: API.onRequestPost, OPTIONS: API.onRequestOptions }[
        request.method
      ];
      return handler ? handler({ request, env }) : new Response('Method not allowed', { status: 405 });
    }
    /* for search engines */
    if (path === '/sitemap.xml') return sitemapXml({ request, env });
    if (path === '/robots.txt') return robotsTxt({ request });
    /* the home page and every page address (/profile/…, /battle/…, /regiment/…, /nation/…) get the site with that page's preview tags */
    if (
      (path === '/' ||
        path === '/index.html' ||
        /^\/(profile|battle|regiment|nation)\/[^/]/.test(path) ||
        /^\/(leaderboard|battles|lineup|nations|league|upload|admin|how|about|settings|privacy|terms)\/?$/.test(path)) &&
      (request.method === 'GET' || request.method === 'HEAD')
    )
      return sitePreview({ request, env });
    let m;
    if ((m = path.match(/^\/b\/([^/]+)\/?$/)))
      return battlePreview({ request, env, params: { id: decodeURIComponent(m[1]) } });
    if ((m = path.match(/^\/l\/([^/]+)\/?$/)))
      return linePreview({ request, env, params: { id: decodeURIComponent(m[1]) } });
    if ((m = path.match(/^\/n\/([^/]+)\/?$/)))
      return nationPreview({ request, env, params: { slug: decodeURIComponent(m[1]) } });
    if ((m = path.match(/^\/g\/([^/]+)\/?$/)))
      return regimentPreview({ request, env, params: { slug: decodeURIComponent(m[1]) } });
    return env.ASSETS.fetch(request);
  },
  /* every minute: look for new battle posts in the Discord channel */
  async scheduled(event, env, ctx) {
    if (!inWindow(env)) return; /* weekdays: no Discord calls, no database writes */
    ctx.waitUntil(pollAndRecord(env).catch(() => {}));
  }
};
