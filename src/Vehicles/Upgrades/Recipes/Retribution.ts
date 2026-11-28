import { Effect, Item, MapPlayer, Timer, Unit } from "w3ts";
import { TimerUtils } from "../../../Utility/TimerUtils";
import { Vehicle } from "../../Vehicle";
import { Globals } from "../../../Utility/Globals";
import { weaponDummyAbilityIds } from "../../../Utility/WeaponDummyAbilityIds";
import { WeaponUpgradeRecipe } from "../../WeaponUpgradeRecipe";
import { Group } from "../../../Utility/Group";
import { RetributionDamageEvent } from "../../../Utility/DamageEngine/DamageEvents/RetributionDamageEvent";

interface Wrath {
  hero: Unit;
  struck: (this: void, attacker: Unit) => void;
  spirits: Effect[];
  // The enemy that hit the hero last
  attacker: Unit | undefined;
  timers: Timer[];
}

// Every attack an enemy lands on the hero tears a vengeful spirit loose, up
// to 10, circling the hero (RetributionDamageEvent). Every 3 seconds they
// all fly out as one carrion swarm (A044: 800 long, 100 to 300 wide) at the
// enemy that hit the hero last (or the nearest enemy within 700 when that one
// is gone or more than 900 away): 90 + 8 per spirit to every enemy unit in
// its way. With no enemy to fly at, the spirits wait
export class Retribution extends WeaponUpgradeRecipe {
  public readonly cooldown = 3;
  public readonly itemTypeId = FourCC("I0C4");
  public readonly merchantItemTypeId = FourCC("I0C5");
  public readonly recipe: number[] = [FourCC("I05L")];

  private readonly wraths = new Map<number, Wrath>();
  private readonly dummyUnitId: number = FourCC("u000");
  private readonly swarmAbilityId: number = FourCC("A044");

  public onAcquire(
    vehicle: Vehicle,
    owner: MapPlayer,
    _item: Item,
    itemId: number,
    weaponIndex: number,
  ): void {
    const hero = vehicle.unit;
    const wrath: Wrath = {
      hero,
      struck: (attacker) => {
        wrath.attacker = attacker;
        if (wrath.spirits.length >= 10) return;
        const spirit = Effect.create(
          "Abilities/Weapons/ZigguratMissile/ZigguratMissile.mdl",
          hero.x,
          hero.y,
        );
        spirit.scale = 0.7;
        wrath.spirits.push(spirit);
      },
      spirits: [],
      attacker: undefined,
      timers: [],
    };
    this.wraths.set(itemId, wrath);
    const held = RetributionDamageEvent.HEROES.get(hero.id) ?? [];
    held.push(wrath.struck);
    RetributionDamageEvent.HEROES.set(hero.id, held);

    // The spirits circle the hero
    let turn = 0;
    const circles = TimerUtils.newTimer();
    circles.start(0.05, true, () => {
      turn += 0.15;
      const n = wrath.spirits.length;
      wrath.spirits.forEach((spirit, i) => {
        const angle = turn + (2 * Math.PI * i) / n;
        spirit.x = hero.x + 110 * Math.cos(angle);
        spirit.y = hero.y + 110 * Math.sin(angle);
        spirit.setHeight(100 + 20 * Math.sin(turn * 2 + i));
        spirit.setYaw(angle + Math.PI / 2);
      });
    });

    const releases = TimerUtils.newTimer();
    const release = () => {
      hero.startAbilityCooldown(
        weaponDummyAbilityIds[weaponIndex],
        this.cooldown,
      );
      const target = this.target(hero, owner, wrath.attacker);
      if (target == null) return;

      const count = wrath.spirits.length;
      for (const spirit of wrath.spirits) spirit.destroy();
      wrath.spirits.length = 0;

      const dummy = Unit.create(owner, this.dummyUnitId, hero.x, hero.y);
      dummy.applyTimedLife(Globals.TIMED_LIFE_BUFF_ID, 3);
      dummy.addAbility(this.swarmAbilityId);
      BlzSetAbilityRealLevelField(
        dummy.getAbility(this.swarmAbilityId),
        ABILITY_RLF_DAMAGE_UCS1,
        0,
        90 + 8 * count,
      );
      dummy.issueOrderAt("carrionswarm", target.x, target.y);
    };
    releases.start(this.cooldown, true, release);
    release();
    wrath.timers.push(circles, releases);
  }

  public onDrop(
    _vehicle: Vehicle,
    _owner: MapPlayer,
    _item: Item,
    itemId: number,
    _weaponIndex: number,
  ): void {
    const wrath = this.wraths.get(itemId);
    this.wraths.delete(itemId);
    if (wrath == null) return;
    const held = (
      RetributionDamageEvent.HEROES.get(wrath.hero.id) ?? []
    ).filter((struck) => struck !== wrath.struck);
    if (held.length > 0) RetributionDamageEvent.HEROES.set(wrath.hero.id, held);
    else RetributionDamageEvent.HEROES.delete(wrath.hero.id);
    for (const t of wrath.timers) TimerUtils.releaseTimer(t);
    for (const spirit of wrath.spirits) spirit.destroy();
  }

  private target(
    hero: Unit,
    owner: MapPlayer,
    attacker: Unit | undefined,
  ): Unit | undefined {
    if (
      attacker != null &&
      attacker.isAlive() &&
      attacker.isVisible(owner) &&
      (attacker.x - hero.x) ** 2 + (attacker.y - hero.y) ** 2 <= 900 * 900
    ) {
      return attacker;
    }

    let nearest: Unit | undefined;
    let best = 700 * 700;
    const grp = Group.fromRange(700, hero.point);
    grp.for((u) => {
      if (!u.isAlive()) return;
      if (!u.isEnemy(owner)) return;
      if (u.isUnitType(UNIT_TYPE_STRUCTURE)) return;
      if (!u.isVisible(owner)) return;

      const d = (u.x - hero.x) ** 2 + (u.y - hero.y) ** 2;
      if (d >= best) return;
      best = d;
      nearest = u;
    });
    grp.destroy();
    return nearest;
  }
}
