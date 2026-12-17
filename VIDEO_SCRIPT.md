# Draftloom: demo video script and shot list

- **Target length:** about 2:30 (hard limit 3:00). Demo video must be public on YouTube.
- **Build to record:** the **local official-data build** (`local-official/`), served locally. Small excerpts shown to judges in a demo are allowed by the data license; do not upload the dataset itself.
- **Recording:** 1920x1080 (or 1440x1000) browser window, 30 fps, cursor visible. Narration recorded separately or live; no music needed, or very low.
- **Branding on screen:** Pixelcraft only.
- **Setup before recording:**
  ```bash
  export STL_DATA_DIR=/workspace/cloud9-data/stl-hackathon-2026-grid-starter
  python3 pipeline/extract.py && python3 pipeline/build_dataset.py
  python3 -m http.server -d local-official 8080      # open http://localhost:8080
  ```
  Start on the Scouting tab with the default teams (Cloud9's most frequent opponent vs Cloud9), all leagues, all patches. Click **New series** in the Draft Room so no earlier series is stored.

| # | Time | Shot (what is on screen) | Narration |
|---|---|---|---|
| 1 | 0:00–0:12 | Title card or the Scouting page header "Draftloom · by Pixelcraft", slow scroll to the summary cards. | "Draftloom is a pre-match prep desk for League of Legends coaches, built by Pixelcraft for the Cloud9 x JetBrains Sky's The Limit hackathon, category two: macro scouting and draft management." |
| 2 | 0:12–0:25 | Show the dataset line top right (games, leagues, date range). Briefly show the repo README run instructions, or a terminal with `pipeline/extract.py` output. | "It runs on the official GRID data: about 1,700 professional games from the LCK, LEC, LCS and LTA. A Python pipeline turns each series feed into ordered picks and bans, rosters, results and timed objective events." |
| 3 | 0:25–0:40 | Scouting filters: open the **Scout team** dropdown and pick an opponent; set **Compare with** to Cloud9. | "Pick the opponent you are preparing for, and the team you compare them with. Everything below updates for that matchup." |
| 4 | 0:40–0:55 | Change **Patch from / Patch to** to the latest patches, then **Side** and **Series game**. | "Filter by league, patch range, side, and series game, so the numbers match the current patch and the side you will play." |
| 5 | 0:55–1:15 | Scroll to the **Coach brief**; hover over two notes to show evidence counts. | "The coach brief turns the filtered data into short notes, each with its evidence: signature picks, the best-performing regular pick to consider banning, the bans they spend, first-pick habits, what other teams ban against them, and contested champions against our team." |
| 6 | 1:15–1:28 | **Fearless shift** panel: Game 1, Game 2, Game 3+ columns and win rate by series game. | "Fearless Draft changes later games. The Fearless shift view compares their most-picked champions and win rate in Game 1, Game 2 and Games 3 and later." |
| 7 | 1:28–1:42 | **Champion tendencies** table; click the mode buttons (priority, picks, bans, banned against). Then **Draft phases**. | "Champion tendencies show presence, pick records, bans made and bans aimed at them. Draft phases show what they do at each of their ban and pick slots." |
| 8 | 1:42–1:55 | **Player champion pools**, then **Macro context** (first objectives, dragons, grubs, Barons, kill diff at 14:00), then **Recent games**. | "Player champion pools and macro context, like early objective rates and kill difference at fourteen minutes, add the context behind the draft, and recent games show both drafts." |
| 9 | 1:55–2:05 | Switch to the **Draft Room** tab. Show blue/red team selectors, **Fearless rule** = Hard Fearless, Game 1. | "The Draft Room is a draft organizer for tournament order, with Hard or Soft Fearless rules across a best-of series." |
| 10 | 2:05–2:22 | Make several bans and picks by clicking **Choose** in **Suggestions**; show the reasons column and the change in the blue-side estimate; watch the **win-chance bar**. | "For every turn, suggestions rank the available champions from both teams' tendencies and explain why, with the change in an indicative win-chance estimate." |
| 11 | 2:22–2:35 | Finish the draft with suggestions, click **Finish game → next**. Show the **Fearless pool** list and locked, labelled champions in the grid; show the **series strip**. Press `/` and type a champion name. | "Finish the game and the champions picked are locked for game two and labelled in the grid. Earlier games can also be entered by hand, and the slash key jumps to champion search." |
| 12 | 2:35–2:50 | Cut to the GitHub repo: show the `.idea/` folder, then a terminal running `inspect.sh`, then `jetbrains-proof/SUMMARY.md` before/after table (or the committed SUBMISSION.md "Built with JetBrains" section). | "Draftloom was checked with JetBrains WebStorm and PyCharm. Their command-line inspections found unused code, unresolved dataset properties and an unlabelled search field, which we fixed, and the shared .idea project settings are in the repository." |
| 13 | 2:50–3:00 | End card: "Draftloom · Pixelcraft", repo URL github.com/pixelcraftslab/draftloom, demo https://draftloom.pages.dev, note "public demo uses fictional sample data". | "The code is on GitHub, and the public demo runs on fictional sample data because the official data can't be redistributed. Thanks for watching." |

Total ≈ 2:55 if every shot is kept; trim shots 2 and 8 to land near 2:30–2:45.

## Notes
- If narration is recorded by text-to-speech, check timing against the shots and keep it under 3:00.
- Upload must be a public YouTube link (Devpost requirement).
