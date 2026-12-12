#!/usr/bin/env node
// The Scourge Survival Compendium: the game's data as a page. Its first section
// is the Weapon Recipe Tree, base weapons and recipes filterable by race.
//
//   npm run compendium [-- --port 8080]      then open http://localhost:8080
//
// Needs ffmpeg for the icons and a local Warcraft III install for the game's
// own icons and tables (WC3_DIR overrides where it is looked for).
//
// What you write from the page (ideas, rework and done marks) and the icon
// cache stay in compendium/local/, which is not committed.
//
// Every request re-reads the source, so the page always reflects the current
// code and map; the page also reloads itself when src/ or the map changes.
//   - base weapons: the Weapons/*/index.ts barrels
//   - recipes: src/Vehicles/WeaponUpgradeRecipes.ts; names, icons and shop
//     tooltips from the map's item object data + war3map.wts. A recipe with an
//     empty `recipe` array is listed at the top as missing its ingredients
//   - missing: every pair of base weapons of the same rarity a race could own
//     without a recipe. Recipes combine two weapons of the same rarity; older
//     recipes and ideas across rarities still show, flagged as cross-tier
//   - ideas: example recipes for missing pairs, several per pair, kept in
//     compendium/local/ideas.json and edited from the page (or by hand:
//     `recipe` takes weapon ids, class names or names). An idea whose
//     pair has a real recipe still shows, in a row after that recipe; one
//     with that recipe's name (the idea got made) is struck through. `notes` are internal, never shown as the
//     item's tooltip.
//   - base weapon ideas: entries with `"type": "weapon"` (name, rarity, races,
//     icon, description, notes) in the same file. They take part in pairs
//     like real weapons, and recipe ideas refer to them by their id or name.
//     Once a real weapon with the same name exists, the idea is hidden and
//     recipe ideas that used it move over to the real weapon.
//   - calculated damage: compendium/formulas.json has a formula per
//     weapon/recipe made of parts {label, damage, every | dps, hits, spread,
//     uptime, typical, air, ground, area} whose numbers are expressions over the game data:
//     U('u00L').damage / .cooldown / .dps (a unit's attack, U(id, 2) its 2nd
//     weapon; .base its base damage without the dice; .splashFull / .splashMedium / .splashSmall its splash areas and
//     .splashMediumFactor / .splashSmallFactor their damage factors) and
//     A('A00B', 'Osh1') (an ability field at level 1), read from
//     the game's tables (CASC) and the map's object data on every request.
//     C is the weapon's own `cooldown` (its class's field), so a part that runs
//     once a cooldown follows it (`"every": "C"`, `"uptime": "6 / C"`).
//     Single-target DPS = damage * hits / every * uptime, max = with spread
//     (hits across all enemies), typical = with `typical` (how many enemies a
//     shot damages on average, misses counted; defaults to hits; for dps
//     parts how many enemies are in it). Typical is the main number. A part's
//     `distance` (expected distance to its target) is `D` in its expressions,
//     for damage that depends on it (the long rifle's). A part's `falloff` (how much
//     less each further target takes, Chain Lightning's Ocl3) makes its counts
//     targets in a chain. `air: false` is a ground-only part and `ground: false`
//     an air-only one, left out of the main number. `heal: true` is a part that
//     heals the player's units instead of damaging enemies: the same fields (its counts
//     are units healed, `typical` on average with the time nobody is hurt counted),
//     summed apart as healing per second, which the page adds to the damage at 1 for 1;
//     `L` in its expressions is the hero life (2000) a percent heal is worked out for.
//     `instead: true` is damage a weapon only deals when its other parts have nothing
//     to do (Holy Light burning an undead enemy with nobody hurt): the tooltip and the
//     bars show it, no DPS number counts it.
//     Before armor. `--stamp-formulas` records the
//     weapon files' hashes; a formula is flagged once its weapon's code changes.
//   - cost: base weapons their price, recipes the sum of their ingredients'
//   - rarity borders: the textures the upgrade UI lays over an icon by rarity,
//     read from src/Game/VehicleUpgradeSystem.ts; base weapons and weapon ideas
//     wear them on the page too (recipes have no rarity, in game or here)
//   - rework marks: compendium/local/rework.json, { "<item id>": "note" },
//     set and cleared from the page (the ⚑ column, or Alt-click an item)
//   - done marks: compendium/local/done.json, { "<item id>": true }, for
//     items you are happy with, toggled from the page (their ✓). An item is
//     either done or marked for a rework: setting one clears the other.
// Race rules mirror the game: a weapon with no `race` is shared, a recipe is
// available to a race when all of its ingredients are.
// The page itself is compendium/index.html, read on every request.
// Icons come from the map folder or the local WC3 install (CASC), decoded with
// ffmpeg and cached in compendium/local/cache/.
//
// Imported as a module (instead of run), it starts nothing: buildData() and
// readMarks() are there for scripts of your own.

import fs from "node:fs";
import http from "node:http";
import path from "node:path";
import zlib from "node:zlib";
import crypto from "node:crypto";
import { execFile } from "node:child_process";
import { fileURLToPath } from "node:url";

const HERE = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(HERE, "..");
const SRC = path.join(ROOT, "src");
const MAP = path.resolve(
  ROOT,
  process.env.PROJECT_MAPPATH ??
    JSON.parse(fs.readFileSync(path.join(ROOT, "project-config.json"), "utf8"))
      .mapPath,
);
const PAGE = path.join(HERE, "index.html");
const FORMULAS = path.join(HERE, "formulas.json");
// Not committed: what the page writes, and the decoded icons
const LOCAL = path.join(HERE, "local");
const CACHE = path.join(LOCAL, "cache");
const EXAMPLES = path.join(LOCAL, "ideas.json");
// Weapons and recipes marked as needing a rework: { "<item id>": "note" }
export const REWORK = path.join(LOCAL, "rework.json");
// Weapons and recipes you are happy with: { "<item id>": true }
export const DONE = path.join(LOCAL, "done.json");
const WC3_DIR =
  process.env.WC3_DIR ??
  {
    win32: "C:/Program Files (x86)/Warcraft III",
    darwin: "/Applications/Warcraft III",
  }[process.platform] ??
  path.join(
    process.env.HOME ?? "",
    "Games/battlenet/pfx/drive_c/Program Files (x86)/Warcraft III",
  );

const RARITIES = ["Common", "Uncommon", "Rare", "Legendary"];
const RACES = {
  HUMAN: "Human",
  ORC: "Orc",
  UNDEAD: "Undead",
  NIGHT_ELF: "Night Elf",
};

// ---------------------------------------------------------------- source

const read = (p) => fs.readFileSync(p, "utf8");
const rel = (p) => path.relative(ROOT, p);

function field(src, name) {
  const m = new RegExp(
    String.raw`public\s+(?:override\s+)?readonly\s+` +
      name +
      String.raw`\b[^=]*=\s*([\s\S]*?);\n`,
  ).exec(src);
  return m ? m[1].trim() : null;
}
const fourccs = (expr) =>
  [...(expr ?? "").matchAll(/FourCC\("(\w{4})"\)/g)].map((m) => m[1]);
const literal = (expr) =>
  /^["`]([\s\S]*)["`]$/.exec((expr ?? "").trim())?.[1] ?? null;
const splitCamel = (s) => s.replace(/(?<=[a-z])(?=[A-Z])/g, " ");

function parseWeapons(warnings) {
  const base = path.join(SRC, "Vehicles", "Upgrades", "Weapons");
  const weapons = [];
  const exported = new Set();
  for (const dir of fs.readdirSync(base).sort()) {
    const index = path.join(base, dir, "index.ts");
    if (!fs.existsSync(index)) continue;
    for (const [, mod] of read(index).matchAll(/from\s+"\.\/(\w+)"/g)) {
      const file = path.join(base, dir, mod + ".ts");
      exported.add(file);
      const src = read(file);
      const cls = /export class (\w+) extends WeaponUpgrade\b/.exec(src)?.[1];
      if (!cls) continue;
      const name = literal(field(src, "name"));
      const rarity = /VehicleUpgradeRarity\.(\w+)/.exec(
        field(src, "rarity") ?? "",
      )?.[1];
      const races = [
        ...((field(src, "race") ?? "") + (field(src, "races") ?? "")).matchAll(
          /Race\.(\w+)/g,
        ),
      ].map((m) => RACES[m[1]] ?? m[1]);
      weapons.push({
        id: fourccs(field(src, "itemTypeId"))[0] ?? cls,
        cls,
        name: name ?? splitCamel(cls),
        rarity: rarity ? rarity[0] + rarity.slice(1).toLowerCase() : "Common",
        races,
        icon: literal(field(src, "icon")),
        cost: Number(field(src, "cost")) || 0,
        cooldown: Number(field(src, "cooldown")),
        description:
          /description\s*=\s*\([^)]*\)\s*=>\s*`([\s\S]*?)`;/
            .exec(src)?.[1]
            .trim() ?? "",
        file: rel(file),
      });
    }
    for (const f of fs.readdirSync(path.join(base, dir)))
      if (
        f.endsWith(".ts") &&
        f !== "index.ts" &&
        !exported.has(path.join(base, dir, f))
      )
        warnings.push(
          `${rel(path.join(base, dir, f))} is not exported from its index.ts`,
        );
  }
  return weapons;
}

function parseRecipes(warnings) {
  const registryFile = path.join(SRC, "Vehicles", "WeaponUpgradeRecipes.ts");
  const registry = read(registryFile);
  const imports = Object.fromEntries(
    [
      ...registry.matchAll(/import\s*\{\s*(\w+)\s*\}\s*from\s*"\.\/([\w/]+)"/g),
    ].map((m) => [m[1], m[2]]),
  );
  // Recipes imported as a namespace from a barrel (import * as Recipes from
  // "./Upgrades/Recipes/index"): each class is in one of its export * files
  for (const [, ns, barrel] of registry.matchAll(
    /import\s*\*\s*as\s+(\w+)\s+from\s*"\.\/([\w/]+)"/g,
  )) {
    const barrelDir = path.dirname(path.join(SRC, "Vehicles", barrel));
    for (const [, f] of read(
      path.join(SRC, "Vehicles", barrel + ".ts"),
    ).matchAll(/export\s*\*\s*from\s*"\.\/(\w+)"/g)) {
      const cls = read(path.join(barrelDir, f + ".ts")).match(
        /export\s+class\s+(\w+)/,
      )?.[1];
      if (cls)
        imports[`${ns}.${cls}`] = path.relative(
          path.join(SRC, "Vehicles"),
          path.join(barrelDir, f),
        );
    }
  }
  const body = registry.slice(registry.indexOf("weaponRecipes"));
  const recipes = [];
  const registered = new Set();
  for (const [, ref] of body.matchAll(/new\s+([\w.]+)\(\)/g)) {
    const cls = ref.split(".").pop();
    if (!imports[cls] && imports[ref]) imports[cls] = imports[ref];
    if (!imports[cls]) {
      warnings.push(`${cls} is registered but its import was not found`);
      continue;
    }
    const file = path.join(SRC, "Vehicles", imports[cls] + ".ts");
    registered.add(file);
    const src = read(file);
    recipes.push({
      cls,
      id: fourccs(field(src, "itemTypeId"))[0],
      merchant: fourccs(field(src, "merchantItemTypeId"))[0] ?? null,
      recipe: fourccs(field(src, "recipe")),
      cooldown: Number(field(src, "cooldown")),
      name: splitCamel(cls),
      file: rel(file),
    });
  }
  const dir = path.join(SRC, "Vehicles", "Upgrades", "Recipes");
  for (const f of fs.readdirSync(dir))
    if (
      f.endsWith(".ts") &&
      f !== "index.ts" &&
      !registered.has(path.join(dir, f))
    )
      warnings.push(
        `${rel(path.join(dir, f))} is not registered in WeaponUpgradeRecipes.ts`,
      );
  return recipes;
}

// The rarity borders the upgrade UI lays over an icon, by rarity: the
// `let borderIcon = "..."` default (Common) and the `case
// VehicleUpgradeRarity.X: borderIcon = "..."` branches of getUpgradeData
function parseRarityBorders(warnings) {
  const file = path.join(SRC, "Game", "VehicleUpgradeSystem.ts");
  const src = read(file);
  const title = (s) => s[0] + s.slice(1).toLowerCase();
  const borders = {};
  const fallback = /let\s+borderIcon\s*=\s*"([^"]+)"/.exec(src)?.[1];
  for (const [, rarity, texture] of src.matchAll(
    /case\s+VehicleUpgradeRarity\.(\w+)\s*:\s*borderIcon\s*=\s*"([^"]+)"/g,
  ))
    borders[title(rarity)] = texture;
  for (const rarity of RARITIES) {
    borders[rarity] ??= fallback;
    if (!borders[rarity])
      warnings.push(`${rel(file)}: no border texture found for ${rarity}`);
  }
  return borders;
}

// ---------------------------------------------------------------- map

function loadWts() {
  const strings = new Map();
  const re = /STRING (\d+)\r?\n(?:\/\/.*\r?\n)?\{\r?\n([\s\S]*?)\r?\n\}/g;
  for (const m of read(path.join(MAP, "war3map.wts")).matchAll(re))
    strings.set(Number(m[1]), m[2].replace(/\r\n/g, "\n"));
  return strings;
}

// String fields of custom items (war3map.w3t + war3mapSkin.w3t, v2/v3), TRIGSTRs resolved
function customItems() {
  const wts = loadWts();
  const items = {};
  for (const name of ["war3map.w3t", "war3mapSkin.w3t"]) {
    const file = path.join(MAP, name);
    if (!fs.existsSync(file)) continue;
    const b = fs.readFileSync(file);
    let p = 0;
    const i32 = () => ((p += 4), b.readInt32LE(p - 4));
    const id = () => ((p += 4), b.toString("latin1", p - 4, p));
    const version = i32();
    for (let t = 0; t < 2; t++)
      for (let o = 0, on = i32(); o < on; o++) {
        const _old = id(),
          key = id();
        const obj = t === 1 ? (items[key] ??= {}) : {};
        for (let s = 0, sn = version === 3 ? i32() : 1; s < sn; s++) {
          if (version === 3) i32();
          for (let m = 0, mn = i32(); m < mn; m++) {
            const fid = id(),
              type = i32();
            let value;
            if (type === 3) {
              const e = b.indexOf(0, p);
              value = b.toString("utf8", p, e);
              p = e + 1;
              const ref = /^TRIGSTR_(\d+)$/.exec(value);
              if (ref) value = wts.get(Number(ref[1])) ?? value;
            } else {
              value = type === 0 ? b.readInt32LE(p) : b.readFloatLE(p);
              p += 4;
            }
            id();
            obj[fid] = value;
          }
        }
      }
  }
  return items;
}

// ---------------------------------------------------------------- ideas

const pairKey = (ids) => [...ids].sort().join("+");

function readExamples() {
  if (!fs.existsSync(EXAMPLES)) return [];
  const json = JSON.parse(read(EXAMPLES));
  return Array.isArray(json) ? json : [];
}
function writeExamples(list) {
  fs.mkdirSync(LOCAL, { recursive: true });
  fs.writeFileSync(EXAMPLES, JSON.stringify(list, null, 2) + "\n");
}
// Hand-written entries may lack an id; they are addressed by position until saved
const exampleId = (e, i) => e.id ?? `#${i}`;

function buildExamples(weapons, recipes, warnings) {
  const lookup = new Map();
  for (const w of weapons)
    for (const k of [w.id, w.cls, w.name]) lookup.set(k.toLowerCase(), w.id);
  // Ideas for a pair that has a recipe stay, and show next to it; one with that recipe's
  // name got made, and is flagged `made` (shown struck through, so it can be removed)
  const real = new Set(
    recipes.map((r) => `${pairKey(r.recipe)}|${r.name.toLowerCase()}`),
  );
  let list;
  try {
    list = readExamples();
  } catch (e) {
    warnings.push(`${rel(EXAMPLES)}: ${e.message}`);
    return { examples: [], weaponIdeas: [], madeWeaponIdeas: [] };
  }
  const examples = [];
  const weaponIdeas = [];
  // Weapon ideas a real weapon has the name of: not in the tree (the weapon is), listed
  // apart so they can be removed
  const madeWeaponIdeas = [];
  // Weapon ideas first, so recipe ideas can use them
  list.forEach((e, i) => {
    if (e.type !== "weapon") return;
    const id = exampleId(e, i);
    const name = e.name || "Unnamed weapon";
    const implemented = lookup.get(name.toLowerCase());
    if (implemented) {
      lookup.set(id.toLowerCase(), implemented);
      madeWeaponIdeas.push({
        id,
        idea: true,
        made: true,
        implemented,
        name,
        rarity: RARITIES.includes(e.rarity) ? e.rarity : "Common",
        races: e.races ?? [],
        icon: e.icon || null,
        description: e.description ?? "",
        notes: e.notes ?? "",
        // Recipe ideas that name it by its idea id: they lose that ingredient if it is deleted
        usedBy: list
          .filter(
            (x) =>
              x.type !== "weapon" &&
              (x.recipe ?? []).some(
                (r) => String(r).toLowerCase() === id.toLowerCase(),
              ),
          )
          .map((x) => x.name || "Unnamed idea"),
      });
      return;
    }
    const races = (e.races ?? []).filter((r) =>
      Object.values(RACES).includes(r),
    );
    if (races.length !== (e.races ?? []).length)
      warnings.push(
        `Weapon idea "${name}" has unknown races: ${e.races.join(", ")}`,
      );
    weaponIdeas.push({
      id,
      idea: true,
      cls: null,
      name,
      rarity: RARITIES.includes(e.rarity) ? e.rarity : "Common",
      races,
      icon: e.icon || null,
      cost: 0,
      description: e.description ?? "",
      notes: e.notes ?? "",
      file: rel(EXAMPLES),
    });
    lookup.set(id.toLowerCase(), id);
    lookup.set(name.toLowerCase(), id);
  });
  list.forEach((e, i) => {
    if (e.type === "weapon") return;
    const ids = (e.recipe ?? []).map((x) =>
      lookup.get(String(x).toLowerCase()),
    );
    if (ids.length !== 2 || ids.includes(undefined)) {
      warnings.push(
        `Example "${e.name}" has unknown ingredients: ${(e.recipe ?? []).join(" + ")}`,
      );
      return;
    }
    const made = real.has(`${pairKey(ids)}|${(e.name ?? "").toLowerCase()}`);
    examples.push({
      made,
      id: exampleId(e, i),
      recipe: ids,
      name: e.name || "Unnamed idea",
      description: e.description ?? "",
      icon: e.icon || null,
      notes: e.notes ?? "",
    });
  });
  return { examples, weaponIdeas, madeWeaponIdeas };
}

async function body(req) {
  const chunks = [];
  for await (const c of req) chunks.push(c);
  return chunks.length
    ? JSON.parse(Buffer.concat(chunks).toString("utf8"))
    : {};
}

// POST /examples adds, PUT/DELETE /examples/<id> edits or removes
function editExamples(method, id, input) {
  const list = readExamples();
  const clean = () => {
    if (input.type === "weapon") {
      const name = String(input.name ?? "").trim();
      if (!name) throw new Error("name is required");
      if (!RARITIES.includes(input.rarity))
        throw new Error(`unknown rarity ${input.rarity}`);
      const races = Array.isArray(input.races) ? input.races : [];
      const unknown = races.filter((r) => !Object.values(RACES).includes(r));
      if (unknown.length)
        throw new Error(`unknown races: ${unknown.join(", ")}`);
      const e = { type: "weapon", name, rarity: input.rarity, races };
      if (input.description?.trim()) e.description = input.description.trim();
      if (input.icon?.trim()) e.icon = input.icon.trim();
      if (input.notes?.trim()) e.notes = input.notes.trim();
      return e;
    }
    const recipe = input.recipe;
    if (!Array.isArray(recipe) || recipe.length !== 2)
      throw new Error("recipe needs two weapons");
    const name = String(input.name ?? "").trim();
    if (!name) throw new Error("name is required");
    const e = { recipe, name };
    if (input.description?.trim()) e.description = input.description.trim();
    if (input.icon?.trim()) e.icon = input.icon.trim();
    if (input.notes?.trim()) e.notes = input.notes.trim();
    return e;
  };
  if (method === "POST") {
    list.push({ id: crypto.randomBytes(4).toString("hex"), ...clean() });
  } else {
    const i = list.findIndex((e, n) => exampleId(e, n) === id);
    if (i < 0) throw new Error(`example ${id} not found`);
    if (method === "PUT")
      list[i] = {
        id: list[i].id ?? crypto.randomBytes(4).toString("hex"),
        ...clean(),
      };
    else if (method === "DELETE") list.splice(i, 1);
    else throw new Error(`${method} not allowed`);
  }
  writeExamples(list);
}

// ---------------------------------------------------------------- data

export function buildData() {
  const warnings = [];
  const weapons = parseWeapons(warnings);
  const names = new Map(weapons.map((w) => [w.id, w.name]));
  // A recipe being moved can be left with one ingredient for a while: the page
  // shows it under that one, flagged. One with none yet is listed at the top of
  // the page as missing its ingredients. Three can't be placed, so those are
  // left out until it has two
  const recipes = parseRecipes(warnings).filter((r) => {
    if (r.recipe.length <= 2) return true;
    const list =
      r.recipe.map((id) => names.get(id) ?? id).join(" + ") || "nothing";
    warnings.push(
      `${r.cls} needs two ingredients but has ${r.recipe.length} (${list}); left out of the tree`,
    );
    return false;
  });
  const items = customItems();
  const byId = new Set(weapons.map((w) => w.id));
  for (const r of recipes) {
    const it = items[r.id] ?? {},
      shop = items[r.merchant] ?? {};
    if (!items[r.id])
      warnings.push(`${r.cls}: item ${r.id} not found in the map`);
    r.name = it.unam || r.name;
    r.icon = it.iico || shop.iico || null;
    r.description = shop.utub || it.utub || it.ides || "";
    const unknown = r.recipe.filter((i) => !byId.has(i));
    if (unknown.length)
      warnings.push(
        `${r.cls} uses ingredients that are not base weapons: ${unknown.join(", ")}`,
      );
  }
  const costs = Object.fromEntries(weapons.map((w) => [w.id, w.cost]));
  for (const r of recipes)
    r.cost = r.recipe.reduce((sum, id) => sum + (costs[id] ?? 0), 0);
  const { examples, weaponIdeas, madeWeaponIdeas } = buildExamples(
    weapons,
    recipes,
    warnings,
  );
  const formulas = readFormulas();
  const calculated = {};
  for (const item of [...weapons, ...recipes]) {
    const formula = formulas[item.id];
    if (!formula) continue;
    try {
      calculated[item.id] = {
        ...calculate(formula, item.cooldown),
        stale: formula.hash != null && formula.hash !== hashFile(item.file),
      };
    } catch (e) {
      calculated[item.id] = { error: e.message };
      warnings.push(`Formula for ${item.name ?? item.cls}: ${e.message}`);
    }
  }
  return {
    races: Object.values(RACES),
    rarities: RARITIES,
    borders: parseRarityBorders(warnings),
    weapons: [...weapons, ...weaponIdeas],
    recipes,
    examples,
    madeWeaponIdeas,
    heroLife: HERO_LIFE,
    calculated,
    rework: readMarks(REWORK, warnings),
    done: readMarks(DONE, warnings),
    warnings,
  };
}

export function readMarks(file, warnings) {
  if (!fs.existsSync(file)) return {};
  try {
    return JSON.parse(read(file));
  } catch (e) {
    warnings?.push(`${rel(file)}: ${e.message}`);
    return {};
  }
}

function writeMarks(file, marks) {
  const sorted = Object.fromEntries(
    Object.entries(marks).sort(([a], [b]) => a.localeCompare(b)),
  );
  fs.mkdirSync(path.dirname(file), { recursive: true });
  fs.writeFileSync(file, JSON.stringify(sorted, null, 2) + "\n");
}

// PUT sets an item's mark to the value, DELETE removes it. An item is either done or
// marked for a rework, so setting one clears the other.
function editMark(file, otherFile, method, id, value) {
  if (!/^[A-Za-z0-9]{4}$/.test(id)) throw new Error(`bad item id ${id}`);
  if (method !== "PUT" && method !== "DELETE")
    throw new Error(`${method} not allowed`);
  const marks = readMarks(file);
  if (method === "PUT") {
    marks[id] = value;
    const other = readMarks(otherFile);
    if (id in other) {
      delete other[id];
      writeMarks(otherFile, other);
    }
  } else delete marks[id];
  writeMarks(file, marks);
}

// ---------------------------------------------------------------- icons

let mapFiles = null;
function mapFile(relPath) {
  if (!mapFiles) {
    mapFiles = new Map();
    const walk = (d) => {
      for (const e of fs.readdirSync(d, { withFileTypes: true })) {
        const p = path.join(d, e.name);
        if (e.isDirectory()) walk(p);
        else
          mapFiles.set(
            path.relative(MAP, p).replaceAll("\\", "/").toLowerCase(),
            p,
          );
      }
    };
    walk(MAP);
  }
  return mapFiles.get(relPath);
}

// Read-only CASC reader for the game files, loaded on first use
let casc = null;
function loadCasc() {
  if (casc) return casc;
  const W = path.join(WC3_DIR, "Data");
  const lines = read(path.join(WC3_DIR, ".build.info")).split(/\r?\n/);
  const cols = lines[0].split("|").map((c) => c.split("!")[0]);
  const active = lines
    .slice(1)
    .map((l) => Object.fromEntries(l.split("|").map((v, i) => [cols[i], v])))
    .find((r) => r.Active === "1");
  if (!active) throw new Error("no active build in .build.info");
  const cfg = (key) => {
    const d = {};
    for (const line of read(
      path.join(W, "config", key.slice(0, 2), key.slice(2, 4), key),
    ).split("\n")) {
      const i = line.indexOf(" = ");
      if (i > 0)
        d[line.slice(0, i).trim()] = line
          .slice(i + 3)
          .trim()
          .split(/\s+/);
    }
    return d;
  };
  const latest = {};
  for (const f of fs.readdirSync(path.join(W, "data")))
    if (f.endsWith(".idx")) {
      const bucket = f.slice(0, 2),
        v = parseInt(f.slice(2, 10), 16);
      if (!latest[bucket] || v > latest[bucket][0]) latest[bucket] = [v, f];
    }
  const idx = new Map();
  for (const [, f] of Object.values(latest)) {
    const b = fs.readFileSync(path.join(W, "data", f));
    let p = (8 + b.readUInt32LE(0) + 15) & ~15;
    const size = b.readUInt32LE(p);
    p += 8;
    for (let i = 0; i < size / 18; i++) {
      const e = p + i * 18;
      const key = b.toString("hex", e, e + 9);
      if (idx.has(key)) continue;
      const off = b[e + 9] * 2 ** 32 + b.readUInt32BE(e + 10);
      idx.set(key, [
        Math.floor(off / 2 ** 30),
        off % 2 ** 30,
        b.readUInt32LE(e + 14),
      ]);
    }
  }
  const blte = (b) => {
    if (b.toString("latin1", 0, 4) !== "BLTE") throw new Error("not BLTE");
    const hs = b.readUInt32BE(4);
    const chunks = [];
    let p;
    if (hs === 0) {
      chunks.push(b.length - 8);
      p = 8;
    } else {
      const n = b.readUIntBE(9, 3);
      for (let i = 0; i < n; i++) chunks.push(b.readUInt32BE(12 + i * 24));
      p = hs;
    }
    const out = [];
    for (const cs of chunks) {
      const c = b.subarray(p, p + cs);
      p += cs;
      if (c[0] === 0x4e) out.push(c.subarray(1));
      else if (c[0] === 0x5a) out.push(zlib.inflateSync(c.subarray(1)));
      else throw new Error(`BLTE chunk mode ${String.fromCharCode(c[0])}`);
    }
    return Buffer.concat(out);
  };
  const readEkey = (ek) => {
    const [archive, off, size] = idx.get(ek.toString("hex", 0, 9));
    const fd = fs.openSync(
      path.join(W, "data", `data.${String(archive).padStart(3, "0")}`),
      "r",
    );
    const d = Buffer.alloc(size);
    fs.readSync(fd, d, 0, size, off);
    fs.closeSync(fd);
    return blte(d.subarray(30));
  };
  const bc = cfg(active["Build Key"]);
  const enc = readEkey(Buffer.from(bc.encoding[1], "hex"));
  const eks = enc[4],
    cps = enc.readUInt16BE(5),
    cpc = enc.readUInt32BE(9),
    esz = enc.readUInt32BE(18);
  const ce = new Map();
  let p = 22 + esz + cpc * 32;
  for (let page = 0; page < cpc; page++, p += cps * 1024)
    for (let q = p; q < p + cps * 1024;) {
      const kc = enc[q];
      if (kc === 0) break;
      ce.set(
        enc.toString("hex", q + 6, q + 22),
        enc.subarray(q + 22, q + 22 + eks),
      );
      q += 22 + eks * kc;
    }
  const readCkey = (hex) => readEkey(ce.get(hex));
  const names = new Map();
  for (const line of readCkey(bc.root[0]).toString("utf8").split(/\r?\n/)) {
    const parts = line.split("|");
    if (parts.length >= 2 && parts[1].length === 32)
      names.set(parts[0].toLowerCase(), parts[1]);
  }
  casc = { names, readCkey };
  return casc;
}

const pending = new Map();
function iconPng(iconPath) {
  const stem = iconPath
    .replaceAll("\\", "/")
    .toLowerCase()
    .replace(/\.(blp|dds|tga)$/, "");
  const key = crypto.createHash("sha1").update(stem).digest("hex").slice(0, 16);
  const out = path.join(CACHE, key + ".png");
  const local = mapFile(stem + ".dds") ?? mapFile(stem + ".blp");
  // Map icons get re-decoded when they change; game icons are cached for good
  if (
    fs.existsSync(out) &&
    (!local || fs.statSync(out).mtimeMs >= fs.statSync(local).mtimeMs)
  )
    return Promise.resolve(out);
  if (pending.has(out)) return pending.get(out);
  const job = new Promise((resolve, reject) => {
    fs.mkdirSync(CACHE, { recursive: true });
    let src = local,
      tmp = null;
    if (!src) {
      const c = loadCasc();
      const ck = c.names.get("war3.w3mod:" + stem + ".dds");
      if (!ck)
        return reject(new Error(`${iconPath} not in the map or the game`));
      tmp = src = path.join(CACHE, key + ".dds");
      fs.writeFileSync(tmp, c.readCkey(ck));
    }
    execFile(
      "ffmpeg",
      [
        "-v",
        "error",
        "-y",
        "-i",
        src,
        "-vf",
        "scale=64:64",
        "-frames:v",
        "1",
        out,
      ],
      (err, _o, stderr) => {
        if (tmp) fs.rmSync(tmp, { force: true });
        if (err) reject(new Error(stderr.trim() || err.message));
        else resolve(out);
      },
    );
  }).finally(() => pending.delete(out));
  pending.set(out, job);
  return job;
}

// ---------------------------------------------------------------- game data

// Units and abilities as the game sees them: the game's own tables (CASC,
// custom game data) with the map's object data on top
function parseSlk(text) {
  const cells = new Map();
  let y = 0;
  for (const line of text.split(/\r?\n/)) {
    if (!line.startsWith("C;")) continue;
    let x = null,
      value;
    for (const part of line.slice(2).split(";")) {
      if (part[0] === "X") x = Number(part.slice(1));
      else if (part[0] === "Y") y = Number(part.slice(1));
      else if (part[0] === "K") value = part.slice(1).replace(/^"|"$/g, "");
    }
    if (x != null)
      (cells.get(y) ?? cells.set(y, new Map()).get(y)).set(x, value);
  }
  const header = cells.get(1);
  const rows = new Map();
  for (const [row, values] of cells) {
    if (row === 1) continue;
    const obj = {};
    for (const [x, v] of values) if (header.has(x)) obj[header.get(x)] = v;
    const key = values.get(1);
    if (key != null) rows.set(key, obj);
  }
  return rows;
}

function readObjectData(file, levels) {
  const objects = new Map();
  if (!fs.existsSync(file)) return objects;
  const b = fs.readFileSync(file);
  let p = 0;
  const i32 = () => ((p += 4), b.readInt32LE(p - 4));
  const id = () => ((p += 4), b.toString("latin1", p - 4, p));
  const version = i32();
  for (let t = 0; t < 2; t++)
    for (let o = 0, on = i32(); o < on; o++) {
      const original = id(),
        custom = id();
      const key = t === 1 ? custom : original;
      const obj = objects.get(key) ?? { base: original, fields: new Map() };
      objects.set(key, obj);
      for (let s = 0, sn = version === 3 ? i32() : 1; s < sn; s++) {
        if (version === 3) i32();
        for (let m = 0, mn = i32(); m < mn; m++) {
          const field = id(),
            type = i32();
          const level = levels ? i32() : 0;
          if (levels) i32();
          let value;
          if (type === 3) {
            const e = b.indexOf(0, p);
            value = b.toString("utf8", p, e);
            p = e + 1;
          } else {
            value = type === 0 ? b.readInt32LE(p) : b.readFloatLE(p);
            p += 4;
          }
          id();
          obj.fields.set(`${field}@${level}`, value);
        }
      }
    }
  return objects;
}

// Whether the map plays with the custom-game balance (_balance/custom_v1 over the base files)
// rather than the latest melee data (the base files alone), from war3map.w3i as the game
// decides it (wc3-sim's src/w3i.ts, usesCustomBalance): a game data version of 2 or more is
// melee; else game data set 1 is custom, 2 melee, and the default custom unless it is a
// melee map. Its defaults differ (Tranquility lasts 30 s in custom_v1, 12 s in melee), and
// an object only stores the fields that differ from the defaults its map plays with
function usesCustomBalance() {
  let b;
  try {
    b = fs.readFileSync(path.join(MAP, "war3map.w3i"));
  } catch {
    return true;
  }
  let p = 0;
  const int = () => ((p += 4), b.readInt32LE(p - 4));
  const str = () => {
    const end = b.indexOf(0, p);
    if (end < 0) throw new Error("war3map.w3i: unterminated string");
    p = end + 1;
  };
  const version = int();
  if (version < 25) return true;
  p += 8; // saves, editor version
  if (version >= 28) p += 16; // game version
  for (let i = 0; i < 4; i++) str(); // name, author, description, players
  p += 32 + 16 + 8; // camera bounds, margins, playable size
  const flags = b.readUInt32LE(p);
  p += 4 + 1; // flags, tileset
  int(); // loading screen background
  if (version >= 39) p += 4;
  for (let i = 0; i < 4; i++) str(); // loading screen model, text, title, subtitle
  const gameDataSet = int();
  for (let i = 0; i < 4; i++) str(); // prologue
  p += 4 + 12 + 4 + 4; // fog, weather
  if (version >= 39) p += 24;
  str(); // sound environment
  p += 1 + 4; // light environment, water tint
  const gameDataVersion = version >= 31 ? b.readInt32LE(p + 8) : 1;
  if (gameDataVersion >= 2) return false;
  if (gameDataSet === 1) return true;
  if (gameDataSet === 2) return false;
  return (flags & 0x4) === 0; // not a melee map
}

let gameTables = null;
function loadGameTables() {
  const custom = usesCustomBalance();
  if (gameTables?.custom === custom) return gameTables;
  const c = loadCasc();
  const keys = (name) =>
    custom
      ? [
          `war3.w3mod:_balance/custom_v1.w3mod:units/${name}`,
          `war3.w3mod:units/${name}`,
        ]
      : [`war3.w3mod:units/${name}`];
  const table = (name) => {
    for (const key of keys(name)) {
      const ck = c.names.get(key);
      if (ck) return parseSlk(c.readCkey(ck).toString("latin1"));
    }
    throw new Error(`${name} not found in the game files`);
  };
  const meta = (name) => {
    const byId = new Map();
    for (const [fieldId, row] of table(name)) byId.set(fieldId, row);
    return byId;
  };
  gameTables = {
    custom,
    unit: {
      UnitWeapons: table("unitweapons.slk"),
      UnitBalance: table("unitbalance.slk"),
      UnitData: table("unitdata.slk"),
      UnitAbilities: table("unitabilities.slk"),
    },
    ability: table("abilitydata.slk"),
    unitMeta: meta("unitmetadata.slk"),
    abilityMeta: meta("abilitymetadata.slk"),
  };
  return gameTables;
}

let mapObjects = null;
function loadMapObjects() {
  if (mapObjects) return mapObjects;
  const merge = (a, b) => {
    for (const [k, v] of b) {
      const obj = a.get(k);
      if (obj) for (const [f, x] of v.fields) obj.fields.set(f, x);
      else a.set(k, v);
    }
    return a;
  };
  mapObjects = {
    unit: merge(
      readObjectData(path.join(MAP, "war3map.w3u"), false),
      readObjectData(path.join(MAP, "war3mapSkin.w3u"), false),
    ),
    ability: merge(
      readObjectData(path.join(MAP, "war3map.w3a"), true),
      readObjectData(path.join(MAP, "war3mapSkin.w3a"), true),
    ),
  };
  return mapObjects;
}

const num = (v) =>
  v == null || v === "" || v === "-" || v === "_" ? 0 : Number(v);

// A unit field (e.g. ua1b) by its object editor id
function unitField(id, fieldId) {
  const custom = loadMapObjects().unit.get(id);
  if (custom?.fields.has(`${fieldId}@0`))
    return custom.fields.get(`${fieldId}@0`);
  const t = loadGameTables();
  const meta = t.unitMeta.get(fieldId);
  if (!meta) throw new Error(`unknown unit field ${fieldId}`);
  const row = t.unit[meta.slk]?.get(custom?.base ?? id);
  if (!row) throw new Error(`unit ${id} not found`);
  return row[meta.field];
}

// An ability field (e.g. Ocl1, aran) at a level
function abilityField(id, fieldId, level = 1) {
  const custom = loadMapObjects().ability.get(id);
  for (const key of [`${fieldId}@${level}`, `${fieldId}@0`])
    if (custom?.fields.has(key)) return custom.fields.get(key);
  const t = loadGameTables();
  const meta = t.abilityMeta.get(fieldId);
  if (!meta) throw new Error(`unknown ability field ${fieldId}`);
  const row = t.ability.get(custom?.base ?? id);
  if (!row) throw new Error(`ability ${id} not found`);
  let column = meta.field;
  if (column === "Data") column = "Data" + "ABCDEFGHI"[Number(meta.data) - 1];
  if (Number(meta.repeat) > 0) column += level;
  return row[column];
}

// What formulas get to work with: a unit's attack (weapon 1 or 2)
function unitStats(id, weapon = 1) {
  const f = (name) => unitField(id, `ua${weapon}${name}`);
  const base = num(f("b")),
    dice = num(f("d")),
    sides = num(f("s"));
  return {
    id,
    weapon,
    base,
    damage: base + (dice * (sides + 1)) / 2,
    min: base + dice,
    max: base + dice * sides,
    cooldown: num(f("c")),
    range: num(f("r")),
    attackType: f("t"),
    weaponType: f("w"),
    targets: f("g"),
    // Splash (msplash, artillery): full damage within the full area, the
    // medium factor within the medium area, the small factor within the small
    // area, each measured to the edge of a unit's collision
    splashFull: num(f("f")),
    splashMedium: num(f("h")),
    splashSmall: num(f("q")),
    splashMediumFactor: num(unitField(id, `uhd${weapon}`)),
    splashSmallFactor: num(unitField(id, `uqd${weapon}`)),
    life: num(unitField(id, "uhpm")),
    get dps() {
      return this.cooldown > 0 ? this.damage / this.cooldown : 0;
    },
    describe() {
      return `${id}${weapon > 1 ? ` weapon ${weapon}` : ""}: ${base}${dice ? ` + ${dice}d${sides}` : ""} every ${this.cooldown}s`;
    },
  };
}
const abilityValue = (id, fieldId, level = 1) =>
  num(abilityField(id, fieldId, level));

function readFormulas() {
  try {
    return JSON.parse(read(FORMULAS));
  } catch {
    return {};
  }
}
function writeFormulas(formulas) {
  fs.writeFileSync(FORMULAS, JSON.stringify(formulas, null, 2) + "\n");
}

// The hero life a percent heal is worked out for: `L` in a part's expressions
const HERO_LIFE = 2000;

// One weapon's calculated damage and healing, with every game value it used
function calculate(formula, cooldown) {
  const inputs = new Map();
  const U = (id, weapon = 1) => {
    const stats = unitStats(id, weapon);
    return new Proxy(stats, {
      get(target, prop) {
        const value = target[prop];
        if (typeof value === "number")
          inputs.set(
            `${id}${weapon > 1 ? ` weapon ${weapon}` : ""}.${String(prop)}`,
            value,
          );
        return value;
      },
    });
  };
  const A = (id, field, level = 1) => {
    const value = abilityValue(id, field, level);
    inputs.set(`${id}.${field}`, value);
    return value;
  };
  // D: the part's expected distance to its target, for damage that depends on it
  let distance;
  const evaluate = (expr, fallback) => {
    if (expr == null) return fallback;
    if (typeof expr === "number") return expr;
    // C: the weapon's cooldown, from its class
    const C = Number.isFinite(cooldown) ? cooldown : undefined;
    if (C != null && /\bC\b/.test(expr)) inputs.set("cooldown", C);
    return Number(
      new Function("U", "A", "D", "L", "C", `return (${expr});`)(
        U,
        A,
        distance,
        HERO_LIFE,
        C,
      ),
    );
  };
  let hps = 0,
    maxHps = 0,
    typicalHps = 0,
    insteadDps = 0;
  let dps = 0,
    maxDps = 0,
    typicalDps = 0,
    airDps = 0,
    airMaxDps = 0,
    airTypicalDps = 0;
  const parts = formula.parts.map((part) => {
    distance = undefined;
    distance = evaluate(part.distance);
    const uptime = evaluate(part.uptime, 1);
    let single,
      max,
      typical,
      text,
      typicalHits,
      perHit,
      defaultHits,
      falloff = 0;
    if (part.dps != null) {
      const value = evaluate(part.dps);
      single = value * uptime;
      perHit = single;
      defaultHits = 1;
      typicalHits = evaluate(part.typical, 1);
      typical = single * typicalHits;
      max = single * Math.max(evaluate(part.spread, 1), typicalHits);
      text = `${round(value)}/s`;
    } else {
      const damage = evaluate(part.damage),
        every = evaluate(part.every),
        hits = evaluate(part.hits, 1);
      // With a falloff (each further target takes that much less than the one before, as Chain
      // Lightning's Ocl3) the counts are targets in the chain: n of them deal (1 - (1 - f)^n) / f
      // times the first's damage
      falloff = evaluate(part.falloff, 0);
      const worth = (n) =>
        falloff > 0 ? (1 - Math.pow(1 - falloff, n)) / falloff : n;
      perHit = (damage / every) * uptime;
      defaultHits = hits;
      typicalHits = evaluate(part.typical, hits);
      const spread = Math.max(evaluate(part.spread, hits), typicalHits);
      single = ((damage * worth(hits)) / every) * uptime;
      max = ((damage * worth(spread)) / every) * uptime;
      typical = ((damage * worth(typicalHits)) / every) * uptime;
      // The count before the damage is a lone enemy's; 0 (a ring it is not in) is said instead
      text = `${hits !== 1 && hits !== 0 ? `${round(hits)} × ` : ""}${round(damage)} every ${round(every)}s`;
      if (hits === 0) text += ", none on a lone enemy";
      if (part.spread != null && spread !== hits)
        text += ` (${round(spread)} ${part.falloff != null ? "targets" : "hits"} on enough enemies)`;
      if (falloff > 0)
        text += `, ${round(falloff * 100)}% less each further target`;
    }
    if (part.typical != null)
      text += `, typically ${round(typicalHits)} ${part.heal ? "units" : part.dps != null ? "enemies" : part.falloff != null ? "targets" : "hits"}`;
    if (distance != null) text += ` at ${round(distance)} range`;
    if (uptime !== 1) text += ` × ${round(uptime * 100)}% of the time`;
    // Healing is counted apart from damage (the page adds them: 1 healed = 1 dealt)
    if (part.heal) {
      hps += single;
      maxHps += max;
      typicalHps += typical;
      return {
        label: part.label,
        text,
        heal: true,
        dps: single,
        maxDps: max,
        typicalDps: typical,
        air: false,
        ground: false,
        area: part.area ?? null,
        perHit,
        defaultHits,
        typicalHits,
        typical: part.typical ?? null,
        distance: part.distance ?? null,
        falloff: part.falloff != null ? falloff : null,
        unit:
          part.unit ?? "hurt units healed, counting the time nobody is hurt",
      };
    }
    // instead: true is damage dealt only when the weapon's other parts have nothing to do (Holy
    // Light on an undead enemy with nobody hurt): shown, on the bars too, but in no DPS number
    if (part.instead) {
      insteadDps += typical;
      return {
        label: part.label,
        text,
        instead: true,
        dps: single,
        maxDps: max,
        typicalDps: typical,
        air: part.air !== false,
        ground: part.ground !== false,
        area: part.area ?? null,
        perHit,
        defaultHits,
        typicalHits,
        typical: part.typical ?? null,
        distance: part.distance ?? null,
        falloff: part.falloff != null ? falloff : null,
        unit: part.unit ?? "hits per shot",
      };
    }
    // ground: false is an attack that only hits air: it counts against air alone
    if (part.ground !== false) {
      dps += single;
      maxDps += max;
      typicalDps += typical;
    }
    if (part.air !== false) {
      airDps += single;
      airMaxDps += max;
      airTypicalDps += typical;
    }
    return {
      label: part.label,
      text,
      dps: single,
      maxDps: max,
      typicalDps: typical,
      air: part.air !== false,
      ground: part.ground !== false,
      area: part.area ?? null,
      // For editing typical on the page: what one more typical hit is worth, and the counts
      perHit,
      defaultHits,
      typicalHits,
      typical: part.typical ?? null,
      distance: part.distance ?? null,
      falloff: part.falloff != null ? falloff : null,
      unit: part.unit ?? (part.dps != null ? "enemies in it" : "hits per shot"),
    };
  });
  return {
    dps,
    maxDps,
    typicalDps,
    airDps,
    airMaxDps,
    airTypicalDps,
    hps,
    maxHps,
    typicalHps,
    insteadDps,
    parts,
    assumes: formula.assumes ?? null,
    inputs: Object.fromEntries(inputs),
  };
}
const round = (v) => Math.round(v * 100) / 100;

// ---------------------------------------------------------------- hashes

// A weapon's file by its path from the repo root and its text with LF line
// ends, so a stamp holds in every checkout
const hashFile = (file) => {
  const h = crypto.createHash("sha1").update(file.replaceAll("\\", "/"));
  const p = path.join(ROOT, file);
  if (fs.existsSync(p)) h.update(read(p).replace(/\r\n/g, "\n"));
  return h.digest("hex").slice(0, 12);
};

// The page's typical-hits editor: { typical: [value per part] }, where a value is
// a number, an expression over U/A, or null/"" to fall back to the part's hits
function setTypical(id, input) {
  const formulas = readFormulas();
  const formula = formulas[id];
  if (!formula) throw new Error(`no formula for ${id}`);
  const values = input.typical;
  if (!Array.isArray(values) || values.length !== formula.parts.length)
    throw new Error(`expected ${formula.parts.length} typical values`);
  const distances = input.distance;
  if (
    distances != null &&
    (!Array.isArray(distances) || distances.length !== formula.parts.length)
  )
    throw new Error(`expected ${formula.parts.length} distance values`);
  const next = structuredClone(formula);
  next.parts.forEach((part, i) => {
    // A part's expected distance can be changed but not removed (its damage uses D)
    const d = distances?.[i];
    if (part.distance != null && d != null && String(d).trim() !== "") {
      const n = Number(d);
      if (!Number.isFinite(n) || n < 0)
        throw new Error(
          `${part.label}: distance must be a number of 0 or more`,
        );
      part.distance = n;
    }
    const v = values[i];
    if (v == null || String(v).trim() === "") delete part.typical;
    else {
      const n = Number(v);
      part.typical = Number.isFinite(n) ? n : String(v).trim();
    }
  });
  const item = [...parseWeapons([]), ...parseRecipes([])].find(
    (w) => w.id === id,
  );
  const result = calculate(next, item?.cooldown);
  for (const part of result.parts)
    if (!Number.isFinite(part.typicalHits) || part.typicalHits < 0)
      throw new Error(`${part.label}: typical must be a number of 0 or more`);
  formulas[id] = next;
  writeFormulas(formulas);
}

// ---------------------------------------------------------------- server

const clients = new Set();
let notifyTimer = null;
function notify() {
  clearTimeout(notifyTimer);
  notifyTimer = setTimeout(() => {
    for (const res of clients) res.write("data: change\n\n");
  }, 500);
}
function watch(dir, accept) {
  try {
    fs.watch(dir, { recursive: true }, (_e, file) => {
      if (accept && !accept(file ? path.join(dir, file) : null)) return;
      notify();
    });
  } catch (e) {
    console.warn(`warning: cannot watch ${rel(dir)}: ${e.message}`);
  }
}
// The map is polled instead: the World Editor deletes and recreates the whole
// map folder on every save, which file watchers lose track of after a while.
// Every file's path, size and modification time make up its signature.
let mapSignature = null;
function mapChanged() {
  const parts = [];
  const walk = (d) => {
    let entries;
    try {
      entries = fs.readdirSync(d, { withFileTypes: true });
    } catch {
      return;
    }
    for (const e of entries) {
      const p = path.join(d, e.name);
      if (e.isDirectory()) walk(p);
      else {
        try {
          const st = fs.statSync(p);
          parts.push(`${p}:${st.size}:${st.mtimeMs}`);
        } catch {
          // Deleted while walking: the next poll sees it gone
        }
      }
    }
  };
  walk(MAP);
  const signature = parts.sort().join("\n");
  if (signature === mapSignature) return false;
  const first = mapSignature == null;
  mapSignature = signature;
  mapFiles = null;
  mapObjects = null;
  return !first;
}
async function serve(req, res) {
  const url = new URL(req.url, "http://localhost");
  try {
    if (url.pathname === "/") {
      res.writeHead(200, { "content-type": "text/html; charset=utf-8" });
      res.end(read(PAGE));
    } else if (url.pathname === "/data.json") {
      res.writeHead(200, {
        "content-type": "application/json",
        "cache-control": "no-store",
      });
      mapChanged();
      res.end(JSON.stringify(buildData()));
    } else if (
      url.pathname === "/examples" ||
      url.pathname.startsWith("/examples/")
    ) {
      editExamples(
        req.method,
        decodeURIComponent(url.pathname.slice("/examples/".length)),
        await body(req),
      );
      res.writeHead(204).end();
    } else if (url.pathname.startsWith("/rework/")) {
      const input = await body(req);
      editMark(
        REWORK,
        DONE,
        req.method,
        decodeURIComponent(url.pathname.slice("/rework/".length)),
        String(input.note ?? "").trim(),
      );
      res.writeHead(204).end();
    } else if (url.pathname.startsWith("/done/")) {
      editMark(
        DONE,
        REWORK,
        req.method,
        decodeURIComponent(url.pathname.slice("/done/".length)),
        true,
      );
      res.writeHead(204).end();
    } else if (url.pathname.startsWith("/formulas/") && req.method === "PUT") {
      setTypical(
        decodeURIComponent(url.pathname.slice("/formulas/".length)),
        await body(req),
      );
      res.writeHead(204).end();
    } else if (url.pathname === "/icon") {
      const file = await iconPng(url.searchParams.get("p") ?? "");
      res.writeHead(200, {
        "content-type": "image/png",
        "cache-control": "no-cache",
      });
      fs.createReadStream(file).pipe(res);
    } else if (url.pathname === "/events") {
      res.writeHead(200, {
        "content-type": "text/event-stream",
        "cache-control": "no-store",
        connection: "keep-alive",
      });
      res.write(": connected\n\n");
      clients.add(res);
      req.on("close", () => clients.delete(res));
    } else {
      res.writeHead(404).end("not found");
    }
  } catch (e) {
    if (
      url.pathname.startsWith("/examples") ||
      url.pathname.startsWith("/formulas")
    )
      console.warn(`warning: ${e.message}`);
    else if (url.pathname !== "/icon") console.error(e);
    else
      console.warn(`warning: icon ${url.searchParams.get("p")}: ${e.message}`);
    if (!res.headersSent)
      res.writeHead(url.pathname === "/icon" ? 404 : 500, {
        "content-type": "text/plain",
      });
    res.end(String(e.message));
  }
}

function listen(port) {
  watch(path.join(SRC, "Vehicles"));
  // The rarity borders
  watch(
    path.join(SRC, "Game"),
    (f) => f === path.join(SRC, "Game", "VehicleUpgradeSystem.ts"),
  );
  watch(
    HERE,
    (f) => f === EXAMPLES || f === FORMULAS || f === REWORK || f === DONE,
  );
  mapChanged();
  setInterval(() => {
    if (mapChanged()) notify();
  }, 1000);
  http.createServer(serve).listen(port, "127.0.0.1", () => {
    const d = buildData();
    const ideas = d.weapons.filter((w) => w.idea).length;
    console.log(
      `${d.weapons.length - ideas} weapons, ${d.recipes.length} recipes, ${ideas} weapon ideas, ${d.examples.length} recipe ideas`,
    );
    for (const w of d.warnings) console.log("warning:", w);
    console.log(`Compendium on http://localhost:${port}`);
  });
}

// --stamp-formulas [ids...]: record the weapon files' hashes in the formulas (after checking them)
function stampFormulas(ids) {
  const data = buildData();
  const formulas = readFormulas();
  let n = 0;
  for (const item of [
    ...data.weapons.filter((w) => !w.idea),
    ...data.recipes,
  ]) {
    if (!formulas[item.id] || (ids.length && !ids.includes(item.id))) continue;
    formulas[item.id].hash = hashFile(item.file);
    n++;
  }
  writeFormulas(formulas);
  console.log(`stamped ${n} formulas`);
}

// --describe <file...>: the game values of every unit and ability a weapon's file refers to
function describe(files) {
  const t = loadGameTables(),
    objs = loadMapObjects();
  for (const file of files) {
    console.log(`== ${file}`);
    const ids = [
      ...new Set(
        [...read(file).matchAll(/FourCC\("(\w{4})"\)/g)].map((m) => m[1]),
      ),
    ];
    // Follow abilities on units and unit types in abilities, one step
    for (const id of [...ids]) {
      const refs = [];
      if (objs.unit.has(id))
        refs.push(...String(unitField(id, "uabi")).split(","));
      if (objs.ability.has(id))
        for (const v of objs.ability.get(id).fields.values())
          if (typeof v === "string") refs.push(...v.split(","));
      for (const r of refs)
        if (
          /^\w{4}$/.test(r) &&
          !ids.includes(r) &&
          (objs.unit.has(r) || objs.ability.has(r))
        )
          ids.push(r);
    }
    for (const id of ids) {
      try {
        if (objs.unit.has(id) || t.unit.UnitWeapons.has(id)) {
          const u = unitStats(id);
          const weapons = num(unitField(id, "uaen"));
          const second = weapons & 2 ? unitStats(id, 2) : null;
          console.log(
            `  unit ${id}${objs.unit.get(id) ? ` (${objs.unit.get(id).base})` : ""}: ${u.describe()}, avg ${u.damage}, range ${u.range}, ${u.attackType}/${u.weaponType}, targets ${u.targets}` +
              (second
                ? ` | ${second.describe()}, avg ${second.damage}, range ${second.range}, ${second.attackType}/${second.weaponType}, targets ${second.targets}`
                : "") +
              ` | weapons on ${weapons}, life ${u.life}, armor ${unitField(id, "udef")} ${unitField(id, "udty")}, abilities ${unitField(id, "uabi")}`,
          );
        } else if (objs.ability.has(id) || t.ability.has(id)) {
          const custom = objs.ability.get(id);
          const base = custom?.base ?? id;
          const row = t.ability.get(base) ?? {};
          const data = Object.entries(row)
            .filter(
              ([k, v]) =>
                /^(Data[A-I]|Area|Rng|Dur|HeroDur|Cool)1$/.test(k) &&
                v !== "-" &&
                v !== "_" &&
                v !== "",
            )
            .map(([k, v]) => `${k}=${v}`);
          const fields = custom
            ? [...custom.fields]
                .filter(([k]) => !/^(anam|ansf|aart|arac|ausk)@/.test(k))
                .map(([k, v]) => `${k}=${v}`)
            : [];
          console.log(
            `  ability ${id} (${base}${row.code && row.code !== base ? "/" + row.code : ""}): ${fields.join(" ")} | defaults ${data.join(" ")}`,
          );
        }
      } catch (e) {
        console.log(`  ${id}: ${e.message}`);
      }
    }
  }
}

const args = process.argv.slice(2);
const after = (flag) =>
  args.slice(args.indexOf(flag) + 1).filter((a) => !a.startsWith("--"));
if (
  process.argv[1] &&
  fs.realpathSync(process.argv[1]) === fileURLToPath(import.meta.url)
) {
  if (args.includes("--stamp-formulas"))
    stampFormulas(after("--stamp-formulas"));
  else if (args.includes("--describe")) describe(after("--describe"));
  else
    listen(
      Number(
        args.includes("--port")
          ? after("--port")[0]
          : (process.env.PORT ?? 8080),
      ),
    );
}
