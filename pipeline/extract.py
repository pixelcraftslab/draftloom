#!/usr/bin/env python3
"""Extract compact per-game draft + macro records from the official GRID hackathon data.

Input : a local clone of cloud9esports/stl-hackathon-2026-grid-starter (STL_DATA_DIR).
Output: pipeline/out/games.json  (derived records; keep out of git and off public hosting).
"""
import csv, json, os, re, collections
from pathlib import Path
import zstandard

DATA = Path(os.environ.get("STL_DATA_DIR", "/workspace/cloud9-data/stl-hackathon-2026-grid-starter"))
OUT = Path(__file__).parent / "out"
OUT.mkdir(exist_ok=True)

def rows(name, title="lol"):
    with open(DATA / name, newline="", encoding="utf-8") as f:
        return [r for r in csv.DictReader(f) if r.get("title", title) == title]

series_idx = {r["series_id"]: r for r in csv.DictReader(open(DATA / "lol/series.csv", encoding="utf-8"))}
games_meta = collections.defaultdict(list)
for r in rows("meta/games.csv"):
    games_meta[r["game_id"]].append(r)
rosters = collections.defaultdict(list)
for r in rows("meta/rosters.csv"):
    rosters[r["game_id"]].append(r)
teams_meta = {r["team_id"]: r for r in rows("meta/teams.csv")}

def league_of(event):
    return event.split(" - ")[0].strip() if event else ""

def iso_dur(s):
    if not s: return None
    m = re.match(r"PT(?:(\d+)H)?(?:(\d+)M)?(?:([\d.]+)S)?", s)
    if not m: return None
    h, mi, se = m.groups()
    return int(float(h or 0) * 3600 + float(mi or 0) * 60 + float(se or 0))

def clock_of(e):
    for g in (e.get("seriesState") or {}).get("games", []) or []:
        c = (g.get("clock") or {}).get("currentSeconds")
        if c is not None:
            return c, g.get("id")
    return None, None

def game_id_of(e):
    for src in (e.get("seriesState"), e.get("seriesStateDelta")):
        for g in (src or {}).get("games", []) or []:
            if g.get("id"):
                return g["id"]
    return None

DRAGONS = {"slayDragon", "slayCloudDrake", "slayHextechDrake", "slayInfernalDrake", "slayOceanDrake",
           "slayMountainDrake", "slayChemtechDrake", "slayElderDragon"}

def parse_series(sid):
    path = DATA / f"lol/events_{sid}_grid.jsonl.zst"
    session = 0
    games = {}          # gid -> record
    order = []
    rolled_back = set()
    cur_gid = None
    drafts = collections.defaultdict(dict)
    last_full = {}

    def game_record(game_id):
        if game_id not in games:
            games[game_id] = {"gid": game_id, "session": session, "events": []}
            order.append(game_id)
        return games[game_id]

    with zstandard.open(path, "rt", encoding="utf-8") as f:
        for line in f:
            env = json.loads(line)
            for e in env["events"]:
                t = e["type"]
                if t == "grid-started-feed":
                    session += 1
                    cur_gid = None
                    continue
                if t == "series-started-game":
                    gid = game_id_of(e)
                    if gid:
                        cur_gid = gid
                        game_record(gid)["startedAt"] = env["occurredAt"]
                    continue
                if t == "series-!started-game":
                    gid = game_id_of(e)
                    if gid: rolled_back.add(gid)
                    continue
                gid = game_id_of(e)
                if t in ("team-picked-character", "team-banned-character"):
                    for src in (e.get("seriesStateDelta"), e.get("seriesState")):
                        for g in (src or {}).get("games", []) or []:
                            for d in g.get("draftActions", []) or []:
                                nm = (d.get("draftable") or {}).get("name")
                                drafts[g["id"]][d["sequenceNumber"]] = [d["sequenceNumber"], d["type"], d["drafter"]["id"], nm]
                    if gid: game_record(gid)
                    continue
                if e.get("includesFullState") and e.get("seriesState"):
                    for g in e["seriesState"].get("games", []) or []:
                        last_full[g["id"]] = g
                        for d in g.get("draftActions", []) or []:
                            drafts[g["id"]].setdefault(d["sequenceNumber"], [d["sequenceNumber"], d["type"], d["drafter"]["id"], (d.get("draftable") or {}).get("name")])
                if gid is None:
                    gid = cur_gid
                if gid is None:
                    continue
                clk, cg = clock_of(e)
                actor = e.get("actor") or {}
                st = actor.get("state") or {}
                team = st.get("teamId")
                if actor.get("type") == "team":
                    team = actor.get("id")
                rec = game_record(gid)
                if t == "player-killed-player":
                    rec["events"].append(("kill", clk, team, st.get("side"), (e.get("target") or {}).get("state", {}).get("teamId")))
                elif t == "player-destroyed-tower":
                    rec["events"].append(("tower", clk, team, st.get("side"), (e.get("target") or {}).get("id")))
                elif t.startswith("player-completed-"):
                    obj = t[len("player-completed-"):]
                    if obj in DRAGONS or obj in ("slayBaron", "slayVoidGrub", "slayRiftHerald", "slayVoraciousAtakhan", "slayRiftScuttlerBot", "slayRiftScuttlerTop"):
                        rec["events"].append((obj, clk, team, st.get("side"), None))
    return games, order, rolled_back, drafts, last_full, session

out_games = []
skipped = collections.Counter()
problems = []
for sid, srow in series_idx.items():
    try:
        games, order, rolled_back, drafts, last_full, nsess = parse_series(sid)
    except Exception as ex:
        problems.append((sid, repr(ex))); continue
    for gid in order:
        rec = games[gid]
        metas = [m for m in games_meta.get(gid, []) if m["series_id"] == sid]
        if gid in rolled_back or not metas:
            skipped["rolledback_or_nometa"] += 1; continue
        m = metas[-1]
        if m["session_valid"] != "True" or m["finished"] != "True" or not m["winner_team_id"]:
            skipped["invalid_or_unfinished"] += 1; continue
        d = [list(v) for k, v in sorted(drafts.get(gid, {}).items())]
        if len([x for x in d if x[1] == "pick"]) != 10:
            skipped["incomplete_draft"] += 1; continue
        t1, t2 = m["team1_id"], m["team2_id"]
        teams = []
        for tid, nm, side in ((t1, m["team1_name"], m["team1_side"]), (t2, m["team2_name"], m["team2_side"])):
            ros = [r for r in rosters.get(gid, []) if r["team_id"] == tid]
            teams.append({
                "id": tid, "side": side, "won": m["winner_team_id"] == tid,
                "picks": [x[3] for x in d if x[1] == "pick" and x[2] == tid],
                "bans": [x[3] for x in d if x[1] == "ban" and x[2] == tid],
                "roster": [[r["player_id"], r["player_name"], r["character_name"]] for r in ros],
            })
        ev = rec["events"]
        def first(pred):
            for x in ev:
                if pred(x):
                    return x
            return None
        fb = first(lambda x: x[0] == "kill")
        ft = first(lambda x: x[0] == "tower")
        fd = first(lambda x: x[0] in DRAGONS and x[0] != "slayElderDragon")
        fh = first(lambda x: x[0] == "slayRiftHerald")
        fbar = first(lambda x: x[0] == "slayBaron")
        def tid_of(x):
            return x[2] if x else None
        macro = {
            "fb": tid_of(fb), "fbT": fb[1] if fb else None,
            "ft": tid_of(ft), "ftT": ft[1] if ft else None,
            "ftLane": (ft[4].split("-")[2] if ft and ft[4] and len(ft[4].split("-")) > 2 else None),
            "fd": tid_of(fd), "fdT": fd[1] if fd else None,
            "fh": tid_of(fh),
            "fbar": tid_of(fbar),
            "drakes": {t1: sum(1 for x in ev if x[0] in DRAGONS and x[2] == t1), t2: sum(1 for x in ev if x[0] in DRAGONS and x[2] == t2)},
            "grubs": {t1: sum(1 for x in ev if x[0] == "slayVoidGrub" and x[2] == t1), t2: sum(1 for x in ev if x[0] == "slayVoidGrub" and x[2] == t2)},
            "heralds": {t1: sum(1 for x in ev if x[0] == "slayRiftHerald" and x[2] == t1), t2: sum(1 for x in ev if x[0] == "slayRiftHerald" and x[2] == t2)},
            "barons": {t1: sum(1 for x in ev if x[0] == "slayBaron" and x[2] == t1), t2: sum(1 for x in ev if x[0] == "slayBaron" and x[2] == t2)},
            "kills": {t1: sum(1 for x in ev if x[0] == "kill" and x[2] == t1), t2: sum(1 for x in ev if x[0] == "kill" and x[2] == t2)},
            "towers": {t1: sum(1 for x in ev if x[0] == "tower" and x[2] == t1), t2: sum(1 for x in ev if x[0] == "tower" and x[2] == t2)},
            "k14": {t1: sum(1 for x in ev if x[0] == "kill" and x[2] == t1 and x[1] is not None and x[1] <= 840),
                    t2: sum(1 for x in ev if x[0] == "kill" and x[2] == t2 and x[1] is not None and x[1] <= 840)},
        }
        lf = last_full.get(gid) or {}
        out_games.append({
            "sid": sid, "gid": gid, "gn": int(m["game_number"]),
            "event": srow["event"], "league": league_of(srow["event"]), "stage": srow["stage"],
            "date": (m["started_at"] or srow["scheduled_start"])[:10], "patch": m["patch"],
            "dur": iso_dur(lf.get("duration")),
            "teams": teams,
            "draft": d,
            "macro": macro,
        })

out_games.sort(key=lambda g: (g["date"], g["sid"], g["gn"]))
teams_out = {tid: {"name": r["name"], "other": r["other_names"]} for tid, r in teams_meta.items()}
json.dump({"games": out_games, "teams": teams_out}, open(OUT / "games.json", "w"), ensure_ascii=False)
print("games", len(out_games), "skipped", dict(skipped), "problems", problems[:5])
print("draft lens", collections.Counter(len(g["draft"]) for g in out_games))
print("fb missing", sum(1 for g in out_games if not g["macro"]["fb"]), "ft missing", sum(1 for g in out_games if not g["macro"]["ft"]), "fd missing", sum(1 for g in out_games if not g["macro"]["fd"]))
print("lanes", collections.Counter(g["macro"]["ftLane"] for g in out_games))
print("dur missing", sum(1 for g in out_games if g["dur"] is None))
print("roster sizes", collections.Counter(len(t["roster"]) for g in out_games for t in g["teams"]))
