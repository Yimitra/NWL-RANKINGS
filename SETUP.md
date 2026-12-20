# NWL Ranking on GitHub: collecting battles in a Google Sheet

On GitHub, the site keeps every battle in your Google Sheet, Gemini reads the scoreboard screenshots,
and admins approve battles. A small Google Apps Script inside the Sheet connects it all. Everything here is free.

Your sheet: **NWL Rankings Backend Sheet** (already made).

---

## 1. Put the new script in the Sheet
1. Open the Sheet and click **Extensions → Apps Script**.
2. Select everything in `Code.gs`, delete it, and paste in **everything** from `apps-script/Code.gs` in this folder.
3. Click **Save** (the disk icon).

## 2. Set the secrets (Script Properties)
1. In Apps Script, click the **gear icon (Project Settings)** on the left.
2. Scroll to **Script Properties** → **Edit script properties**. You need:

   | Property | Value |
   |---|---|
   | `GEMINI_API_KEY` | your key from aistudio.google.com (keep it if it's already there) |
   | `ADMIN_PASSWORD` | the password you'll give to your admins |

3. If there's an old `STAFF_PASSWORD`, delete it (it isn't used any more).
4. Click **Save script properties**.

Never put the key or the password in the website files, on GitHub, or in chat.

## 3. Publish (or update) the web app
**If you deployed before:** **Deploy → Manage deployments → pencil icon → Version: New version → Deploy.** The URL stays the same.

**If this is the first time:**
1. **Deploy → New deployment** → gear next to "Select type" → **Web app**.
2. **Execute as: Me**, **Who has access: Anyone** → **Deploy**.
3. Google asks you to authorise it. It's your own script, so when it says "Google hasn't verified this app", click **Advanced → Go to (project name) → Allow**.
4. Copy the **Web app URL** (ends in `/exec`).

## 4. Add the Grand Coalition battles (one time)
1. Go back to the Sheet. Click **File → Import → Upload** and choose `Battles.csv` from this folder.
2. Import location: **Insert new sheet(s)**. **Untick** "Convert text to numbers, dates, and formulas". Click **Import data**.
3. Make sure the new tab is named exactly **Battles** (right-click the tab → Rename if needed). If an empty `Battles` tab already exists, delete it first.

## 5. Connect the website
1. Open `config.js` and paste your URL between the quotes:
   `window.NWL_API = 'https://script.google.com/macros/s/…/exec';`
2. Make a new **public** repository on github.com (for example `nwl-ranking`).
3. GitHub's website uploads at most 100 files at a time, so upload in two goes with **Add file → Upload files**:
   - First drag in the **img** folder and click **Commit changes**.
   - Then drag in everything else (index.html, config.js, flags, apps-script, README.md, SETUP.md) and commit again.
   (GitHub Desktop can do it in one go if you prefer.)
4. **Settings → Pages → Build and deployment → Deploy from a branch → main / (root) → Save.** After a minute or two your site is at `https://<your-username>.github.io/<repo-name>/`.

## 6. Check it works
- Open your GitHub Pages site → **Battles** should show the 16 Grand Coalition battles.
- Click **Admin** in the footer → sign in with `ADMIN_PASSWORD`.
- Upload a test screenshot → it should appear under **Pending battles** on the Admin page and as a new row in the Sheet with Status **Pending**. Reject it when you're done.

---

## How it works day to day
- **Anyone** can upload a battle. It's saved in the Sheet as **Pending** and doesn't count until an admin approves it.
- **Admins** (anyone with `ADMIN_PASSWORD`) approve or reject battles, edit or delete battles, and manage lines and regiments on the Admin page.
- The **Battles** tab is the battle record. The **Lines** tab appears the first time an admin changes a line. You can read both, but **don't edit the last column ("Data")**: that's what the site reads.
- To change the admin password, edit `ADMIN_PASSWORD` in Script Properties. Everyone signed in is signed out at their next action.
- To stop spam, the script allows at most 40 screenshot reads and 20 battle uploads per 10 minutes across the whole site. Change `LIMITS` at the top of `Code.gs` if you need more.
- If reading ever fails with "model was not found", add a Script Property `GEMINI_MODEL` with a current model id from Google AI Studio.
- If you change `Code.gs` later, publish a **New version** (step 3) or the site keeps using the old one.

## Not on GitHub yet
- Screenshots uploaded on GitHub aren't kept (the Grand Coalition ones built into the site still show). They can be saved to Google Drive later.
- Changing logos and editing nations only works on the Claude version for now.
