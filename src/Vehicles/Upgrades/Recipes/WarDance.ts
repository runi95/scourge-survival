import { Effect, Item, MapPlayer, Point, Timer, Unit } from "w3ts";
import { TimerUtils } from "../../../Utility/TimerUtils";
import { Vehicle } from "../../Vehicle";
import { weaponDummyAbilityIds } from "../../../Utility/WeaponDummyAbilityIds";
import { WeaponUpgradeRecipe } from "../../WeaponUpgradeRecipe";
import { Group } from "../../../Utility/Group";

interface Dance {
  timer: Timer;
  // The totem standing now, where and at what level, and the dance's seconds
  totem: Unit | undefined;
  x: number;
  y: number;
  level: number;
  seconds: number;
}

// Healing Ward + War Stomp: on pickup and every 40 s a War Totem (o00H: the
// Tauren Totem's model at 0.45 scale, invulnerable) is put down at the hero
// for 30 s. The dance builds: level 1 at first, a level more every 3 s, and
// from 12 s on level 5 till it ends. Each step is a beat, a War Stomp on the
// totem bigger with every level: 20n to the enemy ground units within 120 +
// 30n of it at level n. At level n the player's units within 700 of the totem
// are healed (A06V, the Healing Ward's aura: 10, 20, 30, 40 and 60 a second)
// and their attacks deal 6n% more damage (A06W, War Drums: to 30%; its War
// Dance buff shows on them)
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
    // (where it was put: beside the hero, whose own collision is in the way)
    dance.x = totem.x;
    dance.y = totem.y;
    dance.level = 1;
    this.beat(owner, hero, dance);
  }

  // A level more: the healing up and the drums' damage with it
  private raise(owner: MapPlayer, hero: Unit, dance: Dance): void {
    dance.level++;
    dance.totem.setAbilityLevel(this.healAbilityId, dance.level);
    dance.totem.setAbilityLevel(this.drumsAbilityId, dance.level);
    this.beat(owner, hero, dance);
  }

  // The dance's beat: a War Stomp on the totem, bigger as it builds, 20 a
  // level to the enemy ground units it reaches (120 + 30 a level, the art's
  // size)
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
