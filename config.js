/* NWL Stats – where the site gets its data.
 *
 * On Cloudflare (your *.workers.dev or *.pages.dev address, or your own domain listed below) the site uses its own
 * database at /api. Anywhere else (the old GitHub Pages address) it keeps using the Google Sheet.
 */
(function () {
  /* the old Google Apps Script address (used on GitHub Pages, and by Admin → "Move data from the Google Sheet") */
  var SHEETS = "https://script.google.com/macros/s/AKfycbyUEK2CRBmrCITql4y6EbWm8LiEOnBKRIpH4TiYXWzpEL2iVQLHpalMKS3iofx9wElo/exec";

  /* your site's main address: Copy link and Discord previews use this */
  var CLOUDFLARE = "https://nwlstats.com/";

  /* your own domain(s); the workers.dev address keeps working too */
  var MY_DOMAINS = ["nwlstats.com", "www.nwlstats.com"];

  /* set to true once everything is on Cloudflare: the old GitHub address then forwards visitors there */
  var SEND_GITHUB_VISITORS_TO_CLOUDFLARE = false;

  var host = location.hostname;
  var onCloudflare = /\.(workers|pages)\.dev$/.test(host) || MY_DOMAINS.indexOf(host) >= 0;

  if (!onCloudflare && SEND_GITHUB_VISITORS_TO_CLOUDFLARE && /github\.io$/.test(host)) {
    location.replace(CLOUDFLARE + location.hash);
    return;
  }

  window.NWL_API = onCloudflare ? "/api" : SHEETS;
  window.NWL_OLD_API = SHEETS;
  window.NWL_SITE = CLOUDFLARE;
  window.NWL_SITE_PREVIEWS = true;
})();
