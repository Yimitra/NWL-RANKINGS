# Moving NWL Stats to Cloudflare

This moves the site, its data and the scoreboard reader from GitHub Pages + Google Sheets to a free Cloudflare Worker. It takes about 20–30 minutes and costs nothing.

Your GitHub repo stays the home of the site's files: you keep uploading there, and Cloudflare publishes each change about a minute later.

**Keep the Google Sheet running until step 7 is done.** Nothing here deletes it.

Your site's address will be: **https://nwl-stats.travisnguyen8720.workers.dev**

---

## 1. Upload the new files to GitHub

Upload everything in this folder to the **top level** of your `NWL-RANKINGS` repo (Add file → Upload files; you can drag folders in):

| File / folder | What it is |
|---|---|
| `index.html` | The site (same as before, plus Cloudflare support and Copy link buttons on profiles and nations) |
| `config.js` | Picks the data source: Cloudflare's database on Cloudflare, the Google Sheet anywhere else |
| `worker.js` | The site's backend on Cloudflare: the data API and the link previews |
| `wrangler.jsonc` | Cloudflare's settings for the site, including which database to use |
| `.assetsignore` | Keeps the code files above out of the public website |
| `functions/`, `server/` | Backend code used by `worker.js` |
| `CLOUDFLARE-SETUP.md` | This guide |

**`.assetsignore` starts with a dot, so your Mac hides it.** In the Finder window, press **Cmd + Shift + .** (period) to show hidden files before dragging. Afterwards, check that `.assetsignore` appears in your repo's file list on GitHub.

Keep your existing `img/`, `flags/` and other files. Replace `index.html` and `config.js` when GitHub asks.

Your GitHub Pages site keeps working exactly as before (it still uses the Google Sheet).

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
| `ADMIN_PASSWORD` | The admin password. Using the **same password as your Google Sheet** makes step 7 easiest. |
| `GEMINI_API_KEY` | Your Gemini key from Google AI Studio. Use a fresh key, never one that was ever pasted into a chat. |

Never put these in `config.js`, in GitHub or in a chat. Saving a secret makes it take effect right away.

The database connection (`DB`) comes from `wrangler.jsonc`, so you don't need to add it by hand.

## 6. Check the site works

Open **https://nwl-stats.travisnguyen8720.workers.dev**. It will show **no battles yet**: that's expected, the database is empty.

## 7. Copy your data across

1. Go to `https://nwl-stats.travisnguyen8720.workers.dev/#admin` and sign in with the `ADMIN_PASSWORD` from step 5.
2. Open **Data & backups** at the bottom of the Admin page.
3. The Google Apps Script address is already filled in. If your Google Sheet uses a different admin password, type it in the box below.
4. Select **Copy data from Google Sheet** and confirm.

All battles (pending ones too), line and army structure changes and reactions are copied. Check a few pages, then select **Download backup** to keep a copy on your computer.

## 8. Switch everyone over

When you're happy with the Cloudflare site, open `config.js`, change

```
var SEND_GITHUB_VISITORS_TO_CLOUDFLARE = false;
```

to `true`, and upload it. Anyone opening the old GitHub address is then sent to Cloudflare, including links to specific battles.

After that, new battles go only to Cloudflare. Leave the Google Sheet alone for a while as a backup, then retire it whenever you like.

---

## Link previews

On the Cloudflare site, whenever a **battle, line profile, regiment or nation** is open, the address bar shows a clean link:

- `…workers.dev/?b=<battle>`
- `…workers.dev/?l=<line>`
- `…workers.dev/?g=<regiment>`
- `…workers.dev/?n=<nation>`

Copy it straight from the address bar (or use **Copy link** on the page: it gives the same link). Pasted into Discord, it shows the score, SR or summary with a picture; clicking it opens that exact page. Older short links (`/b/…`, `/l/…`) keep working too.

Line, regiment and nation previews use a summary of everyone's SR that the site saves whenever an **admin** opens the site or saves a change. Discord also remembers a preview for a while, so a just-changed SR can take a little time to show.

## Keeping it healthy

- **Backups:** Admin → Data & backups → **Download backup**, now and then. Cloudflare also keeps 7 days of database history on the free plan (D1 → nwl-stats → Time Travel).
- **Admins:** anyone with the admin password can approve and edit. To change it, update the `ADMIN_PASSWORD` secret.
- **Scoreboard reading stops working:** usually the Gemini model changed. Add a secret `GEMINI_MODEL` with a current model id from Google AI Studio.
- **Your own domain later:** Worker → Settings → Domains & Routes → add it, then list it in `MY_DOMAINS` in `config.js`.
- **The Claude version** of the site is separate and unaffected by any of this.
