import { Effect, Item, MapPlayer, Timer, Unit } from "w3ts";
import { TimerUtils } from "../../../Utility/TimerUtils";
import { Vehicle } from "../../Vehicle";
import { Globals } from "../../../Utility/Globals";
import { weaponDummyAbilityIds } from "../../../Utility/WeaponDummyAbilityIds";
import { WeaponUpgradeRecipe } from "../../WeaponUpgradeRecipe";
import { RandomNumberGenerator } from "../../../Utility/RandomNumberGenerator";
import { Group } from "../../../Utility/Group";

const MULT = Math.PI / 180;

interface Beast {
  unit: Unit;
  // Seconds of venom left on every enemy spat on
  venom: Map<Unit, number>;
  timers: Timer[];
}

// A Chimaera (e009, invulnerable) flies by the hero, 300 from it on a side set by
// its weapon slot. Every second its venom head spits (u02S: 25, poison A05S: 10 a
// second for 4 s, -25% movement speed) at a random enemy within 700 of it, one
// without venom if there is any. Every 3 seconds its fire head breathes at the
// nearest enemy with venom within 800, for 800 (1200 a second): 50 to every enemy
// within 100 of the line, 150 if it has venom, which burns away
export class Chimaera extends WeaponUpgradeRecipe {
  public readonly cooldown = 3;
  public readonly itemTypeId = FourCC("I0DW");
  public readonly merchantItemTypeId = FourCC("I0DX");
  public readonly recipe: number[] = [FourCC("I04P"), FourCC("I05O")];

  private readonly beasts = new Map<number, Beast>();
  private readonly chimaeraUnitId: number = FourCC("e009");
  private readonly spitUnitId: number = FourCC("u02S");

  public onAcquire(
    vehicle: Vehicle,
    owner: MapPlayer,
    _item: Item,
    itemId: number,
    weaponIndex: number,
  ): void {
    const hero = vehicle.unit;
    const beast: Beast = {
      unit: Unit.create(owner, this.chimaeraUnitId, hero.x, hero.y),
      venom: new Map<Unit, number>(),
      timers: [],
    };
    this.beasts.set(itemId, beast);

    // Its own spot by the hero, so that several don't fly on top of each other
    const radians = 60 * weaponIndex * MULT;
    const offsetX = 300 * Math.cos(radians);
    const offsetY = 300 * Math.sin(radians);
    const follow = TimerUtils.newTimer();
    follow.start(0.5, true, () => {
      const x = vehicle.unit.x + offsetX;
      const y = vehicle.unit.y + offsetY;
      const d = (x - beast.unit.x) ** 2 + (y - beast.unit.y) ** 2;
      if (d > 100 * 100) beast.unit.issueOrderAt("move", x, y);
    });

    const spits = TimerUtils.newTimer();
    spits.start(1, true, () => {
      for (const [u, left] of [...beast.venom]) {
        if (left <= 1 || !u.isAlive()) beast.venom.delete(u);
        else beast.venom.set(u, left - 1);
      }
      const target = this.spitTarget(owner, beast);
      if (target == null) return;
      beast.venom.set(target, 4);
      const spit = Unit.create(
        owner,
        this.spitUnitId,
        beast.unit.x,
        beast.unit.y,
      );
      spit.applyTimedLife(Globals.TIMED_LIFE_BUFF_ID, 2);
      spit.issueTargetOrder("attack", target);
    });

    const breaths = TimerUtils.newTimer();
    breaths.start(this.cooldown, true, () => {
      const target = this.breathTarget(beast);
      if (target == null) return;
      vehicle.unit.startAbilityCooldown(
        weaponDummyAbilityIds[weaponIndex],
        this.cooldown,
      );
      this.breathe(vehicle.unit, owner, beast, target);
    });
    beast.timers.push(follow, spits, breaths);
  }

  public onDrop(
    _vehicle: Vehicle,
    _owner: MapPlayer,
    _item: Item,
    itemId: number,
    _weaponIndex: number,
  ): void {
    const beast = this.beasts.get(itemId);
    this.beasts.delete(itemId);
    if (beast == null) return;
    for (const t of beast.timers) TimerUtils.releaseTimer(t);
    beast.unit.destroy();
  }

  private enemiesAround(owner: MapPlayer, unit: Unit, range: number): Unit[] {
    const enemies: Unit[] = [];
    const grp = Group.fromRange(range, unit.point);
    grp.for((u) => {
      if (!u.isAlive()) return;
      if (!u.isVisible(owner)) return;
      if (!u.isEnemy(owner)) return;
      if (u.isUnitType(UNIT_TYPE_STRUCTURE)) return;

      enemies.push(u);
    });
    grp.destroy();
    return enemies;
  }

  private spitTarget(owner: MapPlayer, beast: Beast): Unit | undefined {
    const enemies = this.enemiesAround(owner, beast.unit, 700);
    const clean = enemies.filter((u) => !beast.venom.has(u));
    const from = clean.length > 0 ? clean : enemies;
    if (from.length === 0) return undefined;
    return from[RandomNumberGenerator.random(0, from.length - 1)];
  }

  private breathTarget(beast: Beast): Unit | undefined {
    let target: Unit | undefined;
    let nearest = 800 * 800;
    for (const [u] of beast.venom) {
      if (!u.isAlive()) continue;
      const d = (u.x - beast.unit.x) ** 2 + (u.y - beast.unit.y) ** 2;
      if (d < nearest) {
        target = u;
        nearest = d;
      }
    }
    return target;
  }

  private breathe(hero: Unit, owner: MapPlayer, beast: Beast, target: Unit) {
    const { x, y } = beast.unit;
    const radians = Atan2(target.y - y, target.x - x);
    const ca = Math.cos(radians);
    const sa = Math.sin(radians);
    beast.unit.setFacingEx(radians * bj_RADTODEG);
    beast.unit.setAnimation("attack");
    beast.unit.queueAnimation("stand");

    const hits: { unit: Unit; step: number }[] = [];
    for (const u of this.enemiesAround(owner, beast.unit, 800)) {
      const along = (u.x - x) * ca + (u.y - y) * sa;
      const across = -(u.x - x) * sa + (u.y - y) * ca;
      if (along < 0) continue;
      if (across < -100 || across > 100) continue;
      hits.push({ unit: u, step: Math.ceil(along / 60) });
    }

    const flame = Effect.create(
      "Abilities/Spells/Other/BreathOfFire/BreathOfFireMissile.mdl",
      x,
      y,
    );
    flame.z = 100;
    flame.setYaw(radians);
    let step = 0;
    const t = TimerUtils.newTimer();
    t.start(0.05, true, () => {
      step++;
      flame.x += 60 * ca;
      flame.y += 60 * sa;
      for (const hit of hits) {
        if (hit.step !== step) continue;
        if (!hit.unit.isAlive()) continue;
        const venomous = beast.venom.has(hit.unit);
        beast.venom.delete(hit.unit);
        Effect.create(
          venomous
            ? "Abilities/Spells/Other/Incinerate/FireLordDeathExplode.mdl"
            : "Abilities/Spells/Other/BreathOfFire/BreathOfFireDamage.mdl",
          hit.unit.x,
          hit.unit.y,
        ).destroy();
        hero.damageTarget(
          hit.unit.handle,
          venomous ? 150 : 50,
          false,
          false,
          ATTACK_TYPE_NORMAL,
          DAMAGE_TYPE_MAGIC,
          WEAPON_TYPE_WHOKNOWS,
        );
      }
      if (step < 14) return;
      TimerUtils.releaseTimer(t);
      flame.destroy();
    });
  }
}
