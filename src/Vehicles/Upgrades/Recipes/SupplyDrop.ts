import { Effect, Item, MapPlayer, Rectangle, Timer, Unit } from "w3ts";
import { TimerUtils } from "../../../Utility/TimerUtils";
import { Vehicle } from "../../Vehicle";
import { weaponDummyAbilityIds } from "../../../Utility/WeaponDummyAbilityIds";
import { WeaponUpgradeRecipe } from "../../WeaponUpgradeRecipe";
import { RandomNumberGenerator } from "../../../Utility/RandomNumberGenerator";
import { GameMap } from "../../../Game/GameMap";

const MULT = Math.PI / 180;

interface Gryphon {
  unit: Unit | undefined;
  // Seconds until a fallen one is back
  back: number;
}

interface Crate {
  effect: Effect;
  x: number;
  y: number;
  // The circle of runes it landed in: blue ones turn green one by one,
  // clockwise from the top, while the hero waits next to the crate
  runes: Effect[];
  green: number;
  // 0.1 s ticks the hero has waited on the next rune
  waited: number;
}

export class SupplyDrop extends WeaponUpgradeRecipe {
  public readonly cooldown = 10;
  public readonly itemTypeId = FourCC("I02P");
  public readonly merchantItemTypeId = FourCC("I02Q");
  public readonly recipe: number[] = [FourCC("I006"), FourCC("I00O")];

  private readonly timers = new Map<number, Timer[]>();
  private readonly gryphons = new Map<number, Gryphon>();
  private readonly waves = new Map<number, number>();
  private readonly crates = new Map<number, Crate[]>();
  private readonly gryphonUnitTypeId: number = FourCC("h00K");
  private readonly planeUnitTypeId: number = FourCC("h00L");
  private readonly spots: [number, number][] = [
    [-1200, 600],
    [1200, -600],
    [-600, 1400],
    [600, -1400],
    [-1600, -500],
    [1600, 500],
    [0, 2000],
    [0, -2000],
    [-1800, 1500],
    [1800, -1500],
  ];
  private readonly researches = [
    { id: FourCC("R00A"), step: 10, unit: "%", text: "damage" },
    { id: FourCC("R00B"), step: 2, unit: "", text: "armor" },
    { id: FourCC("R00C"), step: 10, unit: "%", text: "health" },
    { id: FourCC("R00D"), step: 10, unit: "%", text: "attack speed" },
  ];

  public onAcquire(
    vehicle: Vehicle,
    owner: MapPlayer,
    _item: Item,
    itemId: number,
    weaponIndex: number,
  ): void {
    const hero = vehicle.unit;
    let crates = this.crates.get(itemId);
    if (crates == null) {
      crates = [];
      this.crates.set(itemId, crates);
    }
    // The first plane comes at the next wave
    this.waves.set(itemId, GameMap.PLAYER_WAVES[owner.id]);
    // (the gryphon comes at once)
    const gryphon: Gryphon = { unit: undefined, back: 0 };
    this.gryphons.set(itemId, gryphon);

    const leash = () => {
      const { unit } = gryphon;
      if (unit == null || !unit.isAlive()) {
        if (unit != null) {
          // (back a cooldown after the tick that saw it fall)
          gryphon.unit = undefined;
          gryphon.back = this.cooldown;
          hero.startAbilityCooldown(
            weaponDummyAbilityIds[weaponIndex],
            this.cooldown,
          );
          return;
        }
        gryphon.back -= 0.5;
        if (gryphon.back <= 0) gryphon.unit = this.summon(owner, hero);
        return;
      }

      const dx = unit.x - hero.x;
      const dy = unit.y - hero.y;
      if (dx * dx + dy * dy > 600 * 600) {
        unit.issueOrderAt("move", hero.x, hero.y);
      } else if (unit.currentOrder === 0 && dx * dx + dy * dy > 300 * 300) {
        unit.issueOrderAt("attack", hero.x, hero.y);
      }
    };
    leash();
    const leashes = TimerUtils.newTimer();
    leashes.start(0.5, true, leash);

    const t = TimerUtils.newTimer();
    t.start(0.1, true, () => {
      const wave = GameMap.PLAYER_WAVES[owner.id];
      if (wave > this.waves.get(itemId)) {
        this.waves.set(itemId, wave);
        this.fly(owner, crates);
      }

      for (let i = crates.length - 1; i >= 0; i--) {
        const crate = crates[i];
        if ((hero.x - crate.x) ** 2 + (hero.y - crate.y) ** 2 > 200 * 200) {
          continue;
        }
        crate.waited++;
        if (crate.waited < 5) continue;
        crate.waited = 0;
        // Hidden at once: the rune's Death keeps it fully visible for 2 s,
        // over the green one
        const blue = crate.runes[crate.green];
        blue.setAlpha(0);
        blue.setTimeScale(0);
        blue.destroy();
        crate.runes[crate.green] = this.rune(
          crate.x,
          crate.y,
          crate.green,
          "Doodads/Cinematic/GlowingRunes/GlowingRunes6.mdl",
        );
        crate.green++;
        if (crate.green < 12) continue;

        crates.splice(i, 1);
        crate.effect.destroy();
        for (const rune of crate.runes) rune.destroy();
        this.research(owner);
      }
    });
    this.timers.set(itemId, [leashes, t]);
  }

  public onDrop(
    vehicle: Vehicle,
    _owner: MapPlayer,
    _item: Item,
    itemId: number,
    weaponIndex: number,
  ): void {
    for (const t of this.timers.get(itemId) ?? []) TimerUtils.releaseTimer(t);
    this.timers.delete(itemId);
    this.waves.delete(itemId);
    // A living gryphon goes with the item and is back as soon as it is picked
    // up again (its icon shows no cooldown)
    const gryphon = this.gryphons.get(itemId);
    this.gryphons.delete(itemId);
    if (gryphon?.unit == null) return;
    if (gryphon.unit.isAlive()) {
      gryphon.unit.kill();
    } else {
      // Fallen since the last tick: its 10 s on the icon, as the tick would
      // have put it, to be kept through the drop
      vehicle.unit.startAbilityCooldown(
        weaponDummyAbilityIds[weaponIndex],
        this.cooldown,
      );
    }
  }

  private summon(owner: MapPlayer, hero: Unit): Unit {
    const radians = RandomNumberGenerator.random(0, 359) * MULT;
    const x = hero.x + 200 * Math.cos(radians);
    const y = hero.y + 200 * Math.sin(radians);
    Effect.create(
      "Abilities/Spells/Human/MassTeleport/MassTeleportTarget.mdl",
      x,
      y,
    ).destroy();
    return Unit.create(owner, this.gryphonUnitTypeId, x, y, hero.facing);
  }

  // The plane: across the player's area in a straight line over a free spot,
  // dropping the crate there
  private fly(owner: MapPlayer, crates: Crate[]): void {
    const area = GameMap.PLAYER_AREAS[owner.id];
    const first = RandomNumberGenerator.random(0, 9);
    let x = 0;
    let y = 0;
    for (let i = 0; i < 10; i++) {
      const [dx, dy] = this.spots[(first + i) % 10];
      x = area.centerX + dx;
      y = area.centerY + dy;
      if (!crates.some((c) => (c.x - x) ** 2 + (c.y - y) ** 2 < 300 * 300)) {
        break;
      }
    }

    const degrees = RandomNumberGenerator.random(0, 359);
    const cos = Math.cos(degrees * MULT);
    const sin = Math.sin(degrees * MULT);
    const behind = this.edge(area, x, y, -cos, -sin);
    const length = behind + this.edge(area, x, y, cos, sin);
    const startX = x - behind * cos;
    const startY = y - behind * sin;

    const plane = Unit.create(
      owner,
      this.planeUnitTypeId,
      startX,
      startY,
      degrees,
    );
    plane.setAnimation("walk");
    plane.setVertexColor(255, 255, 255, 0);

    let flown = 0;
    let crate: Crate | undefined;
    let falling = 0.35;
    const t = TimerUtils.newTimer();
    t.start(0.03, true, () => {
      flown = Math.min(length, flown + 18);
      plane.x = startX + flown * cos;
      plane.y = startY + flown * sin;
      // In and out of sight over its first and last 300
      plane.setVertexColor(
        255,
        255,
        255,
        Math.floor(
          255 * Math.max(0, Math.min(1, flown / 300, (length - flown) / 300)),
        ),
      );

      if (crate == null && flown >= behind) {
        const effect = Effect.create(
          "Doodads/LordaeronSummer/Terrain/Crates/Crates0.mdl",
          x,
          y,
        );
        effect.scale = 0.5;
        effect.setYaw(GetRandomReal(0, 2 * Math.PI));
        effect.setHeight(350);
        crate = { effect, x, y, runes: [], green: 0, waited: 0 };
        if (GetPlayerId(GetLocalPlayer()) === owner.id) {
          PingMinimapEx(x, y, 4, 255, 204, 0, false);
        }
      }
      if (crate != null && falling > 0) {
        falling -= 0.03;
        crate.effect.setHeight(Math.max(0, falling) * 1000);
        if (falling <= 0) {
          Effect.create(
            "Objects/Spawnmodels/Undead/ImpaleTargetDust/ImpaleTargetDust.mdl",
            x,
            y,
          ).destroy();
          for (let i = 0; i < 12; i++) {
            crate.runes.push(
              this.rune(
                x,
                y,
                i,
                "Doodads/Cinematic/GlowingRunes/GlowingRunes4.mdl",
              ),
            );
          }
          crates.push(crate);
        }
      }
      if (flown < length || falling > 0) return;

      plane.destroy();
      TimerUtils.releaseTimer(t);
    });
  }

  // How far (x, y) is from the edge of the area going along (cos, sin)
  private edge(
    area: Rectangle,
    x: number,
    y: number,
    cos: number,
    sin: number,
  ): number {
    let distance = 100000;
    if (cos > 0.001) distance = Math.min(distance, (area.maxX - x) / cos);
    if (cos < -0.001) distance = Math.min(distance, (area.minX - x) / cos);
    if (sin > 0.001) distance = Math.min(distance, (area.maxY - y) / sin);
    if (sin < -0.001) distance = Math.min(distance, (area.minY - y) / sin);
    return distance;
  }

  // Rune i of 12, clockwise from the top, 150 from the crate's centre and
  // turned to face away from it
  private rune(x: number, y: number, i: number, model: string): Effect {
    const radians = (90 - 30 * i) * MULT;
    const rune = Effect.create(
      model,
      x + 150 * Math.cos(radians),
      y + 150 * Math.sin(radians),
    );
    rune.scale = 0.7;
    rune.setYaw(radians);
    return rune;
  }

  // The next level of a random research not done yet
  private research(owner: MapPlayer): void {
    const open = this.researches.filter(
      (r) => owner.getTechCount(r.id, true) < 5,
    );
    if (open.length === 0) return;
    const research = open[RandomNumberGenerator.random(0, open.length - 1)];
    const level = owner.getTechCount(research.id, true) + 1;
    owner.setTechResearched(research.id, level);
    DisplayTimedTextToPlayer(
      owner.handle,
      0,
      0,
      10,
      `Supply Drop: |cffffcc00+${research.step * level}${research.unit}|r summon ${research.text}`,
    );
  }
}
