# Draftloom — Devpost submission draft (Category 2, LoL)

Status: draft. Not submitted.

- **Project name:** Draftloom
- **Tagline:** LoL draft prep for coaches: opponent pick/ban scouting, macro context and a Fearless-Draft-ready draft room.
- **Category:** Category 2 (LoL): Macro Scouting & Draft Management System
- **Code repository:** https://github.com/pixelcraftslab/draftloom
- **Working demo:** https://draftloom-pixelcraft.netlify.app (public demo on fictional sample data; the official-data build runs locally, see README)
- **Demo video:** TODO — public YouTube link, under 3 minutes
- **Team / author:** Pixelcraft

## Text description

Draftloom is a pre-match preparation desk for League of Legends coaching staff. It replaces spreadsheet tracking of opponent drafts with three connected views.

**Scouting.** Choose an opponent and filter by league, patch range, side and series game. Draftloom shows the opponent's champion priorities (pick or ban), pick records, bans they make and bans opponents aim at them, their habits at each ban and pick slot, player champion pools, and a Fearless shift view that compares Game 1, Game 2 and Games 3+. A coach brief turns the filtered data into short notes, each with its evidence count, including contested champions against your own team and the opponent's early-game objective profile.

**Macro context.** First blood, first tower (and lane), first dragon, first Herald and first Baron rates, dragons, Void Grubs, Barons, kills and towers per game, and kill difference at 14:00, compared with the opponent's opponents and the league average, to give draft insights supporting context.

**Draft Room.** A modular draft organizer that follows the standard tournament order and enforces Hard or Soft Fearless rules across a best-of series. Champions locked by earlier games are disabled and labelled. For each turn, suggestions rank the available champions from both teams' tendencies and explain why. A win-chance bar shows an indicative estimate as the draft progresses. Series state is kept in the browser, and earlier games can be entered manually.

## Methodology write-up

Coaches spend hours collecting pick/ban histories and objective patterns before a series, and Fearless Draft makes later games harder to prepare because up to 40 champions can be gone by Game 5. Draftloom answers the questions in the category brief directly:

- *"What pick/ban tendencies repeat most often for this opponent?"* Champion tendency tables, draft-phase breakdowns and the coach brief, always with counts and sample sizes.
- *"How does the opponent's draft strategy shift in a Fearless Draft Game 3, 4 or 5?"* The Fearless shift view and the Draft Room's Fearless pool, which lists which of the opponent's regular picks are already gone.

Pipeline: each GRID series feed is streamed from its .jsonl.zst file. The ordered draftActions give picks and bans; game metadata and rosters give teams, sides, players, champions, patches and results. Objective events (kills, towers, dragons, Void Grubs, Herald, Baron) are timestamped with the game clock. Invalid series, unfinished games and rolled-back maps are excluded, leaving 1,697 professional games from LCK, LEC, LCS and LTA North/South/Cross-Conference (January 2025 to October 2026). The web app is static HTML/CSS/JavaScript with no backend, so it is easy to run and demo.

Suggestion ranking: for a pick, weight the acting team's pick rate and smoothed win rate, global presence and strength, and the denial value of the opponent's priorities. For a ban, weight the opponent's pick rate and the rate at which others ban that champion against them, minus our own use of it. Win rates use a small prior toward 50%. The win-chance estimate is a logistic combination of team win rates, side and the global win rates of picked champions.

## Tooling explanation (JetBrains)

TODO: state which JetBrains tool was used and what it did. The rules require at least one JetBrains tool (a JetBrains IDE, JetBrains Air or Junie). Committing the .idea / .junie / .air folder is encouraged as evidence.

## Data note

The official GRID hackathon data is proprietary: no redistribution, and no committing it to a repo. The repository and the public demo therefore use a fictional sample dataset with the same schema. The official-data build is produced locally from a clone of the data repository.

## Bonus prize (optional)

TODO: AI_SHOWCASE.md only if a JetBrains AI tool (Junie or Air) was actually used.
