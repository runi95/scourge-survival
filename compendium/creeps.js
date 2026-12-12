// The Compendium's Waves and Creeps tabs, from /creeps.json. Runs after the
// page's own script and uses its helpers:
/* global $, esc, icon, wc3text, extraTips, events */

let CREEPS = null;
let creepById = {},
  creepByKey = {},
  upgradeByCls = {};

const ATTACK_TYPES = {
  normal: "Normal",
  pierce: "Pierce",
  siege: "Siege",
  magic: "Magic",
  chaos: "Chaos",
  hero: "Hero",
  spells: "Spells",
};
const ARMOR_TYPES = {
  small: "Light",
  medium: "Medium",
  large: "Heavy",
  fort: "Fortified",
  hero: "Hero",
  divine: "Divine",
  none: "Unarmored",
  normal: "Normal",
};
const REGEN_TYPES = {
  always: "always",
  blight: "on Blight",
  night: "at night",
  day: "by day",
  none: "never",
};
const MOVE_TYPES = {
  foot: "ground",
  horse: "ground",
  fly: "air",
  hover: "hover",
  float: "water",
  amph: "amphibious",
};

// 1,234 or 12.5
const fmt = (v, digits = 2) =>
  Number(v).toLocaleString("en-US", {
    maximumFractionDigits: Math.abs(v) >= 100 ? 0 : digits,
  });
const plural = (n, one, many = one + "s") =>
  `${fmt(n)} ${n === 1 ? one : many}`;
const muted = (s) => `<span style="color:#aaa">${s}</span>`;

// A Blight level as a pill in its colour (BLIGHT_LEVELS' aarrggbb)
function blightPill(level, label) {
  const b = CREEPS.blight[level];
  if (!b) return "";
  return `<span class="pill game-color" style="color:#${esc(b.color.slice(2))}" data-tip="b:${level}">${esc(label ?? `Blight ${level} · ${b.name}`)}</span>`;
}
const ruleName = (rule) => CREEPS.blight[CREEPS.rules[rule]]?.name ?? rule;

const attackText = (w) =>
  `${w.min === w.max ? fmt(w.min) : `${fmt(w.min)}–${fmt(w.max)}`} every ${fmt(w.cooldown)} s`;
function targetsText(w) {
  const t = String(w.targets ?? "").split(",");
  const air = t.includes("air"),
    ground = t.includes("ground");
  return air && !ground ? ", air only" : ground && !air ? ", ground only" : "";
}

// A creep's numbers, one item each
function statItems(c) {
  const items = [
    `Life <b>${fmt(c.life)}</b>` +
      (c.regen
        ? ` (+${fmt(c.regen)}/s ${esc(REGEN_TYPES[c.regenType] ?? c.regenType)})`
        : ""),
    `Armor <b>${fmt(c.armor)}</b> ${esc(ARMOR_TYPES[c.armorType] ?? c.armorType)}`,
  ];
  c.weapons.forEach((w, i) =>
    items.push(
      `${c.weapons.length > 1 ? `Attack ${i + 1}` : "Attack"} <b>${attackText(w)}</b> (${fmt(w.dps)} DPS), ` +
        `${esc(ATTACK_TYPES[w.attackType] ?? w.attackType)}, range ${fmt(w.range)}` +
        (w.splash ? `, splash ${fmt(w.splash)}` : "") +
        targetsText(w),
    ),
  );
  items.push(
    `Speed <b>${fmt(c.speed)}</b> ${esc(MOVE_TYPES[c.moveType] ?? c.moveType)}`,
  );
  if (c.mana)
    items.push(
      `Mana <b>${fmt(c.mana)}</b> (+${fmt(c.manaRegen)}/s` +
        (c.manaStart ? `, starts with ${fmt(c.manaStart)}` : "") +
        ")",
    );
  items.push(
    c.forms?.length
      ? `Bounty <b>${fmt(c.rid.bounty)}</b> gold, when its last form dies`
      : `Bounty <b>${fmt(c.bounty.avg)}</b> gold` +
          (c.bounty.min !== c.bounty.max
            ? ` (${fmt(c.bounty.min)}–${fmt(c.bounty.max)})`
            : "") +
          (c.rebirth
            ? `, + ${fmt(c.rebirth.bounty)} for breaking its ${esc(c.rebirth.name)} (else it hatches again after ${fmt(c.rebirth.seconds)} s)`
            : ""),
  );
  return items;
}

// A scripted ability is named after its script (the game's name is the
// ability it copies, Exhume Corpses)
const abilityName = (a) =>
  a.scripts
    .map((s) => s.name)
    .filter(Boolean)
    .join(" + ") || a.name;
const isMajor = (a) => a.scripts.length > 0 || !!a.cast;
function castText(a) {
  if (!a.cast) return "";
  if (a.cast.never)
    return `Costs ${fmt(a.cost)} mana, more than the creep has: never cast`;
  return (
    `${fmt(a.cost)} mana: cast every ${fmt(a.cast.every, 1)} s, the first ` +
    (a.cast.first ? `after ${fmt(a.cast.first, 1)} s` : "on arrival")
  );
}
function tooltipText(a) {
  if (a.tooltips.length === 1) return wc3text(a.tooltips[0].text);
  return a.tooltips
    .map((t) => `<b>Level ${t.level}:</b> ${wc3text(t.text)}`)
    .join("\n");
}

const creepChip = (c, count, extra = "", tip = `c:${c.id}`, after = "") =>
  `<span class="creep-chip${c.boss ? " boss" : ""}${extra}" data-tip="${esc(tip)}">${icon(c, true)}` +
  (count != null ? `<b>${fmt(count)}×</b>` : "") +
  `${esc(c.name)}${after}</span>`;
const abilityChip = (c, a) =>
  `<span class="upgrade-chip" data-tip="a:${esc(c.id)}/${esc(a.id)}">${icon({ name: abilityName(a), icon: a.icon }, true)}${esc(abilityName(a))}</span>`;
const abilityIcon = (c, a) =>
  `<span data-tip="a:${esc(c.id)}/${esc(a.id)}">${icon({ name: abilityName(a), icon: a.icon }, true)}</span>`;
const upgradeChip = (u) =>
  `<span class="upgrade-chip" data-tip="u:${esc(u.cls)}">${icon(u, true)}${esc(u.name)}</span>`;
const wavesText = (c) =>
  c.waves.length
    ? `${c.waves.length > 1 ? "Waves" : "Wave"} ${c.waves.join(", ")}`
    : "in no wave";

// ---------------------------------------------------------------- tooltips

extraTips.c = (id) => {
  const c = creepById[id];
  return (
    `<b>${esc(c.name)}</b>  ${muted(`${esc(c.id)}${c.suffix ? " · " + esc(c.suffix) : ""} · ${wavesText(c)}`)}` +
    (c.comment ? `\n${muted(esc(c.comment))}` : "") +
    `\n\n${statItems(c).join("\n")}` +
    (c.abilities.length
      ? `\n\n${c.abilities.map((a) => "• " + esc(abilityName(a))).join("\n")}`
      : "") +
    `\n\n${muted("Before the Scourge's upgrades")}`
  );
};
extraTips.a = (id) => {
  const [unitId, abilityId] = id.split("/");
  const a = creepById[unitId].abilities.find((x) => x.id === abilityId);
  return (
    `<b>${esc(abilityName(a))}</b>  ${muted(`${esc(a.id)}${a.scripts.length ? " · " + esc(a.name) : ""}`)}` +
    (a.cast ? `\n${esc(castText(a))}` : "") +
    (a.tooltips.length ? `\n\n${tooltipText(a)}` : "") +
    (a.scripts.length
      ? `\n\n${muted(a.scripts.map((s) => esc(s.file)).join("\n"))}`
      : "")
  );
};
extraTips.g = (id) => {
  const [w, p, i] = id.split(".").map(Number);
  const g = CREEPS.waves[w].portals[p].groups[i];
  const c = creepByKey[g.creep];
  if (!g.spawns)
    return (
      `<b>A pause of ${fmt(g.delay)} s</b>  ${muted(`wave ${w + 1}, portal ${p + 1}`)}\n` +
      `Nothing comes from ${fmt(g.end - g.delay)} s to ${fmt(g.end)} s`
    );
  return (
    `<b>${fmt(g.spawns)} × ${esc(c.name)}</b>  ${muted(`wave ${w + 1}, portal ${p + 1}`)}\n` +
    `One every ${fmt(g.delay)} s, ` +
    (g.spawns > 1
      ? `from ${fmt(g.start)} s to ${fmt(g.end)} s`
      : `at ${fmt(g.start)} s`) +
    (g.attackImmediately ? "\nAttack the hero at once" : "") +
    `\n\n${extraTips.c(c.id)}`
  );
};
extraTips.u = (cls) => {
  const u = upgradeByCls[cls];
  return (
    `<b>${esc(u.name)}</b>  ${muted(`${esc(u.research ?? "")} · ${u.stackable ? `up to ${plural(u.maxLevel, "level")}` : `bonus of wave ${u.bonusWaves.join(", ")}`}`)}\n\n` +
    (u.lastDescription
      ? `<b>Level 1:</b> ${wc3text(u.description)}\n<b>Level ${u.maxLevel}:</b> ${wc3text(u.lastDescription)}`
      : wc3text(u.description)) +
    `\n\n${muted(esc(u.file))}`
  );
};
extraTips.b = (level) => {
  const b = CREEPS.blight[level];
  return `<b>Blight ${level}: ${esc(b.name)}</b>\n\n${wc3text(b.description)}`;
};

// ---------------------------------------------------------------- waves

const GOLD_ICON = "UI\\Feedback\\Resources\\ResourceGold.blp";

// Under a wave: the gold its creeps pay in bounty, and the player's gold by its
// end (the start and every bounty so far), on a bar as long as the gold after
// the last wave: what they had before it, then what it adds
function goldFooter(w) {
  const G = CREEPS.gold;
  const max = Math.max(1, ...CREEPS.waves.map((x) => x.goldAfter));
  const pct = (v) => `${(100 * v) / max}%`;
  const start =
    `the ${fmt(G.start)} gold the player starts with` +
    (Number.isFinite(G.emptyStart)
      ? ` (${fmt(G.emptyStart)} from Blight ${CREEPS.rules.EMPTY_COFFERS}, ${ruleName("EMPTY_COFFERS")})`
      : "");
  return `<div class="wave-gold">
    <img class="coin" src="/icon?p=${encodeURIComponent(GOLD_ICON)}" alt="" onerror="this.remove()">
    <div class="gold-gain">
      <span><b>+${fmt(w.bounty)}</b> gold in bounty</span>
      <div class="gold-bar" title="${esc(`${fmt(w.goldBefore)} before the wave, +${fmt(w.bounty)} from it, of ${fmt(max)} by the last wave`)}"><span class="before" style="width:${pct(w.goldBefore)}"></span><span class="gained" style="width:${pct(w.bounty)}"></span></div>
    </div>
    <div class="gold-total" title="${esc(`${start[0].toUpperCase()}${start.slice(1)} and every bounty so far`)}"><b>${fmt(w.goldAfter)}</b><span>gold by its end</span></div>
  </div>`;
}

function renderWaves() {
  const maxLife = Math.max(1, ...CREEPS.waves.map((w) => w.life));
  const champions = CREEPS.rules.CHAMPIONS;
  const waves = CREEPS.waves
    .map((w, wi) => {
      const portals = w.portals
        .map((p, pi) => {
          if (!p.groups.length) return "";
          const chips = p.groups
            .map((g, gi) =>
              g.spawns
                ? creepChip(
                    creepByKey[g.creep],
                    g.spawns,
                    "",
                    `g:${wi}.${pi}.${gi}`,
                    g.attackImmediately ? ` <span class="attack">⚔</span>` : "",
                  )
                : `<span class="pause-chip" data-tip="g:${wi}.${pi}.${gi}">⏸ ${fmt(g.delay)} s</span>`,
            )
            .join(`<span class="then">›</span>`);
          return `<div class="portal"><span class="portal-label">Portal ${pi + 1}</span>${chips}<span class="muted">· all out at ${fmt(p.end)} s</span></div>`;
        })
        .join("");
      const extras = [
        ...w.bonusUpgrades.map(
          (cls) =>
            `<span>Bonus ${upgradeByCls[cls] ? upgradeChip(upgradeByCls[cls]) : esc(cls)}</span>`,
        ),
        w.freeRerolls
          ? `<span title="None from ${esc(`Blight ${CREEPS.rules.SCARCE_REROLLS} (${ruleName("SCARCE_REROLLS")})`)}">+${plural(w.freeRerolls, "free reroll")}</span>`
          : "",
        w.message
          ? `<span class="message gametext">${wc3text(w.message)}</span>`
          : "",
        w.sound
          ? `<span title="${esc(w.sound)}">♪ ${esc(
              w.sound
                .replace(/^Sounds\./, "")
                .toLowerCase()
                .replace(/_/g, " "),
            )}</span>`
          : "",
      ].filter(Boolean);
      return `<div class="wave${w.bosses.length ? " boss-wave" : ""}">
        <div class="wave-no"><span class="num">${w.number}</span>${w.bosses.length ? `<span class="pill boss">Boss</span>` : ""}</div>
        <div class="wave-body">${portals}${extras.length ? `<div class="wave-extras">${extras.join("")}</div>` : ""}</div>
        <div class="wave-totals">
          <b>${fmt(w.creeps)}</b><span>creeps</span>
          <b>${fmt(w.life)}</b><span>life</span>
          <b>${fmt(w.dps)}</b><span>damage per second</span>
          <b>${fmt(w.champions)}</b><span title="From ${esc(`Blight ${champions} (${ruleName("CHAMPIONS")})`)}">${w.champions === 1 ? "champion" : "champions"} (Blight ${champions}+)</span>
          <div class="life-bar" title="Life, against the wave with the most"><span style="width:${(100 * w.life) / maxLife}%"></span></div>
        </div>
        ${goldFooter(w)}
      </div>`;
    })
    .join("");

  const pool = CREEPS.upgrades.filter((u) => u.stackable);
  const bonus = CREEPS.upgrades
    .filter((u) => !u.stackable)
    .sort((a, b) => (a.bonusWaves[0] ?? 99) - (b.bonusWaves[0] ?? 99));
  const upgradeName = (u) =>
    `<span class="name-cell" data-tip="u:${esc(u.cls)}">${icon(u, true)}${esc(u.name)}</span>`;

  $("wavesMain").innerHTML = `
    <h2>Waves <span class="hint">Each wave's creeps by portal, in the order they spawn. The totals are the creeps' own numbers, before the Scourge's upgrades and its champions: the life it takes to be rid of them (a Gargoyle's with its stone form, a boss's with its other forms) and the damage per second of their attacks. Under each wave, the gold its creeps pay in bounty on average and the player's gold by its end: what they start with and every bounty so far.</span></h2>
    <div class="waves">${waves}</div>
    <h2>Scourge upgrades <span class="hint">Every wave raises upgrades from this pool, in an order rolled once a game; the Blight level decides how many and by how much (${esc(ruleName("FESTERING"))}, ${esc(ruleName("EMPOWERED"))}, ${esc(ruleName("FORTIFIED"))}, ${esc(ruleName("RUTHLESS"))}).</span></h2>
    <table class="plain">
      <tr><th>Upgrade</th><th>Research</th><th class="num-cell">Levels</th><th>First level</th><th>Last level</th></tr>
      ${pool
        .map(
          (u) =>
            `<tr><td>${upgradeName(u)}</td><td><code class="file">${esc(u.research)}</code></td><td class="num-cell">${fmt(u.maxLevel)}</td><td class="text gametext">${wc3text(u.description)}</td><td class="text gametext">${wc3text(u.lastDescription ?? "")}</td></tr>`,
        )
        .join("")}
    </table>
    <h2>Boss wave bonuses <span class="hint">Every boss wave also gives the Scourge its bonus upgrade, at every Blight level.</span></h2>
    <table class="plain">
      <tr><th>Upgrade</th><th>Research</th><th class="num-cell">Wave</th><th>Effect</th></tr>
      ${bonus
        .map(
          (u) =>
            `<tr><td>${upgradeName(u)}</td><td><code class="file">${esc(u.research)}</code></td><td class="num-cell">${u.bonusWaves.join(", ") || "none"}</td><td class="text gametext">${wc3text(u.description)}</td></tr>`,
        )
        .join("")}
    </table>
    <h2>Blight levels <span class="hint">A level adds its rule to every rule below it.</span></h2>
    <table class="plain">
      <tr><th class="num-cell">Level</th><th>Rule</th><th>Effect</th></tr>
      ${CREEPS.blight
        .map(
          (b) =>
            `<tr><td class="num-cell"><span class="blight-level game-color" style="color:#${esc(b.color.slice(2))}">${b.level}</span></td><td><b>${esc(b.name)}</b></td><td class="text gametext">${wc3text(b.description)}</td></tr>`,
        )
        .join("")}
    </table>`;
}

// ---------------------------------------------------------------- creeps

// An ability's row, with the scripts that make it under it
function abilitySection(c) {
  const major = c.abilities.filter(isMajor);
  const minor = c.abilities.filter((a) => !isMajor(a));
  return (
    major
      .map(
        (a) => `<div class="ability-row">
          ${icon({ name: abilityName(a), icon: a.icon })}
          <div class="what">
            <div><b>${esc(abilityName(a))}</b> <span class="muted">${esc(a.id)}${a.name !== abilityName(a) ? " · " + esc(a.name) : ""}</span></div>
            ${a.cast ? `<div class="muted">${esc(castText(a))}</div>` : ""}
            ${a.tooltips.length ? `<div class="tooltip-text gametext">${tooltipText(a)}</div>` : ""}
            ${a.scripts.map((sc) => scriptSection(sc.file)).join("")}
          </div>
        </div>`,
      )
      .join("") +
    (minor.length
      ? `<div class="chips"><span class="subhead">Also</span>${minor.map((a) => abilityChip(c, a)).join("")}</div>`
      : "")
  );
}

function scriptSection(file) {
  const s = CREEPS.scripts[file];
  const value = (v) =>
    `<code class="${/^MASTERED_/.test(v.name) ? "mastered" : ""}">${esc(v.name)} <b>${esc(typeof v.value === "number" ? fmt(v.value, 6) : v.value)}</b></code>`;
  return `<div class="script">
    <div class="script-head"><code class="file">${esc(file)}</code>${s.rules.map((r) => blightPill(r.level, `${ruleName(r.name)} · Blight ${r.level}`)).join("")}</div>
    ${s.notes.map((n) => `<p class="note">${esc(n)}</p>`).join("")}
    ${
      s.constants.length
        ? `<div class="constants">${s.constants
            .map(
              (g) =>
                `<div class="group">${g.comment ? `<span class="why">${esc(g.comment)}</span>` : ""}${g.values.map(value).join("")}</div>`,
            )
            .join("")}</div>`
        : ""
    }
  </div>`;
}

function bossCard(c) {
  const forms = c.forms.map((k) => creepByKey[k]);
  // The scripts no ability of its own is made by: its other behaviour
  const made = new Set(
    c.abilities.flatMap((a) => a.scripts.map((sc) => sc.file)),
  );
  const others = c.scripts.filter((f) => !made.has(f));
  return `<section class="boss-card">
    <div class="boss-head">
      ${icon(c)}
      <div>
        <div class="name">${esc(c.name)}</div>
        <div class="meta"><span class="pill boss">Boss</span><span class="muted">${esc(c.id)} · ${wavesText(c)}</span></div>
      </div>
    </div>
    <div class="statline">${statItems(c)
      .map((s) => `<span>${s}</span>`)
      .join("")}</div>
    ${abilitySection(c)}
    ${forms
      .map(
        (f) => `<div class="form-card">
          <div><b>${esc(f.name)}</b> <span class="muted">${esc(f.id)}${f.suffix ? " · " + esc(f.suffix) : ""}${f.comment ? " · " + esc(f.comment) : ""}</span></div>
          <div class="statline">${statItems(f)
            .map((s) => `<span>${s}</span>`)
            .join("")}</div>
          ${abilitySection(f)}
        </div>`,
      )
      .join("")}
    ${
      others.length
        ? `<div class="subhead">${others.length < c.scripts.length ? "Other scripts" : "Scripts"}</div>${others.map(scriptSection).join("")}`
        : ""
    }
  </section>`;
}

function renderCreeps() {
  const firstWave = (c) => c.waves[0] ?? 99;
  const bosses = CREEPS.creeps
    .filter((c) => c.boss)
    .sort((a, b) => firstWave(a) - firstWave(b));
  const forms = new Set(bosses.flatMap((b) => b.forms));
  const creeps = CREEPS.creeps
    .filter((c) => !c.boss && !forms.has(c.key))
    .sort((a, b) => firstWave(a) - firstWave(b));
  const attack = (c) =>
    c.weapons.map((w) => `${attackText(w)}${targetsText(w)}`).join("<br>");
  $("creepsMain").innerHTML = `
    <h2>Bosses <span class="hint">In the order their waves come. Their scripts are the source files that name the boss or one of its abilities, each under the ability it makes, with the comments above its classes, its constants and the Blight rules it reads.</span></h2>
    <div class="bosses">${bosses.map(bossCard).join("")}</div>
    <h2>Creeps <span class="hint">Their own numbers, before the Scourge's upgrades and champions.</span></h2>
    <table class="plain creeps">
      <tr><th>Creep</th><th>Waves</th><th class="num-cell">Life</th><th>Armor</th><th>Attack</th><th class="num-cell">DPS</th><th class="num-cell">Range</th><th>Speed</th><th class="num-cell">Bounty</th><th>Abilities</th></tr>
      ${creeps
        .map(
          (c) => `<tr>
            <td>${creepChip(c)}</td>
            <td class="wraps">${c.waves.join(", ") || '<span class="muted">none</span>'}</td>
            <td class="num-cell">${fmt(c.life)}${c.regen ? ` <span class="muted">+${fmt(c.regen)}/s</span>` : ""}</td>
            <td>${fmt(c.armor)} <span class="muted">${esc(ARMOR_TYPES[c.armorType] ?? c.armorType)}</span></td>
            <td class="wraps">${attack(c)}</td>
            <td class="num-cell">${fmt(c.dps)}</td>
            <td class="num-cell">${c.weapons.map((w) => fmt(w.range)).join(" / ")}</td>
            <td>${fmt(c.speed)} <span class="muted">${esc(MOVE_TYPES[c.moveType] ?? c.moveType)}</span></td>
            <td class="num-cell">${fmt(c.bounty.avg)}</td>
            <td class="abilities">${c.abilities.map((a) => abilityIcon(c, a)).join("")}</td>
          </tr>`,
        )
        .join("")}
    </table>`;
}

function renderCreepStats() {
  const all = CREEPS.waves.reduce((s, w) => s + w.creeps, 0);
  const bossWaves = CREEPS.waves.filter((w) => w.bosses.length).length;
  $("creepStats").innerHTML =
    `<span><b>${CREEPS.waves.length}</b> waves</span>` +
    `<span><b>${bossWaves}</b> with a boss</span>` +
    `<span><b>${fmt(all)}</b> creeps in all</span>` +
    `<span><b>${CREEPS.creeps.length}</b> creep types</span>` +
    `<span><b>${CREEPS.upgrades.length}</b> Scourge upgrades</span>`;
}

let creepRetry = null;
async function loadCreeps(attempt = 0) {
  clearTimeout(creepRetry);
  try {
    const res = await fetch("/creeps.json", { cache: "no-store" });
    if (!res.ok) throw new Error(await res.text());
    CREEPS = await res.json();
  } catch (e) {
    $("creepWarnings").innerHTML =
      `<div class="warn">Could not load the waves and creeps: ${esc(e.message)}</div>`;
    // A save in progress can leave the map half written; try again shortly
    if (attempt < 5)
      creepRetry = setTimeout(() => loadCreeps(attempt + 1), 1000);
    return;
  }
  creepById = Object.fromEntries(CREEPS.creeps.map((c) => [c.id, c]));
  creepByKey = Object.fromEntries(CREEPS.creeps.map((c) => [c.key, c]));
  upgradeByCls = Object.fromEntries(CREEPS.upgrades.map((u) => [u.cls, u]));
  $("creepWarnings").innerHTML = CREEPS.warnings
    .map((w) => `<div class="warn">⚠ ${esc(w)}</div>`)
    .join("");
  renderWaves();
  renderCreeps();
  renderCreepStats();
}

loadCreeps();
events.addEventListener("message", () => loadCreeps());
