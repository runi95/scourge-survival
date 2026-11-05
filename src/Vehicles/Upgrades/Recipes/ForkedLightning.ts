import { Effect, Item, MapPlayer, Timer, Unit } from "w3ts";
import { Vehicle } from "../../Vehicle";
import { TimerUtils } from "../../../Utility/TimerUtils";
import { weaponDummyAbilityIds } from "../../../Utility/WeaponDummyAbilityIds";
import { WeaponUpgradeRecipe } from "../../WeaponUpgradeRecipe";
import { Group } from "../../../Utility/Group";

// Every 2 seconds a bolt at the nearest enemy unit within 700: 170. 0.15
// seconds later it forks from there to the 2 nearest enemies within 450 it
// hasn't struck: 145 each. Those fork again the same way: 125 each
export class ForkedLightning extends WeaponUpgradeRecipe {
  public readonly cooldown = 2;
  public readonly itemTypeId = FourCC("I03X");
  public readonly merchantItemTypeId = FourCC("I03Y");
  public readonly recipe: number[] = [FourCC("I00Q"), FourCC("I00N")];

  private readonly timers = new Map<number, Timer>();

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
      const struck = new Set<Unit>();
      const [first] = this.nearest(hero, hero.x, hero.y, 700, 1, owner, struck);
      if (first == null) return;

      hero.startAbilityCooldown(
        weaponDummyAbilityIds[weaponIndex],
        this.cooldown,
      );
      this.strike(hero, hero, first, 170, struck);

      let tier = [first];
      let damage = 145;
      const fork = TimerUtils.newTimer();
      fork.start(0.15, true, () => {
        const next: Unit[] = [];
        for (const from of tier) {
          const forks = this.nearest(
            hero,
            from.x,
            from.y,
            450,
            2,
            owner,
            struck,
          );
          for (const to of forks) {
            this.strike(hero, from, to, damage, struck);
            next.push(to);
          }
        }
        tier = next;
        damage = 125;
        if (next.length > 0 && next.length < 3) return;
        TimerUtils.releaseTimer(fork);
      });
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

  private nearest(
    hero: Unit,
    x: number,
    y: number,
    range: number,
    count: number,
    owner: MapPlayer,
    struck: Set<Unit>,
  ): Unit[] {
    const found: { unit: Unit; d: number }[] = [];
    const at = hero.point;
    at.x = x;
    at.y = y;
    const grp = Group.fromRange(range, at);
    grp.for((u) => {
      if (struck.has(u)) return;
      if (!u.isAlive()) return;
      if (!u.isVisible(owner)) return;
      if (!u.isEnemy(owner)) return;
      if (u.isUnitType(UNIT_TYPE_STRUCTURE)) return;

      found.push({ unit: u, d: (u.x - x) ** 2 + (u.y - y) ** 2 });
    });
    grp.destroy();
    at.destroy();
    found.sort((a, b) => a.d - b.d);
    return found.slice(0, count).map((f) => f.unit);
  }

  private strike(
    hero: Unit,
    from: Unit,
    to: Unit,
    damage: number,
    struck: Set<Unit>,
  ) {
    struck.add(to);
    const arc = AddLightningEx(
      "FORK",
      false,
      from.x,
      from.y,
      from.getflyHeight() + 60,
      to.x,
      to.y,
      to.getflyHeight() + 60,
    );
    const fade = TimerUtils.newTimer();
    fade.start(0.3, false, () => {
      TimerUtils.releaseTimer(fade);
      DestroyLightning(arc);
    });
    Effect.createAttachment(
      "Abilities/Spells/Other/ForkedLightning/ForkedLightningTarget.mdl",
      to,
      "chest",
    ).destroy();
    hero.damageTarget(
      to.handle,
      damage,
      false,
      false,
      ATTACK_TYPE_NORMAL,
      DAMAGE_TYPE_MAGIC,
      WEAPON_TYPE_WHOKNOWS,
    );
  }
}
