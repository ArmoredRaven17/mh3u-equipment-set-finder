// test-search.mjs — the solver held to a brute force, then run on the real data.
//   node scripts/test-search.mjs [cases] [part: 1 or 2]
//
// PART 1  Random small tables. A brute force that shares nothing with
//   search.js lists every set of five pieces for which SOME decoration
//   placement meets the query. The solver must list exactly the same sets:
//   one too many is a wrong set, one too few is a missed set.
// PART 2  Real data. A fixed list of requests; every result is re-checked by
//   the checker, and nothing may be dropped by the guard.
import { DATA, SSEngine, SSSearch, SSGuard, makeSkills, ok, done } from "./load.mjs";

const SLOTS = SSEngine.SLOTS;
// ---- a small seeded generator -------------------------------------------
function rng(seed) {
  let a = seed >>> 0;
  const next = () => { a |= 0; a = a + 0x6D2B79F5 | 0; let t = Math.imul(a ^ a >>> 15, 1 | a); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; };
  const int = (lo, hi) => lo + Math.floor(next() * (hi - lo + 1));
  return { next, int, pick: list => list[int(0, list.length - 1)], chance: p => next() < p };
}
import { region, all, encode, withTop } from "./ranks.mjs";
// made-when strings, as build-data.mjs writes them
const MASKS = [region(1, 1), region(1, 1), region(3, 2), region(4, 0), region(7, 6), region(0, 7), region(9, 0), region(0, 8), region(0, 8),
  all(region(2, 5), region(8, 3)), region(0, 0)].map(r => encode(withTop(r)));
const TREES = [2, 3, 4, 5, 6, 7];
// Small steps (3 / 5 / 7 where the game has 10 / 15 / 20) keep the brute
// force small; the checker and the solver both read the steps from the table.
const STEPS = [-7, -5, -3, 3, 5, 7];
// Armor with no smithy recipe (u) and the query's uncraftable choice are
// drawn from a second generator, so the tables and queries of every seed
// stay what they were before that choice existed.
function addUncraftable(seed, T, q) {
  const R = rng(7000000 + seed);
  for (const slot of SLOTS) if (slot !== "talisman") for (const a of Object.values(T.armor[slot])) if (R.chance(0.3)) a.u = 1;
  const pick = R.pick([undefined, true, false, false]);
  if (pick !== undefined) q.uncraftable = pick;
}
// A made-up talisman's tw, w, cw and a from its ways per table and charm (as talismans.js derives them).
function talWays(tcw, ca) {
  const tw = {}, cw = ca.map(() => 0);
  let w = 0, a = "cccccccccc";
  for (const t of Object.keys(tcw)) tcw[t].forEach((x, i) => {
    if (!x) return;
    tw[t] = (tw[t] || 0) + x; cw[i] += x; w += x;
    a = Array.from(a, (c, v) => (parseInt(c, 13) <= parseInt(ca[i][v], 13) ? c : ca[i][v])).join("");
  });
  return { a, tw, w, tcw, cw, ca };
}
function makeTables(R, maxActive) {
  const rows = [], names = {};
  let id = 0;
  for (const t of TREES) {
    const p1 = ++id, p2 = R.chance(0.6) ? ++id : p1, p3 = R.chance(0.3) ? ++id : p2;
    const n1 = R.chance(0.7) ? ++id : 0, n2 = n1 && R.chance(0.4) ? ++id : n1, n3 = n2;
    rows.push([t, n3, n2, n1, R.chance(0.15) ? 0 : p1, p2, p3]);
  }
  for (let i = 1; i <= id; i++) names[i] = "S" + i;
  const skills = makeSkills(rows, names, STEPS, maxActive || 6);
  const armor = {};
  const CA = [0, 1, 2, 3].map(() => R.pick(MASKS)); // the four charms' made-when strings
  for (const slot of SLOTS) {
    armor[slot] = {};
    const n = R.int(2, 4);
    for (let id = 1; id <= n; id++) {
      const tal = slot === "talisman"; // a talisman: any hunter, on some of tables 1-3, from some of four charms
      const torso = slot !== "chest" && !tal && R.chance(0.15);
      const sk = [];
      if (!torso) for (const t of TREES) if (R.chance(0.4)) sk.push([t, R.pick([-3, -2, -1, 1, 1, 2, 2, 3, 4])]);
      if (tal) {
        // tcw: the ways per charm on each table; the rest follows from it as in talismans.js.
        const tcw = {};
        for (const t of [1, 2, 3]) if (R.chance(0.6)) { const row = CA.map(() => (R.chance(0.4) ? R.int(1, 9) : 0)); if (row.some(x => x)) tcw[t] = row; }
        if (!Object.keys(tcw).length) { tcw[1] = CA.map(() => 0); tcw[1][R.int(0, CA.length - 1)] = 1; }
        armor[slot][id] = Object.assign({ n: `talisman${id}`, r: 0, c: 0, g: 0, s: R.int(0, 3), sk: sk.slice(0, 2), res: [0, 0, 0, 0, 0], d: [0, 0] }, talWays(tcw, CA));
        continue;
      }
      armor[slot][id] = {
        n: `${slot}${id}`, r: 1, c: R.pick([0, 0, 0, 1, 2]), g: R.pick([0, 0, 0, 1, 2]),
        s: torso ? 0 : R.int(0, 3), sk, res: [0, 0, 0, 0, 0], d: [R.int(1, 9), R.int(10, 40)],
        k: 0, a: R.pick(MASKS), ...(torso ? { t: 1 } : {}),
      };
    }
  }
  // The stand-ins for "any talisman with that many slots" (talismans.js makes them for the real data).
  for (let s = 1; s <= 3; s++) {
    // The ways of every talisman with that many slots, per table and charm.
    const tcw = {};
    for (const a of Object.values(armor.talisman)) if (a.s === s)
      for (const t of Object.keys(a.tcw)) { const row = tcw[t] || (tcw[t] = CA.map(() => 0)); a.tcw[t].forEach((x, i) => { row[i] += x; }); }
    const rec = Object.assign({ n: "Any Talisman", r: 0, c: 0, g: 0, s, sk: [], res: [0, 0, 0, 0, 0], d: [0, 0], any: 1 }, talWays(tcw, CA));
    // Available where any talisman with that many slots is.
    const least = Object.values(armor.talisman).filter(a => a.s === s).reduce((m, a) => Array.from(m, (c, i) => (parseInt(c, 13) <= parseInt(a.a[i], 13) ? c : a.a[i])).join(""), "cccccccccc");
    if (rec.w) { if (rec.a !== least) throw new Error("the stand-in's level is not the least of its members'"); armor.talisman[900 + s] = rec; }
  }
  const decos = {};
  const nd = R.int(3, 6);
  for (let i = 0; i < nd; i++) {
    const s = R.int(1, 3);
    const up = R.pick(TREES);
    const sk = [[up, R.int(1, 2) + (s - 1) * R.int(1, 2)]];
    if (R.chance(0.6)) { let down; do down = R.pick(TREES); while (down === up); sk.push([down, -R.int(1, 2)]); }
    decos[100 + i] = { n: "J" + i, s, sk, a: R.pick(MASKS) };
  }
  return { skills, armor, decos };
}
function makeQuery(R, T) {
  const want = [];
  const trees = TREES.slice().sort(() => R.next() - 0.5).slice(0, R.int(1, 3));
  for (const t of trees) { const ups = T.skills.active[t].filter(l => l[0] > 0); if (ups.length) want.push([t, R.pick(ups)[0]]); }
  if (!want.length) want.push([TREES[0], (T.skills.active[TREES[0]].find(l => l[0] > 0) || [STEPS[4]])[0]]);
  const q = { want, cls: R.int(1, 2), gender: R.int(1, 2), weaponSlots: R.int(0, 3), village: R.pick([0, 1, 3, 4, 7, 8, 9, 9]), port: R.pick([0, 1, 2, 3, 5, 6, 7, 8, 8]), table: R.pick([0, 0, 1, 2]), talismans: R.pick(["none", "none", "slots", "one", "two", "two", "user"]), mine: [],
    noNegative: R.chance(0.5), pins: {}, exclude: [], owned: null };
  if (R.chance(0.2)) { const s = R.pick(SLOTS); q.pins[s] = Number(R.pick(Object.keys(T.armor[s]))); }
  q.mine = Object.keys(T.armor.talisman).map(Number).filter(id => !T.armor.talisman[id].any && R.chance(0.5)); // the hunter's own
  if (R.chance(0.3)) { const s = R.pick(SLOTS); q.exclude.push(`${s}-${R.pick(Object.keys(T.armor[s]))}`); }
  if (R.chance(0.3)) {
    q.owned = { armor: {}, decos: {} };
    for (const s of SLOTS) q.owned.armor[s] = Object.keys(T.armor[s]).map(Number).filter(() => R.chance(0.75));
    for (const id of Object.keys(T.decos)) q.owned.decos[id] = R.pick([0, 1, 1, 2, 3, 9]);
  }
  return q;
}

// ---- the brute force ------------------------------------------------------
// Every way to fill one container of `cap` slots (multisets of jewels).
function fills(T, cap) {
  const ids = Object.keys(T.decos).map(Number);
  const out = [];
  (function rec(start, left, cur) {
    out.push(cur.slice());
    for (let i = start; i < ids.length; i++) if (T.decos[ids[i]].s <= left) { cur.push(ids[i]); rec(i, left - T.decos[ids[i]].s, cur); cur.pop(); }
  })(0, cap, []);
  return out;
}
// Does some placement make the set pass the checker? Tries every placement,
// container by container, keeping one placement per distinct (totals, jewels
// used) — those are all the checker reads. Each survivor is then verified as
// a real build.
function bruteOne(T, q, ids) {
  const conts = [...SLOTS.filter(s => ids[s] != null).map(s => [s, T.armor[s][ids[s]].s]), ["weapon", q.weaponSlots]];
  const build = { weapon: { slots: q.weaponSlots, decos: [] }, pieces: {} };
  for (const s of SLOTS) build.pieces[s] = ids[s] != null ? { id: ids[s], decos: [] } : null;
  // What one container's fill adds, read off the checker itself (totals are
  // linear in the decorations, so each fill is totalled once, on its own).
  const base = SSEngine.compute(build, T).treePoints;
  const vecOf = tp => TREES.map(t => tp[t] || 0);
  const baseVec = vecOf(base);
  let states = new Map([["", { vec: baseVec, uses: {}, placement: [] }]]);
  for (const [name, cap] of conts) {
    const target = name === "weapon" ? build.weapon : build.pieces[name];
    const options = fills(T, cap).map(f => {
      target.decos = f;
      const v = vecOf(SSEngine.compute(build, T).treePoints);
      target.decos = [];
      return { f, delta: v.map((x, i) => x - baseVec[i]) };
    });
    const next = new Map();
    for (const [, st] of states) for (const o of options) {
      const vec = st.vec.map((x, i) => x + o.delta[i]);
      const uses = Object.assign({}, st.uses);
      for (const id of o.f) uses[id] = (uses[id] || 0) + 1;
      const sig = JSON.stringify([vec, Object.keys(uses).sort().map(k => [k, uses[k]])]);
      if (!next.has(sig)) next.set(sig, { vec, uses, placement: st.placement.concat([[name, o.f]]) });
    }
    states = next;
  }
  for (const [, st] of states) {
    for (const [n, list] of st.placement) (n === "weapon" ? build.weapon : build.pieces[n]).decos = list;
    if (SSEngine.verify(build, q, T).ok) return true;
  }
  return false;
}
function brute(T, q) {
  // A part with a piece to wear is never left empty; the talisman is the
  // exception: "none" is always a choice unless one is pinned.
  const opts = SLOTS.map(s => s === "talisman" ? (q.pins.talisman != null ? [q.pins.talisman] : [null, ...Object.keys(T.armor[s]).map(Number)])
    : SSSearch.candidates(T, q, s).length ? Object.keys(T.armor[s]).map(Number) : [null]);
  const found = new Set();
  (function rec(i, ids) {
    if (i === SLOTS.length) { if (bruteOne(T, q, ids)) found.add(SLOTS.map(s => ids[s]).join("/")); return; }
    for (const id of opts[i]) { ids[SLOTS[i]] = id; rec(i + 1, ids); }
  })(0, {});
  return found;
}
const keyOf = b => SLOTS.map(s => (b.pieces[s] ? b.pieces[s].id : null)).join("/");

// ---- part 1 -----------------------------------------------------------
const ONLY = process.argv[3];
const CASES = ONLY === "2" ? 0 : Number(process.argv[2] || 400);
let nonEmpty = 0, totalSets = 0, offCases = 0;
for (let seed = 1; seed <= CASES; seed++) {
  const R = rng(seed);
  const T = makeTables(R);
  const q = makeQuery(R, T);
  addUncraftable(seed, T, q);
  const want = brute(T, q);
  // The brute force's own word on uncraftable armor, apart from the checker:
  // none of its sets wears an unpinned piece with no recipe once the query says no.
  if (q.uncraftable === false) for (const k of want) k.split("/").forEach((v, i) => {
    const s = SLOTS[i], a = v === "" ? null : T.armor[s][v];
    if (a && a.u && q.pins[s] !== Number(v)) ok(false, `seed ${seed}: the brute force kept an uncraftable piece`);
  });
  if (q.uncraftable === false) offCases++;
  const got = new Set();
  let allOk = true;
  for (const b of SSSearch.all(T, q)) { got.add(keyOf(b)); if (!SSEngine.verify(b, q, T).ok) allOk = false; }
  const missed = [...want].filter(k => !got.has(k)), extra = [...got].filter(k => !want.has(k));
  ok(allOk, `seed ${seed}: a set from all() fails the checker`);
  ok(!missed.length, `seed ${seed}: missed ${missed.length} set(s), e.g. ${missed[0]}`);
  ok(!extra.length, `seed ${seed}: ${extra.length} wrong set(s), e.g. ${extra[0]}`);
  // search(): the grouped results the app shows. Each passes the guard, and
  // together their interchangeable pieces cover every brute-force set.
  // One result per armor combination (with the first talisman group that
  // completes it), so the cover is of the armor.
  const armorOf = k => k.split("/").slice(0, 5).join("/");
  const wantArmor = new Set([...want].map(armorOf));
  const stats = {};
  const covered = new Set(), coveredArmor = new Set();
  for (const r of SSGuard.checked(SSSearch.search(T, q, { limit: 1e9, memberBudget: 1e9 }, stats), q, T, stats)) {
    if (!r) continue;
    ok(want.has(keyOf(r.build)), `seed ${seed}: search() showed a set the brute force rejects`);
    (function rec(i, cur) {
      if (i === SLOTS.length) { covered.add(cur.join("/")); coveredArmor.add(armorOf(cur.join("/"))); return; }
      for (const id of r.alts[SLOTS[i]]) rec(i + 1, cur.concat([id]));
    })(0, []);
  }
  ok(stats.dropped === 0, `seed ${seed}: the guard dropped ${stats.dropped}`);
  ok([...wantArmor].every(k => coveredArmor.has(k)), `seed ${seed}: search() results do not cover every armor combination`);
  if (!q.noNegative) ok([...covered].every(k => want.has(k)), `seed ${seed}: alternatives include a set that is not valid`);
  if (want.size) nonEmpty++;
  totalSets += want.size;
}
console.log(`part 1: ${CASES} random cases, ${nonEmpty} with at least one set, ${totalSets} sets compared, ${offCases} with uncraftable armor off`);

// ---- part 1b: the six-skill limit, made tight ------------------------------
// With the limit cut to 3 it binds often. A set that has the points but
// loses a wanted skill to the limit is still a result (flagged), so the
// solver must return exactly the brute force's sets here too. The solver may
// flag a set that some other placement would clear; that count is printed.
{
  let sets = 0, missed = 0, missedNeg = 0, flagged = 0, cases = Math.floor(CASES / 4);
  for (let seed = 1; seed <= cases; seed++) {
    const R = rng(100000 + seed);
    const T = makeTables(R, 3);
    const q = makeQuery(R, T);
    addUncraftable(100000 + seed, T, q);
    const want = brute(T, q);
    const got = new Set();
    for (const b of SSSearch.all(T, q)) { got.add(keyOf(b)); const v = SSEngine.verify(b, q, T); if (v.limited.length) flagged++; ok(v.ok, `limit seed ${seed}: a set from all() fails the checker`); }
    ok([...got].every(k => want.has(k)), `limit seed ${seed}: a wrong set under the tight limit`);
    sets += want.size; { const m = [...want].filter(k => !got.has(k)).length; if (q.noNegative) missedNeg += m; else missed += m; }
    if (process.env.SS_SHOW) for (const k of want) if (!got.has(k)) {
      const ids = {}; k.split("/").forEach((v, i) => { ids[SLOTS[i]] = v === "null" || v === "" ? null : Number(v); });
      console.log("MISSED seed", seed, JSON.stringify(q), k);
      for (const s of SLOTS) if (ids[s] != null) console.log(" ", s, JSON.stringify(T.armor[s][ids[s]]));
      console.log("  decos", JSON.stringify(T.decos)); console.log("  steps", JSON.stringify(T.skills.steps));
    }
  }
  // Allowed to be missed, with negative skills hidden only: a set whose
  // negative skill is kept from activating solely by the limit being full
  // before it (see judge() in search.js).
  ok(missed === 0, `part 1b: ${missed} sets not found under the tight limit`);
  console.log(`part 1b: ${cases} cases with the limit at 3: ${sets} sets, ${missed} not found, ${missedNeg} not found with negative skills hidden (allowed), ${flagged} returned flagged`);
}

// ---- part 2 -----------------------------------------------------------
const tree = name => Number(Object.keys(DATA.skills.trees).find(t => DATA.skills.trees[t] === name));
const skill = name => {
  for (const t of Object.keys(DATA.skills.active)) for (const [pts, n] of DATA.skills.active[t]) if (n === name) return [Number(t), pts];
  throw new Error("no skill " + name);
};
const REQUESTS = [
  { names: ["Attack Up (L)"], cls: 1 },
  { names: ["Attack Up (L)", "Sharpness +1"], cls: 1, weaponSlots: 1 },
  { names: ["Attack Up (L)", "Sharpness +1"], cls: 1, weaponSlots: 1, table: 0 },
  { names: ["Attack Up (L)", "Sharpness +1", "HG Earplugs"], cls: 1, weaponSlots: 1, noNegative: true, table: 0 },
  { names: ["Attack Up (L)", "Sharpness +1", "HG Earplugs"], cls: 1, weaponSlots: 1, table: 12 },
  { names: ["Earplugs", "Evasion +2"], cls: 2, gender: 2, weaponSlots: 2 },
  { names: ["HG Earplugs", "Sharpness +1", "Attack Up (S)"], cls: 1, weaponSlots: 2, table: 3 },
  { names: ["Guard +2", "Attack Up (M)"], cls: 1, weaponSlots: 1, noNegative: true },
  { names: ["Attack Up (S)"], cls: 1, village: 0, port: 2 },
  { names: ["Attack Up (S)"], cls: 1, village: 4, port: 0 },
  { names: ["Attack Up (M)", "Evasion +1"], cls: 1, village: 2, port: 0, table: 0 },
  { names: ["Attack Up (M)", "Evasion +1"], cls: 1, village: 5, port: 0, table: 0 },
  { names: ["Attack Up (M)", "Evasion +1"], cls: 1, village: 0, port: 4, table: 0 },
  { names: ["Attack Up (M)", "Evasion +1"], cls: 1, village: 6, port: 0, table: 7 },
  { names: ["Attack Up (M)", "Evasion +1"], cls: 1, weaponSlots: 1, village: 8, port: 5, table: 3 },
  { names: ["Attack Up (L)", "Evasion +2", "Sharpness +1", "Razor Sharp", "HG Earplugs"], cls: 1, weaponSlots: 3, table: 0 },
];
for (const req of ONLY === "1" ? [] : REQUESTS) {
  let want;
  try { want = req.names.map(skill); } catch (e) { ok(false, `${e.message} (the request list uses the ladders' own names)`); continue; }
  const q = { want, cls: req.cls, gender: req.gender || 1, weaponSlots: req.weaponSlots || 0, village: req.village == null ? 9 : req.village, port: req.port == null ? 8 : req.port, table: req.table || 0, talismans: req.table == null ? "none" : "two",
    noNegative: !!req.noNegative, pins: {}, exclude: [], owned: null };
  const stats = {};
  const t0 = Date.now();
  let n = 0, tals = 0;
  for (const r of SSGuard.checked(SSSearch.search(DATA, q, { limit: 300 }, stats), q, DATA, stats)) {
    if (!r) continue;
    n++;
    for (const [t, thr] of want) ok(r.check.treePoints[t] >= thr, `${req.names}: a shown set is short on ${DATA.skills.trees[t]}`);
    const tp = r.build.pieces.talisman;
    if (tp) {
      const a = DATA.armor.talisman[tp.id], cw = q.table ? a.tcw[q.table] : a.cw;
      ok(q.port >= parseInt(a.a[q.village], 13), `${req.names}: a shown talisman is above the quest level`);
      ok(!!cw && cw.some((w, i) => w > 0 && q.port >= parseInt(a.ca[i][q.village], 13)), `${req.names}: no charm of the quest level gives the shown talisman on the table`);
      tals++;
    }
  }
  ok(stats.dropped === 0, `${req.names}: the guard dropped ${stats.dropped}`);
  console.log(`  ${req.names.join(" + ")}: ${n} shown${stats.capped ? " (capped)" : ""}, ${tals} with a talisman, ${stats.combos} combinations, ${stats.rejected} rejected, ${stats.unresolved} unresolved, ${stats.nodes} nodes, ${Date.now() - t0} ms`);
}

// Uncraftable armor off: the same requests show no piece with no smithy
// recipe, in a result or among its interchangeable pieces; a pinned one stays.
for (const req of ONLY === "1" ? [] : [{ names: ["Attack Up (S)"], cls: 1 }, { names: ["Attack Up (M)", "Evasion +1"], cls: 1, village: 5, port: 0 }, { names: ["Earplugs"], cls: 2, gender: 2, pin: true }]) {
  const want = req.names.map(skill);
  const q = { want, cls: req.cls, gender: req.gender || 1, weaponSlots: 0, village: req.village == null ? 9 : req.village, port: req.port == null ? 8 : req.port, table: 0, talismans: "none",
    noNegative: false, uncraftable: false, pins: {}, exclude: [], owned: null };
  if (req.pin) {
    const s = SLOTS.find(x => x !== "talisman" && Object.values(DATA.armor[x]).some(a => a.u && (!a.c || a.c === q.cls) && (!a.g || a.g === q.gender)));
    q.pins[s] = Number(Object.keys(DATA.armor[s]).find(id => { const a = DATA.armor[s][id]; return a.u && (!a.c || a.c === q.cls) && (!a.g || a.g === q.gender); }));
  }
  const stats = {};
  let n = 0, bad = 0, pinned = 0;
  for (const r of SSGuard.checked(SSSearch.search(DATA, q, { limit: 300 }, stats), q, DATA, stats)) {
    if (!r) continue;
    n++;
    for (const s of SLOTS) if (s !== "talisman") for (const id of r.alts[s]) if (id != null && DATA.armor[s][id].u) { if (q.pins[s] === id) pinned++; else bad++; }
  }
  ok(stats.dropped === 0 && bad === 0, `${req.names}, uncraftable armor off: ${bad} uncraftable piece(s) shown, the guard dropped ${stats.dropped}`);
  if (req.pin) ok(n > 0 && pinned === n, `${req.names}, uncraftable armor off: the pinned uncraftable piece is in every set (${pinned} of ${n})`);
  console.log(`  ${req.names.join(" + ")}, uncraftable armor off${req.pin ? ", one pinned" : ""}: ${n} shown, ${bad} uncraftable`);
}

// Extra skills: for a request, every other tree that some set can add to the
// wanted skills must show up as an extra skill in the list.
for (const names of ONLY === "1" ? [] : [["Sharpness +1", "Earplugs", "Attack Up (S)"], ["Evasion +1", "Guard +1"]]) {
  const want = names.map(skill), wanted = new Set(want.map(w => w[0]));
  const base = { want, cls: 1, gender: 1, weaponSlots: 1, village: 9, port: 8, table: 0, talismans: "none", noNegative: false, pins: {}, exclude: [], owned: null };
  const got = new Set(), stats = {};
  const q = Object.assign({}, base, { extras: true });
  for (const r of SSGuard.checked(SSSearch.search(DATA, q, { limit: 300 }, stats), q, DATA, stats))
    if (r) for (const a of r.check.active) if (a.points > 0 && !wanted.has(a.tree)) got.add(a.tree);
  ok(stats.dropped === 0, `${names} with extras: the guard dropped ${stats.dropped}`);
  let can = 0;
  for (const t of Object.keys(DATA.skills.steps).map(Number)) {
    if (t === DATA.skills.TORSO || wanted.has(t)) continue;
    const k = [3, 4, 5].find(i => DATA.skills.steps[t][i]);
    if (k == null) continue;
    const q4 = Object.assign({}, base, { want: want.concat([[t, DATA.skills.STEP_AT[k]]]) });
    let found = false;
    for (const r of SSGuard.checked(SSSearch.search(DATA, q4, { limit: 300 }, {}), q4, DATA, {})) if (r && !r.limited.length) { found = true; break; }
    if (!found) continue;
    can++;
    ok(got.has(t), `${names} with extras: no set shown adds ${DATA.skills.trees[t]}, though one exists`);
  }
  console.log(`  ${names.join(" + ")} with extras: ${got.size} extra trees shown, ${can} possible`);
}
done("test-search");
