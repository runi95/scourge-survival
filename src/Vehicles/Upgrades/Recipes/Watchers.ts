import { Effect, Item, MapPlayer, Timer, Unit } from "w3ts";
import { TimerUtils } from "../../../Utility/TimerUtils";
import { Vehicle } from "../../Vehicle";
import { GameMap } from "../../../Game/GameMap";
import { Globals } from "../../../Utility/Globals";
import { weaponDummyAbilityIds } from "../../../Utility/WeaponDummyAbilityIds";
import { WeaponUpgradeRecipe } from "../../WeaponUpgradeRecipe";
import { Group } from "../../../Utility/Group";
import { RandomNumberGenerator } from "../../../Utility/RandomNumberGenerator";

export class Watchers extends WeaponUpgradeRecipe {
  public readonly cooldown = 8;
  public readonly itemTypeId = FourCC("I0D4");
  public readonly merchantItemTypeId = FourCC("I0D5");
  public readonly recipe: number[] = [FourCC("I05Q"), FourCC("I0F8")];

  private readonly timers = new Map<number, Timer>();
  private readonly dummyUnitId: number = FourCC("u000");
  private readonly shadowStrikeAbilityId: number = FourCC("A07C");

  public onAcquire(
    vehicle: Vehicle,
    owner: MapPlayer,
    _item: Item,
    itemId: number,
    weaponIndex: number,
  ): void {
    // The Watchers left in the burst and when the next burst may begin, on
    // the item's own clock
    let left = 3;
    let next = 0;
    let elapsed = 0;
    const tick = () => {
      if (left < 3 && elapsed >= next) left = 3;
      if (left === 0) return;

      const target = this.pickTarget(owner);
      if (target == null) return;

      // (the burst's first strike starts the cooldown)
      const hero = vehicle.unit;
      if (left === 3) {
        next = elapsed + this.cooldown;
        hero.startAbilityCooldown(
          weaponDummyAbilityIds[weaponIndex],
          this.cooldown,
        );
      }
      left--;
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

  // A random enemy unit in the player's area, alive and seen by the player
  private pickTarget(owner: MapPlayer): Unit | undefined {
    const enemies: Unit[] = [];
    const grp = Group.fromRectOfPlayer(
      GameMap.PLAYER_AREAS[owner.id],
      MapPlayer.fromIndex(owner.id + 9),
    );
    grp.for((u) => {
      if (!u.isAlive()) return;
      if (!u.isVisible(owner)) return;

      enemies.push(u);
    });
    grp.destroy();

    if (enemies.length === 0) return undefined;
    return enemies[RandomNumberGenerator.random(0, enemies.length - 1)];
  }

  // A Watcher steps out of the shadows behind the enemy and stabs it in the
  // back with a poisoned dagger (A07C: 420, then 80 every 3 seconds for 9
  // seconds, a fading slow), then fades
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
