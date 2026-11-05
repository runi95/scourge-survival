import { Effect, Item, MapPlayer, Timer, Unit } from "w3ts";
import { Vehicle } from "../../Vehicle";
import { TimerUtils } from "../../../Utility/TimerUtils";
import { Globals } from "../../../Utility/Globals";
import { weaponDummyAbilityIds } from "../../../Utility/WeaponDummyAbilityIds";
import { WeaponUpgradeRecipe } from "../../WeaponUpgradeRecipe";
import { RandomNumberGenerator } from "../../../Utility/RandomNumberGenerator";
import { Group } from "../../../Utility/Group";

const MULT = Math.PI / 180;

interface Furnace {
  flames: Effect;
  blast: Effect | undefined;
  factory: Unit | undefined;
  goblins: Unit[];
  // Seconds left on each load of coal
  loads: number[];
  timers: Timer[];
}

// Flames: 20 a second + 8 per load to every enemy within 220 + 15 per load.
// Every 40 seconds a factory (n012: 600 life) on walkable ground 450 from the
// hero. Every 4 seconds it sends out a goblin (n011: 125 life, 10 s, 60 when it
// dies) that runs to the hero. One that gets there is a load of coal for 15
// seconds, up to 6
export class BlastFurnace extends WeaponUpgradeRecipe {
  public readonly cooldown = 40;
  public readonly itemTypeId = FourCC("I056");
  public readonly merchantItemTypeId = FourCC("I057");
  public readonly recipe: number[] = [FourCC("I00O"), FourCC("I005")];

  private readonly furnaces = new Map<number, Furnace>();
  private readonly factoryUnitId: number = FourCC("n012");
  private readonly goblinUnitId: number = FourCC("n011");

  public onAcquire(
    vehicle: Vehicle,
    owner: MapPlayer,
    _item: Item,
    itemId: number,
    weaponIndex: number,
  ): void {
    const furnace: Furnace = {
      flames: Effect.createAttachment(
        "Abilities/Spells/NightElf/Immolation/ImmolationTarget.mdl",
        vehicle.unit,
        "origin",
      ),
      blast: undefined,
      factory: undefined,
      goblins: [],
      loads: [],
      timers: [],
    };
    this.furnaces.set(itemId, furnace);

    const build = () => {
      const hero = vehicle.unit;
      hero.startAbilityCooldown(
        weaponDummyAbilityIds[weaponIndex],
        this.cooldown,
      );
      if (furnace.factory != null && furnace.factory.isAlive()) {
        furnace.factory.kill();
      }
      // Somewhere the goblins can walk out of
      const start = RandomNumberGenerator.random(0, 359);
      let x = hero.x;
      let y = hero.y;
      for (let i = 0; i < 12; i++) {
        const radians = (start + 30 * i) * MULT;
        x = hero.x + 450 * Math.cos(radians);
        y = hero.y + 450 * Math.sin(radians);
        if (!IsTerrainPathable(x, y, PATHING_TYPE_WALKABILITY)) break;
      }
      furnace.factory = Unit.create(owner, this.factoryUnitId, x, y, 270);
    };
    build();
    const factories = TimerUtils.newTimer();
    factories.start(this.cooldown, true, build);

    const sendOut = TimerUtils.newTimer();
    sendOut.start(4, true, () => {
      const { factory } = furnace;
      if (factory == null || !factory.isAlive()) return;
      const goblin = Unit.create(
        owner,
        this.goblinUnitId,
        factory.x,
        factory.y,
        270,
      );
      goblin.applyTimedLife(Globals.TIMED_LIFE_BUFF_ID, 10);
      goblin.issueTargetOrder("move", vehicle.unit);
      furnace.goblins.push(goblin);
    });

    const deliveries = TimerUtils.newTimer();
    deliveries.start(0.25, true, () => {
      const hero = vehicle.unit;
      for (let i = furnace.goblins.length - 1; i >= 0; i--) {
        const goblin = furnace.goblins[i];
        if (!goblin.isAlive()) {
          furnace.goblins.splice(i, 1);
          continue;
        }
        const d = (goblin.x - hero.x) ** 2 + (goblin.y - hero.y) ** 2;
        if (d > 150 * 150) continue;
        furnace.goblins.splice(i, 1);
        Effect.create(
          "Abilities/Spells/Other/ImmolationRed/ImmolationRedDamage.mdl",
          goblin.x,
          goblin.y,
        ).destroy();
        // Gone without its explosion
        goblin.destroy();
        furnace.loads.push(15);
        if (furnace.loads.length > 6) furnace.loads.shift();
        this.showBlast(hero, furnace);
      }
    });

    const burn = TimerUtils.newTimer();
    burn.start(1, true, () => {
      const hero = vehicle.unit;
      const loads = furnace.loads.length;
      const grp = Group.fromRange(220 + 15 * loads, hero.point);
      grp.for((u) => {
        if (!u.isAlive()) return;
        if (!u.isEnemy(owner)) return;
        if (u.isUnitType(UNIT_TYPE_STRUCTURE)) return;

        Effect.createAttachment(
          "Abilities/Spells/NightElf/Immolation/ImmolationDamage.mdl",
          u,
          "head",
        ).destroy();
        hero.damageTarget(
          u.handle,
          20 + 8 * loads,
          false,
          false,
          ATTACK_TYPE_NORMAL,
          DAMAGE_TYPE_NORMAL,
          WEAPON_TYPE_WHOKNOWS,
        );
      });
      grp.destroy();

      for (let i = furnace.loads.length - 1; i >= 0; i--) {
        furnace.loads[i]--;
        if (furnace.loads[i] <= 0) furnace.loads.splice(i, 1);
      }
      this.showBlast(hero, furnace);
    });

    furnace.timers.push(factories, sendOut, deliveries, burn);
  }

  public onDrop(
    _vehicle: Vehicle,
    _owner: MapPlayer,
    _item: Item,
    itemId: number,
    _weaponIndex: number,
  ): void {
    const furnace = this.furnaces.get(itemId);
    this.furnaces.delete(itemId);
    if (furnace == null) return;
    for (const t of furnace.timers) TimerUtils.releaseTimer(t);
    furnace.flames.destroy();
    if (furnace.blast != null) furnace.blast.destroy();
    if (furnace.factory != null && furnace.factory.isAlive()) {
      furnace.factory.kill();
    }
    for (const goblin of furnace.goblins) {
      if (goblin.isAlive()) goblin.destroy();
    }
  }

  // Red flames on top from 3 loads of coal
  private showBlast(hero: Unit, furnace: Furnace) {
    const blasting = furnace.loads.length >= 3;
    if (blasting && furnace.blast == null) {
      furnace.blast = Effect.createAttachment(
        "Abilities/Spells/Other/ImmolationRed/ImmolationRedTarget.mdl",
        hero,
        "chest",
      );
    } else if (!blasting && furnace.blast != null) {
      furnace.blast.destroy();
      furnace.blast = undefined;
    }
  }
}
