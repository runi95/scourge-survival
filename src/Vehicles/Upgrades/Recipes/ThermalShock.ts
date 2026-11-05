import { Effect, Item, MapPlayer, Point, Timer, Unit } from "w3ts";
import { TimerUtils } from "../../../Utility/TimerUtils";
import { Vehicle } from "../../Vehicle";
import { Globals } from "../../../Utility/Globals";
import { weaponDummyAbilityIds } from "../../../Utility/WeaponDummyAbilityIds";
import { WeaponUpgradeRecipe } from "../../WeaponUpgradeRecipe";
import { RandomNumberGenerator } from "../../../Utility/RandomNumberGenerator";
import { Group } from "../../../Utility/Group";

const MULT = Math.PI / 180;

// Every 2 seconds ice shards on the enemy within 800 with the most enemies
// within 250: 40 to every enemy within 250 and chilled (A05O, buff B00E: 40%
// slow for 6 s). A second later a fireball at the chilled enemy nearest the
// hero (or the nearest enemy): 100 to every enemy within 125. Every chilled
// enemy it hits takes 180 and is no longer chilled, and so does every chilled
// enemy within 200 of it, 0.1 s later, and so on
export class ThermalShock extends WeaponUpgradeRecipe {
  public readonly cooldown = 2;
  public readonly itemTypeId = FourCC("I06K");
  public readonly merchantItemTypeId = FourCC("I06L");
  public readonly recipe: number[] = [FourCC("I05E"), FourCC("I00V")];

  private readonly timers = new Map<number, Timer>();
  private readonly dummyUnitId: number = FourCC("u000");
  private readonly chillAbilityId: number = FourCC("A05O");
  private readonly chillBuffId: number = FourCC("B00E");

  public onAcquire(
    vehicle: Vehicle,
    owner: MapPlayer,
    _item: Item,
    itemId: number,
    weaponIndex: number,
  ): void {
    let cold = false;
    const t: Timer = TimerUtils.newTimer();
    this.timers.set(itemId, t);
    t.start(1, true, () => {
      const hero = vehicle.unit;
      cold = !cold;
      if (!cold) {
        this.fireball(hero, owner);
        return;
      }
      hero.startAbilityCooldown(
        weaponDummyAbilityIds[weaponIndex],
        this.cooldown,
      );
      this.iceShards(hero, owner);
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

  private enemiesNear(owner: MapPlayer, x: number, y: number, radius: number) {
    const enemies: Unit[] = [];
    const at = Point.create(x, y);
    const grp = Group.fromRange(radius, at);
    grp.for((u) => {
      if (!u.isAlive()) return;
      if (!u.isEnemy(owner)) return;
      if (u.isUnitType(UNIT_TYPE_STRUCTURE)) return;

      enemies.push(u);
    });
    grp.destroy();
    at.destroy();
    return enemies;
  }

  private iceShards(hero: Unit, owner: MapPlayer) {
    const enemies = this.enemiesNear(owner, hero.x, hero.y, 800).filter((u) =>
      u.isVisible(owner),
    );
    let center: Unit | undefined;
    let most = 0;
    for (const u of enemies) {
      let around = 0;
      for (const v of enemies) {
        if ((v.x - u.x) ** 2 + (v.y - u.y) ** 2 <= 250 * 250) around++;
      }
      if (around > most) {
        center = u;
        most = around;
      }
    }
    if (center == null) return;

    const { x, y } = center;
    for (let i = 0; i < 8; i++) {
      const radians = RandomNumberGenerator.random(0, 359) * MULT;
      const r = RandomNumberGenerator.random(0, 250);
      Effect.create(
        "Abilities/Spells/Human/Blizzard/BlizzardTarget.mdl",
        x + r * Math.cos(radians),
        y + r * Math.sin(radians),
      ).destroy();
    }
    for (const u of this.enemiesNear(owner, x, y, 250)) {
      hero.damageTarget(
        u.handle,
        40,
        false,
        false,
        ATTACK_TYPE_NORMAL,
        DAMAGE_TYPE_MAGIC,
        WEAPON_TYPE_WHOKNOWS,
      );
      if (!u.isAlive()) continue;
      const dummy = Unit.create(owner, this.dummyUnitId, hero.x, hero.y);
      dummy.applyTimedLife(Globals.TIMED_LIFE_BUFF_ID, 1);
      dummy.addAbility(this.chillAbilityId);
      dummy.issueTargetOrder("slow", u);
    }
  }

  private fireball(hero: Unit, owner: MapPlayer) {
    let target: Unit | undefined;
    let nearest = 0;
    let chilledTarget = false;
    const enemies = this.enemiesNear(owner, hero.x, hero.y, 800);
    for (const u of enemies) {
      if (!u.isVisible(owner)) continue;
      const chilled = u.getAbilityLevel(this.chillBuffId) > 0;
      if (chilledTarget && !chilled) continue;
      const d = (u.x - hero.x) ** 2 + (u.y - hero.y) ** 2;
      if (target == null || (chilled && !chilledTarget) || d < nearest) {
        target = u;
        nearest = d;
        chilledTarget = chilled;
      }
    }
    if (target == null) return;

    const missile = Effect.create(
      "war3mapImported/OrbOfFireMissile.mdx",
      hero.x,
      hero.y,
    );
    missile.z = 100;
    const t = TimerUtils.newTimer();
    t.start(0.03, true, () => {
      // 900 a second, following its target
      const dx = target.x - missile.x;
      const dy = target.y - missile.y;
      const d = Math.sqrt(dx * dx + dy * dy);
      if (d > 27) {
        missile.x += (27 * dx) / d;
        missile.y += (27 * dy) / d;
        missile.setYaw(Atan2(dy, dx));
        return;
      }
      TimerUtils.releaseTimer(t);
      missile.destroy();
      this.blast(hero, owner, missile.x, missile.y);
    });
  }

  private blast(hero: Unit, owner: MapPlayer, x: number, y: number) {
    Effect.create(
      "Abilities/Weapons/FireBallMissile/FireBallMissile.mdl",
      x,
      y,
    ).destroy();
    const cracking: Unit[] = [];
    for (const u of this.enemiesNear(owner, x, y, 125)) {
      if (u.getAbilityLevel(this.chillBuffId) > 0) cracking.push(u);
      hero.damageTarget(
        u.handle,
        100,
        false,
        false,
        ATTACK_TYPE_NORMAL,
        DAMAGE_TYPE_MAGIC,
        WEAPON_TYPE_WHOKNOWS,
      );
    }
    for (const u of cracking) this.crack(hero, owner, u);
  }

  private crack(hero: Unit, owner: MapPlayer, u: Unit) {
    if (u.getAbilityLevel(this.chillBuffId) === 0) return;
    u.removeAbility(this.chillBuffId);
    const { x, y } = u;
    Effect.create(
      "Abilities/Spells/Undead/FrostNova/FrostNovaTarget.mdl",
      x,
      y,
    ).destroy();
    if (u.isAlive()) {
      hero.damageTarget(
        u.handle,
        180,
        false,
        false,
        ATTACK_TYPE_NORMAL,
        DAMAGE_TYPE_MAGIC,
        WEAPON_TYPE_WHOKNOWS,
      );
    }
    const spread = TimerUtils.newTimer();
    spread.start(0.1, false, () => {
      TimerUtils.releaseTimer(spread);
      for (const v of this.enemiesNear(owner, x, y, 200)) {
        this.crack(hero, owner, v);
      }
    });
  }
}
