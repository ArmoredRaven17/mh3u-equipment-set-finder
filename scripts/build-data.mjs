// build-data.mjs — builds docs/data/*.js for the MH3U Equipment Set Finder.
//
//   node scripts/build-data.mjs [--out <dir>] [--rom <dir>]
//
// SOURCE
//   mh-rom-tools/out/3u   armor.json, decorations.json, skills.json,
//                         quests.json, monsters.json, gathering.json — read
//                         from the US game. The source of every piece, slot
//                         count, skill point and skill step in the app.
//
// CHECKS (any failure stops the build, nothing is written)
//   - every tree but Torso Up has a ladder on the game's six steps, and
//     every step names a skill the bundle has;
//   - every piece and decoration names trees the bundle has;
//   - a Torso Up piece has no other skill.
// The report (docs/data/build-report.txt) lists what is assumed or unknown.
//
// ASSUMPTIONS about quest levels are listed at the top of ranks.mjs. One is
// applied here: a piece with a recipe and a material of no known source is
// uncertain, and is held to the first level of the rank its name's suffix
// marks (" S" or "+" High Rank, " X" or " Z" G Rank, any other Low Rank).
// A piece with no recipe (given to the hunter, not made) is marked u: 1 and
// allowed at every level; the page's "Uncraftable armor" choice decides
// whether such pieces are searched.
import { readFileSync, writeFileSync, mkdirSync } from "node:fs";
import { buildRanks, encode, withTop, firstVillage, firstPort, pieceLevel, ANYWHERE } from "./ranks.mjs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";

const ROOT = join(fileURLToPath(new URL(".", import.meta.url)), "..");
const arg = (name, dflt) => {
  const i = process.argv.indexOf(name);
  return i > 0 ? process.argv[i + 1] : dflt;
};
const OUT = arg("--out", join(ROOT, "docs", "data"));
const ROM = arg("--rom", "C:/Coding Repos/mh-rom-tools/out/3u");
// The talisman generator's tables (charms, skill lists, point ranges, slot
// odds), read from the ROM for the MH3U Talisman Tables app.
const TALISMANS = arg("--talismans", "C:/Coding Repos/mh3u-talisman-tables/docs/data.js");
const json = f => JSON.parse(readFileSync(join(ROM, f), "utf8"));

const romArmor = json("armor.json");
const romDecos = json("decorations.json");
const romSkills = json("skills.json");
const manifest = json("manifest.json");

const errors = [];
const report = [];
const norm = s => String(s).replace(/\s+/g, " ").trim();

// ---- skills -----------------------------------------------------------
// steps[tree] = the skill id at <=-20, <=-15, <=-10, >=10, >=15, >=20;
// active[tree] = [[points, name], ...] one entry per distinct skill, at the
// first total that gives it, highest first.
const STEP_AT = [-20, -15, -10, 10, 15, 20];
const torsoTree = romSkills.trees.find(t => t.name === "Torso Up");
if (!torsoTree || torsoTree.ladder.length) errors.push("Torso Up: not found, or it has a ladder");
const TORSO = torsoTree ? torsoTree.id : 0;
// MAX_ACTIVE: how many skills can be active at once. NOT READ from the game
// for MH3U; set high enough never to apply. (MHFU's is 6, read from its code.)
const skills = { TORSO, MAX_ACTIVE: 99, STEP_AT, trees: {}, steps: {}, names: {}, active: {}, cats: {} };
for (const s of romSkills.skills) skills.names[s.id] = norm(s.name);
const treeId = new Map();
for (const t of romSkills.trees) {
  const name = norm(t.name);
  if (treeId.has(name)) errors.push(`tree name twice: ${name}`);
  treeId.set(name, t.id);
  skills.trees[t.id] = name;
  if (t.id === TORSO) continue; // a flag, not a ladder
  const row = STEP_AT.map(() => 0);
  for (const l of t.ladder) {
    const k = STEP_AT.indexOf(l.points);
    if (k < 0) errors.push(`tree ${name}: a step at ${l.points}`);
    else if (!skills.names[l.skill]) errors.push(`tree ${name}: step ${l.points} names skill ${l.skill}, not in the bundle`);
    else row[k] = l.skill;
  }
  if (!row[3]) errors.push(`tree ${name}: no skill at +10`);
  skills.steps[t.id] = row;
  const lad = [];
  for (const k of [3, 4, 5]) if (row[k] && row[k] !== (k > 3 ? row[k - 1] : 0)) lad.push([STEP_AT[k], skills.names[row[k]]]);
  for (const k of [2, 1, 0]) if (row[k] && row[k] !== (k < 2 ? row[k + 1] : 0)) lad.push([STEP_AT[k], skills.names[row[k]]]);
  lad.sort((a, b) => b[0] - a[0]);
  skills.active[t.id] = lad;
}

// ---- armor ------------------------------------------------------------
const CLASS = { Both: 0, Blademaster: 1, Gunner: 2 };
const GENDER = { Both: 0, Male: 1, Female: 2 };
const armor = { head: {}, chest: {}, arms: {}, waist: {}, legs: {} };
const pieceMats = new Map();
const pieceRecipe = new Map(); // piece -> [[material, quantity], ...]
let nPieces = 0;
for (const e of romArmor) {
  const [slot, idStr] = e.id.split("-");
  const id = Number(idStr);
  const p = e.pieces[0];
  if (e.pieces.length !== 1 || !armor[slot]) { errors.push(`${e.id}: unexpected shape`); continue; }
  const name = norm(e.name);
  if (!name) { report.push(`skipped (no name): ${e.id}`); continue; }
  const sk = [];
  let torso = false;
  for (const [tn, pts] of p.skills) {
    const t = treeId.get(norm(tn));
    if (!t) { errors.push(`${e.id} ${name}: unknown tree ${tn}`); continue; }
    if (t === TORSO) { torso = true; continue; }
    sk.push([t, pts]);
  }
  if (torso && sk.length) errors.push(`${e.id} ${name}: Torso Up piece with other skills`);
  if (torso && slot === "chest") errors.push(`${e.id} ${name}: Torso Up on a chest piece`);
  if (!(p.slots >= 0 && p.slots <= 3)) errors.push(`${e.id} ${name}: slots ${p.slots}`);
  if (CLASS[e.class] === undefined || GENDER[e.gender] === undefined) errors.push(`${e.id}: class/gender ${e.class}/${e.gender}`);
  if (e.res.length !== 5) errors.push(`${e.id} ${name}: ${e.res.length} resistances`);
  const d = e.defense;
  armor[slot][id] = {
    n: name, r: e.rarity, c: CLASS[e.class], g: GENDER[e.gender], s: p.slots,
    sk, ...(torso ? { t: 1 } : {}), res: e.res, d: [d[0], d[d.length - 1]],
    ...(p.create.length ? {} : { u: 1 }), // u: no smithy recipe
  };
  pieceMats.set(armor[slot][id], p.create.map(m => m[0]));
  pieceRecipe.set(armor[slot][id], p.create);
  nPieces++;
}

// ---- when each piece can be made (see ranks.mjs) -----------------------
// a: ten base-13 digits, one per village level 0..9 (0 none, 1-5 Low Rank,
// 6-9 High Rank): the least port level (0 none, 1-2 Low Rank, 3-5 High Rank,
// 6-8 G Rank) that unlocks the piece at that village level; c = not at any
// port level. With both tracks finished (village 9, port 8) every piece is
// searched.
// An UNCERTAIN piece — it has a recipe, and at least one material with no
// known source — is also held to the floor of its name's suffix
// (ranks.mjs, pieceLevel and suffixFloor). A piece whose materials all have a source keeps
// its level; a piece with no recipe is allowed at every level.
const ranks = buildRanks(ROM);
// What counting the Arena quests' rewards changed, for the report.
const noArena = buildRanks(ROM, { arena: false });
const arenaNotes = { sourced: new Set(), changed: [] };
const rankNotes = { derived: 0, partial: 0, none: 0, unknown: new Map(), uncertain: 0, floors: {}, changed: [] };
// A level in words: the least pairs of village and port levels that open it.
const show = a => {
  const ways = [];
  let last = 99;
  for (let v = 0; v < a.length; v++) if (a[v] < last && a[v] <= 8) { last = a[v]; ways.push([v ? `Village ${v}` : "", a[v] ? `Port ${a[v]}` : ""].filter(Boolean).join(" with ") || "any level"); }
  return `${encode(withTop(a))} (${ways.join(", or ") || "never"})`;
};
for (const slot of Object.keys(armor)) for (const a of Object.values(armor[slot])) {
  const mats = pieceMats.get(a);
  const r = ranks.ofMaterials(mats);
  for (const u of r.unknown) rankNotes.unknown.set(u, (rankNotes.unknown.get(u) || 0) + 1);
  if (!mats.length || r.unknown.length === mats.length) rankNotes.none++;
  else if (r.unknown.length) rankNotes.partial++;
  else rankNotes.derived++;
  {
    const b = noArena.ofMaterials(mats);
    for (const u of b.unknown) if (!r.unknown.includes(u)) arenaNotes.sourced.add(u);
    if (encode(withTop(b.a)) !== encode(withTop(r.a))) arenaNotes.changed.push(`${a.n} [${slot}]: ${show(b.a)} -> ${show(r.a)}`);
  }
  const f = pieceLevel(a.n, r.a, mats.length, r.unknown.length), made = f.a;
  if (f.rank) {
    rankNotes.uncertain++;
    const n = rankNotes.floors[f.rank] || (rankNotes.floors[f.rank] = { uncertain: 0, changed: 0 });
    n.uncertain++;
    if (encode(withTop(made)) !== encode(withTop(r.a))) { n.changed++; rankNotes.changed.push(`${a.n} [${slot}, ${f.rank} floor]: ${show(r.a)} -> ${show(made)}`); }
  }
  a.a = encode(withTop(made));
  a.v = firstVillage(made); a.h = firstPort(made); // first level on each track alone, 0 = never
}

// ---- decorations ------------------------------------------------------
// Decoration recipes are not in the bundle ("decoration recipes" is in its
// notDecoded list), so no quest level is known for a decoration: every one
// is allowed at every level.
const decos = {};
for (const d of romDecos) {
  const sk = d.skills.map(([tn, pts]) => [treeId.get(norm(tn)), pts]);
  if (sk.some(x => !x[0] || x[0] === TORSO)) errors.push(`deco ${d.name}: bad tree`);
  if (!(d.slots >= 1 && d.slots <= 3)) errors.push(`deco ${d.name}: slots ${d.slots}`);
  if (decos[d.id]) errors.push(`deco id twice: ${d.id}`);
  decos[d.id] = { n: norm(d.name), s: d.slots, sk, a: encode(ANYWHERE) };
}

// ---- materials --------------------------------------------------------
// What each piece is made from at the smithy: materials[part][id] is a flat
// list of item index, quantity, item index, quantity ...; items[] holds the
// names. The page shows it on a result; the search does not read it.
const materials = { items: [] };
{
  const idx = new Map();
  for (const slot of Object.keys(armor)) {
    materials[slot] = {};
    for (const [id, a] of Object.entries(armor[slot])) {
      const rec = pieceRecipe.get(a);
      if (!rec || !rec.length) continue;
      const flat = [];
      for (const [n, q] of rec) {
        const name = norm(n);
        if (!name || !(q > 0)) errors.push(`${a.n}: material ${n} x${q}`);
        if (!idx.has(name)) { idx.set(name, materials.items.length); materials.items.push(name); }
        flat.push(idx.get(name), q);
      }
      materials[slot][id] = flat;
    }
  }
}

// ---- report and output ------------------------------------------------
const hash = Object.entries(manifest.rom)[0];
report.unshift(
  `ROM bundle made ${manifest.made}; ${hash[0]} ${String(hash[1]).slice(0, 16)}`,
  `armor pieces: ${nPieces} (ROM entries ${romArmor.length})`,
  `decorations: ${Object.keys(decos).length}`,
  `trees: ${Object.keys(skills.trees).length}; ladders: ${Object.keys(skills.active).length}; activated skills: ${Object.keys(skills.names).length}`,
  `quests counted: ${ranks.counted + ranks.arena} (Village and Port ${ranks.counted}; Arena, rewards only, ${ranks.arena}); small monsters (counted from each band's first level): ${ranks.smalls.length}`,
  `made-when (village / port): every material sourced ${rankNotes.derived}; some materials without a source ${rankNotes.partial}; no material sourced ${rankNotes.none}`,
  `pieces with no smithy recipe (marked u, allowed at every level; searched unless "Uncraftable armor" is off): ${Object.values(armor).reduce((n, t) => n + Object.values(t).filter(a => a.u).length, 0)}`,
  "",
  "-- Arena quests (owner, 2026-12-11: \"There might be a quest level value we can use potentially\") --",
  "An Arena quest's rewards count from the Port level equal to the quest's own star level; that the Arena opens with the Port's stars was not read from the game. Its rewards only: its monsters' carve and break tables and its map's gathering are not counted from it. This is applied before the suffix floor below.",
  `armor materials with no source before, sourced by this (${arenaNotes.sourced.size}): ${[...arenaNotes.sourced].map(n => `${n} (Port ${firstPort(ranks.regions.get(n))})`).join(", ")}`,
  `armor pieces whose level this alone changed, before the suffix floor: ${arenaNotes.changed.length}; old -> new, each as its made-when digits and the levels that open it`,
  ...arenaNotes.changed,
  "",
  "-- uncertain pieces: the suffix floor (owner's rule of 2026-12-11) --",
  "A piece that has a recipe and at least one material with no known source is uncertain. The owner, 2026-12-11: \"If we are uncertain, we can fallback to their suffix, set them to the minimal level for each rank.\" and \"a lot of the time anything like Jaggi is Low Rank, Jaggi S is High rank, and Jaggi X is G Rank\"; but \"Some armors are not in Low Rank ... And then some armors are only G Rank\", so a base name proves nothing. An uncertain piece is made at the level its sourced materials give AND at the first level of the rank its name ends in: \" S\" (or \"+\"; no name in this ROM ends in \"+\") High Rank, Village 6 stars or Port 3 stars; \" X\" or \" Z\" G Rank, Port 6 stars; any other name Low Rank, Village 1 star or Port 1 star (it only keeps the piece out of a search with no quest level). No other suffix or prefix is read (\" U\" counts as any other name). A piece whose materials all have a source keeps its level; a piece with no recipe is allowed at every level. With both tracks finished every piece is searched.",
  `uncertain pieces: ${rankNotes.uncertain} (${["Low Rank", "High Rank", "G Rank"].map(k => `${k} floor ${(rankNotes.floors[k] || { uncertain: 0 }).uncertain}`).join("; ")})`,
  `pieces whose level the floor changed: ${rankNotes.changed.length} (${["Low Rank", "High Rank", "G Rank"].map(k => `${k} floor ${(rankNotes.floors[k] || { changed: 0 }).changed}`).join("; ")}); old -> new, each as its made-when digits and the levels that open it`,
  ...rankNotes.changed,
  "",
  "-- the first level each charm is found at on one track alone (- = not on that track alone) --",
  "",
  "-- NOT READ FROM THE GAME --",
  "the limit on how many skills can be active at once (MAX_ACTIVE is set to 99, so it never applies)",
  "decoration recipes: every decoration is allowed at every quest level",
  "how often a talisman is given: the app orders talismans by the number of charm rolls that give them, every charm counted alike",
  "",
  `-- gathering tables with no listed quest of their rank on that map (${ranks.quiet.length}); counted from the first level of the rank --`,
  ...ranks.quiet,
  "",
  `-- monsters with reward tables but no counted quest (${ranks.noQuest.length}) --`, ...ranks.noQuest,
  "",
  `-- armor materials with no source in the bundle's quest, monster or gathering data (${rankNotes.unknown.size}); they do not hold a piece back by themselves (see the suffix floor above) --`,
  ...[...rankNotes.unknown].sort((x, y) => y[1] - x[1]).map(x => `${x[0]}: ${x[1]} pieces`),
  "",
);
if (errors.length) {
  console.error(`BUILD FAILED: ${errors.length} problem(s)`);
  for (const e of errors.slice(0, 80)) console.error("  " + e);
  process.exit(1);
}
mkdirSync(OUT, { recursive: true });
const emit = (file, name, obj) =>
  writeFileSync(join(OUT, file), `// Generated by scripts/build-data.mjs — do not edit.\n(typeof window !== "undefined" ? window : globalThis).${name} = ${JSON.stringify(obj)};\n`);
emit("skills.js", "SS_SKILLS", skills);
emit("armor.js", "SS_ARMOR", armor);
emit("decos.js", "SS_DECOS", decos);
emit("materials.js", "SS_MATERIALS", materials);
{
  const src = readFileSync(TALISMANS, "utf8"), mark = "window.MH3U_TALISMAN_DATA = ";
  const at = src.indexOf(mark);
  if (at < 0) { console.error("BUILD FAILED: the talisman data file has changed shape"); process.exit(1); }
  const tal = JSON.parse(src.slice(at + mark.length).trim().replace(/;$/, ""));
  for (const c of tal.charms) for (const e of c.skill1.concat(c.skill2)) if (!skills.trees[e[0]] || e[0] === TORSO) { console.error(`BUILD FAILED: talisman skill ${e[0]} is not a tree`); process.exit(1); }
  for (const [id, name] of Object.entries(tal.trees)) if (skills.trees[id] !== norm(name)) { console.error(`BUILD FAILED: talisman tree ${id} is ${name}, the bundle has ${skills.trees[id]}`); process.exit(1); }
  emit("talismans.js", "MH3U_TALISMAN_DATA", tal);
  // From which quest level each charm can be got (ranks.mjs): a talisman is
  // searched once a charm that can turn into it is available.
  const charms = { names: [], a: [] }, rows = [];
  for (const c of tal.charms) {
    const r = ranks.regions.get(norm(c.name));
    if (!r) { console.error(`BUILD FAILED: no source found for ${c.name}`); process.exit(1); }
    // The Arena assumption must not move a charm.
    const was = noArena.regions.get(norm(c.name));
    if (!was || encode(was) !== encode(r)) { console.error(`BUILD FAILED: counting the Arena quests changes the level of ${c.name}`); process.exit(1); }
    charms.names.push(norm(c.name)); charms.a.push(encode(r));
    rows.push(`${norm(c.name)}: Village ${firstVillage(r) || "-"}, Port ${firstPort(r) || "-"}`);
  }
  report.splice(report.indexOf("-- the first level each charm is found at on one track alone (- = not on that track alone) --") + 1, 0, ...rows);
  emit("charms.js", "SS_CHARMS", charms);
}
writeFileSync(join(OUT, "build-report.txt"), report.join("\n") + "\n");
console.log(report.slice(0, 6).join("\n"));
console.log(`written to ${OUT}`);
