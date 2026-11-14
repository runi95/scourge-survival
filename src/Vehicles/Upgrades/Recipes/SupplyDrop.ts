import { Effect, Item, MapPlayer, Timer, Unit } from "w3ts";
import { TimerUtils } from "../../../Utility/TimerUtils";
import { Vehicle } from "../../Vehicle";
import { Globals } from "../../../Utility/Globals";
import { weaponDummyAbilityIds } from "../../../Utility/WeaponDummyAbilityIds";
import { WeaponUpgradeRecipe } from "../../WeaponUpgradeRecipe";
import { RandomNumberGenerator } from "../../../Utility/RandomNumberGenerator";

const MULT = Math.PI / 180;

interface Crate {
  effect: Effect;
  x: number;
  y: number;
  // Seconds until it is gone, and until it has landed
  left: number;
  falling: number;
}

interface Squadron {
  machines: Unit[];
  crates: Crate[];
  timers: Timer[];
}

// 5 Flying Machines (h000: 30 - 36 every 2 s, siege, locust and invulnerable)
// follow the hero for as long as the item is held. Every 8 seconds goblins
// drop a supply crate on walkable ground 200 to 350 from the hero (up to 2
// on the ground, each gone after 20 s). When the hero drives within 120 of a
// landed crate, the goblins unpack it into another Flying Machine that joins
// the squadron for 30 s, up to 5 more
export class SupplyDrop extends WeaponUpgradeRecipe {
  public readonly cooldown = 8;
  public readonly itemTypeId = FourCC("I02P");
  public readonly merchantItemTypeId = FourCC("I02Q");
  public readonly recipe: number[] = [FourCC("I006"), FourCC("I00O")];

  private readonly squadrons = new Map<number, Squadron>();
  private readonly machineUnitId: number = FourCC("h000");

  public onAcquire(
    vehicle: Vehicle,
    owner: MapPlayer,
    _item: Item,
    itemId: number,
    weaponIndex: number,
  ): void {
    const squadron: Squadron = { machines: [], crates: [], timers: [] };
    this.squadrons.set(itemId, squadron);
    const hero = vehicle.unit;
    for (let i = 0; i < 5; i++) {
      const radians = (72 * i + 90) * MULT;
      squadron.machines.push(
        this.machine(
          owner,
          hero.x + 200 * Math.cos(radians),
          hero.y + 200 * Math.sin(radians),
        ),
      );
    }

    const drops = TimerUtils.newTimer();
    drops.start(this.cooldown, true, () => {
      hero.startAbilityCooldown(
        weaponDummyAbilityIds[weaponIndex],
        this.cooldown,
      );
      if (squadron.crates.length >= 2) return;
      this.drop(hero, squadron);
    });
    hero.startAbilityCooldown(
      weaponDummyAbilityIds[weaponIndex],
      this.cooldown,
    );

    // Crates falling, waiting and picked up
    const crates = TimerUtils.newTimer();
    crates.start(0.1, true, () => {
      for (let i = squadron.crates.length - 1; i >= 0; i--) {
        const crate = squadron.crates[i];
        crate.left -= 0.1;
        if (crate.falling > 0) {
          crate.falling -= 0.1;
          crate.effect.setHeight(Math.max(0, crate.falling) * 1000);
          if (crate.falling <= 0) {
            Effect.create(
              "Objects/Spawnmodels/Undead/ImpaleTargetDust/ImpaleTargetDust.mdl",
              crate.x,
              crate.y,
            ).destroy();
          }
          continue;
        }

        const near =
          (hero.x - crate.x) ** 2 + (hero.y - crate.y) ** 2 <= 120 * 120;
        if (!near && crate.left > 0) continue;
        squadron.crates.splice(i, 1);
        crate.effect.destroy();
        if (!near) continue;

        squadron.machines = squadron.machines.filter((m) => m.isAlive());
        if (squadron.machines.length >= 10) continue;
        Effect.create(
          "Abilities/Spells/Human/ReviveHuman/ReviveHuman.mdl",
          crate.x,
          crate.y,
        ).destroy();
        const extra = this.machine(owner, crate.x, crate.y);
        extra.applyTimedLife(Globals.TIMED_LIFE_BUFF_ID, 30);
        squadron.machines.push(extra);
      }
    });

    // The squadron keeps up with the hero
    const follows = TimerUtils.newTimer();
    follows.start(1, true, () => {
      for (const machine of squadron.machines) {
        if (!machine.isAlive()) continue;
        const dx = machine.x - hero.x;
        const dy = machine.y - hero.y;
        if (dx * dx + dy * dy < 400 * 400) continue;
        machine.issueOrderAt("attack", hero.x, hero.y);
      }
    });
    squadron.timers.push(drops, crates, follows);
  }

  public onDrop(
    _vehicle: Vehicle,
    _owner: MapPlayer,
    _item: Item,
    itemId: number,
    _weaponIndex: number,
  ): void {
    const squadron = this.squadrons.get(itemId);
    this.squadrons.delete(itemId);
    if (squadron == null) return;
    for (const t of squadron.timers) TimerUtils.releaseTimer(t);
    for (const machine of squadron.machines) {
      if (machine.isAlive()) machine.kill();
    }
    for (const crate of squadron.crates) crate.effect.destroy();
  }

  private machine(owner: MapPlayer, x: number, y: number): Unit {
    return Unit.create(owner, this.machineUnitId, x, y);
  }

  private drop(hero: Unit, squadron: Squadron) {
    let x = hero.x;
    let y = hero.y;
    const start = RandomNumberGenerator.random(0, 359);
    for (let i = 0; i < 12; i++) {
      const radians = (start + 30 * i) * MULT;
      const distance = RandomNumberGenerator.random(200, 350);
      x = hero.x + distance * Math.cos(radians);
      y = hero.y + distance * Math.sin(radians);
      if (!IsTerrainPathable(x, y, PATHING_TYPE_WALKABILITY)) break;
    }
    const effect = Effect.create(
      "Doodads/LordaeronSummer/Terrain/Crates/Crates0.mdl",
      x,
      y,
    );
    effect.scale = 0.5;
    effect.setYaw(GetRandomReal(0, 2 * Math.PI));
    effect.setHeight(600);
    squadron.crates.push({ effect, x, y, left: 20, falling: 0.6 });
  }
}
