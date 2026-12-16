#!/usr/bin/env python3
"""Convert pipeline/out/games.json (derived from the official GRID data) into the compact
dataset the web app loads, and assemble a LOCAL site in local-official/.

Both outputs are derived from licensed data: they are git-ignored and must not be published.
"""
import json, os, shutil
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
d = json.load(open(ROOT / "pipeline/out/games.json"))
G = d["games"]
champs = sorted({p for g in G for t in g["teams"] for p in t["picks"] + t["bans"] if p}
                | {r[2] for g in G for t in g["teams"] for r in t["roster"] if r[2]})
ci = {c: i for i, c in enumerate(champs)}
teams = sorted({t["id"] for g in G for t in g["teams"]})
ti = {t: i for i, t in enumerate(teams)}
players = {}
leagues = sorted({g["league"] for g in G}); li = {l: i for i, l in enumerate(leagues)}
pnum = lambda p: tuple(int(x) if x.isdigit() else 0 for x in p.split("."))
patches = sorted({g["patch"] for g in G}, key=pnum); pi = {p: i for i, p in enumerate(patches)}
out = []
for g in G:
    ids = [t["id"] for t in g["teams"]]
    ts = []
    for t in g["teams"]:
        ros = []
        for pid, pn, ch in t["roster"]:
            if not ch:
                continue  # substitute who did not play
            players[pid] = pn
            ros.append([pid, ci[ch]])
        ts.append([ti[t["id"]], 0 if t["side"] == "blue" else 1, 1 if t["won"] else 0, ros])
    m = g["macro"]
    tt = lambda x: ids.index(x) if x in ids else -1
    mm = [tt(m["fb"]), m["fbT"], tt(m["ft"]), m["ftT"], {"top": 0, "mid": 1, "bot": 2}.get(m["ftLane"], -1),
          tt(m["fd"]), m["fdT"], tt(m["fh"]), tt(m["fbar"])]
    for k in ["drakes", "grubs", "heralds", "barons", "kills", "towers", "k14"]:
        mm += [m[k][ids[0]], m[k][ids[1]]]
    dr = [[x[0], 0 if x[1] == "ban" else 1, ids.index(x[2]), ci.get(x[3], -1)] for x in g["draft"]]
    out.append([g["sid"], g["gn"], li[g["league"]], pi[g["patch"]], g["date"], g["dur"], ts, dr, mm])

res = {"v": 1, "sample": False, "champs": champs,
       "teams": [[t, d["teams"].get(t, {}).get("name", t)] for t in teams],
       "players": players, "leagues": leagues, "patches": patches, "games": out,
       "macroFields": ["fb", "fbT", "ft", "ftT", "ftLane", "fd", "fdT", "fh", "fbar", "drakes0", "drakes1",
                       "grubs0", "grubs1", "heralds0", "heralds1", "barons0", "barons1", "kills0", "kills1",
                       "towers0", "towers1", "k14_0", "k14_1"],
       "attribution": "Derived from the official GRID esports data provided for the Sky's The Limit 2026 hackathon."}
site = ROOT / "local-official"
if site.exists():
    shutil.rmtree(site)
(site / "data").mkdir(parents=True)
for f in ("index.html", "app.js", "styles.css"):
    shutil.copy(ROOT / "public" / f, site / f)
json.dump(res, open(site / "data/dataset.json", "w"), ensure_ascii=False, separators=(",", ":"))
(ROOT / "public/data").mkdir(parents=True, exist_ok=True)
json.dump(res, open(ROOT / "public/data/dataset.json", "w"), ensure_ascii=False, separators=(",", ":"))
print("official dataset:", len(out), "games,", len(champs), "champions,", len(teams), "teams -> local-official/")
