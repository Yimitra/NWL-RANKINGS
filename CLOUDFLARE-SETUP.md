# NWL Stats on Cloudflare

The site, its database, the scoreboard reader and the Discord bot all run on a free Cloudflare Worker. Your GitHub repo stays the home of the site's files: you upload there, and Cloudflare publishes each change about a minute later.

Your site's address: **https://nwlstats.com** (the workers.dev address keeps working too).

---

## 1. Upload the new files to GitHub

Upload everything in this folder to the **top level** of your `NWL-RANKINGS` repo (Add file → Upload files; you can drag folders in):

| File / folder | What it is |
|---|---|
| `index.html` | The whole site in one file: styles, page layout and code, formatted so it can be read and edited on GitHub |
| `config.js` | Your site's address and domains; forwards the old GitHub Pages address to nwlstats.com |
| `worker.js` | The site's backend on Cloudflare: the data API and the link previews |
| `wrangler.jsonc` | Cloudflare's settings for the site, including which database to use |
| `.assetsignore` | Keeps the code files above out of the public website |
| `functions/`, `server/` | Backend code used by `worker.js` |
| `CLOUDFLARE-SETUP.md` | This guide |
| `CHANGELOG.md` | What changed in each update |

**`.assetsignore` starts with a dot, so your Mac hides it.** In the Finder window, press **Cmd + Shift + .** (period) to show hidden files before dragging. Afterwards, check that `.assetsignore` appears in your repo's file list on GitHub.

Keep your existing `img/`, `flags/` and other files. When GitHub asks, replace every file you upload, including the ones in `server/` and `functions/`: the site and its backend are updated together.

The old GitHub Pages address now forwards visitors to nwlstats.com.

**You can delete these from your repo if they are still there:** the `apps-script` folder, `img/regiments_old`, and inside `functions/` everything except the `api` folder (`functions/index.js` and the `b`, `g`, `l` and `n` folders). They were for an older setup and nothing uses them any more.

## 2. Create a free Cloudflare account

Done.

## 3. Create the database

Done: `nwl-stats` is already connected in `wrangler.jsonc`.

## 4. Create the site (Worker) from GitHub

1. Go to **Compute → Workers & Pages** → **Create application**.
2. Choose **From Git repository** → **Continue with GitHub**.
3. Allow Cloudflare to see your repos if asked, and pick `NWL-RANKINGS`.
4. On the setup screen:
   - **Project / Worker name:** `nwl-stats` (it must match the name in `wrangler.jsonc`)
   - **Build command:** leave empty
   - **Deploy command:** leave as `npx wrangler deploy`
   - **Path / root directory:** leave as the top of the repo (`/`)
5. Select **Deploy**. The first deploy takes a minute or two.

If the deploy fails, open the build log and send me a screenshot of the red error lines.

## 5. Add the secrets

In your new `nwl-stats` Worker, open **Settings → Variables and Secrets** → **Add**, choosing type **Secret** for each:

| Name | Value |
|---|---|
| `ADMIN_PASSWORD` | The admin password. After 8 wrong tries in 10 minutes, sign-in from that connection is paused for 10 minutes. |
| `GEMINI_API_KEY` | Your Gemini key from Google AI Studio. Use a fresh key, never one that was ever pasted into a chat. |

Never put these in `config.js`, in GitHub or in a chat. Saving a secret makes it take effect right away.

The database connection (`DB`) comes from `wrangler.jsonc`, so you don't need to add it by hand.

## 6. Check the site works

Open **https://nwl-stats.travisnguyen8720.workers.dev**. It will show **no battles yet**: that's expected, the database is empty.

## 7. Backups

In **Admin → Data & backups**:
- **Download backup** saves every battle (pending ones too), line and reaction as one file. Keep one now and then, for example every few weekends.
- **Restore a backup** puts a backup file back into the database. It replaces everything that is there now, so download a fresh backup first.

Cloudflare's database also has **Time Travel**: in the Cloudflare dashboard, open **Storage & Databases → D1 → nwl-stats → Time Travel** to roll the database back to an earlier moment.

## 8. Logs

When something goes wrong, open **Workers & Pages → nwl-stats → Logs** in Cloudflare. Errors and requests are recorded there (turned on in `wrangler.jsonc`).

---

## Link previews

Every page has its own address:

- `nwlstats.com/profile/<code>/<name>`, e.g. `nwlstats.com/profile/r4/d3-imperial-vanguard`
- `nwlstats.com/battle/<code>`, e.g. `nwlstats.com/battle/gc01`
- `nwlstats.com/regiment/<name>`
- `nwlstats.com/nation/<name>`, e.g. `nwlstats.com/nation/austria`

Copy it from the address bar or use **Copy link**. Pasted into Discord, it shows the score, SR or summary with a picture. On a profile only the code counts: `/profile/r4` works on its own, and after a rename the name at the end updates itself, so old links keep working. Older links (`?l=…`, `/l/…`, `/b/…`) forward to the new addresses.

## Screenshot readers (AI)

**Gemini** (your `GEMINI_API_KEY`) reads every screenshot. Its free tier only allows a few reads a minute, so the site keeps a **queue**: when the limit is reached, the button shows **In queue · #2** with a countdown, then **Reading…** when it's that person's turn. Keep the page open while queued.

- The queue lets **4 reads a minute** through by default. If your Gemini limit is different, add a variable `GEMINI_RPM` (for example `10`).
- Only if Gemini is down or has used up its free reads **for the whole day** does a backup read instead: **Cloudflare Workers AI** (no key needed), or **Mistral** first if you add a free `MISTRAL_API_KEY`. The upload page says when a backup was used.

Add keys under **Workers & Pages → nwl-stats → Settings → Variables and Secrets** as type **Secret**, never in GitHub.

## Discord inbox (battle posts from Discord)

The NWL Stats bot reads battle posts in one Discord channel (posted there by the game's bot, through Follow, or forwarded by hand) about once a minute, and reacts ✅ on each one it picks up.

1. In Cloudflare (**Workers & Pages → nwl-stats → Settings → Variables and Secrets**), add:
   - `DISCORD_BOT_TOKEN`, type **Secret**: the bot's token from discord.com/developers
   - `DISCORD_CHANNEL_ID`, type **Text**: right-click the channel in Discord → Copy Channel ID (turn on Developer Mode first)
     (Text variables stay after each deploy because `wrangler.jsonc` has `"keep_vars": true`. Don't remove that line.)
   - Optional: `DISCORD_SCHEDULE`, type **Text**, set to `always` to check every minute on every day. Leave it out to check only over the weekend.

**When it checks:** every minute from **Friday 12:00 UTC to Monday 06:00 UTC** (Friday 7 AM to Monday 1 AM Detroit time, which also covers the whole weekend in Asia and Oceania). On weekdays it does nothing and costs nothing. Posts made during the week are not lost: the first weekend check picks them all up. You can also press **Check now** in Admin at any time.

2. Open **Admin → Discord inbox**. New battles appear there. Press **Review**: the battle fills the upload form, names matched to your lines. Check it, pick the region, and save. It then waits in Pending like any other battle.
3. **Raw data** shows exactly what Discord sent, useful if a post is read wrongly. **Check now** looks straight away instead of waiting for the minute.

To stop the ✅ reactions, add a Text variable `DISCORD_REACT` = `off`.

## Keeping it healthy

- **Backups:** Admin → Data & backups → **Download backup**, now and then. Cloudflare also keeps 7 days of database history on the free plan (D1 → nwl-stats → Time Travel).
- **Admins:** anyone with the admin password can approve and edit. To change it, update the `ADMIN_PASSWORD` secret.
- **Scoreboard reading stops working:** usually the Gemini model changed. Add a secret `GEMINI_MODEL` with a current model id from Google AI Studio.
- **Your own domain later:** Worker → Settings → Domains & Routes → add it, then list it in `MY_DOMAINS` in `config.js`.
- **The Claude version** of the site is separate and unaffected by any of this.

## Showing up on Google

The site makes its own `sitemap.xml` (every public page) and `robots.txt`. To tell Google about it, once:

1. Go to Google Search Console (search.google.com/search-console) and sign in with a Google account.
2. Add a property for **nwlstats.com**. The "Domain" kind asks you to add a TXT record in Cloudflare (DNS → Records → Add record); Search Console shows the exact text to paste.
3. When it says verified, open **Sitemaps**, type the full address `https://nwlstats.com/sitemap.xml` (a Domain property needs the whole address) and press Submit.

Google then visits the pages over the following days and weeks. Nothing needs to be done again: new lines, regiments and battles are added to the sitemap by themselves.
