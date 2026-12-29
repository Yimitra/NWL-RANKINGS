# NWL Stats changelog

## December 26, 2026

### Battles
- **Nation filter on Battles:** a nation picker next to the search shows only battles where either army is that nation, with the number of battles for each nation. It works together with the other filters, and Clear filters resets it.
- Battle rows: the two scores sit in the middle of the row with a gold triangle pointing at the winner (an "=" for a draw). The region tag sits under the date. Each army's average SR sits under its flags.
- An opened battle is about half as tall, so a whole battle fits on screen. The two armies stay side by side down to 1,041 px wide windows and stack below that.
- Tags like Artillery and MVP stay inside their row, and line names stay centred.
- Each battle shows when it was uploaded, in the visitor's own time zone (needs the new `server/db.js`).
- Battles uploaded in the last 24 hours get a gold **NEW** tag, for everyone, whether or not they have seen it.
- The sender's Discord contact under a battle is only shown to admins. Visitors never see it, and the public data doesn't contain it.
- The category buttons only list the game's own areas (Waterloo, Wagram). Typed battle names no longer make new buttons.

### Tiers and home page
- The **leaderboard lists only T5 and higher** (3,000 SR and up), with tier buttons Top, T1–T5. T6 lines still have their own pages and still show on nation pages, in search and in the home page's rank spread.
- New bronze **T6** tier for lines under 3000 SR.
- The rank spread shows only the tier names (T6 to T1).
- The nation flags on the home page and the line cards on a nation page light up on hover instead of moving.
- The quick-stats pop-up on line names appears instantly.
- The Best in EU/NA podium shows all three cards straight away instead of revealing them one by one. Its rays, glow, tilt and hover effects stay.

### Layout
- **New footer:** the logo, © 2026 NWL Stats, a disclaimer that NWL Stats is not endorsed by or affiliated with the developers of Napoleonic Wars, the logo credit, and links to About, Privacy Policy and Terms of Service, in the same lettering as the top menu. The links to the main pages moved out of the footer (they are in the top menu).
- **New pages:** Privacy Policy (/privacy) and Terms of Service (/terms), each with its own address and Discord preview.
- **For Google:** the server now makes `/sitemap.xml` by itself, listing every public page: the main pages, every line profile, regiment, nation and approved battle (with the day it was fought). `/robots.txt` points search engines to it and keeps them out of Admin and the data address. Lines, regiments and nations come from the snapshot the site saves whenever an admin saves something, so new ones appear after the next admin save.
- Privacy Policy and Terms of Service rewritten in the fuller layout of MetaTFT's pages (short version, who we are, what is collected, sharing, keeping, rights incl. EEA/UK and California, children, changes; numbered terms with licence for uploads, prohibited use, liability, indemnification, termination), kept true to what NWL Stats does: no accounts, ads, analytics or cookies.
- The sender's name on a battle is no longer in the public data, only for admins (it was already hidden on the page).
- Wider pages on screens 1,440 px and up (up to 1,680 px).
- The header search bar is centred.
- Very long names (even with no spaces) wrap or end with "…" instead of spilling out of their boxes.

### Other pages
- Lineup Manager: EU/NA lines only. Marked **[EXPERIMENT]**.
- Nations: the cards count **Lines** instead of "Regiments".
- Settings: **Colour blind mode** moved here from the footer.
- Upload: drag a line by any empty part of its row (or its ⠿ grip) to change the order.
- Mandarin: the new text is now translated.

### Admin
- **Army structure, quicker editing:**
  - ✎ on a line, a regiment or a corps renames it right there, and the new name is **saved straight away**, even while moves are still waiting for Save structure. Waiting moves follow the new names.
  - ⋯ opens the full editor: the line editor for a line, and a new **regiment editor** for a regiment.
  - ⇄ on a line merges it into another line (its battles move over). The line editor also has "Merge into another line…".
- **Regiment editor**, in the same style as the line editor: name, other names, logo, nation and corps for the whole regiment, its stats (lines, battles, win rate, average and best SR), its lines with ✎ and ⇄ for each, and Split up / Delete with lines. It also opens from ✎ in the Admin Regiments list.
- A confirm box now always opens above any other open window.
- **New lines in pending battles are marked:** the pending list says how many new lines a battle makes, each new line has a small green **NEW** under its flag in the battle (beside the pictures on phones), and the edit form says "New line, made by this battle" instead of "Known line". Before, a line made by a pending battle was shown as a known line, which was misleading.
- **Fixing removed lines:** a deleted line that is still in battles can now be merged into another line (its battles and their SR move over) or brought back as a line. This works from a **Fix** button next to its grey "Removed" tag in any battle (admins only), or from the new **Removed lines** list under Army structure, for the nation picked there.
- The ETRB tier picker is gone from the line editor. Every line keeps its stored tier; the original T1 and T2 lines are listed in `ETRB-TIERS.md`.
- "SR preview" is now called **Confidence**.
- Cleaner layout: smaller section headings with count badges, every section in the same box, duplicates as one compact row each (press Compare to see both side by side), Lines 25 at a time with Show more, Regiments 24 at a time with Show all.
- A jump bar at the top (Inbox, Data, Tools) with counts. Every section is a card you can fold, and the page remembers which ones are open.
- Army structure: the ✎ on a line opens the full line editor. The instructions are four short points.

### Housekeeping
- `index.html` and the backend files are formatted for reading, with section headings in the styles. The site looks and works exactly the same; it was checked page by page.
- Removed code and styles that nothing used any more (the old home page search, podium motion code and leftover style rules).
- The styles are reorganised: a table of contents at the top, then 17 sections in reading order (page basics, shared parts, header, home, leaderboard, battles, profile, nations, lineup, upload, league, settings, admin, footer, calm mode, animations, phone bar). Each section keeps its screen-size rules with it. A short "Later rules" part at the end holds rules that must stay below the others.
  - 167 repeated rules merged into one, 19 rules for things that no longer exist removed, 3 needless `!important` removed.
  - The most used colours have names in `:root` (`--dark-1` to `--dark-12`, `--cream`, `--tan`, `--red`, `--green`, `--eu`, `--as`, `--gold-rgb` and others).
  - Checked by comparing the final style of every element, old against new, across all pages, three screen widths, Chinese, colour blind mode and the admin pages, plus screenshots.

### Draws
- A battle where the two armies finish **less than 400 tickets apart is a draw**. It shows "Draw" and an "=" in the battle list, and the army ahead on tickets gets +1 SR per line, the other army 0.
- Win rates count a draw as half a win. Records show wins–losses–draws.
- **Draw SR:** every line on the army that finished ahead on tickets gets +1, and the other army's lines get 0, whoever was the favourite.
- This changed three existing battles into draws (La Haye Sainte, 92 apart; La Haye Sainte Overflow #1, 216; Overflow #2, 328) and moved six ranked lines' SR by 15 to 53 points.

### Proof for uploaded battles
- **Upload battle now needs proof:** the scoreboard screenshot, or a link to the Discord message with it. Without either, the form says what is missing and does not send. The server checks this too, so it cannot be skipped. Battles approved from the Discord inbox and edits to saved battles don't need it.
- Screenshots sent in on the site are now **kept with the battle** (shrunk to 1600 px wide, usually 100–300 KB) in a new `shots` table in the database. The table is made by itself the first time it's needed; there is nothing to set up. "View scoreboard" on the battle opens it, and deleting or rejecting the battle deletes its screenshot too.
- Pending battles on the Admin page say "has screenshot" and/or "has Discord link".
- Tags under a line's name (Fusilier line, MVP, type) now sit side by side in one row, so two tags never cover each other.
- **Matchups count much more.** A line's SR change is multiplied by its matchup: ×1.30 won battle and won matchup, ×0.35 won battle but lost matchup, ×1.30 lost battle and lost matchup, ×0.10 lost battle but won matchup. The full effect needs a 12% gap in score per ranker; a closer matchup counts for less (6% = half). The matchup now goes after the usual minimum, so a line that wins its matchup in a lost battle can lose only a few SR. All past battles are recalculated with it. About page updated.
- **Dashboard variables are kept on deploy.** `wrangler.jsonc` now has `"keep_vars": true`. Before, every deploy from GitHub deleted the Text variables added in the Cloudflare dashboard (such as `DISCORD_CHANNEL_ID`), so the Discord inbox stopped. Secrets were never affected.
- **Safety headers** on every page, file and API answer: always use HTTPS (HSTS, one year), the site can't be shown inside another website's frame (clickjacking), browsers don't guess file types, and links to other sites don't carry the full page address. Set in `worker.js` and in the new `_headers` file (for pictures and flags served straight from the repo).
- **Security review (XSS).** Checked every place the site shows text that visitors or admins can enter — battle army names, map, line and regiment names, the uploader's contact, and the "Report a problem" text and Discord handle — in the page and in the link previews the server builds. All are already escaped, so a report or battle containing HTML shows as plain text and can't run. Tested by submitting battles and a report full of script payloads: nothing ran. Two small hardenings added: the "no icon yet" tooltip now escapes the corps name, and the link-preview title is inserted with a function replacer so a `$` in a title can't matter.
- **Draws now move SR, driven by the matchup.** In a draw (armies within 400 tickets), each line gains or loses SR based on whether it beat the line it faced, on both armies — not the old flat +1/0. The army that finished ahead on tickets is favoured: its lines gain a little more and, when they lose their matchup, lose much less (about half). So winning the tie is still worth more than losing it, but a line that got crushed in its matchup can drop even on the winning side. A clear matchup (12%+ per ranker) swings a draw by about half a normal win or loss. About page updated.
- **Draw mitigation now scales with the ticket gap.** The bigger the gap between the two armies in a draw (closer to the 400 cutoff), the more the draw leans toward a real result: the losing side's SR loss is mitigated less and it drops more, while the ahead army is favoured more. A near-even tie stays gentle for both sides. The army ahead on tickets still loses less than the one behind, at any gap.
