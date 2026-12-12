// talismans.js — every talisman the game can give, as the sixth part of a
// set: SS_ARMOR.talisman[id] = { n, s, sk, tw, w, ... } in the shape of an
// armor piece (no defense, no resistances, any hunter).
//
// talisman-engine.js is the MH3U Talisman Tables app's generator (the game's
// own charm generator and its 17 tables, read from the ROM); it rolls every
// charm from every point of every table. Here talismans with the same slots
// and skills are one record, whatever charm or rarity name they came with:
//   tw = { table number: ways }  the charm rolls on that table that give it
//   w                            the same over every table
//   tcw = { table number: [ways from a Mystery, a Shining, a Timeworn, an
//           Enduring Charm] }      the same rolls, per charm
//   cw                           the ways per charm over every table
//   ca = the made-when string of each charm (data/charms.js)
//   a  = the made-when string of the talisman: available once any charm
//        that can turn into it (on any table) is
// With a table chosen, a talisman is available once a charm that gives it
// on that table is: tcw[table] against ca (engine.js and search.js).
// id = the slots and the two skills packed into one number (skills in rising
// tree order), so it stays the same while the game data does.
(function (g) {
  "use strict";
  const TAL = g.MH3U_TALISMAN, trees = g.SS_SKILLS.trees;
  const out = {};
  const CA = g.SS_CHARMS.a;
  if (CA.length !== TAL.data.charms.length || TAL.data.charms.some((c, i) => c.name !== g.SS_CHARMS.names[i])) throw new Error("data/charms.js does not match the talisman data");
  // Available where either string is: the lesser digit at each village level.
  const either = (x, y) => Array.from(x, (c, i) => (parseInt(c, 13) <= parseInt(y[i], 13) ? c : y[i])).join("");
  const NEVER = "cccccccccc";
  const levelOf = cw => cw.reduce((a, w, i) => (w ? either(a, CA[i]) : a), NEVER);
  const addWays = (rec, t, ways) => {
    const row = rec.tcw[t] || (rec.tcw[t] = CA.map(() => 0));
    ways.forEach((x, i) => { row[i] += x; rec.cw[i] += x; });
  };
  for (const table of TAL.TABLES) {
    for (const row of table.rows) {
      const sk = [];
      if (row.id1) sk.push([row.id1, row.p1]);
      if (row.id2) sk.push([row.id2, row.p2]);
      if (!sk.length && !row.slots) continue; // nothing on it
      sk.sort((a, b) => a[0] - b[0]);
      const a = sk[0] || [0, 0], b = sk[1] || [0, 0];
      const id = ((((a[0] * 64 + (a[1] + 32)) * 128 + b[0]) * 64 + (b[1] + 32)) * 4) + row.slots;
      let rec = out[id];
      if (!rec) {
        const shown = sk.slice().sort((x, y) => (y[1] - x[1]) || (x[0] - y[0]));
        rec = out[id] = {
          n: "Talisman" + (shown.length ? ": " + shown.map(([t, p]) => `${trees[t]} ${p > 0 ? "+" : ""}${p}`).join(", ") : ""),
          r: 0, c: 0, g: 0, s: row.slots, sk, res: [0, 0, 0, 0, 0], d: [0, 0], a: NEVER, v: 0, h: 0, tw: {}, w: 0, tcw: {}, cw: CA.map(() => 0), ca: CA,
        };
      }
      const ways = row.ways.reduce((n, x) => n + x, 0);
      rec.tw[table.num] = (rec.tw[table.num] || 0) + ways;
      rec.w += ways;
      addWays(rec, table.num, row.ways);
    }
  }
  for (const key of Object.keys(out)) out[key].a = levelOf(out[key].cw);
  // The stand-ins for "any talisman with 1, 2 or 3 slots", used for its
  // slots alone: no skill, `any: 1`, and the ways of every talisman with
  // that many slots. (A real talisman with slots and no skill has the same
  // id and becomes the stand-in.)
  for (let s = 1; s <= 3; s++) {
    const id = ((((0 * 64 + 32) * 128 + 0) * 64 + 32) * 4) + s;
    const rec = { n: "Any Talisman", r: 0, c: 0, g: 0, s, sk: [], res: [0, 0, 0, 0, 0], d: [0, 0], a: NEVER, v: 0, h: 0, tw: {}, w: 0, any: 1, tcw: {}, cw: CA.map(() => 0), ca: CA };
    for (const key of Object.keys(out)) {
      const a = out[key];
      if (a.s !== s) continue;
      for (const t of Object.keys(a.tw)) rec.tw[t] = (rec.tw[t] || 0) + a.tw[t];
      rec.w += a.w;
      for (const t of Object.keys(a.tcw)) addWays(rec, t, a.tcw[t]);
    }
    rec.a = levelOf(rec.cw);
    if (rec.w) out[id] = rec;
  }
  g.SS_ARMOR.talisman = out;
  // The id of a talisman from its skills ([[tree, points], ...], at most two) and slots.
  g.SS_TALISMAN_ID = (sk, slots) => {
    const s = sk.slice().sort((x, y) => x[0] - y[0]), a = s[0] || [0, 0], b = s[1] || [0, 0];
    return ((((a[0] * 64 + (a[1] + 32)) * 128 + b[0]) * 64 + (b[1] + 32)) * 4) + slots;
  };
  // The trees a talisman can carry and the range of points on each.
  const range = {};
  for (const key of Object.keys(out)) for (const [t, p] of out[key].sk) {
    const r = range[t] || (range[t] = [p, p]);
    if (p < r[0]) r[0] = p; if (p > r[1]) r[1] = p;
  }
  g.SS_TALISMAN_RANGE = range;
  g.SS_TABLES = TAL.TABLES.map(t => t.num);
})(typeof window !== "undefined" ? window : globalThis);
