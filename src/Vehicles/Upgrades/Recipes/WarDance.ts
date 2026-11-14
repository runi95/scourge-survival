import { Effect, Item, MapPlayer, Point, Timer, Unit } from "w3ts";
import { TimerUtils } from "../../../Utility/TimerUtils";
import { Vehicle } from "../../Vehicle";
import { Globals } from "../../../Utility/Globals";
import { weaponDummyAbilityIds } from "../../../Utility/WeaponDummyAbilityIds";
import { WeaponUpgradeRecipe } from "../../WeaponUpgradeRecipe";
import { Group } from "../../../Utility/Group";
import { StunUtils } from "../../../Utility/StunUtils";

// Every 4 seconds the hero stomps: 90 to every enemy ground unit within 300,
// stunned for 1.5 s. Every unit fighting for its player within 1000 of it
// (anything that can move, but no dummies or hidden units, up to 12) stomps
// at the same time: 80 to every enemy ground unit within 250 of it, stunned
// for 1 s. A stomp with fewer than 2 units fighting for the player calls a
// Spirit Wolf (o004: 46 - 47, 15% x2 crit, 300 life) for 20 s
export class WarDance extends WeaponUpgradeRecipe {
  public readonly cooldown = 4;
  public readonly itemTypeId = FourCC("I08Y");
  public readonly merchantItemTypeId = FourCC("I08Z");
  public readonly recipe: number[] = [FourCC("I05H"), FourCC("I05I")];

  private readonly timers = new Map<number, Timer>();
  private readonly wolfUnitId: number = FourCC("o004");
  private readonly locustAbilityId: number = FourCC("Aloc");

  public onAcquire(
    vehicle: Vehicle,
    owner: MapPlayer,
    _item: Item,
    itemId: number,
    weaponIndex: number,
  ): void {
    const t: Timer = TimerUtils.newTimer();
    this.timers.set(itemId, t);
    t.start(this.cooldown, true, () => {
      const hero = vehicle.unit;
      hero.startAbilityCooldown(
        weaponDummyAbilityIds[weaponIndex],
        this.cooldown,
      );

      const dancers = this.dancers(hero, owner);
      if (dancers.length < 2) {
        Effect.create(
          "Abilities/Spells/Orc/FeralSpirit/feralspirittarget.mdl",
          hero.x + 120,
          hero.y,
        ).destroy();
        const wolf = Unit.create(
          owner,
          this.wolfUnitId,
          hero.x + 120,
          hero.y,
          hero.facing,
        );
        wolf.applyTimedLife(Globals.TIMED_LIFE_BUFF_ID, 20);
      }

      this.stomp(hero, owner, hero.x, hero.y, 300, 90, 1.5, 1);
      for (const u of dancers) {
        this.stomp(hero, owner, u.x, u.y, 250, 80, 1, 0.8);
      }
    });
  }

  public onDrop(
    _vehicle: Vehicle,
    _owner: MapPlayer,
    _item: Item,
    itemId: number,
    _weaponIndex: number,
  ): void {
    const t = this.timers.get(itemId);
    this.timers.delete(itemId);
    TimerUtils.releaseTimer(t);
  }

  // The units fighting for the player near the hero, nearest first
  private dancers(hero: Unit, owner: MapPlayer): Unit[] {
    const dancers: Unit[] = [];
    const grp = Group.fromRange(1000, hero.point);
    grp.for((u) => {
      if (u === hero) return;
      if (!u.isAlive()) return;
      if (GetOwningPlayer(u.handle) !== owner.handle) return;
      if (u.isUnitType(UNIT_TYPE_STRUCTURE)) return;
      if (u.isUnitType(UNIT_TYPE_HERO)) return;
      if (!u.show) return;
      if (u.getAbilityLevel(this.locustAbilityId) > 0) return;
      if (u.defaultMoveSpeed <= 0) return;

      dancers.push(u);
    });
    grp.destroy();
    const distance = (u: Unit) => (u.x - hero.x) ** 2 + (u.y - hero.y) ** 2;
    dancers.sort((a, b) => distance(a) - distance(b));
    return dancers.slice(0, 12);
  }

  // A stomp at (x, y), only when there is an enemy ground unit to hit
  private stomp(
    hero: Unit,
    owner: MapPlayer,
    x: number,
    y: number,
    radius: number,
    damage: number,
    stun: number,
    scale: number,
  ) {
    const enemies: Unit[] = [];
    const at = Point.create(x, y);
    const grp = Group.fromRange(radius, at);
    grp.for((u) => {
      if (!u.isAlive()) return;
      if (!u.isEnemy(owner)) return;
      if (u.isUnitType(UNIT_TYPE_STRUCTURE)) return;
      if (u.isUnitType(UNIT_TYPE_FLYING)) return;

      enemies.push(u);
    });
    grp.destroy();
    at.destroy();
    if (enemies.length === 0) return;

    const art = Effect.create(
      "Abilities/Spells/Orc/WarStomp/WarStompCaster.mdl",
      x,
      y,
    );
    art.scale = scale;
    art.destroy();
    for (const u of enemies) {
      StunUtils.stunUnit(u.handle, stun);
      hero.damageTarget(
        u.handle,
        damage,
        false,
        false,
        ATTACK_TYPE_NORMAL,
        DAMAGE_TYPE_MAGIC,
        WEAPON_TYPE_WHOKNOWS,
      );
    }
  }
}
