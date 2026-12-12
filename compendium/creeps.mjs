// The Compendium's waves and creeps, read from src/ with the TypeScript
// parser and from the game data:
//   - waves: src/Game/Waves, in the order of its index.ts; each portal's
//     creeps in spawn order and when they come, with the wave's totals
//   - creeps: the CREEP_TYPE enum (src/Game/GameMap.ts) with their game stats
//     and abilities; bosses are the BOSSES of src/Game/Champions.ts
//   - a creep's scripts: the files that name its CREEP_TYPE or one of its
//     abilities, with the comments above their classes and their top-level
//     number constants. Files that name three creep types or more are about
//     creeps in general (the spawner, the waves), not one of them
//   - the Scourge's upgrades (src/Game/CreepUpgrades) and the Blight levels
//     (src/Game/Blight.ts)
//   - gold: the player's starting gold (Game.ts, and GameSetupSystem.ts for
//     Empty Coffers) with the bounty of every wave so far
// Every number is a creep's own, before the Scourge's upgrades.

import fs from "node:fs";
import path from "node:path";
import ts from "typescript";
import {
  SRC,
  read,
  rel,
  num,
  unitField,
  unitStats,
  abilityField,
  abilityText,
  loadMapObjects,
} from "./gamedata.mjs";

const GAME = path.join(SRC, "Game");
const WAVES = path.join(GAME, "Waves");
const UPGRADES = path.join(GAME, "CreepUpgrades");

const parse = (file) =>
  ts.createSourceFile(file, read(file), ts.ScriptTarget.Latest, true);
const splitCamel = (s) => s.replace(/(?<=[a-z])(?=[A-Z])/g, " ");
// The game's numbers are 32-bit floats: 6.667 mana a second makes 100 in 14.99 s
const round = (v) => Math.round(v * 100) / 100;
const round1 = (v) => Math.round(v * 10) / 10;

// A literal in the source as plain data: names (CREEP_TYPE.GHOUL) become
// { ref }, `new X()` { new: "X" }, and anything else { expr } with its text
function value(node) {
  const K = ts.SyntaxKind;
  switch (node?.kind) {
    case undefined:
      return undefined;
    case K.ObjectLiteralExpression: {
      const out = {};
      for (const p of node.properties) {
        const name = p.name && (p.name.text ?? p.name.getText());
        if (ts.isPropertyAssignment(p)) out[name] = value(p.initializer);
        else if (ts.isShorthandPropertyAssignment(p)) out[name] = { ref: name };
      }
      return out;
    }
    case K.ArrayLiteralExpression:
      return node.elements.map(value);
    case K.NumericLiteral:
      return Number(node.text);
    case K.StringLiteral:
    case K.NoSubstitutionTemplateLiteral:
      return node.text;
    case K.TrueKeyword:
      return true;
    case K.FalseKeyword:
      return false;
    case K.PrefixUnaryExpression: {
      const v = value(node.operand);
      if (node.operator === K.MinusToken && typeof v === "number") return -v;
      break;
    }
    case K.PropertyAccessExpression:
    case K.Identifier:
      return { ref: node.getText() };
    case K.NewExpression:
      return { new: node.expression.getText() };
    case K.ParenthesizedExpression:
    case K.AsExpression:
    case K.SatisfiesExpression:
      return value(node.expression);
    case K.BinaryExpression: {
      const a = value(node.left),
        b = value(node.right);
      if (
        node.operatorToken.kind === K.PlusToken &&
        typeof a === typeof b &&
        (typeof a === "string" || typeof a === "number")
      )
        return a + b;
      break;
    }
  }
  return { expr: node.getText() };
}

// The // comment lines right above a node (no blank line between), as one text
function commentAbove(node, sf) {
  const ranges = ts.getLeadingCommentRanges(sf.text, node.getFullStart()) ?? [];
  const lines = [];
  let next = node.getStart(sf);
  for (let i = ranges.length - 1; i >= 0; i--) {
    const r = ranges[i];
    if (/\n\s*\n/.test(sf.text.slice(r.end, next))) break;
    if (r.kind !== ts.SyntaxKind.SingleLineCommentTrivia) break;
    lines.unshift(sf.text.slice(r.pos + 2, r.end).trim());
    next = r.pos;
  }
  return lines.filter((l) => !/^eslint-|^@ts-/.test(l)).join(" ") || null;
}

const exported = (node) =>
  ts.getCombinedModifierFlags(node) & ts.ModifierFlags.Export;

// The exported const in a file whose initializer is an object literal
function exportedLiteral(sf) {
  for (const st of sf.statements)
    if (ts.isVariableStatement(st) && exported(st))
      for (const d of st.declarationList.declarations)
        if (d.initializer)
          return { name: d.name.getText(), node: d.initializer };
  return null;
}

function parseCreepTypes(warnings) {
  const file = path.join(GAME, "GameMap.ts");
  const sf = parse(file);
  const types = [];
  for (const st of sf.statements) {
    if (!ts.isEnumDeclaration(st) || st.name.text !== "CREEP_TYPE") continue;
    for (const m of st.members) {
      const id = /FourCC\("(\w{4})"\)/.exec(
        m.initializer?.getText() ?? "",
      )?.[1];
      if (!id)
        warnings.push(
          `${rel(file)}: CREEP_TYPE.${m.name.getText()} has no FourCC id`,
        );
      else
        types.push({ key: m.name.getText(), id, comment: commentAbove(m, sf) });
    }
  }
  if (!types.length) warnings.push(`${rel(file)}: no CREEP_TYPE enum found`);
  return types;
}

function parseBosses() {
  const text = read(path.join(GAME, "Champions.ts"));
  const set =
    /const\s+BOSSES\b[^=]*=\s*new\s+Set[^(]*\(\[([\s\S]*?)\]\)/.exec(
      text,
    )?.[1] ?? "";
  return new Set([...set.matchAll(/CREEP_TYPE\.(\w+)/g)].map((m) => m[1]));
}

// The Blight levels with the rule each adds (BlightRule's member of that number)
function parseBlight(warnings) {
  const file = path.join(GAME, "Blight.ts");
  const sf = parse(file);
  const rules = {};
  let levels = [];
  for (const st of sf.statements) {
    if (ts.isEnumDeclaration(st) && st.name.text === "BlightRule")
      for (const m of st.members)
        rules[Number(value(m.initializer))] = m.name.getText();
    if (ts.isVariableStatement(st))
      for (const d of st.declarationList.declarations)
        if (d.name.getText() === "BLIGHT_LEVELS") levels = value(d.initializer);
  }
  if (!Array.isArray(levels) || !levels.length) {
    warnings.push(`${rel(file)}: no BLIGHT_LEVELS found`);
    return { levels: [], rules: {} };
  }
  return {
    levels: levels.map((l, level) => ({
      level,
      rule: rules[level] ?? null,
      ...l,
    })),
    // By rule name: the level it comes in at
    rules: Object.fromEntries(
      Object.entries(rules).map(([n, name]) => [name, Number(n)]),
    ),
  };
}

// A creep upgrade's description at a level: its arrow function, run
function describeAt(init, level) {
  const js = ts
    .transpile(`(${init.getText()})`, { target: ts.ScriptTarget.ES2020 })
    .replace(/^"use strict";/, "")
    .trim()
    .replace(/;$/, "");
  const fn = new Function(`return ${js}`)();
  return String(fn(level));
}

function parseUpgrades(warnings) {
  const upgrades = new Map();
  for (const f of fs.readdirSync(UPGRADES).sort()) {
    if (!f.endsWith(".ts")) continue;
    const file = path.join(UPGRADES, f);
    const sf = parse(file);
    for (const st of sf.statements) {
      if (!ts.isClassDeclaration(st) || !st.name) continue;
      if (
        !st.heritageClauses?.some((h) => /\bCreepUpgrade\b/.test(h.getText()))
      )
        continue;
      const props = {};
      for (const m of st.members)
        if (ts.isPropertyDeclaration(m) && m.initializer)
          props[m.name.getText()] = m.initializer;
      const maxLevel = props.maxLevel ? Number(value(props.maxLevel)) : 10;
      const describe = (level) => {
        if (!props.description) return "";
        try {
          return describeAt(props.description, level);
        } catch (e) {
          warnings.push(`${rel(file)}: description(${level}): ${e.message}`);
          return props.description.getText();
        }
      };
      upgrades.set(st.name.text, {
        cls: st.name.text,
        name:
          typeof value(props.name) === "string"
            ? value(props.name)
            : splitCamel(st.name.text),
        research:
          /FourCC\("(\w{4})"\)/.exec(
            props.upgradeTypeId?.getText() ?? "",
          )?.[1] ?? null,
        icon: typeof value(props.icon) === "string" ? value(props.icon) : null,
        maxLevel,
        description: describe(1),
        lastDescription: maxLevel > 1 ? describe(maxLevel) : null,
        stackable: false,
        bonusWaves: [],
        file: rel(file),
      });
    }
  }
  // The pool every wave rolls from: creepUpgradeTypes
  const pool = read(path.join(UPGRADES, "CreepUpgrades.ts"));
  for (const [, cls] of pool.matchAll(/new\s+(\w+)\(\)/g)) {
    if (upgrades.has(cls)) upgrades.get(cls).stackable = true;
    else
      warnings.push(
        `CreepUpgrades.ts lists ${cls}, which is not a CreepUpgrade`,
      );
  }
  return upgrades;
}

function parseWaves(warnings) {
  const index = read(path.join(WAVES, "index.ts"));
  const files = Object.fromEntries(
    [...index.matchAll(/import\s*\{\s*(\w+)\s*\}\s*from\s*"\.\/(\w+)"/g)].map(
      (m) => [m[1], m[2]],
    ),
  );
  const order =
    /export\s+const\s+waves\s*=\s*\[([\s\S]*?)\]/.exec(index)?.[1] ?? "";
  const waves = [];
  for (const [, name] of order.matchAll(/(\w+)/g)) {
    if (!files[name]) {
      warnings.push(`Waves/index.ts: ${name} is not imported`);
      continue;
    }
    const file = path.join(WAVES, files[name] + ".ts");
    const found = exportedLiteral(parse(file));
    const wave = found && value(found.node);
    if (!wave?.portals) {
      warnings.push(`${rel(file)}: no wave found`);
      continue;
    }
    waves.push({ name, file: rel(file), wave });
  }
  return waves;
}

// Every source file with the creep types and ability ids it names
function sourceIndex() {
  const files = [];
  const walk = (dir) => {
    for (const e of fs.readdirSync(dir, { withFileTypes: true })) {
      const p = path.join(dir, e.name);
      if (e.isDirectory()) {
        if (p !== WAVES) walk(p);
      } else if (e.name.endsWith(".ts") && !e.name.endsWith(".d.ts")) {
        const text = read(p);
        files.push({
          file: p,
          text,
          types: new Set(
            [...text.matchAll(/CREEP_TYPE\.(\w+)/g)].map((m) => m[1]),
          ),
          ids: new Set(
            [...text.matchAll(/FourCC\("(\w{4})"\)/g)].map((m) => m[1]),
          ),
        });
      }
    }
  };
  walk(SRC);
  return files;
}

// A script as the page shows it: the comments above its exported classes and
// functions, and its top-level number constants in their commented groups
function scriptInfo({ file, text }, rules) {
  const sf = ts.createSourceFile(file, text, ts.ScriptTarget.Latest, true);
  const notes = [];
  const classes = [];
  const constants = [];
  let group = null;
  let previous = 0;
  for (const st of sf.statements) {
    const adjacent = !/\n\s*\n/.test(sf.text.slice(previous, st.getStart(sf)));
    previous = st.end;
    if (
      ts.isVariableStatement(st) &&
      st.declarationList.flags & ts.NodeFlags.Const
    ) {
      const comment = commentAbove(st, sf);
      if (comment || !adjacent || !group) group = { comment, values: [] };
      for (const d of st.declarationList.declarations) {
        const name = d.name.getText();
        const v = value(d.initializer);
        if (!/^[A-Z][A-Z0-9_]*$/.test(name) || typeof v === "string") continue;
        if (!constants.includes(group)) constants.push(group);
        group.values.push({
          name,
          value: typeof v === "number" ? v : d.initializer.getText(),
        });
      }
      continue;
    }
    group = null;
    if (
      (ts.isClassDeclaration(st) || ts.isFunctionDeclaration(st)) &&
      exported(st) &&
      st.name
    ) {
      classes.push(st.name.text);
      const note = commentAbove(st, sf);
      if (note) notes.push(note);
    }
  }
  return {
    file: rel(file),
    classes,
    notes,
    constants,
    // The Blight rules it reads, by the level they come in at
    rules: Object.entries(rules)
      .filter(([name]) => new RegExp(`BlightRule\\.${name}\\b`).test(text))
      .map(([name, level]) => ({ name, level }))
      .sort((a, b) => a.level - b.level),
  };
}

const field = (get, warnings, what) => {
  try {
    return get();
  } catch (e) {
    warnings.push(`${what}: ${e.message}`);
    return undefined;
  }
};

function abilityInfo(id, creep, warnings) {
  const f = (fieldId, level = 1) =>
    field(
      () => abilityField(id, fieldId, level),
      warnings,
      `ability ${id} ${fieldId}`,
    );
  const levels = Math.max(1, num(f("alev")));
  const tooltips = [];
  for (let level = 1; level <= levels; level++) {
    const text = abilityText(f("aub1", level), level);
    if (text && !tooltips.some((t) => t.text === text))
      tooltips.push({ level, text });
  }
  const cost = num(f("amcs")),
    cooldown = num(f("acdn"));
  const ability = {
    id,
    name: f("anam") ?? id,
    icon: f("aart") || null,
    levels,
    tooltips,
    cost,
    cooldown,
  };
  // An ability with a mana cost goes off as often as the creep's mana allows:
  // the game's AI casts it as soon as it can
  if (cost > 0 && creep.manaRegen > 0) {
    ability.cast =
      cost > creep.mana
        ? { never: true }
        : {
            every: round1(Math.max(cooldown, cost / creep.manaRegen)),
            first: round1(
              Math.max(0, (cost - creep.manaStart) / creep.manaRegen),
            ),
          };
  }
  return ability;
}

const averageBounty = (b) => b.base + (b.dice * (b.sides + 1)) / 2;

// What a creep turns into when it dies (the Gargoyle's Phoenix copy turns it
// to stone): that unit pays its own bounty when broken, or hatches again
function rebirthInfo(abilities, warnings) {
  const objects = loadMapObjects();
  for (const a of abilities) {
    if ((objects.ability.get(a.id)?.base ?? a.id) !== "Aphx") continue;
    const egg = field(
      () => abilityField(a.id, "Emeu"),
      warnings,
      `${a.id} Emeu`,
    );
    if (!egg) continue;
    const f = (fieldId) =>
      field(() => unitField(egg, fieldId), warnings, `${egg} ${fieldId}`);
    return {
      id: egg,
      name: f("unam") ?? egg,
      life: num(f("uhpm")),
      bounty: averageBounty({
        base: num(f("ubba")),
        dice: num(f("ubdi")),
        sides: num(f("ubsi")),
      }),
      seconds: num(
        field(() => abilityField(a.id, "ahdu"), warnings, `${a.id} ahdu`),
      ),
    };
  }
  return null;
}

// The gold the player starts with, and with Empty Coffers
function parseGold(warnings) {
  const find = (file, re, what) => {
    const v = Number(re.exec(read(path.join(GAME, file)))?.[1]);
    if (!Number.isFinite(v)) warnings.push(`${file}: ${what} not found`);
    return v;
  };
  return {
    start: find(
      "Game.ts",
      /setState\(\s*PLAYER_STATE_RESOURCE_GOLD,\s*(\d+)\s*\)/,
      "the starting gold",
    ),
    emptyStart: find(
      "GameSetupSystem.ts",
      /EMPTY_COFFERS\)\)\s*\{[\s\S]*?PLAYER_STATE_RESOURCE_GOLD,\s*(\d+)/,
      "Empty Coffers' starting gold",
    ),
  };
}

function creepInfo({ key, id, comment }, bosses, warnings) {
  const f = (fieldId) =>
    field(() => unitField(id, fieldId), warnings, `${key} (${id}) ${fieldId}`);
  const bounty = {
    base: num(f("ubba")),
    dice: num(f("ubdi")),
    sides: num(f("ubsi")),
  };
  const enabled = num(f("uaen"));
  const weapons = [];
  for (const w of [1, 2]) {
    if (!(enabled & w)) continue;
    const s = field(
      () => unitStats(id, w),
      warnings,
      `${key} (${id}) weapon ${w}`,
    );
    if (!s) continue;
    weapons.push({
      damage: round(s.damage),
      min: s.min,
      max: s.max,
      cooldown: round(s.cooldown),
      dps: round(s.dps),
      range: round(s.range),
      attackType: s.attackType,
      targets: s.targets,
      splash:
        s.weaponType === "msplash" || s.weaponType === "artillery"
          ? s.splashFull
          : 0,
    });
  }
  const creep = {
    key,
    id,
    comment,
    boss: bosses.has(key),
    name: f("unam") ?? key,
    suffix: f("unsf") || null,
    icon: f("uico") || null,
    level: num(f("ulev")),
    life: num(f("uhpm")),
    regen: num(f("uhpr")),
    regenType: f("uhrt") ?? null,
    armor: num(f("udef")),
    armorType: f("udty") ?? null,
    mana: num(f("umpm")),
    manaStart: num(f("umpi")),
    manaRegen: round(num(f("umpr"))),
    speed: num(f("umvs")),
    moveType: f("umvt") ?? null,
    bounty: {
      ...bounty,
      min: bounty.base + bounty.dice,
      max: bounty.base + bounty.dice * bounty.sides,
      avg: averageBounty(bounty),
    },
    weapons,
    dps: weapons.reduce((best, w) => Math.max(best, w.dps), 0),
  };
  creep.abilities = String(f("uabi") ?? "")
    .split(",")
    .map((s) => s.trim())
    .filter(Boolean)
    .map((a) => abilityInfo(a, creep, warnings));
  creep.rebirth = rebirthInfo(creep.abilities, warnings);
  return creep;
}

export function buildCreepData() {
  const warnings = [];
  const bosses = parseBosses();
  const blight = parseBlight(warnings);
  const upgrades = parseUpgrades(warnings);
  const creeps = parseCreepTypes(warnings).map((t) =>
    creepInfo(t, bosses, warnings),
  );
  const byKey = new Map(creeps.map((c) => [c.key, c]));
  for (const key of bosses)
    if (!byKey.has(key))
      warnings.push(`Champions.ts: boss CREEP_TYPE.${key} is not a creep type`);

  // Scripts: a file names a creep through its CREEP_TYPE or one of its
  // abilities; abilities most creeps have (Critical Strike) name none of them
  const sources = sourceIndex();
  const owners = new Map();
  for (const c of creeps)
    for (const a of c.abilities)
      (owners.get(a.id) ?? owners.set(a.id, new Set()).get(a.id)).add(c.key);
  const linked = (src, c) =>
    src.types.has(c.key) ||
    c.abilities.some((a) => owners.get(a.id).size < 3 && src.ids.has(a.id));
  const scripts = new Map();
  for (const src of sources) {
    const of = creeps.filter((c) => linked(src, c));
    if (of.length === 0 || of.length >= 3) continue;
    scripts.set(src.file, {
      ...scriptInfo(src, blight.rules),
      creeps: of.map((c) => c.key),
      ids: src.ids,
    });
  }
  // and the creep types its abilities' object data names: the Colossal
  // Gargoyle's landing is a Chaos that turns it into its ground form
  const objects = loadMapObjects();
  const byId = new Map(creeps.map((c) => [c.id, c]));
  for (const s of scripts.values())
    for (const id of s.ids)
      for (const v of objects.ability.get(id)?.fields.values() ?? [])
        for (const part of String(v).split(",")) {
          const c = byId.get(part.trim());
          if (c && !s.creeps.includes(c.key)) s.creeps.push(c.key);
        }
  for (const c of creeps) {
    c.scripts = [...scripts.values()]
      .filter((s) => s.creeps.includes(c.key))
      .map((s) => s.file);
    // A scripted ability's name is its script's: the game's is the ability it copies (Exhume Corpses)
    for (const a of c.abilities)
      a.scripts = [...scripts.values()]
        .filter((s) => s.ids.has(a.id))
        .map((s) => ({ file: s.file, name: splitCamel(s.classes[0] ?? "") }));
  }

  const waves = parseWaves(warnings).map(({ name, file, wave }, i) => {
    const number = i + 1;
    let nonBoss = 0;
    const portals = wave.portals.map((groups, p) => {
      let t = 0;
      const out = [];
      for (const g of groups ?? []) {
        const key = /^CREEP_TYPE\.(\w+)$/.exec(g.unitTypeId?.ref ?? "")?.[1];
        const creep = byKey.get(key);
        if (!creep) {
          warnings.push(
            `${file}: portal ${p + 1} spawns ${JSON.stringify(g.unitTypeId)}, not a creep type`,
          );
          continue;
        }
        const count = Number(g.count) || 0;
        const delay = Number(g.delay) || 0;
        // A group of no creeps is a pause: it only waits its delay
        const spawns = Math.max(0, count);
        const takes = delay * Math.max(1, spawns);
        if (!creep.boss) nonBoss += count;
        out.push({
          creep: key,
          count,
          spawns,
          delay,
          start: round(t + delay),
          end: round(t + takes),
          attackImmediately: !!g.attackImmediately,
        });
        t += takes;
      }
      // When its last creep comes: a pause at the end spawns nothing
      const spawned = out.filter((g) => g.spawns > 0).map((g) => g.end);
      return { groups: out, end: Math.max(0, ...spawned) };
    });
    const all = portals.flatMap((p) => p.groups);
    const bonus = (wave.bonusUpgrades ?? []).map((u) => u?.new).filter(Boolean);
    for (const cls of bonus) {
      if (upgrades.has(cls)) upgrades.get(cls).bonusWaves.push(number);
      else warnings.push(`${file}: bonus upgrade ${cls} is not a CreepUpgrade`);
    }
    return {
      number,
      name,
      file,
      portals,
      creeps: all.reduce((s, g) => s + g.spawns, 0),
      bosses: [
        ...new Set(
          all
            .filter((g) => g.spawns > 0 && byKey.get(g.creep).boss)
            .map((g) => g.creep),
        ),
      ],
      // Champions.ts: one in every 10 of its creeps, at least one, bosses never
      champions: nonBoss > 0 ? Math.max(1, Math.floor(nonBoss / 10)) : 0,
      spawning: Math.max(0, ...portals.map((p) => p.end)),
      bonusUpgrades: bonus,
      freeRerolls: wave.freeRerolls ?? null,
      sound: wave.sound?.ref ?? null,
      message: typeof wave.message === "string" ? wave.message : null,
    };
  });

  for (const c of creeps)
    c.waves = waves
      .filter((w) =>
        w.portals.some((p) =>
          p.groups.some((g) => g.spawns > 0 && g.creep === c.key),
        ),
      )
      .map((w) => w.number);
  // A creep no wave spawns that shares a script with a boss is one of its forms
  for (const c of creeps) {
    c.forms = c.boss
      ? creeps
          .filter(
            (o) =>
              o !== c &&
              !o.waves.length &&
              o.scripts.some((s) => c.scripts.includes(s)),
          )
          .map((o) => o.key)
      : [];
  }

  // What it takes to be rid of a creep, and what that pays: a boss with a form
  // dies as its last form (the Colossal Gargoyle lands instead of dying), and a
  // creep that turns to stone is gone once the stone is broken (it pays too)
  for (const c of creeps) {
    const forms = c.forms.map((k) => byKey.get(k));
    const last = forms.at(-1) ?? c;
    c.rid = {
      life:
        c.life + forms.reduce((s, f) => s + f.life, 0) + (c.rebirth?.life ?? 0),
      bounty: round(last.bounty.avg + (c.rebirth?.bounty ?? 0)),
    };
  }
  for (const w of waves) {
    const all = w.portals.flatMap((p) => p.groups);
    const sum = (f) =>
      round(all.reduce((s, g) => s + g.spawns * f(byKey.get(g.creep)), 0));
    w.life = sum((c) => c.rid.life);
    w.dps = sum((c) => c.dps);
    w.bounty = sum((c) => c.rid.bounty);
  }

  // The player's gold before and after each wave: what they start with and
  // every bounty so far
  const gold = parseGold(warnings);
  let total = Number.isFinite(gold.start) ? gold.start : 0;
  for (const w of waves) {
    w.goldBefore = Math.round(total);
    total += w.bounty;
    w.goldAfter = Math.round(total);
  }

  return {
    creeps,
    waves,
    gold,
    scripts: Object.fromEntries(
      [...scripts].map(([file, s]) => [rel(file), { ...s, ids: undefined }]),
    ),
    upgrades: [...upgrades.values()],
    blight: blight.levels,
    rules: blight.rules,
    warnings,
  };
}
