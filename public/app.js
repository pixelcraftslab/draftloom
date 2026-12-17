/* Draftloom — Pixelcraft. Static, client-side League of Legends draft prep. */
(() => {
"use strict";

const $ = (s, r = document) => r.querySelector(s);
const $$ = (s, r = document) => [...r.querySelectorAll(s)];
const pct = (a, b) => (b ? Math.round((100 * a) / b) : 0);
const fmtPct = (a, b) => (b ? `${pct(a, b)}%` : "–");
const esc = (s) => String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
const mmss = (s) => (s == null || s < 0 ? "–" : `${Math.floor(s / 60)}:${String(Math.round(s % 60)).padStart(2, "0")}`);

/**
 * Dataset loaded from data/dataset.json (see pipeline/build_dataset.py).
 * @typedef {Object} Dataset
 * @property {number} v
 * @property {boolean} [sample]
 * @property {string[]} champs
 * @property {string[][]} teams                                  [teamId, name]
 * @property {Object<string, string>} players           playerId -> name
 * @property {string[]} leagues
 * @property {string[]} patches
 * @property {Array<*>} games                           compact per-game records, see "data model" below
 * @property {string[]} macroFields                     names of the macro vector columns
 * @property {string} [attribution]
 */
/** @type {Dataset} */
let D = /** @type {*} */ (null); // dataset
const C9_ID = "47351";

// ---------------------------------------------------------------- data model
// games: [sid, gn, leagueIdx, patchIdx, date, dur, teams, draft, macro]
// teams: [teamIdx, side(0 blue/1 red), won, roster[[playerId, champIdx]]]
// draft: [seq, isPick, teamPos(0/1), champIdx]
// macro: see D.macroFields
/** @type {Object<string, number>} macro field name -> column index */
const MF = {};
function expand(g) {
  const [sid, gn, lg, pt, date, dur, teams, draft, macro] = g;
  return { sid, gn, lg, pt, date, dur, teams, draft, macro };
}

function teamName(i) { return D.teams[i][1]; }
function teamId(i) { return D.teams[i][0]; }

// Perspective rows: one per (game, team) where team is the scouted team.
function perspective(teamIdx, f) {
  const out = [];
  for (const raw of D.games) {
    const g = expand(raw);
    const pos = g.teams.findIndex((t) => t[0] === teamIdx);
    if (pos < 0) continue;
    const me = g.teams[pos], opp = g.teams[1 - pos];
    if (f.league !== "" && g.lg !== +f.league) continue;
    if (g.pt < f.pFrom || g.pt > f.pTo) continue;
    if (f.side !== "" && me[1] !== +f.side) continue;
    if (f.game === "1" && g.gn !== 1) continue;
    if (f.game === "2" && g.gn !== 2) continue;
    if (f.game === "3" && g.gn < 3) continue;
    out.push({ g, pos, me, opp });
  }
  return out;
}

function actionsOf(p, teamPos) {
  return p.g.draft.filter((a) => a[2] === teamPos);
}

// Champion stats for a set of perspective rows.
function champStats(rows) {
  const S = new Map();
  const get = (c) => { if (!S.has(c)) S.set(c, { c, picks: 0, pickWins: 0, bans: 0, bannedAgainst: 0, oppPicks: 0, oppPickWins: 0, bluePicks: 0, redPicks: 0 }); return S.get(c); };
  for (const p of rows) {
    const won = p.me[2] === 1;
    for (const a of actionsOf(p, p.pos)) {
      if (a[3] < 0) continue;
      const s = get(a[3]);
      if (a[1]) { s.picks++; if (won) s.pickWins++; if (p.me[1] === 0) s.bluePicks++; else s.redPicks++; }
      else s.bans++;
    }
    for (const a of actionsOf(p, 1 - p.pos)) {
      if (a[3] < 0) continue;
      const s = get(a[3]);
      if (a[1]) { s.oppPicks++; if (!won) s.oppPickWins++; } else s.bannedAgainst++;
    }
  }
  return S;
}

// Global (all teams) champion stats, for baselines.
let GLOBAL = null;
function globalStats() {
  if (GLOBAL) return GLOBAL;
  const S = new Map();
  const get = (c) => { if (!S.has(c)) S.set(c, { c, picks: 0, wins: 0, bans: 0, games: 0 }); return S.get(c); };
  for (const raw of D.games) {
    const g = expand(raw);
    for (let pos = 0; pos < 2; pos++) {
      const won = g.teams[pos][2] === 1;
      for (const a of g.draft) {
        if (a[2] !== pos || a[3] < 0) continue;
        const s = get(a[3]);
        if (a[1]) { s.picks++; if (won) s.wins++; } else s.bans++;
      }
    }
  }
  for (const s of S.values()) s.games = D.games.length;
  GLOBAL = S;
  return S;
}

// smoothed win rate (Beta prior centred on 50%, weight 4)
const smooth = (w, n) => (w + 2) / (n + 4);

// ---------------------------------------------------------------- scouting UI
/** @type {Object<string, Element>} cached lookups for selectors used repeatedly */
const EL = {};
/**
 * querySelector with caching for selectors that are looked up many times.
 * @param {string} s
 * @returns {*}
 */
const $c = (s) => EL[s] || (EL[s] = $(s));

const F = { team: null, us: null, league: "", pFrom: 0, pTo: 999, side: "", game: "" };
let champMode = "prio";

function readFilters() {
  F.team = +$("#fTeam").value;
  F.us = $("#fUs").value === "" ? null : +$("#fUs").value;
  F.league = $("#fLeague").value;
  F.pFrom = +$("#fPatchFrom").value;
  F.pTo = +$("#fPatchTo").value;
  F.side = $("#fSide").value;
  F.game = $("#fGame").value;
}

function scopeText() {
  const parts = [];
  parts.push(F.league === "" ? "all leagues" : D.leagues[+F.league]);
  const pf = D.patches[F.pFrom], pt = D.patches[F.pTo];
  parts.push(pf === pt ? `patch ${pf}` : `patches ${pf}–${pt}`);
  if (F.side !== "") parts.push(F.side === "0" ? "blue side" : "red side");
  if (F.game) parts.push(F.game === "3" ? "game 3+" : `game ${F.game}`);
  return parts.join(" · ");
}

function renderScout() {
  readFilters();
  const rows = perspective(F.team, F);
  const name = teamName(F.team);
  renderSummary(rows);
  renderBrief(rows, name);
  renderFearless(name);
  renderChampTable(rows);
  renderPhases(rows);
  renderPools(rows);
  renderMacro(rows);
  renderRecent(rows, name);
  $("#briefScope").textContent = `${name} · ${scopeText()}`;
  $("#macroScope").textContent = `${name} vs league average · ${scopeText()}`;
  saveHash();
}

function renderSummary(rows) {
  const n = rows.length;
  const wins = rows.filter((p) => p.me[2] === 1).length;
  const blue = rows.filter((p) => p.me[1] === 0);
  const red = rows.filter((p) => p.me[1] === 1);
  const series = new Set(rows.map((p) => p.g.sid)).size;
  const fb = rows.filter((p) => p.g.macro[MF.fb] === p.pos).length;
  const durs = rows.map((p) => p.g.dur).filter(Boolean);
  const avgDur = durs.length ? durs.reduce((a, b) => a + b, 0) / durs.length : null;
  const dates = rows.map((p) => p.g.date).sort();
  const champs = new Set();
  rows.forEach((p) => actionsOf(p, p.pos).forEach((a) => a[1] && a[3] >= 0 && champs.add(a[3])));
  $("#summary").innerHTML = [
    stat("Games analysed", n, `${series} series${dates.length ? ` · ${dates[0]} → ${dates[dates.length - 1]}` : ""}`),
    stat("Win rate", fmtPct(wins, n), `${wins}W – ${n - wins}L`),
    stat("Blue / red side", `${fmtPct(blue.filter((p) => p.me[2]).length, blue.length)} / ${fmtPct(red.filter((p) => p.me[2]).length, red.length)}`, `${blue.length} blue · ${red.length} red games`),
    stat("Unique champions picked", champs.size, "champion diversity"),
    stat("First blood rate", fmtPct(fb, n), `${fb} of ${n} games`),
    stat("Avg game length", mmss(avgDur), "minutes"),
  ].join("");
}
function stat(k, v, s) { return `<div class="stat"><div class="k">${esc(k)}</div><div class="v">${esc(v)}</div><div class="s">${esc(s)}</div></div>`; }

// ---------- coach brief: data-backed sentences with evidence
function renderBrief(rows, name) {
  const out = [];
  const n = rows.length;
  if (!n) { $("#brief").innerHTML = `<li class="empty">No games match these filters.</li>`; return; }
  const S = champStats(rows);
  const arr = [...S.values()];

  // 1. signature picks
  const top = arr.filter((s) => s.picks).sort((a, b) => b.picks - a.picks || b.pickWins - a.pickWins).slice(0, 3);
  if (top.length) {
    out.push(`<b>${esc(name)}</b> most often picks ${top.map((s) => `<b>${esc(D.champs[s.c])}</b> (${s.picks}/${n} games, ${pct(s.picks, n)}%, ${s.pickWins}–${s.picks - s.pickWins})`).join(", ")}. <span class="ev">Evidence: ${n} games in scope.</span>`);
  }
  // 2. priority targets = high pick winrate with decent sample, or high presence
  const strong = arr.filter((s) => s.picks >= 3).sort((a, b) => smooth(b.pickWins, b.picks) - smooth(a.pickWins, a.picks))[0];
  if (strong) {
    out.push(`Their best-performing regular pick is <b>${esc(D.champs[strong.c])}</b>: ${strong.pickWins}–${strong.picks - strong.pickWins} (${pct(strong.pickWins, strong.picks)}%) over ${strong.picks} games. Consider removing it in phase-1 bans. <span class="ev">Small samples are smoothed toward 50% in the suggestion ranking.</span>`);
  }
  // 3. bans they make
  const bans = arr.filter((s) => s.bans).sort((a, b) => b.bans - a.bans).slice(0, 3);
  if (bans.length) out.push(`They spend bans on ${bans.map((s) => `<b>${esc(D.champs[s.c])}</b> (${s.bans}/${n})`).join(", ")}. If those are comfort picks for us, prepare alternatives.`);
  // 4. first pick tendencies (blue side B1 or red R1-R2 = their first pick of the draft)
  const fp = new Map();
  for (const p of rows) {
    const mine = p.g.draft.filter((a) => a[1] && a[2] === p.pos);
    if (!mine.length) continue;
    const c = mine[0][3];
    fp.set(c, (fp.get(c) || 0) + 1);
  }
  const fpTop = [...fp.entries()].sort((a, b) => b[1] - a[1]).slice(0, 3);
  if (fpTop.length) out.push(`Their first pick of the draft is most often ${fpTop.map(([c, k]) => `<b>${esc(D.champs[c])}</b> (${k}/${n}, ${pct(k, n)}%)`).join(", ")}.`);
  // 5. opponent bans against them
  const against = arr.filter((s) => s.bannedAgainst).sort((a, b) => b.bannedAgainst - a.bannedAgainst).slice(0, 3);
  if (against.length) out.push(`Other teams most often ban ${against.map((s) => `<b>${esc(D.champs[s.c])}</b> (${s.bannedAgainst}/${n})`).join(", ")} against them, which shows what opponents fear.`);

  // 6. compare with our team: contested champions
  if (F.us != null && F.us !== F.team) {
    const ours = champStats(perspective(F.us, { ...F, side: "", game: "" }));
    const overlap = arr.filter((s) => s.picks >= 2 && ours.get(s.c) && ours.get(s.c).picks >= 2)
      .sort((a, b) => (b.picks + ours.get(b.c).picks) - (a.picks + ours.get(a.c).picks)).slice(0, 4);
    if (overlap.length) out.push(`Contested with <b>${esc(teamName(F.us))}</b>: ${overlap.map((s) => `<b>${esc(D.champs[s.c])}</b> (them ${s.picks}, us ${ours.get(s.c).picks})`).join(", ")}. Decide early who gets them on blue-side first pick.`);
    // their bans that hit our pool
    const hit = arr.filter((s) => s.bans >= 2 && ours.get(s.c) && ours.get(s.c).picks >= 2).sort((a, b) => b.bans - a.bans).slice(0, 3);
    if (hit.length) out.push(`They ban champions <b>${esc(teamName(F.us))}</b> plays: ${hit.map((s) => `<b>${esc(D.champs[s.c])}</b> (banned ${s.bans}×, our picks ${ours.get(s.c).picks})`).join(", ")}.`);
  }

  // 7. macro
  const fd = rows.filter((p) => p.g.macro[MF.fd] === p.pos).length;
  const ft = rows.filter((p) => p.g.macro[MF.ft] === p.pos).length;
  const k14 = rows.reduce((a, p) => a + (p.g.macro[p.pos === 0 ? MF.k14_0 : MF.k14_1] - p.g.macro[p.pos === 0 ? MF.k14_1 : MF.k14_0]), 0) / n;
  out.push(`Early game: first dragon in <b>${pct(fd, n)}%</b> of games, first tower in <b>${pct(ft, n)}%</b>, average kill difference at 14:00 of <b>${k14 >= 0 ? "+" : ""}${k14.toFixed(1)}</b>. ${fd / n >= 0.55 ? "Expect early dragon priority; contest or trade for grubs/herald." : ft / n <= 0.45 ? "They concede early objectives often; lane pressure can be rewarded." : "Early objective control is close to even."}`);

  // 8. fearless depth
  const base = { ...F, game: "", side: "" };
  const all = perspective(F.team, base);
  const g1 = new Set(), later = new Set();
  all.forEach((p) => actionsOf(p, p.pos).forEach((a) => { if (a[1] && a[3] >= 0) (p.g.gn === 1 ? g1 : later).add(a[3]); }));
  const depth = new Set([...g1, ...later]).size;
  out.push(`Champion depth across the filter window: <b>${depth}</b> distinct champions picked (${g1.size} in Game 1, ${later.size} in Games 2+). In a Fearless series their Game 3–5 pool is what decides late drafts.`);

  $("#brief").innerHTML = out.map((x) => `<li>${x}</li>`).join("");
}

function renderFearless(name) {
  const base = { ...F, game: "" };
  const all = perspective(F.team, base);
  const buckets = [["Game 1", (gn) => gn === 1], ["Game 2", (gn) => gn === 2], ["Game 3+", (gn) => gn >= 3]];
  const cols = buckets.map(([label, fn]) => {
    const rows = all.filter((p) => fn(p.g.gn));
    const cnt = new Map();
    rows.forEach((p) => actionsOf(p, p.pos).forEach((a) => { if (a[1] && a[3] >= 0) cnt.set(a[3], (cnt.get(a[3]) || 0) + 1); }));
    const top = [...cnt.entries()].sort((a, b) => b[1] - a[1]).slice(0, 6);
    return `<div class="fear-col"><h3>${label} · ${rows.length} games</h3>${top.length ? top.map(([c, k]) => `<div class="row"><span>${esc(D.champs[c])}</span><span>${k} · ${pct(k, rows.length)}%</span></div>`).join("") : `<div class="empty">No games</div>`}</div>`;
  });
  // win rate by game number
  const wr = buckets.map(([label, fn]) => {
    const rows = all.filter((p) => fn(p.g.gn));
    return `${label}: ${fmtPct(rows.filter((p) => p.me[2]).length, rows.length)} (${rows.length})`;
  }).join(" · ");
  $("#fearless").innerHTML = `<div class="fear-grid">${cols.join("")}</div><p class="muted" style="margin:10px 0 0">${esc(name)} win rate by series game — ${wr}. Side and game-number filters above do not apply here, so the shift stays comparable.</p>`;
}

function renderChampTable(rows) {
  const n = rows.length;
  const S = [...champStats(rows).values()];
  const G = globalStats();
  let list, cols;
  if (champMode === "prio") {
    list = S.filter((s) => s.picks + s.bans).sort((a, b) => (b.picks + b.bans) - (a.picks + a.bans)).slice(0, 20);
    cols = ["Champion", "Presence", "", "Picks", "Pick W–L", "Bans", "Global presence"];
  } else if (champMode === "pick") {
    list = S.filter((s) => s.picks).sort((a, b) => b.picks - a.picks || b.pickWins - a.pickWins).slice(0, 20);
    cols = ["Champion", "Pick rate", "", "Picks", "W–L", "Win rate", "Blue / Red"];
  } else if (champMode === "ban") {
    list = S.filter((s) => s.bans).sort((a, b) => b.bans - a.bans).slice(0, 20);
    cols = ["Champion", "Ban rate", "", "Bans", "Picked by them", "", ""];
  } else {
    list = S.filter((s) => s.bannedAgainst).sort((a, b) => b.bannedAgainst - a.bannedAgainst).slice(0, 20);
    cols = ["Champion", "Banned against", "", "Times", "Picked by them", "Their W–L", ""];
  }
  const maxV = Math.max(1, ...list.map((s) => champMode === "prio" ? s.picks + s.bans : champMode === "pick" ? s.picks : champMode === "ban" ? s.bans : s.bannedAgainst));
  const body = list.map((s) => {
    const g = G.get(s.c) || { picks: 0, bans: 0 };
    let v, cells;
    if (champMode === "prio") { v = s.picks + s.bans; cells = [fmtPct(v, n), bar(v, maxV), s.picks, `${s.pickWins}–${s.picks - s.pickWins}`, s.bans, fmtPct(g.picks + g.bans, 2 * D.games.length)]; }
    else if (champMode === "pick") { v = s.picks; cells = [fmtPct(v, n), bar(v, maxV), s.picks, `${s.pickWins}–${s.picks - s.pickWins}`, fmtPct(s.pickWins, s.picks), `${s.bluePicks} / ${s.redPicks}`]; }
    else if (champMode === "ban") { v = s.bans; cells = [fmtPct(v, n), bar(v, maxV), s.bans, s.picks, "", ""]; }
    else { v = s.bannedAgainst; cells = [fmtPct(v, n), bar(v, maxV), s.bannedAgainst, s.picks, `${s.pickWins}–${s.picks - s.pickWins}`, ""]; }
    return `<tr><td><span class="champ">${esc(D.champs[s.c])}</span></td>${cells.map((c, i) => `<td class="${i === 1 ? "" : "num"}">${c}</td>`).join("")}</tr>`;
  }).join("");
  $("#champTable").innerHTML = `<thead><tr>${cols.map((c, i) => `<th class="${i >= 3 ? "num" : ""}">${c}</th>`).join("")}</tr></thead><tbody>${body || `<tr><td colspan="7" class="empty">No games match these filters.</td></tr>`}</tbody>`;
}
function bar(v, max) { return `<div class="bar"><span style="width:${Math.round((100 * v) / max)}%"></span></div>`; }

// Draft slots: standard tournament order.
const ORDER = [
  [0, "ban"], [1, "ban"], [0, "ban"], [1, "ban"], [0, "ban"], [1, "ban"],
  [0, "pick"], [1, "pick"], [1, "pick"], [0, "pick"], [0, "pick"], [1, "pick"],
  [1, "ban"], [0, "ban"], [1, "ban"], [0, "ban"],
  [1, "pick"], [0, "pick"], [0, "pick"], [1, "pick"],
];
function slotLabel(side, type, idxInTeamType) {
  return `${side === 0 ? "B" : "R"} ${type} ${idxInTeamType}`;
}

function renderPhases(rows) {
  // For each of the team's own actions in order, count champions.
  const counters = { ban: [], pick: [] };
  for (const p of rows) {
    const mine = p.g.draft.filter((a) => a[2] === p.pos);
    const seen = { ban: 0, pick: 0 };
    for (const a of mine) {
      const type = a[1] ? "pick" : "ban";
      const i = seen[type]++;
      if (!counters[type][i]) counters[type][i] = new Map();
      if (a[3] >= 0) counters[type][i].set(a[3], (counters[type][i].get(a[3]) || 0) + 1);
    }
  }
  const html = [];
  for (const type of ["ban", "pick"]) {
    counters[type].forEach((m, i) => {
      const total = [...m.values()].reduce((a, b) => a + b, 0);
      const top = [...m.entries()].sort((a, b) => b[1] - a[1]).slice(0, 3);
      const phase = type === "ban" ? (i < 3 ? "Phase 1" : "Phase 2") : (i < 3 ? "Phase 1" : "Phase 2");
      html.push(`<div class="phase ${type}"><div class="h">${type} #${i + 1} · ${phase}</div><ol>${top.map(([c, k]) => `<li>${esc(D.champs[c])} <span class="muted">${k}/${total}</span></li>`).join("") || "<li class=muted>–</li>"}</ol></div>`);
    });
  }
  $("#phases").innerHTML = html.join("") || `<div class="empty">No games match these filters.</div>`;
}

function renderPools(rows) {
  const P = new Map();
  for (const p of rows) {
    for (const [pid, ch] of p.me[3]) {
      if (!P.has(pid)) P.set(pid, { pid, games: 0, wins: 0, champs: new Map() });
      const e = P.get(pid);
      e.games++; if (p.me[2]) e.wins++;
      if (!e.champs.has(ch)) e.champs.set(ch, { n: 0, w: 0 });
      const c = e.champs.get(ch); c.n++; if (p.me[2]) c.w++;
    }
  }
  const list = [...P.values()].sort((a, b) => b.games - a.games).slice(0, 8);
  $("#pools").innerHTML = list.map((e) => {
    const top = [...e.champs.entries()].sort((a, b) => b[1].n - a[1].n).slice(0, 5);
    return `<div class="pool"><div class="p"><span>${esc(D.players[e.pid] || e.pid)}</span><span class="muted">${e.games} g · ${pct(e.wins, e.games)}%</span></div>${top.map(([c, v]) => `<div class="row"><span>${esc(D.champs[c])}</span><span class="muted">${v.n} · ${v.w}–${v.n - v.w}</span></div>`).join("")}<div class="muted" style="margin-top:4px">${e.champs.size} champions played</div></div>`;
  }).join("") || `<div class="empty">No games match these filters.</div>`;
}

function leagueMacro() {
  // average across all team-games
  const acc = { n: 0, fb: 0, ft: 0, fd: 0, fh: 0, fbar: 0, drakes: 0, grubs: 0, heralds: 0, barons: 0, kills: 0, towers: 0, k14: 0 };
  for (const raw of D.games) {
    const g = expand(raw);
    for (let pos = 0; pos < 2; pos++) {
      const m = g.macro;
      acc.n++;
      acc.fb += m[MF.fb] === pos; acc.ft += m[MF.ft] === pos; acc.fd += m[MF.fd] === pos; acc.fh += m[MF.fh] === pos; acc.fbar += m[MF.fbar] === pos;
      acc.drakes += m[pos === 0 ? MF.drakes0 : MF.drakes1];
      acc.grubs += m[pos === 0 ? MF.grubs0 : MF.grubs1];
      acc.heralds += m[pos === 0 ? MF.heralds0 : MF.heralds1];
      acc.barons += m[pos === 0 ? MF.barons0 : MF.barons1];
      acc.kills += m[pos === 0 ? MF.kills0 : MF.kills1];
      acc.towers += m[pos === 0 ? MF.towers0 : MF.towers1];
    }
  }
  return acc;
}

function renderMacro(rows) {
  const n = rows.length;
  if (!n) { $("#macro").innerHTML = `<div class="empty">No games match these filters.</div>`; return; }
  const L = leagueMacro();
  const cnt = (key) => rows.filter((p) => p.g.macro[MF[key]] === p.pos).length;
  const avg = (k0, k1) => rows.reduce((a, p) => a + p.g.macro[p.pos === 0 ? MF[k0] : MF[k1]], 0) / n;
  const oppAvg = (k0, k1) => rows.reduce((a, p) => a + p.g.macro[p.pos === 0 ? MF[k1] : MF[k0]], 0) / n;
  const rate = (label, key, leagueKey) => {
    const k = cnt(key);
    return mrow(label, `${pct(k, n)}%`, `league ${pct(L[leagueKey], L.n)}%`, k / n, `${k}/${n} games`);
  };
  const avgr = (label, k0, k1, lk) => {
    const a = avg(k0, k1), o = oppAvg(k0, k1);
    return mrow(label, a.toFixed(2), `opponents ${o.toFixed(2)} · league ${lk}`, a + o ? a / (a + o) : 0.5, "per game");
  };
  const lanes = { 0: 0, 1: 0, 2: 0 };
  let ftN = 0;
  rows.forEach((p) => { if (p.g.macro[MF.ft] === p.pos && p.g.macro[MF.ftLane] >= 0) { lanes[p.g.macro[MF.ftLane]]++; ftN++; } });
  const ftTimes = rows.filter((p) => p.g.macro[MF.ft] === p.pos && p.g.macro[MF.ftT] != null).map((p) => p.g.macro[MF.ftT]);
  const fdTimes = rows.filter((p) => p.g.macro[MF.fd] === p.pos && p.g.macro[MF.fdT] != null).map((p) => p.g.macro[MF.fdT]);
  const med = (a) => { if (!a.length) return null; const s = [...a].sort((x, y) => x - y); return s[Math.floor(s.length / 2)]; };
  const k14d = rows.reduce((a, p) => a + (p.g.macro[p.pos === 0 ? MF.k14_0 : MF.k14_1] - p.g.macro[p.pos === 0 ? MF.k14_1 : MF.k14_0]), 0) / n;
  $("#macro").innerHTML = [
    rate("First blood", "fb", "fb"),
    rate("First tower", "ft", "ft"),
    rate("First dragon", "fd", "fd"),
    rate("First Rift Herald", "fh", "fh"),
    rate("First Baron", "fbar", "fbar"),
    avgr("Dragons", "drakes0", "drakes1", (L.drakes / L.n).toFixed(2)),
    avgr("Void grubs", "grubs0", "grubs1", (L.grubs / L.n).toFixed(2)),
    avgr("Barons", "barons0", "barons1", (L.barons / L.n).toFixed(2)),
    avgr("Kills", "kills0", "kills1", (L.kills / L.n).toFixed(2)),
    avgr("Towers", "towers0", "towers1", (L.towers / L.n).toFixed(2)),
    mrow("Kill diff at 14:00", `${k14d >= 0 ? "+" : ""}${k14d.toFixed(2)}`, "average", Math.max(0, Math.min(1, 0.5 + k14d / 8)), "early-game pressure"),
    mrow("First tower lane", `Top ${pct(lanes[0], ftN)}% · Mid ${pct(lanes[1], ftN)}% · Bot ${pct(lanes[2], ftN)}%`, `${ftN} first towers`, ftN ? lanes[2] / ftN : 0, `median first tower ${mmss(med(ftTimes))} · median first dragon ${mmss(med(fdTimes))}`),
  ].join("");
}
function mrow(h, v, cmp, frac, sub) {
  return `<div class="mrow"><div class="h"><span>${esc(h)}</span><span>${esc(cmp)}</span></div><div class="vals"><span>${esc(v)}</span><span class="muted">${esc(sub)}</span></div><div class="duo"><i class="a" style="width:${Math.round(frac * 100)}%"></i><i class="b" style="width:${100 - Math.round(frac * 100)}%"></i></div></div>`;
}

function renderRecent(rows, name) {
  const list = [...rows].sort((a, b) => (a.g.date < b.g.date ? 1 : -1)).slice(0, 15);
  const body = list.map((p) => {
    const picks = actionsOf(p, p.pos).filter((a) => a[1]).map((a) => D.champs[a[3]]).join(", ");
    const bans = actionsOf(p, p.pos).filter((a) => !a[1]).map((a) => D.champs[a[3]]).join(", ");
    const oppPicks = actionsOf(p, 1 - p.pos).filter((a) => a[1]).map((a) => D.champs[a[3]]).join(", ");
    return `<tr><td>${esc(p.g.date)}</td><td>${esc(D.leagues[p.g.lg])}</td><td>${esc(D.patches[p.g.pt])}</td><td class="num">${p.g.gn}</td><td>${esc(teamName(p.opp[0]))}</td><td><span class="chip ${p.me[1] === 0 ? "b" : "r"}">${p.me[1] === 0 ? "Blue" : "Red"}</span></td><td class="${p.me[2] ? "win" : "loss"}">${p.me[2] ? "Win" : "Loss"}</td><td>${esc(picks)}</td><td class="muted">${esc(bans)}</td><td class="muted">${esc(oppPicks)}</td></tr>`;
  }).join("");
  $("#recent").innerHTML = `<thead><tr><th>Date</th><th>League</th><th>Patch</th><th class="num">Game</th><th>Opponent</th><th>Side</th><th>Result</th><th>${esc(name)} picks</th><th>Bans</th><th>Opponent picks</th></tr></thead><tbody>${body || `<tr><td colspan="10" class="empty">No games match these filters.</td></tr>`}</tbody>`;
}

// ---------------------------------------------------------------- draft room
const DR = {
  blue: null, red: null, us: 0, fearless: "hard", game: 1,
  actions: [],          // champIdx per ORDER index, in order performed
  prev: [],             // [{blue:[champIdx], red:[champIdx]}]
  history: [],
};
const LS_KEY = "draftloom.series.v1";

function saveSeries() { try { localStorage.setItem(LS_KEY, JSON.stringify({ blue: DR.blue, red: DR.red, us: DR.us, fearless: DR.fearless, game: DR.game, actions: DR.actions, prev: DR.prev })); } catch (e) {} }
function loadSeries() { try { const s = JSON.parse(localStorage.getItem(LS_KEY) || "null"); if (s) Object.assign(DR, s); } catch (e) {} }

function teamRows(teamIdx) {
  // all games for a team (no filters) — used for tendencies in the draft room
  return perspective(teamIdx, { league: "", pFrom: 0, pTo: 999, side: "", game: "" });
}

function fearlessLocked() {
  // returns Map champIdx -> {byBlue, byRed}
  const m = new Map();
  if (DR.fearless === "off") return m;
  DR.prev.slice(0, DR.game - 1).forEach((pg) => {
    (pg.blue || []).forEach((c) => { const e = m.get(c) || { blue: false, red: false }; e.blue = true; m.set(c, e); });
    (pg.red || []).forEach((c) => { const e = m.get(c) || { blue: false, red: false }; e.red = true; m.set(c, e); });
  });
  return m;
}

function unavailable(side) {
  const used = new Set(DR.actions.filter((c) => c != null));
  const fl = fearlessLocked();
  const lock = new Map();
  used.forEach((c) => lock.set(c, "picked/banned"));
  for (const [c, e] of fl) {
    if (DR.fearless === "hard" || (side === 0 ? e.blue : e.red)) lock.set(c, "fearless");
  }
  return lock;
}

function currentTurn() {
  const i = DR.actions.length;
  if (i >= ORDER.length) return null;
  const [side, type] = ORDER[i];
  return { i, side, type };
}

function renderDraft() {
  DR.blue = +$("#dBlue").value; DR.red = +$("#dRed").value; DR.us = +$("#dUs").value;
  DR.fearless = $("#dFearless").value; DR.game = +$("#dGame").value;
  renderSlots();
  renderTurn();
  renderWinbar();
  renderChampGrid();
  renderSeriesStrip();
  renderSuggestions();
  renderFearlessPool();
  saveSeries();
  saveHash();
}

function teamSlotIndex(i) {
  // label numbering within side & type
  const [side, type] = ORDER[i];
  let k = 0;
  for (let j = 0; j <= i; j++) if (ORDER[j][0] === side && ORDER[j][1] === type) k++;
  return k;
}

function renderSlots() {
  for (const side of [0, 1]) {
    const el = side === 0 ? $("#slotsBlue") : $("#slotsRed");
    const tIdx = side === 0 ? DR.blue : DR.red;
    const items = [];
    ORDER.forEach(([s, type], i) => {
      if (s !== side) return;
      const c = DR.actions[i];
      const cur = DR.actions.length === i;
      items.push({ i, type, c, cur });
    });
    const bans = items.filter((x) => x.type === "ban"), picks = items.filter((x) => x.type === "pick");
    const row = (x) => `<div class="slot ${x.type} ${x.c != null ? "filled" : ""} ${x.cur ? "current" : ""}"><span class="n">${slotLabel(side, x.type, teamSlotIndex(x.i))}</span><span>${x.c != null ? esc(D.champs[x.c]) : ""}</span></div>`;
    el.className = `card slots ${side === 0 ? "blue" : "red"}`;
    el.innerHTML = `<h3><span>${esc(teamName(tIdx))}</span><span class="muted">${side === 0 ? "Blue" : "Red"}${DR.us === side ? " · us" : ""}</span></h3><div class="muted" style="margin-bottom:4px">Bans</div>${bans.map(row).join("")}<div class="muted" style="margin:8px 0 4px">Picks</div>${picks.map(row).join("")}`;
  }
}

function renderTurn() {
  const t = currentTurn();
  if (!t) { $("#turnInfo").innerHTML = `Draft complete. <span class="muted">Review the board, then finish the game to carry Fearless locks into the next game.</span>`; return; }
  const nm = t.side === 0 ? teamName(DR.blue) : teamName(DR.red);
  $("#turnInfo").innerHTML = `Turn ${t.i + 1}/20 · <span class="who ${t.side === 0 ? "b" : "r"}">${esc(nm)}</span> to <b>${t.type}</b> <span class="muted">(${slotLabel(t.side, t.type, teamSlotIndex(t.i))})</span>${DR.us === t.side ? ` <span class="tag">our turn</span>` : ""}`;
}

// Win-probability estimate: logistic on champion strength + team strength + side.
function teamStrength(teamIdx) {
  const rows = teamRows(teamIdx);
  if (!rows.length) return 0;
  const wr = smooth(rows.filter((p) => p.me[2]).length, rows.length);
  return Math.log(wr / (1 - wr));
}
function champStrength(c) {
  const g = globalStats().get(c);
  if (!g || !g.picks) return 0;
  const wr = smooth(g.wins, g.picks);
  return Math.log(wr / (1 - wr)) * Math.min(1, g.picks / 20);
}
function predictBlue(actions = DR.actions) {
  let s = 0.12 + 0.6 * (teamStrength(DR.blue) - teamStrength(DR.red));
  ORDER.forEach(([side, type], i) => {
    const c = actions[i];
    if (c == null || type !== "pick") return;
    s += (side === 0 ? 1 : -1) * 0.35 * champStrength(c);
  });
  // bans: denying a strong champion slightly helps the banning side
  ORDER.forEach(([side, type], i) => {
    const c = actions[i];
    if (c == null || type !== "ban") return;
    s += (side === 0 ? 1 : -1) * 0.08 * Math.max(0, champStrength(c));
  });
  return 1 / (1 + Math.exp(-s));
}
function renderWinbar() {
  const p = predictBlue();
  const b = Math.round(p * 100);
  $("#winbar").innerHTML = `<div class="labels"><span style="color:#93c5fd">${esc(teamName(DR.blue))} ${b}%</span><span class="muted">estimated win chance</span><span style="color:#fca5a5">${100 - b}% ${esc(teamName(DR.red))}</span></div><div class="track"><i style="width:${b}%"></i></div><div class="note">Heuristic from team win rates, global champion win rates and side in the loaded dataset. Indicative only — not a trained model.</div>`;
}

function renderChampGrid() {
  const t = currentTurn();
  const q = $c("#champSearch").value.trim().toLowerCase();
  const showLocked = $("#showLocked").checked;
  const lock = t ? unavailable(t.side) : new Map();
  const GS = globalStats();
  const list = D.champs.map((nm, c) => ({ nm, c })).filter((x) => !q || x.nm.toLowerCase().includes(q))
    .sort((a, b) => {
      const la = lock.has(a.c) ? 1 : 0, lb = lock.has(b.c) ? 1 : 0;
      if (la !== lb) return la - lb;
      return ((GS.get(b.c)?.picks || 0) + (GS.get(b.c)?.bans || 0)) - ((GS.get(a.c)?.picks || 0) + (GS.get(a.c)?.bans || 0));
    });
  $("#champGrid").innerHTML = list.filter((x) => showLocked || !lock.has(x.c)).map((x) => {
    const l = lock.get(x.c);
    const g = GS.get(x.c) || { picks: 0, bans: 0 };
    return `<button class="cg ${l ? "locked" : ""} ${l === "fearless" ? "fear" : ""}" data-c="${x.c}" ${l || !t ? "disabled" : ""} title="${l ? esc(l) : ""}"><span class="nm">${esc(x.nm)}</span><span class="st">${l === "fearless" ? "Fearless lock" : l ? "Unavailable" : `${fmtPct(g.picks + g.bans, 2 * D.games.length)} presence`}</span></button>`;
  }).join("");
}

function doAction(c) {
  const t = currentTurn();
  if (!t) return;
  if (unavailable(t.side).has(c)) return;
  DR.actions.push(c);
  renderDraft();
}

function picksOfGame(actions) {
  const blue = [], red = [];
  ORDER.forEach(([side, type], i) => { if (type === "pick" && actions[i] != null) (side === 0 ? blue : red).push(actions[i]); });
  return { blue, red };
}

function renderSeriesStrip() {
  const parts = [];
  for (let gnum = 1; gnum <= Math.max(DR.game, DR.prev.length + 1) && gnum <= 5; gnum++) {
    const pg = DR.prev[gnum - 1];
    const cur = gnum === DR.game;
    const src = cur ? picksOfGame(DR.actions) : pg;
    const txt = src ? `<span style="color:#93c5fd">${(src.blue || []).map((c) => esc(D.champs[c])).join(", ") || "–"}</span> vs <span style="color:#fca5a5">${(src.red || []).map((c) => esc(D.champs[c])).join(", ") || "–"}</span>` : `<span class="muted">not played</span>`;
    parts.push(`<div class="sg ${cur ? "cur" : ""}"><div class="t">Game ${gnum}${cur ? " · current" : ""}</div>${txt}</div>`);
  }
  $("#seriesStrip").innerHTML = parts.join("");
}

// Suggestions for the side on turn.
function renderSuggestions() {
  const t = currentTurn();
  const scope = $("#suggScope");
  if (!t) { $("#suggestions").innerHTML = `<div class="empty">Draft complete.</div>`; scope.textContent = ""; return; }
  const acting = t.side === 0 ? DR.blue : DR.red;
  const other = t.side === 0 ? DR.red : DR.blue;
  const lock = unavailable(t.side);
  const A = champStats(teamRows(acting));
  const O = champStats(teamRows(other));
  const GS = globalStats();
  const nA = teamRows(acting).length, nO = teamRows(other).length;
  scope.textContent = `${teamName(acting)} to ${t.type} · tendencies from ${t.type === "pick" ? nA : nO} games`;
  const cands = [];
  D.champs.forEach((nm, c) => {
    if (lock.has(c)) return;
    const a = A.get(c) || { picks: 0, pickWins: 0, bans: 0 };
    const o = O.get(c) || { picks: 0, pickWins: 0, bans: 0, bannedAgainst: 0 };
    const g = GS.get(c) || { picks: 0, wins: 0, bans: 0 };
    const gPres = (g.picks + g.bans) / (2 * D.games.length);
    let score, why = [];
    if (t.type === "pick") {
      const comfort = nA ? a.picks / nA : 0;
      const wr = smooth(a.pickWins, a.picks);
      const threat = nO ? (o.picks + o.bans) / nO : 0; // deny value
      score = 2.2 * comfort * (0.5 + wr) + 1.2 * gPres * (0.5 + smooth(g.wins, g.picks)) + 0.6 * threat;
      if (a.picks) why.push(`${teamName(acting)} picked ${a.picks}/${nA} (${a.pickWins}–${a.picks - a.pickWins})`);
      if (o.picks) why.push(`${teamName(other)} picked ${o.picks}/${nO}`);
      why.push(`global ${pct(g.picks + g.bans, 2 * D.games.length)}% presence, ${fmtPct(g.wins, g.picks)} WR`);
    } else {
      const oppPrio = nO ? (o.picks + o.bannedAgainst) / nO : 0;
      const oppWr = smooth(o.pickWins, o.picks);
      const ourUse = nA ? a.picks / nA : 0;
      score = 2.5 * oppPrio * (0.5 + oppWr) + gPres - 0.8 * ourUse;
      if (o.picks) why.push(`${teamName(other)} picked ${o.picks}/${nO} (${o.pickWins}–${o.picks - o.pickWins})`);
      if (o.bannedAgainst) why.push(`banned against them ${o.bannedAgainst}×`);
      if (a.picks) why.push(`we play it (${a.picks})`);
      why.push(`global ${pct(g.picks + g.bans, 2 * D.games.length)}% presence`);
    }
    cands.push({ c, score, why });
  });
  cands.sort((x, y) => y.score - x.score);
  const top = cands.slice(0, 6);
  const base = predictBlue();
  const rowsHtml = top.map((x) => {
    const sim = [...DR.actions, x.c];
    const p = predictBlue(sim);
    const blueDelta = Math.round((p - base) * 1000) / 10; // from blue perspective
    return `<tr><td><b>${esc(D.champs[x.c])}</b></td><td class="why">${x.why.map(esc).join(" · ")}</td><td class="num" title="Change in blue-side estimate">${blueDelta > 0 ? "+" : ""}${blueDelta.toFixed(1)} pts blue</td><td><button data-c="${x.c}">Choose</button></td></tr>`;
  }).join("");
  // fearless note
  const fl = fearlessLocked();
  let note = "";
  if (DR.fearless !== "off" && DR.game > 1) {
    const gone = [...fl.keys()].filter((c) => (O.get(c)?.picks || 0) > 0).sort((a, b) => (O.get(b).picks) - (O.get(a).picks)).slice(0, 4);
    if (gone.length) note = `<p class="muted">Fearless effect: ${esc(teamName(other))} can no longer use ${gone.map((c) => `${esc(D.champs[c])} (picked ${O.get(c).picks}×)`).join(", ")}.</p>`;
  }
  $("#suggestions").innerHTML = `<table class="sugg"><tbody>${rowsHtml}</tbody></table>${note}`;
}

function renderFearlessPool() {
  const fl = fearlessLocked();
  const el = $("#fearlessPool");
  if (DR.fearless === "off") el.innerHTML = `<div class="empty">Fearless is off: champions picked earlier can be picked again.</div>`;
  else if (!fl.size) el.innerHTML = `<div class="empty">No earlier games in this series yet. Game ${DR.game} has the full champion pool.</div>`;
  else el.innerHTML = `<div class="fl-list">${[...fl.entries()].map(([c, e]) => `<span class="fl ${DR.fearless === "soft" ? "soft" : ""}" title="${e.blue && e.red ? "both" : e.blue ? "blue side pick" : "red side pick"}">${esc(D.champs[c])}${DR.fearless === "soft" ? (e.blue ? " (B)" : " (R)") : ""}</span>`).join("")}</div><p class="muted">${fl.size} champions removed · ${DR.fearless === "hard" ? "Hard Fearless: unavailable to both teams." : "Soft Fearless: unavailable only to the team that picked them."}</p>`;
  // manual editor
  const mp = $("#manualPrev");
  const html = [];
  for (let i = 0; i < DR.game - 1; i++) {
    const pg = DR.prev[i] || { blue: [], red: [] };
    html.push(`<div class="pg"><b>Game ${i + 1}</b><input data-g="${i}" data-side="blue" placeholder="Blue picks, comma separated" value="${esc((pg.blue || []).map((c) => D.champs[c]).join(', '))}"><input data-g="${i}" data-side="red" placeholder="Red picks, comma separated" value="${esc((pg.red || []).map((c) => D.champs[c]).join(', '))}"></div>`);
  }
  mp.innerHTML = html.join("") || `<p>Available from Game 2.</p>`;
}

function parseChamps(s) {
  return s.split(",").map((x) => x.trim().toLowerCase()).filter(Boolean).map((x) => D.champs.findIndex((c) => c.toLowerCase() === x)).filter((i) => i >= 0);
}

// ---------------------------------------------------------------- wiring
function saveHash() {
  const h = new URLSearchParams();
  const view = $(".tab.active").dataset.view;
  h.set("view", view);
  if (F.team != null) h.set("team", teamId(F.team));
  history.replaceState(null, "", "#" + h.toString());
}

function fillTeamSelects() {
  const opts = D.teams.map((t, i) => ({ i, name: t[1], id: t[0] })).sort((a, b) => a.name.localeCompare(b.name));
  const html = opts.map((o) => `<option value="${o.i}">${esc(o.name)}</option>`).join("");
  $("#fTeam").innerHTML = html;
  $("#fUs").innerHTML = `<option value="">— none —</option>` + html;
  $("#dBlue").innerHTML = html;
  $("#dRed").innerHTML = html;
  const c9 = D.teams.findIndex((t) => t[0] === C9_ID);
  // default opponent: C9's most frequent opponent
  const oppCount = new Map();
  if (c9 >= 0) {
    for (const raw of D.games) {
      const g = expand(raw);
      const pos = g.teams.findIndex((t) => t[0] === c9);
      if (pos >= 0) { const o = g.teams[1 - pos][0]; oppCount.set(o, (oppCount.get(o) || 0) + 1); }
    }
  }
  const topOpp = [...oppCount.entries()].sort((a, b) => b[1] - a[1])[0];
  $("#fTeam").value = topOpp ? topOpp[0] : 0;
  $("#fUs").value = c9 >= 0 ? c9 : "";
  $("#dBlue").value = c9 >= 0 ? c9 : 0;
  $("#dRed").value = topOpp ? topOpp[0] : 1;
  const h = new URLSearchParams(location.hash.slice(1));
  if (h.get("team")) { const i = D.teams.findIndex((t) => t[0] === h.get("team")); if (i >= 0) $("#fTeam").value = i; }
  if (h.get("view")) switchView(h.get("view"));
}

function switchView(v) {
  $$(".tab").forEach((b) => b.classList.toggle("active", b.dataset.view === v));
  $$(".view").forEach((s) => s.classList.toggle("active", s.id === `view-${v}`));
}

function fillFilters() {
  $("#fLeague").innerHTML = `<option value="">All leagues</option>` + D.leagues.map((l, i) => `<option value="${i}">${esc(l)}</option>`).join("");
  const p = D.patches.map((x, i) => `<option value="${i}">${esc(x)}</option>`).join("");
  $("#fPatchFrom").innerHTML = p; $("#fPatchTo").innerHTML = p;
  $("#fPatchFrom").value = 0; $("#fPatchTo").value = D.patches.length - 1;
}

function renderMethod() {
  const n = D.games.length;
  const dates = D.games.map((g) => g[4]).sort();
  $("#method").innerHTML = `
  <h2>How Draftloom works</h2>
  <p>Draftloom is a pre-match preparation desk for League of Legends coaching staff. It replaces manual spreadsheet tracking of pick/ban history with filterable tendency analysis, evidence-backed coach notes, macro context and a draft organizer that enforces Fearless Draft rules across a series.</p>
  <h3>Data</h3>
  <p>${D.sample ? '<b>This demo uses fictional sample data.</b> The pipeline and app are built for the official data: ' : ''}${n} ${D.sample ? 'simulated' : 'professional'} games (${dates[0]} to ${dates[dates.length - 1]}) from ${esc(D.leagues.join(", "))}, derived from the official GRID esports data provided for the hackathon. A Python pipeline streams each series feed, reads the ordered <code>draftActions</code> (picks and bans), rosters and results, and extracts objective events (first blood, first tower and lane, dragons, Void Grubs, Rift Herald, Baron) with game-clock timestamps. Series that GRID marked invalid, unfinished games and rolled-back maps are excluded.</p>
  <h3>Scouting</h3>
  <ul>
    <li><b>Champion tendencies</b>: presence (pick or ban), picks with win–loss record, bans made, and bans opponents aimed at the team. Every rate shows its counts so the sample size is visible.</li>
    <li><b>Draft phases</b>: the champions a team uses at each of its ban and pick slots, in draft order.</li>
    <li><b>Fearless shift</b>: most-picked champions and win rate in Game 1, Game 2 and Games 3+, showing how a team adapts as the pool shrinks.</li>
    <li><b>Player pools</b>: champions played per player, with records.</li>
    <li><b>Macro context</b>: early-objective rates and averages compared with opponents and the league average.</li>
    <li><b>Coach brief</b>: rule-based sentences generated from the filtered data, each with its evidence count, including contested champions with the comparison team.</li>
  </ul>
  <h3>Draft Room</h3>
  <ul>
    <li>Standard tournament draft order (6 bans, 6 picks, 4 bans, 4 picks) with blue side acting first.</li>
    <li><b>Hard Fearless</b>: a champion picked by either team in an earlier game of the series is unavailable to both teams. <b>Soft Fearless</b>: unavailable only to the team that picked it. Earlier games can be recorded automatically with “Finish game → next” or typed in manually.</li>
    <li><b>Suggestions</b> rank available champions for the side on turn using that team's pick/ban tendencies, the opposing team's priorities, global presence and win rates. Win rates are smoothed toward 50% with a small prior so tiny samples don't dominate.</li>
    <li><b>Win-chance estimate</b>: a transparent heuristic combining team win rates, side and the global win rates of picked champions. It is indicative, not a trained prediction model.</li>
  </ul>
  <h3>Limitations</h3>
  <p>Tendencies describe the past and depend on patch and roster changes; use the patch filter. Role assignments are not inferred. Suggestions do not model champion synergies or counters.</p>
  <p class="muted">${esc(D.attribution || "")} Draftloom is an independent hackathon project by Pixelcraft and is not affiliated with or endorsed by Riot Games, GRID, Cloud9 or JetBrains.</p>`;
}

async function main() {
  const res = await fetch("data/dataset.json");
  D = await res.json();
  D.macroFields.forEach((k, i) => (MF[k] = i));
  if (D.sample) {
    const b = $("#sampleBanner");
    b.hidden = false;
    b.innerHTML = "<b>Sample data.</b> This public demo runs on a fictional dataset (invented teams, players and results) because the official GRID hackathon data may not be redistributed. The same app runs on the official data locally; see the README.";
  }
  const dates = D.games.map((g) => g[4]).sort();
  $("#datasetInfo").textContent = `${D.games.length} pro games · ${D.leagues.length} leagues · ${dates[0]} → ${dates[dates.length - 1]}`;
  $("#footNote").textContent = (D.sample ? "Demo on fictional sample data" : "Built with official GRID hackathon data") + " · not affiliated with Riot Games";
  fillFilters();
  fillTeamSelects();
  renderMethod();

  ["#fTeam", "#fUs", "#fLeague", "#fPatchFrom", "#fPatchTo", "#fSide", "#fGame"].forEach((s) => $(s).addEventListener("change", renderScout));
  $("#fReset").addEventListener("click", () => { fillFilters(); $("#fLeague").value = ""; $("#fSide").value = ""; $("#fGame").value = ""; renderScout(); });
  $$("#champMode button").forEach((b) => b.addEventListener("click", () => { champMode = b.dataset.mode; $$("#champMode button").forEach((x) => x.classList.toggle("active", x === b)); renderScout(); }));
  $$(".tab").forEach((b) => b.addEventListener("click", () => { switchView(b.dataset.view); saveHash(); }));

  loadSeries();
  if (DR.blue != null) $("#dBlue").value = DR.blue;
  if (DR.red != null) $("#dRed").value = DR.red;
  $("#dUs").value = DR.us; $("#dFearless").value = DR.fearless; $("#dGame").value = DR.game;
  ["#dBlue", "#dRed", "#dUs", "#dFearless"].forEach((s) => $(s).addEventListener("change", renderDraft));
  $("#dGame").addEventListener("change", () => { DR.game = +$("#dGame").value; renderDraft(); });
  $c("#champSearch").addEventListener("input", renderChampGrid);
  $("#showLocked").addEventListener("change", renderChampGrid);
  $("#champGrid").addEventListener("click", (e) => { const b = e.target.closest(".cg"); if (b && !b.disabled) doAction(+b.dataset.c); });
  $("#suggestions").addEventListener("click", (e) => { const b = e.target.closest("button[data-c]"); if (b) doAction(+b.dataset.c); });
  $("#dUndo").addEventListener("click", () => { DR.actions.pop(); renderDraft(); });
  $("#dResetGame").addEventListener("click", () => { DR.actions = []; renderDraft(); });
  $("#dNextGame").addEventListener("click", () => {
    DR.prev[DR.game - 1] = picksOfGame(DR.actions);
    if (DR.game < 5) DR.game++;
    DR.actions = [];
    $("#dGame").value = DR.game;
    renderDraft();
  });
  $("#dNewSeries").addEventListener("click", () => { DR.actions = []; DR.prev = []; DR.game = 1; $("#dGame").value = 1; renderDraft(); });
  $("#manualPrev").addEventListener("change", (e) => {
    const inp = e.target.closest("input[data-g]"); if (!inp) return;
    const i = +inp.dataset.g;
    DR.prev[i] = DR.prev[i] || { blue: [], red: [] };
    DR.prev[i][inp.dataset.side] = parseChamps(inp.value);
    renderDraft();
  });
  document.addEventListener("keydown", (e) => {
    if (e.key === "/" && $("#view-draft").classList.contains("active") && document.activeElement !== $c("#champSearch")) { e.preventDefault(); $c("#champSearch").focus(); }
    if (e.key === "Enter" && document.activeElement === $c("#champSearch")) {
      const first = $("#champGrid .cg:not(.locked)"); if (first) { doAction(+first.dataset.c); $c("#champSearch").value = ""; renderChampGrid(); }
    }
  });

  renderScout();
  renderDraft();
  window.__draftloomReady = true;
}

main().catch((e) => { document.body.insertAdjacentHTML("beforeend", `<pre style="color:#fb7185;padding:20px">${esc(e.stack || e)}</pre>`); console.error(e); });
})();
