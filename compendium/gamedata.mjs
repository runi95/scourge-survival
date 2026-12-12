// The game's data and the map's, for every section of the Compendium: the
// local Warcraft III install read through CASC (icons and the unit and ability
// tables) and the map's object data and strings, read when first asked for and
// kept until the map changes (mapChanged()).

import fs from "node:fs";
import path from "node:path";
import zlib from "node:zlib";
import crypto from "node:crypto";
import { execFile } from "node:child_process";
import { fileURLToPath } from "node:url";

export const HERE = path.dirname(fileURLToPath(import.meta.url));
export const ROOT = path.resolve(HERE, "..");
export const SRC = path.join(ROOT, "src");
export const MAP = path.resolve(
  ROOT,
  process.env.PROJECT_MAPPATH ??
    JSON.parse(fs.readFileSync(path.join(ROOT, "project-config.json"), "utf8"))
      .mapPath,
);
// Not committed: what the page writes, and the decoded icons
export const LOCAL = path.join(HERE, "local");
const CACHE = path.join(LOCAL, "cache");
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

export const read = (p) => fs.readFileSync(p, "utf8");
export const rel = (p) => path.relative(ROOT, p);

// ---------------------------------------------------------------- map

export function loadWts() {
  const strings = new Map();
  const re = /STRING (\d+)\r?\n(?:\/\/.*\r?\n)?\{\r?\n([\s\S]*?)\r?\n\}/g;
  for (const m of read(path.join(MAP, "war3map.wts")).matchAll(re))
    strings.set(Number(m[1]), m[2].replace(/\r\n/g, "\n"));
  return strings;
}

// String fields of custom items (war3map.w3t + war3mapSkin.w3t, v2/v3), TRIGSTRs resolved
export function customItems() {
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
export function loadCasc() {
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
export function iconPng(iconPath) {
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
export function parseSlk(text) {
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

export function readObjectData(file, levels) {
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
export function usesCustomBalance() {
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
// The game's text files (Profile in the metadata): names, icons and
// tooltips by unit or ability id, keys in lower case
function parseProfile(text, into) {
  let section = null;
  for (const raw of text.split(/\r?\n/)) {
    const line = raw.trim();
    if (!line || line.startsWith("//")) continue;
    const head = /^\[(.+)\]$/.exec(line);
    if (head) {
      section = into.get(head[1]) ?? into.set(head[1], {}).get(head[1]);
      continue;
    }
    const eq = line.indexOf("=");
    if (section && eq > 0)
      section[line.slice(0, eq).trim().toLowerCase()] = line.slice(eq + 1);
  }
}

// A text field's value at a level: leveled fields list theirs as
// "one","two",...; an icon field can list several, the first is its own
function profileValue(raw, meta, level) {
  if (raw == null) return undefined;
  if (Number(meta.repeat) > 0 || meta.type === "icon") {
    const values = [];
    let current = "",
      quoted = false;
    for (const ch of raw) {
      if (ch === '"') quoted = !quoted;
      else if (ch === "," && !quoted) {
        values.push(current);
        current = "";
      } else current += ch;
    }
    values.push(current);
    if (meta.type === "icon") return values[0];
    return values[Math.min(level, values.length) - 1];
  }
  return raw.replace(/^"([\s\S]*)"$/, "$1");
}

export function loadGameTables() {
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
  // Every locale-free text file and the English strings, base files first
  const profile = (pattern) => {
    const into = new Map();
    const files = [...c.names.keys()]
      .filter(
        (key) =>
          /^war3\.w3mod:(_locales\/enus\.w3mod:)?units\/[^/]+$/.test(key) &&
          pattern.test(key),
      )
      .sort((a, b) => a.includes("_locales") - b.includes("_locales"));
    for (const key of files)
      parseProfile(c.readCkey(c.names.get(key)).toString("utf8"), into);
    return into;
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
    unitProfile: profile(
      /(unitfunc|unitskin|unitstrings|unitskinstrings)\.txt$/,
    ),
    abilityProfile: profile(
      /(abilityfunc|abilityskin|abilitystrings|abilityskinstrings)\.txt$/,
    ),
  };
  return gameTables;
}

let mapObjects = null;
let mapStrings = null;
// A map field's value with its TRIGSTR_ reference replaced by the string
function mapValue(value) {
  const ref = typeof value === "string" && /^TRIGSTR_(\d+)$/.exec(value);
  if (!ref) return value;
  mapStrings ??= loadWts();
  return mapStrings.get(Number(ref[1])) ?? value;
}
export function loadMapObjects() {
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

export const num = (v) => {
  const s = typeof v === "string" ? v.trim() : v;
  return s == null || s === "" || s === "-" || s === "_" ? 0 : Number(s);
};

// A unit field (e.g. ua1b) by its object editor id
export function unitField(id, fieldId) {
  const custom = loadMapObjects().unit.get(id);
  if (custom?.fields.has(`${fieldId}@0`))
    return mapValue(custom.fields.get(`${fieldId}@0`));
  const t = loadGameTables();
  const meta = t.unitMeta.get(fieldId);
  if (!meta) throw new Error(`unknown unit field ${fieldId}`);
  if (meta.slk === "Profile") {
    const text = t.unitProfile.get(custom?.base ?? id);
    return profileValue(text?.[meta.field.toLowerCase()], meta, 1);
  }
  const row = t.unit[meta.slk]?.get(custom?.base ?? id);
  if (!row) throw new Error(`unit ${id} not found`);
  return row[meta.field];
}

// An ability field (e.g. Ocl1, aran) at a level
export function abilityField(id, fieldId, level = 1) {
  const custom = loadMapObjects().ability.get(id);
  for (const key of [`${fieldId}@${level}`, `${fieldId}@0`])
    if (custom?.fields.has(key)) return mapValue(custom.fields.get(key));
  const t = loadGameTables();
  const meta = t.abilityMeta.get(fieldId);
  if (!meta) throw new Error(`unknown ability field ${fieldId}`);
  if (meta.slk === "Profile") {
    const text = t.abilityProfile.get(custom?.base ?? id);
    return profileValue(text?.[meta.field.toLowerCase()], meta, level);
  }
  const row = t.ability.get(custom?.base ?? id);
  if (!row) throw new Error(`ability ${id} not found`);
  let column = meta.field;
  if (column === "Data") column = "Data" + "ABCDEFGHI"[Number(meta.data) - 1];
  if (Number(meta.repeat) > 0) column += level;
  return row[column];
}

// What formulas get to work with: a unit's attack (weapon 1 or 2)
export function unitStats(id, weapon = 1) {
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
// A tooltip with the game's placeholders filled in: <A01O,DataA1> is that
// ability's field at level 1, <A01O,DataA1,%> the same as a percentage
export function abilityText(text, level = 1) {
  if (!text) return text ?? "";
  return text.replace(
    /<(\w{4}),([A-Za-z]+?)([A-I]?)(\d*)(,%)?>/g,
    (match, id, name, letter, at, percent) => {
      try {
        const field = placeholderField(id, name + letter);
        if (!field) return match;
        const value =
          num(abilityField(id, field, Number(at) || level)) *
          (percent ? 100 : 1);
        return String(Math.round(value * 100) / 100);
      } catch {
        return match;
      }
    },
  );
}

// The field id a placeholder's column (DataA, Dur, Cool, ...) stands for: the
// metadata row for the ability's own kind, else the shared one
function placeholderField(id, column) {
  const t = loadGameTables();
  const alias = loadMapObjects().ability.get(id)?.base ?? id;
  const code = t.ability.get(alias)?.code ?? alias;
  const data = /^Data([A-I])$/.exec(column);
  const name = data ? "Data" : column;
  const rows = [...t.abilityMeta.values()].filter(
    (r) =>
      r.field === name &&
      (!data || Number(r.data) === "ABCDEFGHI".indexOf(data[1]) + 1),
  );
  const own = rows.find((r) =>
    (r.useSpecific ?? "").split(",").some((k) => k === alias || k === code),
  );
  return (own ?? rows.find((r) => !r.useSpecific))?.ID;
}

export const abilityValue = (id, fieldId, level = 1) =>
  num(abilityField(id, fieldId, level));

// The map is polled instead: the World Editor deletes and recreates the whole
// map folder on every save, which file watchers lose track of after a while.
// Every file's path, size and modification time make up its signature.
let mapSignature = null;
export function mapChanged() {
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
  mapStrings = null;
  return !first;
}
