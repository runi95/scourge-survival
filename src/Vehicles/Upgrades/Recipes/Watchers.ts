import { Effect, Item, MapPlayer, Timer, Unit } from "w3ts";
import { TimerUtils } from "../../../Utility/TimerUtils";
import { Vehicle } from "../../Vehicle";
import { GameMap } from "../../../Game/GameMap";
import { Globals } from "../../../Utility/Globals";
import { weaponDummyAbilityIds } from "../../../Utility/WeaponDummyAbilityIds";
import { WeaponUpgradeRecipe } from "../../WeaponUpgradeRecipe";
import { Group } from "../../../Utility/Group";

// Shadow Strike + Orb of Venom: 3 Watchers striking in bursts, one cooldown
// of 4 s from each burst's first strike to the next burst. In a burst, every
// 0.25 s one of the Watchers left steps out of the shadows behind an enemy in
// the player's area (the nearest behind or beside the hero, else the one at
// the back of the crowd; enemies not poisoned yet first) and stabs it in the
// back with a poisoned dagger: 100, and Shadow Strike (A047: 110, then 40
// every 3 s for 9 s, a fading slow). Watchers that found no enemy before the
// cooldown is over wait for the next burst; a drop ends the burst
export class Watchers extends WeaponUpgradeRecipe {
  public readonly cooldown = 4;
  public readonly itemTypeId = FourCC("I0D4");
  public readonly merchantItemTypeId = FourCC("I0D5");
  public readonly recipe: number[] = [FourCC("I05Q"), FourCC("I0F8")];

  private readonly timers = new Map<number, Timer>();
  private readonly dummyUnitId: number = FourCC("u000");
  private readonly shadowStrikeAbilityId: number = FourCC("A047");

  public onAcquire(
    vehicle: Vehicle,
    owner: MapPlayer,
    _item: Item,
    itemId: number,
    weaponIndex: number,
  ): void {
    // The Watchers left in the burst, when the next burst may begin and when
    // each enemy's poison ends, on the item's own clock
    let left = 3;
    let next = 0;
    let elapsed = 0;
    const poisoned = new Map<number, number>();
    const tick = () => {
      if (left < 3 && elapsed >= next) left = 3;
      if (left === 0) return;

      const hero = vehicle.unit;
      const target = this.pickTarget(hero, owner, poisoned, elapsed);
      if (target == null) return;

      // (the burst's first strike starts the cooldown)
      if (left === 3) {
        next = elapsed + this.cooldown;
        hero.startAbilityCooldown(
          weaponDummyAbilityIds[weaponIndex],
          this.cooldown,
        );
      }
      left--;
      poisoned.set(target.id, elapsed + 9);
      this.strike(owner, hero, target);
    };

    const t: Timer = TimerUtils.newTimer();
    this.timers.set(itemId, t);
    t.start(0.25, true, () => {
      elapsed += 0.25;
      tick();
    });
    tick();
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

  // Of the enemies the player can see in their area, the nearest behind or
  // beside the hero; with nobody there, the one at the back of the crowd (the
  // farthest). Enemies that aren't poisoned yet come first
  private pickTarget(
    hero: Unit,
    owner: MapPlayer,
    poisoned: Map<number, number>,
    elapsed: number,
  ): Unit | undefined {
    const facing = hero.facing * bj_DEGTORAD;
    const fx = Math.cos(facing);
    const fy = Math.sin(facing);
    let best: Unit | undefined;
    let bestRank = 4;
    let bestDistance = 0;
    const grp = Group.fromRectOfPlayer(
      GameMap.PLAYER_AREAS[owner.id],
      MapPlayer.fromIndex(owner.id + 9),
    );
    grp.for((u) => {
      if (!u.isAlive()) return;
      if (!u.isVisible(owner)) return;
      if (u.isUnitType(UNIT_TYPE_STRUCTURE)) return;

      const dx = u.x - hero.x;
      const dy = u.y - hero.y;
      const d = dx * dx + dy * dy;
      // Within 60 degrees of where the hero faces: it sees that one coming
      const inFront = dx * fx + dy * fy > 0.5 * Math.sqrt(d);
      const rank =
        (inFront ? 2 : 0) + ((poisoned.get(u.id) ?? 0) > elapsed ? 1 : 0);
      if (rank > bestRank) return;
      if (
        rank === bestRank &&
        (inFront ? d <= bestDistance : d >= bestDistance)
      )
        return;

      best = u;
      bestRank = rank;
      bestDistance = d;
    });
    grp.destroy();
    return best;
  }

  // A Watcher steps out of the shadows behind the enemy and stabs it in the
  // back for 100 with a poisoned dagger (A047: 100 + 30 every 3 seconds for 9
  // seconds, fading slow), then fades
  private strike(owner: MapPlayer, hero: Unit, target: Unit): void {
    const angle = Math.atan2(target.y - hero.y, target.x - hero.x);
    const x = target.x + 60 * Math.cos(angle);
    const y = target.y + 60 * Math.sin(angle);
    Effect.create(
      "Abilities/Spells/NightElf/Blink/BlinkTarget.mdl",
      x,
      y,
    ).destroy();
    const watcher = Effect.create(
      "Units/NightElf/HeroWarden/HeroWarden.mdl",
      x,
      y,
    );
    watcher.setYaw(angle + Math.PI);
    watcher.setAlpha(160);
    watcher.playAnimation(ANIM_TYPE_ATTACK);

    const dummy = Unit.create(owner, this.dummyUnitId, x, y);
    dummy.applyTimedLife(Globals.TIMED_LIFE_BUFF_ID, 11);
    dummy.addAbility(this.shadowStrikeAbilityId);
    dummy.issueTargetOrder("shadowstrike", target);
    dummy.damageTarget(
      target.handle,
      100,
      false,
      false,
      ATTACK_TYPE_NORMAL,
      DAMAGE_TYPE_MAGIC,
      WEAPON_TYPE_WHOKNOWS,
    );

    const later = TimerUtils.newTimer();
    later.start(0.6, false, () => {
      TimerUtils.releaseTimer(later);
      Effect.create(
        "Abilities/Spells/NightElf/Blink/BlinkCaster.mdl",
        watcher.x,
        watcher.y,
      ).destroy();
      watcher.setAlpha(0);
      watcher.setTimeScale(0);
      watcher.destroy();
    });
  }
}
