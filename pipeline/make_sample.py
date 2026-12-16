#!/usr/bin/env python3
"""Generate a FICTIONAL sample dataset with the same schema as dataset.json.

Used for the public demo and for anyone who does not have the official GRID
hackathon data. No official data is used: teams, players and results are invented;
only champion names (game facts) are reused.
"""
import json, random
from pathlib import Path

random.seed(2026)
ROOT = Path(__file__).resolve().parent.parent
real = json.load(open(ROOT / "public/data/dataset.json"))
champs = real["champs"]
nC = len(champs)

TEAM_NAMES = ["Northwind", "Ironvale", "Skyharbor", "Redcedar", "Lowlight", "Glasswing", "Cobalt Bay",
              "Emberlane", "Stonegate", "Halcyon", "Mistral", "Oakhaven", "Pinecrest", "Quarry FC",
              "Riverside", "Saltmarsh", "Tidewater", "Umber", "Vantage", "Westbrook"]
LEAGUES = ["Sample League A", "Sample League B"]
PATCHES = ["S.1", "S.2", "S.3", "S.4", "S.5", "S.6"]
SYL = ["ka", "ro", "mi", "zen", "lu", "dra", "vex", "nyx", "sol", "ari", "tor", "bel", "quin", "ash", "fen", "or", "ix", "zel", "mar", "theo"]
players, teams = {}, []
rosters = {}
pid = 1000
for i, tn in enumerate(TEAM_NAMES):
    tid = str(900 + i)
    teams.append([tid, tn])
    ros = []
    for r in range(5):
        pid += 1
        players[str(pid)] = (random.choice(SYL) + random.choice(SYL)).capitalize() + str(random.randint(1, 99))
        ros.append(str(pid))
    rosters[i] = ros

# champion strengths and per-player pools
strength = {c: random.gauss(0, 0.35) for c in range(nC)}
pools = {}
for i in range(len(TEAM_NAMES)):
    for r in range(5):
        pools[(i, r)] = random.sample(range(nC), 9)

ORDER = [(0,'ban'),(1,'ban'),(0,'ban'),(1,'ban'),(0,'ban'),(1,'ban'),
         (0,'pick'),(1,'pick'),(1,'pick'),(0,'pick'),(0,'pick'),(1,'pick'),
         (1,'ban'),(0,'ban'),(1,'ban'),(0,'ban'),
         (1,'pick'),(0,'pick'),(0,'pick'),(1,'pick')]

def weight(c, team, locked):
    return 0 if c in locked else 1.0

games = []
date0 = 0
sid = 500000
for s in range(420):
    a, b = random.sample(range(len(TEAM_NAMES)), 2)
    best = 3 if random.random() < 0.8 else 5
    need = best // 2 + 1
    wins = {a: 0, b: 0}
    used = set()
    lg = 0 if a < 10 else 1
    pt = min(5, s // 70)
    sid += 1
    gn = 0
    while max(wins.values()) < need:
        gn += 1
        blue, red = (a, b) if gn % 2 == 1 else (b, a)
        sides = {0: blue, 1: red}
        locked = set(used)
        taken = set()
        draft = []
        team_picks = {0: [], 1: []}
        role_count = {0: 0, 1: 0}
        for seq, (side, typ) in enumerate(ORDER, 1):
            t = sides[side]
            avail = [c for c in range(nC) if c not in locked and c not in taken]
            if typ == 'ban':
                opp = sides[1 - side]
                w = []
                for c in avail:
                    threat = sum(1 for r in range(5) if c in pools[(opp, r)][:5])
                    w.append(1 + 3 * threat + random.random())
            else:
                r = role_count[side]
                w = []
                for c in avail:
                    pref = 4 if c in pools[(t, min(r, 4))] else 0.6
                    w.append(pref * (1.5 + strength[c]) + random.random() * 0.5)
            c = random.choices(avail, weights=w)[0]
            taken.add(c)
            draft.append([seq, 0 if typ == 'ban' else 1, side, c])
            if typ == 'pick':
                team_picks[side].append(c)
                role_count[side] += 1
        used |= set(team_picks[0]) | set(team_picks[1])
        sb = sum(strength[c] for c in team_picks[0]) + random.gauss(0, 1.2) + 0.1
        sr = sum(strength[c] for c in team_picks[1]) + random.gauss(0, 1.2)
        bw = sb > sr
        wins[blue if bw else red] += 1
        ts = []
        for side, t in ((0, blue), (1, red)):
            won = 1 if (bw if side == 0 else not bw) else 0
            ros = [[rosters[t][r], team_picks[side][r]] for r in range(5)]
            ts.append([t, side, won, ros])
        wpos = 0 if bw else 1
        lpos = 1 - wpos
        def first(p=0.62):
            return wpos if random.random() < p else lpos
        fb, ft, fd = first(0.55), first(0.68), first(0.6)
        macro = [fb, random.randint(120, 600), ft, random.randint(600, 1300), random.choice([0, 0, 1, 2, 2, 2]),
                 fd, random.randint(330, 700), first(0.55), first(0.75)]
        for key, hi in (("drakes", 4), ("grubs", 6), ("heralds", 2), ("barons", 2)):
            tot = random.randint(1, hi)
            wv = sum(1 for _ in range(tot) if random.random() < 0.62)
            macro += [wv if wpos == 0 else tot - wv, tot - wv if wpos == 0 else wv]
        kw = random.randint(8, 25); kl = random.randint(2, max(3, kw - 2))
        macro += [kw if wpos == 0 else kl, kl if wpos == 0 else kw]
        tw = random.randint(6, 11); tl = random.randint(0, 5)
        macro += [tw if wpos == 0 else tl, tl if wpos == 0 else tw]
        k14w = random.randint(0, 6); k14l = random.randint(0, 5)
        macro += [k14w if wpos == 0 else k14l, k14l if wpos == 0 else k14w]
        day = 1 + (s * 2) % 600
        y = 2025 + day // 365
        mth = 1 + (day % 365) // 31
        dd = 1 + (day % 31)
        dur = random.randint(1500, 2500)
        games.append([str(sid), gn, lg, pt, f"{y}-{mth:02d}-{dd:02d}", dur, ts, draft, macro])

games.sort(key=lambda g: (g[4], g[0], g[1]))
out = {"v": 1, "sample": True, "champs": champs, "teams": teams, "players": players, "leagues": LEAGUES,
       "patches": PATCHES, "games": games, "macroFields": real["macroFields"],
       "attribution": "SAMPLE DATA: fictional teams, players and results generated by pipeline/make_sample.py. Not official GRID data."}
(ROOT / "sample").mkdir(exist_ok=True)
json.dump(out, open(ROOT / "sample/dataset.sample.json", "w"), ensure_ascii=False, separators=(",", ":"))
print("sample games", len(games))
