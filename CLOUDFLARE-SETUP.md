# Moving NWL Stats to Cloudflare

This moves the site, its data and the scoreboard reader from GitHub Pages + Google Sheets to Cloudflare. It takes about 20–30 minutes and costs nothing.

Your GitHub repo stays the home of the site's files: you keep uploading there, and Cloudflare publishes each change about a minute later.

**Keep the Google Sheet running until step 7 is done.** Nothing here deletes it.

---

## 1. Upload the new files to GitHub

Upload everything in this folder to the **top level** of your `NWL-RANKINGS` repo (Add file → Upload files; you can drag folders in):

| File / folder | What it is |
|---|---|
| `index.html` | The site (same as before, plus Cloudflare support and Copy link buttons on profiles and nations) |
| `config.js` | Picks the data source: Cloudflare's database on Cloudflare, the Google Sheet anywhere else |
| `functions/` | The site's backend on Cloudflare: the data API and the link previews |
| `server/` | Shared backend code used by `functions/` |
| `CLOUDFLARE-SETUP.md` | This guide |

Keep your existing `img/`, `flags/` and other files. Replace `index.html` and `config.js` when GitHub asks.

Your GitHub Pages site keeps working exactly as before (it still uses the Google Sheet).

## 2. Create a free Cloudflare account

Sign up at **dash.cloudflare.com**. The free plan is all you need.

## 3. Create the database

1. In the Cloudflare dashboard, open **Storage & Databases → D1 SQL Database**.
2. Select **Create Database**.
3. Name it `nwl-stats`. For **Location**, pick **Eastern North America** if asked.
4. Create it. You don't need to add any tables: the site creates them itself.

## 4. Create the site (Pages project)

1. Go to **Workers & Pages** → **Create application**.
2. At the bottom, choose **Pages** (it may say **Get started** or **Continue to Pages**), then **Import an existing Git repository**.
3. Choose **GitHub**, allow Cloudflare to see your repos if asked, and pick `NWL-RANKINGS`.
4. Select **Begin setup**:
   - **Project name:** `nwl-stats` (this gives the address `https://nwl-stats.pages.dev`)
   - **Production branch:** `main`
   - **Framework preset:** None
   - **Build command:** leave empty
   - **Build output directory:** leave empty (if it insists on a value, type `/`)
5. Select **Save and Deploy**. The first deploy takes a minute.

If `nwl-stats` is taken, Cloudflare will give a slightly different address. That's fine. Afterwards, open `config.js` and change the `CLOUDFLARE` line to your real address.

## 5. Connect the database and add the secrets

In your new Pages project, open **Settings**.

**Database:**
1. **Bindings** → **Add** → **D1 database**.
2. **Variable name:** `DB` (exactly that, capital letters).
3. **D1 database:** `nwl-stats`. Save.

**Secrets** (in **Variables and Secrets**, add each as type **Secret**, so they're encrypted):

| Name | Value |
|---|---|
| `ADMIN_PASSWORD` | The admin password. Using the **same password as your Google Sheet** makes step 7 easiest. |
| `GEMINI_API_KEY` | Your Gemini key from Google AI Studio. Use a fresh key, never one that was ever pasted into a chat. |

Never put these in `config.js`, in GitHub or in a chat.

**Redeploy** so the changes take effect: **Deployments** → the latest deployment → **⋯** → **Retry deployment**.

## 6. Check the site works

Open `https://nwl-stats.pages.dev`. It will show **no battles yet**: that's expected, the database is empty.

## 7. Copy your data across

1. Go to `https://nwl-stats.pages.dev/#admin` and sign in with the `ADMIN_PASSWORD` from step 5.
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

Use **Copy link** on a battle, a line's profile or a nation page. Links look like:

- `https://nwl-stats.pages.dev/b/<battle>`
- `https://nwl-stats.pages.dev/l/<line>`
- `https://nwl-stats.pages.dev/n/<nation>`

Pasted into Discord, they show the score, SR or nation summary with a picture. Clicking them opens that exact page on the site.

Line and nation previews use a summary of everyone's SR that the site saves whenever an **admin** opens the site or saves a change. Discord also remembers a preview for a while, so a just-changed SR can take a little time to show.

## Keeping it healthy

- **Backups:** Admin → Data & backups → **Download backup**, now and then. Cloudflare also keeps 7 days of database history on the free plan.
- **Admins:** anyone with the admin password can approve and edit. To change it, update `ADMIN_PASSWORD` in Settings and redeploy.
- **Scoreboard reading stops working:** usually the Gemini model changed. Add a secret `GEMINI_MODEL` with a current model id from Google AI Studio and redeploy.
- **The Claude version** of the site is separate and unaffected by any of this.
