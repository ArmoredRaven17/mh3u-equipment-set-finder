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
//   - An Arena quest's rewards count from the Port level equal to the
//     quest's own star level (1-8; the owner, 2026-12-11: "There might be a
//     quest level value we can use potentially"); that the Arena opens with
//     the Port's stars was not read from the game. Its rewards only: its
//     monsters' tables and its map's gathering are not counted from it.
//   - Combinations, shops, the farm, the fishing fleet and trades are not in
//     the bundle. A material with no source found does not hold a piece
//     back by itself; it is listed in the report.
//   - After that, a piece that has a recipe with at least one material of no
//     known source is UNCERTAIN: its level is then no lower than the first level of the
//     rank its name's suffix marks (the owner, 2026-12-11; see suffixFloor).
//     A piece whose materials all have a source keeps its worked-out level,
//     whatever its name; a piece with no recipe is allowed at every level.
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
// The floor for an UNCERTAIN piece, from its name alone (the owner,
// 2026-12-11: "If we are uncertain, we can fallback to their suffix, set
// them to the minimal level for each rank." "a lot of the time anything like
// Jaggi is Low Rank, Jaggi S is High rank, and Jaggi X is G Rank"). A name
// ending " S" or "+" is High Rank, one ending " X" or " Z" is G Rank (the
// Village has none), any other is Low Rank: the first level of that rank on
// either track. No other suffix or prefix is read. A base name proves
// nothing ("Some armors are not in Low Rank ... And then some armors are
// only G Rank"), so the Low Rank floor only keeps the piece out of a search
// with no quest level at all.
export function suffixFloor(name) {
  const n = clean(name);
  if (/( S|\+)$/.test(n)) return { rank: "High Rank", floor: any(FIRST["V|High Rank"], FIRST["P|High Rank"]) };
  if (/ [XZ]$/.test(n)) return { rank: "G Rank", floor: FIRST["P|G Rank"] };
  return { rank: "Low Rank", floor: any(FIRST["V|Low Rank"], FIRST["P|Low Rank"]) };
}
// When a piece can be made: a = the level its sourced materials give
// (ofMaterials), materials = how many its recipe has, unknown = how many of
// them have no known source. Only an uncertain piece gets the floor; rank
// names the floor applied, null when none was.
export function pieceLevel(name, a, materials, unknown) {
  if (!materials || !unknown) return { a, rank: null };
  const f = suffixFloor(name);
  return { a: all(a, f.floor), rank: f.rank };
}
const bandsOf = rank => Object.keys(FIRST).filter(b => b.endsWith("|" + rank));
const at = (track, level) => (track === "V" ? region(level, 0) : region(0, level));
const clean = s => String(s).replace(/\s+/g, " ").trim();

// opts.arena === false leaves the Arena quests out (build-data.mjs uses it to
// report what counting them changed).
// Of an Arena quest's rewards only its coins and tickets count: the other rows
// (Well-done Steak, Voucher, Lifepowder...) are things made or bought elsewhere,
// and an Arena row must not become their only, late, source.
const arenaItem = n => /\b(Coin|Ticket)\b/.test(String(n));
export function buildRanks(dir, opts) {
  const arenaOn = !opts || opts.arena !== false;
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
  let counted = 0, arena = 0;
  for (const q of json("quests.json")) {
    // An Arena quest: its rewards only, as a Port quest of its own level.
    if (q.category === "Arena") {
      if (!arenaOn || !(q.level >= 1 && q.level <= GMAX)) continue;
      arena++;
      for (const slot of q.rewards || []) for (const it of slot.items || []) if (arenaItem(it[0])) add(it[0], at("P", q.level), `arena quest ${q.title}`);
      continue;
    }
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
  // back here (build-data.mjs then applies suffixFloor to the piece). Returns { a, unknown }; a is NOWHERE-free: with nothing known it is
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
  return { regions, why, ofMaterials, noQuest, smalls, quiet, counted, arena };
}
