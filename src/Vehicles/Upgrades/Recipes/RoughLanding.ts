import { Effect, Item, MapPlayer, Point, Timer, Unit } from "w3ts";
import { TimerUtils } from "../../../Utility/TimerUtils";
import { Vehicle } from "../../Vehicle";
import { weaponDummyAbilityIds } from "../../../Utility/WeaponDummyAbilityIds";
import { WeaponUpgradeRecipe } from "../../WeaponUpgradeRecipe";
import { RandomNumberGenerator } from "../../../Utility/RandomNumberGenerator";
import { Group } from "../../../Utility/Group";
import { Globals } from "../../../Utility/Globals";
import { TreantSummons } from "../../../Utility/TreantSummons";

// Every 5 seconds a goblin rocket with a Treant riding on it, aimed at where
// a random visible enemy unit within 1000 of the hero stands. It starts 800
// from the hero on the side away from that spot and flies there 1000 a
// second, over the hero. Where it lands it explodes: 180 to every enemy
// within 250, and the Treant (e003: 41 - 43) is left there with half of its
// 300 life, for 15 s
export class RoughLanding extends WeaponUpgradeRecipe {
  public readonly cooldown = 8;
  public readonly itemTypeId = FourCC("I0EM");
  public readonly merchantItemTypeId = FourCC("I0EN");
  public readonly recipe: number[] = [];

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
    const fire = () => {
      const hero = vehicle.unit;
      const enemies: Unit[] = [];
      const grp = Group.fromRange(1000, hero.point);
      grp.for((u) => {
        if (!u.isAlive()) return;
        if (!u.isVisible(owner)) return;
        if (!u.isEnemy(owner)) return;
        if (u.isUnitType(UNIT_TYPE_STRUCTURE)) return;

        enemies.push(u);
      });
      grp.destroy();
      if (enemies.length === 0) return;

      hero.startAbilityCooldown(
        weaponDummyAbilityIds[weaponIndex],
        this.cooldown,
      );
      const target =
        enemies[RandomNumberGenerator.random(0, enemies.length - 1)];
      this.launch(hero, owner, target.x, target.y);
    };
    t.start(this.cooldown, true, fire);
    fire();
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

  private launch(hero: Unit, owner: MapPlayer, tx: number, ty: number) {
    // 800 from the hero, on the side away from the target
    const away = Atan2(hero.y - ty, hero.x - tx);
    const sx = hero.x + 800 * Math.cos(away);
    const sy = hero.y + 800 * Math.sin(away);
    const facing = Atan2(ty - sy, tx - sx);
    const distance = Math.sqrt((tx - sx) * (tx - sx) + (ty - sy) * (ty - sy));
    const steps = Math.max(1, Math.ceil(distance / 50));

    const rocket = Effect.create(
      "war3mapImported/SteadyRocketMissile.mdx",
      sx,
      sy,
    );
    rocket.scale = 2.5;
    rocket.setYaw(facing);
    const rider = Effect.create(
      TreantSummons.corrupted(owner)
        ? "Units/Creeps/CorruptedEnt/CorruptedEnt.mdl"
        : "Units/NightElf/Ent/Ent.mdl",
      sx,
      sy,
    );
    rider.scale = 0.8;
    rider.setYaw(facing);
    rider.playAnimation(ANIM_TYPE_STAND);
    let step = 0;

    const t = TimerUtils.newTimer();
    t.start(0.05, true, () => {
      step++;
      const f = step / steps;
      const x = sx + (tx - sx) * f;
      const y = sy + (ty - sy) * f;
      // Level flight, coming down over the last fifth
      const z = 220 * Math.min(1, (1 - f) * 5);
      rocket.x = x;
      rocket.y = y;
      rocket.z = z + 40;
      rider.x = x;
      rider.y = y;
      rider.z = z + 80;
      if (step < steps) return;

      TimerUtils.releaseTimer(t);
      // Its death is the explosion
      rocket.destroy();
      // Without the Treant model's death and its sound
      rider.setAlpha(0);
      rider.setTimeScale(0);
      rider.destroy();
      Effect.create(
        "Objects/Spawnmodels/Other/NeutralBuildingExplosion/NeutralBuildingExplosion.mdl",
        tx,
        ty,
      ).destroy();

      const at = Point.create(tx, ty);
      const grp = Group.fromRange(250, at);
      grp.for((u) => {
        if (!u.isAlive()) return;
        if (!u.isEnemy(owner)) return;
        if (u.isUnitType(UNIT_TYPE_STRUCTURE)) return;

        hero.damageTarget(
          u.handle,
          90,
          false,
          false,
          ATTACK_TYPE_NORMAL,
          DAMAGE_TYPE_MAGIC,
          WEAPON_TYPE_WHOKNOWS,
        );
      });
      grp.destroy();
      at.destroy();

      const treant = TreantSummons.create(owner, tx, ty, facing / bj_DEGTORAD);
      treant.life = 0.5 * treant.maxLife;
      treant.applyTimedLife(Globals.TIMED_LIFE_BUFF_ID, 15);
    });
  }
}
