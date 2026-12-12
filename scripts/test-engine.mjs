// test-engine.mjs — the checker on made-up tables and on the real data.
//   node scripts/test-engine.mjs
import { DATA, SSEngine, SSSearch, makeSkills, ok, done } from "./load.mjs";

import { region, encode, withTop } from "./ranks.mjs";
const A = (vm, gm) => encode(withTop(region(vm, gm))); // made from village level vm or port level gm
// ---- made-up tables: every rule in isolation --------------------------
const T = {
  // A: +1 at 10 and 15, +2 at 20; -1 at -10 and -15, -2 at -20. B: one skill each way. C: only from 15.
  skills: makeSkills([[2, 4, 3, 3, 1, 1, 2], [3, 6, 6, 6, 5, 5, 5], [4, 0, 0, 0, 0, 7, 7]],
    { 1: "A+1", 2: "A+2", 3: "A-1", 4: "A-2", 5: "B+1", 6: "B-1", 7: "C+1" }),
  armor: {
    head: { 1: { n: "H", r: 1, c: 0, g: 0, s: 1, sk: [[2, 4]], res: [1, 0, 0, 0, 0], d: [5, 9], k: 0, a: A(1, 1) },
            2: { n: "Hgun", r: 1, c: 2, g: 0, s: 0, sk: [], res: [0, 0, 0, 0, 0], d: [1, 2], k: 2, a: A(0, 8) } },
    chest: { 1: { n: "C", r: 1, c: 0, g: 0, s: 2, sk: [[2, 3], [3, -2]], res: [0, 2, 0, 0, 0], d: [6, 10], k: 0, a: A(1, 1) } },
    arms: { 1: { n: "Torso arms", r: 1, c: 0, g: 0, s: 0, sk: [], t: 1, res: [0, 0, 0, 0, 0], d: [3, 4], k: 0, a: A(1, 1) } },
    waist: { 1: { n: "Torso waist", r: 1, c: 0, g: 0, s: 0, sk: [], t: 1, res: [0, 0, 0, 0, 0], d: [3, 4], k: 1, a: A(0, 7) } },
    legs: { 1: { n: "L", r: 1, c: 1, g: 2, s: 3, sk: [[2, 1], [3, -4]], res: [0, 0, 0, 0, -1], d: [2, 8], k: 0, a: A(1, 1) } },
  },
  decos: { 10: { n: "A1", s: 1, sk: [[2, 1], [3, -1]], a: A(1, 1) }, 11: { n: "A3", s: 2, sk: [[2, 3]], a: A(1, 1) }, 12: { n: "B5", s: 3, sk: [[3, 5], [4, -1]], a: A(8, 0) } },
};
const P = (id, decos) => ({ id, decos: decos || [] });
const Q = o => Object.assign({ want: [], cls: 1, gender: 2, weaponSlots: 0, village: 9, port: 8, noNegative: false, pins: {}, exclude: [], owned: null }, o);

{ // plain sum, defence, resistances
  const r = SSEngine.compute({ weapon: { slots: 0, decos: [] }, pieces: { head: P(1), chest: P(1), arms: null, waist: null, legs: null } }, T);
  ok(r.treePoints[2] === 7 && r.treePoints[3] === -2, "plain sum");
  ok(r.defense[0] === 11 && r.defense[1] === 19, "defence");
  ok(r.res.join() === "1,2,0,0,0", "resistances");
  ok(r.active.length === 0 && r.torsoCount === 0, "nothing active at 7");
}
{ // one Torso Up doubles the chest and its decorations; two triple them
  const one = SSEngine.compute({ weapon: { slots: 0, decos: [] }, pieces: { head: P(1), chest: P(1, [11]), arms: P(1), waist: null, legs: null } }, T);
  ok(one.treePoints[2] === 4 + 2 * (3 + 3), "Torso Up x2 with chest decoration");
  ok(one.treePoints[3] === -4, "Torso Up doubles negatives too");
  const two = SSEngine.compute({ weapon: { slots: 0, decos: [] }, pieces: { head: P(1), chest: P(1, [10, 10]), arms: P(1), waist: P(1), legs: null } }, T);
  ok(two.treePoints[2] === 4 + 3 * (3 + 2), "two Torso Up triple");
  ok(two.treePoints[3] === 3 * (-2 - 2), "two Torso Up triple the negatives");
  ok(two.active.some(a => a.name === "A+1") && two.active.some(a => a.name === "B-1"), "activation both ways");
}
{ // ladders: highest positive reached, deepest negative reached
  const r = SSEngine.compute({ weapon: { slots: 3, decos: [12] }, pieces: { head: P(1, [10]), chest: P(1, [11]), arms: P(1), waist: P(1), legs: P(1, [11, 10]) } }, T);
  // A: 4+1 + 3*(3+3) + 1+3+1 = 28 ; B: -1 + 3*(-2) + -4 -1 + 5 = -7
  ok(r.treePoints[2] === 28 && r.treePoints[3] === -7, "full set sum");
  ok(r.active.length === 1 && r.active[0].name === "A+2", "highest step only");
  ok(r.spare === 0 && r.problems.length === 0, "slots all used, legal");
}
{ // slot overuse and unknown ids are problems
  const r = SSEngine.compute({ weapon: { slots: 1, decos: [11] }, pieces: { head: P(1, [10, 10]), chest: P(9), arms: null, waist: null, legs: null } }, T);
  ok(r.problems.length === 3, "weapon overfull, head overfull, unknown chest");
}
{ // verify: each way a set can fail the query
  const b = { weapon: { slots: 0, decos: [] }, pieces: { head: P(1, [10]), chest: P(1, [11]), arms: P(1), waist: null, legs: P(1) } };
  const v = q => SSEngine.verify(b, Q(q), T);
  ok(v({ want: [[2, 10]] }).ok, "meets A+1");
  ok(!v({ want: [[2, 20]] }).ok, "does not meet A+2");
  // B is -1 + 2*(-2) + -4 = -9: one short of B-1, so no negative skill yet.
  ok(v({ want: [[2, 10]], noNegative: true }).ok, "B at -9 is not a negative skill");
  const b10 = { weapon: { slots: 0, decos: [] }, pieces: { head: P(1, [10]), chest: P(1, [11]), arms: P(1), waist: null, legs: P(1, [10]) } };
  ok(SSEngine.compute(b10, T).treePoints[3] === -10, "one more jewel puts B on -10");
  ok(!SSEngine.verify(b10, Q({ want: [[2, 10]], noNegative: true }), T).ok, "B-1 is active at -10");
  ok(!v({ want: [[2, 10]], cls: 2 }).ok, "legs are Blademaster");
  ok(!v({ want: [[2, 10]], gender: 1 }).ok, "legs are Female");
  ok(!v({ want: [[2, 10]], exclude: ["head-1"] }).ok, "excluded head");
  ok(v({ want: [[2, 10]], exclude: ["head-1"], pins: { head: 1 } }).ok, "a pin outranks an exclusion");
  ok(!v({ want: [[2, 10]], pins: { head: 2 } }).ok, "pinned head is another piece");
  ok(!v({ want: [[2, 10]], owned: { armor: { head: [1], chest: [1], arms: [1], legs: [] }, decos: { 10: 1, 11: 1 } } }).ok, "legs not owned");
  ok(!v({ want: [[2, 10]], owned: { armor: { head: [1], chest: [1], arms: [1], legs: [1] }, decos: { 10: 1 } } }).ok, "jewel not owned");
  ok(v({ want: [[2, 10]], owned: { armor: { head: [1], chest: [1], arms: [1], legs: [1] }, decos: { 10: 1, 11: 1 } } }).ok, "all owned");
  const w = { weapon: { slots: 0, decos: [] }, pieces: { head: P(1), chest: null, arms: null, waist: P(1), legs: null } };
  // The waist is made from Port 7 stars: no village level unlocks it.
  ok(!SSEngine.verify(w, Q({ village: 0, port: 6 }), T).ok && SSEngine.verify(w, Q({ village: 0, port: 7 }), T).ok, "port star limit");
  ok(!SSEngine.verify(w, Q({ village: 9, port: 6 }), T).ok, "village level does not unlock a port-only piece");
  const h = { weapon: { slots: 0, decos: [] }, pieces: { head: P(1), chest: null, arms: null, waist: null, legs: null } };
  ok(SSEngine.verify(h, Q({ village: 1, port: 0 }), T).ok && SSEngine.verify(h, Q({ village: 0, port: 1 }), T).ok, "a 1-star piece on either track");
  ok(!SSEngine.verify(h, Q({ village: 0, port: 0 }), T).ok, "nothing with no quest level at all");
  const j = { weapon: { slots: 3, decos: [12] }, pieces: { head: null, chest: null, arms: null, waist: null, legs: null } };
  ok(!SSEngine.verify(j, Q({ weaponSlots: 3, village: 7, port: 8 }), T).ok && SSEngine.verify(j, Q({ weaponSlots: 3, village: 8, port: 0 }), T).ok, "village star limit on a decoration");
  const u = { weapon: { slots: 0, decos: [] }, pieces: { head: P(2), chest: null, arms: null, waist: null, legs: null } };
  ok(SSEngine.verify(u, Q({ cls: 2 }), T).ok && !SSEngine.verify(u, Q({ cls: 2, port: 7 }), T).ok, "rank limit on a G piece");
}

{ // the ladder's steps and the first total that gives each skill
  const one = pts => SSEngine.compute({ weapon: { slots: 0, decos: [] }, pieces: { head: { id: 1, decos: [] }, chest: null, arms: null, waist: null, legs: null } },
    Object.assign({}, T, { armor: Object.assign({}, T.armor, { head: { 1: { n: "x", r: 1, c: 0, g: 0, s: 0, sk: [[2, pts], [4, pts]], res: [0, 0, 0, 0, 0], d: [1, 1], k: 0 } } }) })).active;
  const names = pts => one(pts).map(a => `${a.name}@${a.threshold}`).join(",");
  ok(names(9) === "" && names(-9) === "", "nothing inside -9..9");
  ok(names(10) === "A+1@10", "A+1 at 10; C has no skill at 10");
  ok(names(15) === "C+1@15,A+1@10" || names(15) === "A+1@10,C+1@15", "15: still A+1 (first given at 10), and C+1");
  ok(names(20).includes("A+2@20") && names(20).includes("C+1@15"), "20: A+2, and C+1 still first given at 15");
  ok(names(-10) === "A-1@-10" && names(-15) === "A-1@-10" && names(-20) === "A-2@-20", "negative steps");
}
{ // the six-skill limit: rising tree order, and an entry with no skill still takes a place
  const rows = [], names = {};
  for (let t = 2; t <= 9; t++) { rows.push([t, 0, 0, t === 3 ? 0 : 100 + t, t, t, t]); names[t] = "S" + t; names[100 + t] = "N" + t; }
  const sk = makeSkills(rows, names);
  const piece = pairs => ({ weapon: { slots: 0, decos: [] }, pieces: { head: { id: 1, decos: [] }, chest: null, arms: null, waist: null, legs: null } });
  const run = pairs => SSEngine.compute(piece(), { skills: sk, decos: {}, armor: { head: { 1: { n: "x", r: 1, c: 0, g: 0, s: 0, sk: pairs, res: [0, 0, 0, 0, 0], d: [1, 1], k: 0 } }, chest: {}, arms: {}, waist: {}, legs: {} } });
  const seven = run([2, 3, 4, 5, 6, 7, 8].map(t => [t, 10]));
  ok(seven.active.length === 6 && !seven.active.some(a => a.tree === 8), "seven trees at 10: the seventh (highest tree id) is lost");
  ok(seven.lost.length === 1 && seven.lost[0].name === "S8" && seven.entries === 7, "the lost skill is reported");
  const neg = run([[2, -10], [4, 10], [5, 10], [6, 10], [7, 10], [8, 10], [9, 10]]);
  ok(neg.active.some(a => a.name === "N2") && neg.lost.length === 1 && neg.lost[0].name === "S9", "a negative skill takes a place too");
  const phantom = run([[3, -10], [4, 10], [5, 10], [6, 10], [7, 10], [8, 10], [9, 10]]);
  ok(phantom.active.length === 5 && phantom.lost.length === 1 && phantom.lost[0].name === "S9", "a tree at -10 with no skill there still takes a place");
  const v = SSEngine.verify(piece(), { want: [[9, 10]], cls: 1, gender: 1, weaponSlots: 0, village: 9, port: 8, noNegative: false, pins: {}, exclude: [], owned: null },
    { skills: sk, decos: {}, armor: { head: { 1: { n: "x", r: 1, c: 0, g: 0, s: 0, sk: [[3, -10], [4, 10], [5, 10], [6, 10], [7, 10], [8, 10], [9, 10]], res: [0, 0, 0, 0, 0], d: [1, 1], k: 0, a: A(1, 1) } }, chest: {}, arms: {}, waist: {}, legs: {} } });
  ok(v.ok && v.limited.length === 1 && v.limited[0] === 9, "verify passes a wanted skill past the limit and names it");
}

// ---- real data: shape and a set totalled by hand ------------------------
{
  let n = 0;
  for (const s of SSEngine.SLOTS) if (s !== "talisman") n += Object.keys(DATA.armor[s]).length;
  ok(n === 1605, `1605 armor pieces (${n})`);
  ok(Object.keys(DATA.decos).length === 196, "196 decorations");
  ok(Object.keys(DATA.skills.steps).length === 122 && Object.keys(DATA.skills.names).length === 237, "122 ladder rows, 237 activated skills");
  ok(DATA.skills.STEP_AT.join() === "-20,-15,-10,10,15,20", "the game's steps");
  const byName = (slot, name, cls) => Number(Object.keys(DATA.armor[slot]).find(id => DATA.armor[slot][id].n === name && (cls == null || DATA.armor[slot][id].c === cls)));
  const tree = name => Number(Object.keys(DATA.skills.trees).find(t => DATA.skills.trees[t] === name));
  const lad = name => DATA.skills.active[tree(name)].map(l => `${l[0]} ${l[1]}`).join("; ");
  ok(lad("Fire Res") === "15 Fire Res +20; 10 Fire Res +15; -10 Fire Res -20", "Fire Res ladder: " + lad("Fire Res"));
  ok(lad("Guard") === "15 Guard +2; 10 Guard +1; -10 Guard -1", "Guard ladder: " + lad("Guard"));
  ok(lad("Handicraft") === "10 Sharpness +1", "Handicraft ladder");
  ok(lad("Attack") === "20 Attack Up (L); 15 Attack Up (M); 10 Attack Up (S); -10 Attack Down (S); -15 Attack Down (M); -20 Attack Down (L)", "Attack ladder");
  // Rathalos Mail (Blademaster): Attack 2, Fire Atk 2, Sharpener 2, Rec Level -2, no slot.
  const mail = DATA.armor.chest[byName("chest", "Rathalos Mail", 1)];
  ok(mail && mail.s === 0 && JSON.stringify(mail.sk) === JSON.stringify([[tree("Attack"), 2], [tree("Fire Atk"), 2], [tree("Sharpener"), 2], [tree("Rec Level"), -2]]), "Rathalos Mail record");
  // Skull Mask carries Torso Up and nothing else.
  const skull = DATA.armor.head[byName("head", "Skull Mask")];
  ok(skull && skull.t === 1 && skull.sk.length === 0 && skull.s === 0, "Skull Mask is a Torso Up piece");
  const r = SSEngine.compute({ weapon: { slots: 0, decos: [] }, pieces: { head: P(byName("head", "Skull Mask")), chest: P(byName("chest", "Rathalos Mail", 1)), arms: null, waist: null, legs: null } }, DATA);
  ok(r.treePoints[tree("Attack")] === 4 && r.treePoints[tree("Rec Level")] === -4, "Torso Up doubles Rathalos Mail");
  // Talismans: 17 tables; one talisman totalled with armor, and the table rule.
  const stand = Object.keys(DATA.armor.talisman).map(Number).filter(id => DATA.armor.talisman[id].any);
  ok(stand.length === 3 && stand.every(id => { const a = DATA.armor.talisman[id]; return a.n === "Any Talisman" && !a.sk.length && a.s > 0 && Object.keys(a.tw).length === (a.s === 3 ? 16 : 17); }), "three stand-ins for any talisman with 1, 2, 3 slots (one table gives none with 3)");
  const tal = Object.keys(DATA.armor.talisman).map(Number).filter(id => !DATA.armor.talisman[id].any);
  ok(globalThis.SS_TABLES.join() === Array.from({ length: 17 }, (_, i) => i + 1).join(), "17 talisman tables");
  ok(tal.every(id => { const a = DATA.armor.talisman[id]; return a.s <= 3 && a.sk.length <= 2 && a.w === Object.values(a.tw).reduce((x, y) => x + y, 0) && a.sk.every(x => DATA.skills.steps[x[0]]); }), "every talisman: up to 2 trees with ladders, up to 3 slots");
  const one = tal.find(id => { const a = DATA.armor.talisman[id]; return a.sk.length === 1 && a.sk[0][0] === tree("Attack") && a.sk[0][1] > 0 && Object.keys(a.tw).length < 17; });
  ok(one != null, "an Attack talisman that not every table gives");
  const b = { weapon: { slots: 0, decos: [] }, pieces: { head: P(byName("head", "Skull Mask")), chest: P(byName("chest", "Rathalos Mail", 1)), arms: null, waist: null, legs: null, talisman: P(one) } };
  ok(SSEngine.compute(b, DATA).treePoints[tree("Attack")] === 4 + DATA.armor.talisman[one].sk[0][1], "the talisman's points are not doubled by Torso Up");
  const Q3 = o => Object.assign({ want: [], cls: 1, gender: 1, weaponSlots: 0, village: 9, port: 8, talismans: "two", table: 0, noNegative: false, pins: {}, exclude: [], owned: null }, o);
  const on = Number(Object.keys(DATA.armor.talisman[one].tw)[0]), off = globalThis.SS_TABLES.find(t => !DATA.armor.talisman[one].tw[t]);
  ok(SSEngine.verify(b, Q3({ table: 0 }), DATA).ok && SSEngine.verify(b, Q3({ table: on }), DATA).ok, "a talisman passes on any table and on its own");
  ok(!SSEngine.verify(b, Q3({ table: off }), DATA).ok && !SSEngine.verify(b, Q3({ talismans: "none" }), DATA).ok, "and fails on a table that cannot give it, or with no talisman asked");
  // The five choices: none, slots only, one skill, two skills, the hunter's own.
  const two = tal.find(id => DATA.armor.talisman[id].sk.length === 2);
  const withTal = id => ({ weapon: { slots: 0, decos: [] }, pieces: { head: null, chest: null, arms: null, waist: null, legs: null, talisman: P(id) } });
  const passes = (id, o) => SSEngine.verify(withTal(id), Q3(o), DATA).ok;
  ok(passes(stand[0], { talismans: "slots" }) && passes(stand[0], { talismans: "one" }) && passes(stand[0], { talismans: "two", table: 5 }) && !passes(stand[0], { talismans: "none" }), "the stand-in passes wherever talismans are asked for");
  ok(!passes(one, { talismans: "slots" }) && passes(one, { talismans: "one" }) && passes(one, { talismans: "two" }), "a one-skill talisman: not with slots only");
  ok(!passes(two, { talismans: "slots" }) && !passes(two, { talismans: "one" }) && passes(two, { talismans: "two" }), "a two-skill talisman: only with two skills");
  ok(passes(one, { talismans: "user", mine: [one], table: off }) && !passes(two, { talismans: "user", mine: [one] }) && !passes(stand[0], { talismans: "user", mine: [one] }), "the hunter's own: those and no other, whatever the table");
  ok(SSEngine.verify(b, Q3({ table: off, pins: { talisman: one } }), DATA).ok, "a pinned talisman is the hunter's own: any table");
  // Talisman levels: a talisman is searched once a charm that can turn into it can be got.
  const CH = globalThis.SS_CHARMS, TA = DATA.armor.talisman;
  ok(CH.names.join() === "Mystery Charm,Shining Charm,Timeworn Charm,Enduring Charm" && CH.a.join() === "1110000000,3333330000,4444444400,6666666666", "charm levels: Mystery Village 3 / Port 1, Shining Village 6 / Port 3, Timeworn Village 8 / Port 4, Enduring Port 6");
  ok(tal.concat(stand).every(id => { const a = TA[id]; return a.ca === CH.a && a.cw.length === 4 && a.cw.reduce((x, y) => x + y, 0) === a.w
    && Object.keys(a.tcw).join() === Object.keys(a.tw).join() && Object.keys(a.tw).every(t => a.tcw[t].reduce((x, y) => x + y, 0) === a.tw[t])
    && a.cw.every((w, i) => w === Object.values(a.tcw).reduce((x, row) => x + row[i], 0)); }), "every talisman: its ways per charm add up, on each table and over all");
  const onlyFrom = i => tal.find(id => TA[id].cw.every((w, k) => (k === i) === (w > 0)));
  const myst = onlyFrom(0), endu = onlyFrom(3);
  ok(myst != null && endu != null, "a talisman only a Mystery Charm gives, and one only an Enduring Charm gives");
  ok(TA[myst].a === CH.a[0] && TA[endu].a === CH.a[3], "their levels are their charm's");
  ok(passes(myst, { village: 3, port: 0 }) && passes(myst, { village: 0, port: 1 }) && !passes(myst, { village: 2, port: 0 }), "a Mystery Charm talisman: Village 3 stars or Port 1 star");
  ok(!passes(endu, { village: 9, port: 5 }) && passes(endu, { village: 0, port: 6 }), "an Enduring Charm talisman: Port 6 stars");
  ok(passes(endu, { village: 1, port: 0, talismans: "user", mine: [endu] }) && SSEngine.verify(withTal(endu), Q3({ village: 1, port: 0, talismans: "none", pins: { talisman: endu } }), DATA).ok, "the hunter's own talisman, entered or pinned, is theirs at any level");
  ok(!passes(stand[0], { village: 2, port: 0 }) && passes(stand[0], { village: 3, port: 0 }), "the stand-in follows the first charm that gives such a talisman");
  // The table and the level together: only the chosen table's charms count.
  // A talisman an early charm gives on one table and only a later charm on another.
  let split = null;
  for (const id of tal) {
    const a = TA[id], ts = Object.keys(a.tcw).map(Number);
    const first = t => a.tcw[t].findIndex(w => w > 0);
    const lo = ts.find(t => first(t) === 0), hi = ts.find(t => first(t) > 0);
    if (lo != null && hi != null) { split = { id, lo, hi, charm: first(hi) }; break; }
  }
  ok(split != null, "a talisman a Mystery Charm gives on one table and only a later charm on another");
  if (split) {
    const at = [[3, 0], [6, 0], [8, 0], [0, 6]][split.charm], below = { village: 3, port: 0 };
    ok(passes(split.id, Object.assign({ table: 0 }, below)) && passes(split.id, Object.assign({ table: split.lo }, below)), "it passes at the Mystery Charm's level on any table and on the early table");
    ok(!passes(split.id, Object.assign({ table: split.hi }, below)), "and fails there on the table where only the later charm gives it");
    ok(passes(split.id, { table: split.hi, village: at[0], port: at[1] }), "and passes on that table at the later charm's level");
    ok(passes(split.id, { table: split.hi, village: 1, port: 0, talismans: "user", mine: [split.id] }), "the hunter's own: whatever the table and the level");
  }
  // The solver, on its own, keeps to the same rule.
  for (const [village, port, table] of [[0, 0, 0], [2, 0, 0], [3, 0, 0], [5, 0, 7], [6, 0, 0], [0, 4, 12], [9, 5, 3], [9, 8, 0]]) {
    const q = Q3({ want: [[tree("Attack"), 10]], village, port, table });
    let n = 0, bad = 0;
    for (const r of SSSearch.search(DATA, q, { limit: 200 }, {})) {
      if (!r || !r.build.pieces.talisman) continue;
      n++;
      const a = TA[r.build.pieces.talisman.id], cw = table ? a.tcw[table] : a.cw;
      if (!cw || !cw.some((w, i) => w > 0 && port >= parseInt(CH.a[i][village], 13))) bad++;
    }
    ok(bad === 0 && (n > 0) === (village >= 3 || port >= 1), `the solver at Village ${village} / Port ${port}, table ${table}: ${n} talismans shown, ${bad} above the level`);
  }
}
done("test-engine");
