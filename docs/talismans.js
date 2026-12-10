// talismans.js — every talisman the game can give, as the sixth part of a
// set: SS_ARMOR.talisman[id] = { n, s, sk, tw, w, ... } in the shape of an
// armor piece (no defense, no resistances, any hunter, any quest level).
//
// talisman-engine.js is the MH3U Talisman Tables app's generator (the game's
// own charm generator and its 17 tables, read from the ROM); it rolls every
// charm from every point of every table. Here talismans with the same slots
// and skills are one record, whatever charm or rarity name they came with:
//   tw = { table number: ways }  the charm rolls on that table that give it
//   w                            the same over every table
// id = the slots and the two skills packed into one number (skills in rising
// tree order), so it stays the same while the game data does.
(function (g) {
  "use strict";
  const TAL = g.MH3U_TALISMAN, trees = g.SS_SKILLS.trees;
  const out = {};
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
          r: 0, c: 0, g: 0, s: row.slots, sk, res: [0, 0, 0, 0, 0], d: [0, 0], a: "0000000000", v: 0, h: 0, tw: {}, w: 0,
        };
      }
      const ways = row.ways.reduce((n, x) => n + x, 0);
      rec.tw[table.num] = (rec.tw[table.num] || 0) + ways;
      rec.w += ways;
    }
  }
  // The stand-ins for "any talisman with 1, 2 or 3 slots", used for its
  // slots alone: no skill, `any: 1`, and the ways of every talisman with
  // that many slots. (A real talisman with slots and no skill has the same
  // id and becomes the stand-in.)
  for (let s = 1; s <= 3; s++) {
    const id = ((((0 * 64 + 32) * 128 + 0) * 64 + 32) * 4) + s;
    const rec = { n: "Any Talisman", r: 0, c: 0, g: 0, s, sk: [], res: [0, 0, 0, 0, 0], d: [0, 0], a: "0000000000", v: 0, h: 0, tw: {}, w: 0, any: 1 };
    for (const key of Object.keys(out)) {
      const a = out[key];
      if (a.s !== s) continue;
      for (const t of Object.keys(a.tw)) rec.tw[t] = (rec.tw[t] || 0) + a.tw[t];
      rec.w += a.w;
    }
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
