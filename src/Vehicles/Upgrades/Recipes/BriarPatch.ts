import { Effect, Item, MapPlayer, Point, Timer, Unit } from "w3ts";
import { TimerUtils } from "../../../Utility/TimerUtils";
import { Vehicle } from "../../Vehicle";
import { Globals } from "../../../Utility/Globals";
import { weaponDummyAbilityIds } from "../../../Utility/WeaponDummyAbilityIds";
import { WeaponUpgradeRecipe } from "../../WeaponUpgradeRecipe";
import { RandomNumberGenerator } from "../../../Utility/RandomNumberGenerator";
import { Group } from "../../../Utility/Group";

// Every 3 seconds a searing arrow (1200 a second) at where a random enemy
// unit within 700 stands, ground units first: 70 to every enemy within 150
// of where it lands. It leaves briars there for 6 s: a dummy with A05U
// (-40% movement speed to enemy ground units within 200), and every 0.5 s 10
// to every enemy ground unit within 200
export class BriarPatch extends WeaponUpgradeRecipe {
  public readonly cooldown = 10;
  public readonly itemTypeId = FourCC("I0EC");
  public readonly merchantItemTypeId = FourCC("I0ED");
  public readonly recipe: number[] = [FourCC("I05P")];

  private readonly timers = new Map<number, Timer>();
  private readonly dummyUnitId: number = FourCC("u000");
  private readonly vinesAbilityId: number = FourCC("A05U");

  public onAcquire(
    vehicle: Vehicle,
    owner: MapPlayer,
    _item: Item,
    itemId: number,
    weaponIndex: number,
  ): void {
    const loose = () => {
      const hero = vehicle.unit;
      const ground: Unit[] = [];
      const air: Unit[] = [];
      const grp = Group.fromRange(700, hero.point);
      grp.for((u) => {
        if (!u.isAlive()) return;
        if (!u.isVisible(owner)) return;
        if (!u.isEnemy(owner)) return;
        if (u.isUnitType(UNIT_TYPE_STRUCTURE)) return;

        if (u.isUnitType(UNIT_TYPE_FLYING)) air.push(u);
        else ground.push(u);
      });
      grp.destroy();
      const pool = ground.length > 0 ? ground : air;
      if (pool.length === 0) return;

      hero.startAbilityCooldown(
        weaponDummyAbilityIds[weaponIndex],
        this.cooldown,
      );
      const target = pool[RandomNumberGenerator.random(0, pool.length - 1)];
      this.shoot(hero, owner, target.x, target.y);
    };

    const t: Timer = TimerUtils.newTimer();
    this.timers.set(itemId, t);
    t.start(this.cooldown, true, loose);
    loose();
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

  private shoot(hero: Unit, owner: MapPlayer, tx: number, ty: number) {
    const sx = hero.x;
    const sy = hero.y;
    const dist = Math.sqrt((tx - sx) * (tx - sx) + (ty - sy) * (ty - sy));
    // 1200 a second
    const steps = Math.max(1, Math.ceil(dist / 60));
    const missile = Effect.create(
      "Abilities/Weapons/SearingArrow/SearingArrowMissile.mdl",
      sx,
      sy,
    );
    missile.z = 80;
    missile.setYaw(Atan2(ty - sy, tx - sx));
    let step = 0;

    const t = TimerUtils.newTimer();
    t.start(0.05, true, () => {
      step++;
      missile.x = sx + ((tx - sx) * step) / steps;
      missile.y = sy + ((ty - sy) * step) / steps;
      if (step < steps) return;

      TimerUtils.releaseTimer(t);
      missile.destroy();
      Effect.create(
        "Abilities/Spells/Other/Incinerate/FireLordDeathExplode.mdl",
        tx,
        ty,
      ).destroy();
      const at = Point.create(tx, ty);
      const grp = Group.fromRange(150, at);
      grp.for((u) => {
        if (!u.isAlive()) return;
        if (!u.isEnemy(owner)) return;
        if (u.isUnitType(UNIT_TYPE_STRUCTURE)) return;

        hero.damageTarget(
          u.handle,
          70,
          false,
          false,
          ATTACK_TYPE_NORMAL,
          DAMAGE_TYPE_MAGIC,
          WEAPON_TYPE_WHOKNOWS,
        );
      });
      grp.destroy();
      at.destroy();
      this.briars(hero, owner, tx, ty);
    });
  }

  private briars(hero: Unit, owner: MapPlayer, x: number, y: number) {
    const vines: Effect[] = [];
    const offset = RandomNumberGenerator.random(0, 359) * (Math.PI / 180);
    for (let i = 0; i < 5; i++) {
      const r = i === 0 ? 0 : 120;
      const radians = offset + (i * Math.PI) / 2;
      const vine = Effect.create(
        "Abilities/Spells/NightElf/EntangleMine/Roots.mdl",
        x + r * Math.cos(radians),
        y + r * Math.sin(radians),
      );
      vine.scale = 0.8;
      vines.push(vine);
    }
    const dummy = Unit.create(owner, this.dummyUnitId, x, y);
    dummy.applyTimedLife(Globals.TIMED_LIFE_BUFF_ID, 6);
    dummy.addAbility(this.vinesAbilityId);

    const at = Point.create(x, y);
    let ticks = 0;
    const t = TimerUtils.newTimer();
    t.start(0.5, true, () => {
      ticks++;
      const grp = Group.fromRange(200, at);
      grp.for((u) => {
        if (!u.isAlive()) return;
        if (!u.isEnemy(owner)) return;
        if (u.isUnitType(UNIT_TYPE_STRUCTURE)) return;
        if (u.isUnitType(UNIT_TYPE_FLYING)) return;

        hero.damageTarget(
          u.handle,
          10,
          false,
          false,
          ATTACK_TYPE_NORMAL,
          DAMAGE_TYPE_MAGIC,
          WEAPON_TYPE_WHOKNOWS,
        );
      });
      grp.destroy();
      if (ticks < 12) return;

      TimerUtils.releaseTimer(t);
      at.destroy();
      for (const vine of vines) vine.destroy();
    });
  }
}
