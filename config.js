/* NWL Stats – where the site gets its data.
 *
 * On Cloudflare (nwlstats.com, or your *.workers.dev address) the site uses its own database at /api.
 * The old GitHub Pages address forwards visitors to nwlstats.com.
 */
(function () {
  /* your site's main address: Copy link and Discord previews use this */
  var CLOUDFLARE = "https://nwlstats.com/";

  /* your own domain(s); the workers.dev address keeps working too */
  var MY_DOMAINS = ["nwlstats.com", "www.nwlstats.com"];

  var host = location.hostname;
  var onCloudflare = /\.(workers|pages)\.dev$/.test(host) || MY_DOMAINS.indexOf(host) >= 0;

  /* the old GitHub Pages site sends everyone to nwlstats.com, including links to specific battles */
  if (/github\.io$/.test(host)) {
    location.replace(CLOUDFLARE + location.hash);
    return;
  }

  window.NWL_API = onCloudflare ? "/api" : "";
  window.NWL_SITE = CLOUDFLARE;
  window.NWL_SITE_PREVIEWS = true;
})();
