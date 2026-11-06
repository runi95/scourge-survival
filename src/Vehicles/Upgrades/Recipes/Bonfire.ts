import { Effect, Item, MapPlayer, Point, Timer } from "w3ts";
import { Vehicle } from "../../Vehicle";
import { TimerUtils } from "../../../Utility/TimerUtils";
import { weaponDummyAbilityIds } from "../../../Utility/WeaponDummyAbilityIds";
import { WeaponUpgradeRecipe } from "../../WeaponUpgradeRecipe";
import { RandomNumberGenerator } from "../../../Utility/RandomNumberGenerator";
import { Group } from "../../../Utility/Group";

const MULT = Math.PI / 180;

interface Fire {
  effect: Effect;
  x: number;
  y: number;
  // Seconds of stoking, 0 to 10
  heat: number;
}

interface Pit {
  fire: Fire | undefined;
  timers: Timer[];
}

// Every 30 seconds a bonfire on walkable ground 150 from the hero, replacing the
// last one. Every second 20 + 3 per heat to every enemy within 250 + 5 per heat
// of it. A second with the hero within 350 of it is +1 heat, up to 10; without
// it -1. Each heat is a tenth more of the model's starting size
export class Bonfire extends WeaponUpgradeRecipe {
  public readonly cooldown = 30;
  public readonly itemTypeId = FourCC("I056");
  public readonly merchantItemTypeId = FourCC("I057");
  public readonly recipe: number[] = [FourCC("I00O"), FourCC("I005")];

  private readonly pits = new Map<number, Pit>();

  public onAcquire(
    vehicle: Vehicle,
    owner: MapPlayer,
    _item: Item,
    itemId: number,
    weaponIndex: number,
  ): void {
    const pit: Pit = { fire: undefined, timers: [] };
    this.pits.set(itemId, pit);

    const light = () => {
      const hero = vehicle.unit;
      hero.startAbilityCooldown(
        weaponDummyAbilityIds[weaponIndex],
        this.cooldown,
      );
      if (pit.fire != null) pit.fire.effect.destroy();
      const start = RandomNumberGenerator.random(0, 359);
      let x = hero.x;
      let y = hero.y;
      for (let i = 0; i < 12; i++) {
        const radians = (start + 30 * i) * MULT;
        x = hero.x + 150 * Math.cos(radians);
        y = hero.y + 150 * Math.sin(radians);
        if (!IsTerrainPathable(x, y, PATHING_TYPE_WALKABILITY)) break;
      }
      const effect = Effect.create(
        "Doodads/Northrend/Props/FirePit/FirePit.mdl",
        x,
        y,
      );
      effect.scale = 2;
      pit.fire = { effect, x, y, heat: 0 };
    };
    light();
    const lighting = TimerUtils.newTimer();
    lighting.start(this.cooldown, true, light);

    const burning = TimerUtils.newTimer();
    burning.start(1, true, () => {
      const hero = vehicle.unit;
      const fire = pit.fire;
      const d = (hero.x - fire.x) ** 2 + (hero.y - fire.y) ** 2;
      fire.heat = Math.max(
        0,
        Math.min(10, fire.heat + (d <= 350 * 350 ? 1 : -1)),
      );
      fire.effect.scale = 2 + 0.1 * fire.heat;

      const at = Point.create(fire.x, fire.y);
      const grp = Group.fromRange(250 + 5 * fire.heat, at);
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
          20 + 3 * fire.heat,
          false,
          false,
          ATTACK_TYPE_NORMAL,
          DAMAGE_TYPE_NORMAL,
          WEAPON_TYPE_WHOKNOWS,
        );
      });
      grp.destroy();
      at.destroy();
    });

    pit.timers.push(lighting, burning);
  }

  public onDrop(
    _vehicle: Vehicle,
    _owner: MapPlayer,
    _item: Item,
    itemId: number,
    _weaponIndex: number,
  ): void {
    const pit = this.pits.get(itemId);
    this.pits.delete(itemId);
    if (pit == null) return;
    for (const t of pit.timers) TimerUtils.releaseTimer(t);
    if (pit.fire != null) pit.fire.effect.destroy();
  }
}
