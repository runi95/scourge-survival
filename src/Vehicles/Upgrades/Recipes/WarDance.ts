import { Effect, Item, MapPlayer, Point, Timer, Unit } from "w3ts";
import { TimerUtils } from "../../../Utility/TimerUtils";
import { Vehicle } from "../../Vehicle";
import { weaponDummyAbilityIds } from "../../../Utility/WeaponDummyAbilityIds";
import { WeaponUpgradeRecipe } from "../../WeaponUpgradeRecipe";
import { Group } from "../../../Utility/Group";

interface Dance {
  timer: Timer;
  totem: Unit | undefined;
  x: number;
  y: number;
  level: number;
  seconds: number;
}

export class WarDance extends WeaponUpgradeRecipe {
  public readonly cooldown = 40;
  public readonly itemTypeId = FourCC("I08Y");
  public readonly merchantItemTypeId = FourCC("I08Z");
  public readonly recipe: number[] = [FourCC("I0GA"), FourCC("I05H")];

  private readonly dances = new Map<number, Dance>();
  private readonly totemUnitTypeId: number = FourCC("o00H");
  private readonly healAbilityId: number = FourCC("A06V");
  private readonly drumsAbilityId: number = FourCC("A06W");

  public onAcquire(
    vehicle: Vehicle,
    owner: MapPlayer,
    _item: Item,
    itemId: number,
    weaponIndex: number,
  ): void {
    const dance: Dance = {
      timer: TimerUtils.newTimer(),
      totem: undefined,
      x: 0,
      y: 0,
      level: 0,
      seconds: 0,
    };
    this.dances.set(itemId, dance);

    const tick = () => {
      if (dance.seconds % this.cooldown === 0) {
        const hero = vehicle.unit;
        hero.startAbilityCooldown(
          weaponDummyAbilityIds[weaponIndex],
          this.cooldown,
        );
        this.begin(owner, hero, dance);
      } else if (dance.totem != null) {
        const step = dance.seconds % this.cooldown;
        if (step % 3 === 0 && dance.level < 5) {
          this.raise(owner, vehicle.unit, dance);
        }
        if (step >= 30) this.end(dance);
      }
      dance.seconds++;
    };
    tick();
    dance.timer.start(1, true, tick);
  }

  public onDrop(
    _vehicle: Vehicle,
    _owner: MapPlayer,
    _item: Item,
    itemId: number,
    _weaponIndex: number,
  ): void {
    const dance = this.dances.get(itemId);
    this.dances.delete(itemId);
    if (dance == null) return;
    TimerUtils.releaseTimer(dance.timer);
    this.end(dance);
  }

  private begin(owner: MapPlayer, hero: Unit, dance: Dance): void {
    this.end(dance);
    const totem = Unit.create(owner, this.totemUnitTypeId, hero.x, hero.y, 270);
    dance.totem = totem;
    // The hero's collision pushes it aside
    dance.x = totem.x;
    dance.y = totem.y;
    dance.level = 1;
    this.beat(owner, hero, dance);
  }

  private raise(owner: MapPlayer, hero: Unit, dance: Dance): void {
    dance.level++;
    dance.totem.setAbilityLevel(this.healAbilityId, dance.level);
    dance.totem.setAbilityLevel(this.drumsAbilityId, dance.level);
    this.beat(owner, hero, dance);
  }

  // Reach matches the stomp art's size
  private beat(owner: MapPlayer, hero: Unit, dance: Dance): void {
    const { x, y, level } = dance;
    const stomp = Effect.create(
      "Abilities/Spells/Orc/WarStomp/WarStompCaster.mdl",
      x,
      y,
    );
    stomp.scale = 0.4 + 0.1 * level;
    stomp.destroy();

    const at = Point.create(x, y);
    const grp = Group.fromRange(120 + 30 * level, at);
    grp.for((u) => {
      if (!u.isAlive()) return;
      if (!u.isEnemy(owner)) return;
      if (u.isUnitType(UNIT_TYPE_STRUCTURE)) return;
      if (u.isUnitType(UNIT_TYPE_FLYING)) return;

      hero.damageTarget(
        u.handle,
        20 * level,
        false,
        false,
        ATTACK_TYPE_NORMAL,
        DAMAGE_TYPE_MAGIC,
        WEAPON_TYPE_WHOKNOWS,
      );
    });
    grp.destroy();
    at.destroy();
  }

  private end(dance: Dance): void {
    dance.totem?.destroy();
    dance.totem = undefined;
    dance.level = 0;
  }
}
