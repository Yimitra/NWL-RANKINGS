# NWL Stats changelog

## December 26, 2026

### Battles
- Battle rows: the two scores sit in the middle of the row with a gold triangle pointing at the winner (an "=" for a draw). The region tag sits under the date. Each army's average SR sits under its flags.
- An opened battle is about half as tall, so a whole battle fits on screen. The two armies stay side by side down to 1,041 px wide windows and stack below that.
- Tags like Artillery and MVP stay inside their row, and line names stay centred.
- Each battle shows when it was uploaded, in the visitor's own time zone (needs the new `server/db.js`).
- Battles uploaded in the last 24 hours get a gold **NEW** tag, for everyone, whether or not they have seen it.
- The sender's Discord contact under a battle is only shown to admins. Visitors never see it, and the public data doesn't contain it.
- The category buttons only list the game's own areas (Waterloo, Wagram). Typed battle names no longer make new buttons.

### Tiers and home page
- The **leaderboard lists only T4 and higher** (3,500 SR and up), with tier buttons Top, T1–T4. T5 and T6 lines still have their own pages and still show on nation pages, in search and in the home page's rank spread. A note under the table says so.
- New bronze **T6** tier for lines under 3000 SR.
- The rank spread shows only the tier names (T6 to T1).
- The nation flags on the home page and the line cards on a nation page light up on hover instead of moving.
- The quick-stats pop-up on line names appears instantly.
- The Best in EU/NA podium shows all three cards straight away instead of revealing them one by one. Its rays, glow, tilt and hover effects stay.

### Layout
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

