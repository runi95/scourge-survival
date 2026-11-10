import { Effect, Item, MapPlayer, Timer, Unit } from "w3ts";
import { TimerUtils } from "../../../Utility/TimerUtils";
import { Vehicle } from "../../Vehicle";
import { weaponDummyAbilityIds } from "../../../Utility/WeaponDummyAbilityIds";
import { WeaponUpgradeRecipe } from "../../WeaponUpgradeRecipe";
import { Group } from "../../../Utility/Group";
import { Globals } from "../../../Utility/Globals";

interface Walk {
  timer: Timer;
  hero: Unit;
  // The whirlwind on the hero while it walks
  wind: Effect | undefined;
  time: number;
}

// Every 10 seconds the hero turns into wind for 3 s: it can't be seen (Apiv,
// permanent invisibility), runs 150 faster (A061) and twice a second batters
// every enemy within 300 of it for 80, blowing it 120 further away. When it
// reappears, the enemy with the most life within 400 of it takes 600 and a
// Shadow Strike (A047: 75, then 30 every 3 s for 9 s, a fading 50% slow)
export class WindWalk extends WeaponUpgradeRecipe {
  public readonly cooldown = 10;
  public readonly itemTypeId = FourCC("I0E2");
  public readonly merchantItemTypeId = FourCC("I0E3");
  public readonly recipe: number[] = [FourCC("I00X"), FourCC("I05Q")];

  private readonly walks = new Map<number, Walk>();
  private readonly dummyUnitId: number = FourCC("u000");
  private readonly strikeAbilityId: number = FourCC("A047");
  private readonly invisibilityAbilityId: number = FourCC("Apiv");
  private readonly speedAbilityId: number = FourCC("A061");

  public onAcquire(
    vehicle: Vehicle,
    owner: MapPlayer,
    _item: Item,
    itemId: number,
    weaponIndex: number,
  ): void {
    const walk: Walk = {
      timer: TimerUtils.newTimer(),
      hero: vehicle.unit,
      wind: undefined,
      time: 3,
    };
    this.walks.set(itemId, walk);
    vehicle.unit.startAbilityCooldown(weaponDummyAbilityIds[weaponIndex], 7);

    walk.timer.start(0.5, true, () => {
      const hero = vehicle.unit;
      walk.time += 0.5;
      if (walk.time >= 10) {
        walk.time = 0;
        walk.hero = hero;
        hero.startAbilityCooldown(
          weaponDummyAbilityIds[weaponIndex],
          this.cooldown,
        );
        hero.addAbility(this.invisibilityAbilityId);
        hero.addAbility(this.speedAbilityId);
        walk.wind = Effect.createAttachment(
          "Abilities/Spells/Other/Tornado/TornadoElementalSmall.mdl",
          hero,
          "origin",
        );
      }
      if (walk.wind == null) return;

      this.gust(hero, owner);
      if (walk.time < 3) return;
      this.reappear(walk);
      this.strike(hero, owner);
    });
  }

  public onDrop(
    _vehicle: Vehicle,
    _owner: MapPlayer,
    _item: Item,
    itemId: number,
    _weaponIndex: number,
  ): void {
    const walk = this.walks.get(itemId);
    this.walks.delete(itemId);
    if (walk == null) return;
    TimerUtils.releaseTimer(walk.timer);
    this.reappear(walk);
  }

  private reappear(walk: Walk) {
    if (walk.wind == null) return;
    walk.wind.destroy();
    walk.wind = undefined;
    walk.hero.removeAbility(this.invisibilityAbilityId);
    walk.hero.removeAbility(this.speedAbilityId);
  }

  private gust(hero: Unit, owner: MapPlayer) {
    const grp = Group.fromRange(300, hero.point);
    grp.for((u) => {
      if (!u.isAlive()) return;
      if (!u.isEnemy(owner)) return;
      if (u.isUnitType(UNIT_TYPE_STRUCTURE)) return;

      hero.damageTarget(
        u.handle,
        80,
        false,
        false,
        ATTACK_TYPE_NORMAL,
        DAMAGE_TYPE_MAGIC,
        WEAPON_TYPE_WHOKNOWS,
      );
      if (!u.isAlive()) return;
      const away = Atan2(u.y - hero.y, u.x - hero.x);
      const x = u.x + 120 * Math.cos(away);
      const y = u.y + 120 * Math.sin(away);
      if (
        u.isUnitType(UNIT_TYPE_FLYING) ||
        !IsTerrainPathable(x, y, PATHING_TYPE_WALKABILITY)
      ) {
        u.x = x;
        u.y = y;
      }
    });
    grp.destroy();
  }

  private strike(hero: Unit, owner: MapPlayer) {
    Effect.create(
      "Abilities/Spells/NightElf/Blink/BlinkCaster.mdl",
      hero.x,
      hero.y,
    ).destroy();
    let target: Unit | undefined;
    const grp = Group.fromRange(400, hero.point);
    grp.for((u) => {
      if (!u.isAlive()) return;
      if (!u.isVisible(owner)) return;
      if (!u.isEnemy(owner)) return;
      if (u.isUnitType(UNIT_TYPE_STRUCTURE)) return;

      if (target == null || u.life > target.life) target = u;
    });
    grp.destroy();
    if (target == null) return;

    const dummy = Unit.create(owner, this.dummyUnitId, hero.x, hero.y);
    dummy.applyTimedLife(Globals.TIMED_LIFE_BUFF_ID, 2);
    dummy.addAbility(this.strikeAbilityId);
    dummy.issueTargetOrder("shadowstrike", target);
    hero.damageTarget(
      target.handle,
      600,
      false,
      false,
      ATTACK_TYPE_NORMAL,
      DAMAGE_TYPE_MAGIC,
      WEAPON_TYPE_WHOKNOWS,
    );
  }
}
