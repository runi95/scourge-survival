import { Effect, Item, MapPlayer, Timer, Unit } from "w3ts";
import { TimerUtils } from "../../../Utility/TimerUtils";
import { Vehicle } from "../../Vehicle";
import { Globals } from "../../../Utility/Globals";
import { weaponDummyAbilityIds } from "../../../Utility/WeaponDummyAbilityIds";
import { WeaponUpgradeRecipe } from "../../WeaponUpgradeRecipe";
import { Group } from "../../../Utility/Group";
import { NightshadeDamageEvent } from "../../../Utility/DamageEngine/DamageEvents/NightshadeDamageEvent";

// Every 2 seconds vines drag the enemy ground unit that last struck the hero
// (NightshadeDamageEvent; or the nearest within 600) under the ground: hidden
// and paused for 3 s, 70 every second. Then it is thrown back out where it
// was and a dagger strikes it (A047, Shadow Strike: 75, then 30 every 3 s
// for 9 s, a fading 50% slow)
export class Nightshade extends WeaponUpgradeRecipe {
  public readonly cooldown = 2;
  public readonly itemTypeId = FourCC("I0E8");
  public readonly merchantItemTypeId = FourCC("I0E9");
  public readonly recipe: number[] = [FourCC("I05Q"), FourCC("I05P")];

  private readonly timers = new Map<number, Timer>();
  // Enemies under the ground right now
  private readonly under = new Set<Unit>();
  private readonly dummyUnitId: number = FourCC("u000");
  private readonly strikeAbilityId: number = FourCC("A047");

  public onAcquire(
    vehicle: Vehicle,
    owner: MapPlayer,
    _item: Item,
    itemId: number,
    weaponIndex: number,
  ): void {
    const heroId = vehicle.unit.id;
    NightshadeDamageEvent.WATCHED.set(
      heroId,
      (NightshadeDamageEvent.WATCHED.get(heroId) ?? 0) + 1,
    );

    const t: Timer = TimerUtils.newTimer();
    this.timers.set(itemId, t);
    t.start(this.cooldown, true, () => {
      const hero = vehicle.unit;
      let prey = NightshadeDamageEvent.LAST_ATTACKER.get(hero.id);
      if (
        prey == null ||
        !this.isPrey(prey, owner) ||
        (prey.x - hero.x) ** 2 + (prey.y - hero.y) ** 2 > 600 * 600
      ) {
        prey = this.nearest(hero, owner);
      }
      NightshadeDamageEvent.LAST_ATTACKER.delete(hero.id);
      if (prey == null) return;

      hero.startAbilityCooldown(
        weaponDummyAbilityIds[weaponIndex],
        this.cooldown,
      );
      this.drag(hero, owner, prey);
    });
  }

  public onDrop(
    vehicle: Vehicle,
    _owner: MapPlayer,
    _item: Item,
    itemId: number,
    _weaponIndex: number,
  ): void {
    const t = this.timers.get(itemId);
    this.timers.delete(itemId);
    TimerUtils.releaseTimer(t);

    const heroId = vehicle.unit.id;
    const count = (NightshadeDamageEvent.WATCHED.get(heroId) ?? 1) - 1;
    if (count > 0) {
      NightshadeDamageEvent.WATCHED.set(heroId, count);
    } else {
      NightshadeDamageEvent.WATCHED.delete(heroId);
      NightshadeDamageEvent.LAST_ATTACKER.delete(heroId);
    }
  }

  private drag(hero: Unit, owner: MapPlayer, prey: Unit) {
    this.under.add(prey);
    const { x, y } = prey;
    Effect.create(
      "Abilities/Spells/NightElf/EntanglingRoots/EntanglingRootsTarget.mdl",
      x,
      y,
    ).destroy();
    Effect.create(
      "Objects/Spawnmodels/Undead/ImpaleTargetDust/ImpaleTargetDust.mdl",
      x,
      y,
    ).destroy();
    BlzPauseUnitEx(prey.handle, true);
    prey.show = false;

    let seconds = 0;
    const t = TimerUtils.newTimer();
    t.start(1, true, () => {
      seconds++;
      if (prey.isAlive()) {
        hero.damageTarget(
          prey.handle,
          70,
          false,
          false,
          ATTACK_TYPE_NORMAL,
          DAMAGE_TYPE_MAGIC,
          WEAPON_TYPE_WHOKNOWS,
        );
      }
      if (seconds < 3 && prey.isAlive()) return;

      TimerUtils.releaseTimer(t);
      this.under.delete(prey);
      prey.show = true;
      BlzPauseUnitEx(prey.handle, false);
      if (!prey.isAlive()) return;
      prey.setPosition(x, y);
      Effect.create(
        "Objects/Spawnmodels/Undead/ImpaleTargetDust/ImpaleTargetDust.mdl",
        x,
        y,
      ).destroy();
      const dummy = Unit.create(owner, this.dummyUnitId, x, y);
      dummy.applyTimedLife(Globals.TIMED_LIFE_BUFF_ID, 11);
      dummy.addAbility(this.strikeAbilityId);
      dummy.issueTargetOrder("shadowstrike", prey);
    });
  }

  private nearest(hero: Unit, owner: MapPlayer): Unit | undefined {
    let target: Unit | undefined;
    let nearest = 0;
    const grp = Group.fromRange(600, hero.point);
    grp.for((u) => {
      if (!this.isPrey(u, owner)) return;
      if (!u.isVisible(owner)) return;

      const d = (u.x - hero.x) ** 2 + (u.y - hero.y) ** 2;
      if (target == null || d < nearest) {
        target = u;
        nearest = d;
      }
    });
    grp.destroy();
    return target;
  }

  private isPrey(u: Unit, owner: MapPlayer): boolean {
    if (!u.isAlive()) return false;
    if (!u.isEnemy(owner)) return false;
    if (u.isUnitType(UNIT_TYPE_STRUCTURE)) return false;
    if (u.isUnitType(UNIT_TYPE_FLYING)) return false;
    if (this.under.has(u)) return false;
    return true;
  }
}
