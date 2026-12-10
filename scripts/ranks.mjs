// ranks.mjs — from which quest level can a piece of armor be made?
//
// The game has two quest tracks:
//   Village  1-5 stars Low Rank, 6-9 stars High Rank                  level 1..9
//   Port     1-2 stars Low Rank, 3-5 stars High Rank, 6-8 stars G Rank level 1..8
// (the levels and ranks are the ROM bundle's own, quests.json).
// A piece can be made once every one of its materials can be got, and a
// material may come from either track. This module works that out from the
// ROM bundle (mh-rom-tools/out/3u):
//
//   quests.json     each quest's track, level, rank, locale, monsters, rewards
//   monsters.json   carve / break / shiny / capture tables per rank
//   gathering.json  gathering points per map and rank
//
// A REGION answers "is it available to a hunter at village level v and port
// level p?" for every pair. It is 10 numbers, one per village level 0..9: the
// least port level that is enough at that village level (0 = none needed,
// NEVER = not at any port level). Regions are joined with any() and all().
// In the data files a region is ten base-13 digits, e.g. "cccccc3000".
//
// ASSUMPTIONS (stated in build-report.txt too):
//   - A monster's Low Rank table applies from the first Low Rank quest it is
//     in on each track, its High Rank table from the first High Rank quest,
//     its G Rank table from the first G Rank quest. A large monster in a
//     delivery or survival quest counts only when the objective names it.
//     A quest that only asks to repel a monster counts like a hunt.
//   - No quest lists small monsters. A small monster counts from the first
//     level of each band (Village Low 1, Village High 6, Port Low 1, Port
//     High 3, Port G 6).
//   - A map's gathering table for a rank applies from the first quest of that
//     rank set on that map, per track; on a map no listed quest of that rank
//     is set on, from the first level of each band of that rank.
//   - Arena quests are not counted.
//   - Combinations, shops, the farm, the fishing fleet and trades are not in
//     the bundle. A material with no source found does not hold a piece
//     back; it is listed in the report.
import { readFileSync } from "node:fs";
import { join } from "node:path";

export const VMAX = 9, GMAX = 8, NEVER = 12;
// Available from village level vm (0 = never there) or port level gm (0 = never there).
export function region(vm, gm) {
  const a = new Uint8Array(VMAX + 1);
  for (let v = 0; v <= VMAX; v++) a[v] = vm && v >= vm ? 0 : gm || NEVER;
  return a;
}
export const any = (a, b) => a.map((x, i) => Math.min(x, b[i]));
export const all = (a, b) => a.map((x, i) => Math.max(x, b[i]));
export const same = (a, b) => a.every((x, i) => x === b[i]);
export const NOWHERE = region(0, 0), ANYWHERE = new Uint8Array(VMAX + 1);
export const encode = a => Array.from(a, x => x.toString(13)).join("");
// With both tracks finished every piece is searched.
export const withTop = a => { const b = Uint8Array.from(a); b[VMAX] = Math.min(b[VMAX], GMAX); return b; };
// The first level a region opens at on one track alone (0 = never).
export const firstPort = a => (a[0] <= GMAX ? a[0] : 0);
export const firstVillage = a => { for (let v = 1; v <= VMAX; v++) if (a[v] === 0) return v; return 0; };

const TRACK = { Village: "V", Port: "P" };
const RANKS = ["Low Rank", "High Rank", "G Rank"];
// band = track + rank; its first level
const FIRST = {
  "V|Low Rank": region(1, 0), "V|High Rank": region(6, 0),
  "P|Low Rank": region(0, 1), "P|High Rank": region(0, 3), "P|G Rank": region(0, 6),
};
const bandsOf = rank => Object.keys(FIRST).filter(b => b.endsWith("|" + rank));
const at = (track, level) => (track === "V" ? region(level, 0) : region(0, level));
const clean = s => String(s).replace(/\s+/g, " ").trim();

export function buildRanks(dir) {
  const json = f => JSON.parse(readFileSync(join(dir, f), "utf8"));
  const regions = new Map(), why = new Map();
  const add = (name, reg, src) => {
    const n = clean(name);
    if (!n || same(reg, NOWHERE)) return false;
    const old = regions.get(n) || NOWHERE, now = any(old, reg);
    if (same(old, now)) return false;
    regions.set(n, now);
    (why.get(n) || why.set(n, []).get(n)).push(`${encode(reg)} ${src}`);
    return true;
  };
  const note = (map, key, band, reg) => {
    const o = map.get(key) || map.set(key, {}).get(key);
    o[band] = o[band] ? any(o[band], reg) : reg;
  };

  const monsters = json("monsters.json").monsters;
  const allNames = monsters.map(m => m.name);
  // Does a large monster listed for a quest count as huntable in it? Yes
  // unless the quest is a delivery or a survival; then only when the
  // objective names it, and not as part of a longer monster name.
  const target = (objective, name) => {
    const o = clean(objective).toLowerCase(), n = name.toLowerCase();
    if (!/^(deliver|survive)/.test(o)) return true;
    if (!o.includes(n)) return false;
    return !allNames.some(x => x.length > name.length && x.toLowerCase().includes(n) && o.includes(x.toLowerCase()));
  };

  // Quests: rewards; where each monster appears; when each map opens.
  const seen = new Map();  // monster name -> { band: region }
  const maps = new Map();  // map name -> { band: region }
  let counted = 0;
  for (const q of json("quests.json")) {
    const track = TRACK[q.category];
    if (!track || !RANKS.includes(q.rank)) continue;
    counted++;
    const reg = at(track, q.level), band = `${track}|${q.rank}`;
    for (const slot of q.rewards || []) for (const it of slot.items || []) add(it[0], reg, `quest ${q.title}`);
    for (const [, name] of q.monsters || []) if (target(q.objective, name)) note(seen, name, band, reg);
    if (q.locale) note(maps, q.locale, band, reg);
  }

  // Monsters.
  const noQuest = [], smalls = [];
  for (const m of monsters) {
    if (m.small) smalls.push(m.name);
    const s = seen.get(m.name) || {};
    let used = false;
    for (const rank of Object.keys(m.rewards || {})) {
      let reg = NOWHERE;
      for (const band of bandsOf(rank)) {
        const r = m.small ? FIRST[band] : s[band];
        if (r) reg = any(reg, r);
      }
      if (same(reg, NOWHERE)) continue;
      used = true;
      for (const kind of Object.keys(m.rewards[rank])) for (const t of m.rewards[rank][kind]) for (const row of t.rows || [])
        add(row[1], reg, `${m.name} ${kind} ${rank}`);
    }
    if (!used) noQuest.push(m.name);
  }

  // Gathering.
  const quiet = [];
  const items = (p, out) => {
    for (const it of p.items || []) out.push(it[0]);
    for (const o of p.outcomes || []) items(o, out);
    return out;
  };
  for (const map of json("gathering.json")) {
    const here = maps.get(map.name);
    for (const r of map.ranks) {
      let reg = NOWHERE, fell = false;
      for (const band of bandsOf(r.rank)) {
        if (here && here[band]) reg = any(reg, here[band]);
      }
      if (same(reg, NOWHERE)) { fell = true; for (const band of bandsOf(r.rank)) reg = any(reg, FIRST[band]); }
      if (fell) quiet.push(`${map.name} ${r.rank}`);
      for (const area of r.areas) for (const p of area.points) for (const n of items(p, [])) add(n, reg, `${map.name} ${area.name} ${r.rank}`);
    }
  }

  // names: the materials. A material with no source does not hold the piece
  // back. Returns { a, unknown }; a is NOWHERE-free: with nothing known it is
  // ANYWHERE.
  function ofMaterials(names) {
    let a = ANYWHERE;
    const unknown = [];
    for (const raw of names) {
      const n = clean(raw), r = regions.get(n);
      if (!r) { unknown.push(n); continue; }
      a = all(a, r);
    }
    return { a, unknown };
  }
  return { regions, why, ofMaterials, noQuest, smalls, quiet, counted };
}
