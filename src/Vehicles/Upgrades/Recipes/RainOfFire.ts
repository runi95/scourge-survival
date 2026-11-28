import { Item, MapPlayer, Timer, Unit } from "w3ts";
import { OrderId } from "w3ts/globals/order";
import { TimerUtils } from "../../../Utility/TimerUtils";
import { Vehicle } from "../../Vehicle";
import { Globals } from "../../../Utility/Globals";
import { weaponDummyAbilityIds } from "../../../Utility/WeaponDummyAbilityIds";
import { WeaponUpgradeRecipe } from "../../WeaponUpgradeRecipe";
import { Group } from "../../../Utility/Group";
import { SpellWaves } from "../../../Utility/SpellWaves";

// Every 12 seconds a dummy at the hero casts Rain of Fire (A05V, ANrf) on the
// enemy unit within 800 with the most enemy units within 250 of it, or on a
// random point within 800 when there is no such enemy: 4 waves, 1 s apart,
// each landing 0.9 s after it starts for 160 to every enemy unit within 250,
// and every enemy hit burning for 40 a second till 3 s after the last wave
// that hit it (SpellWaves, so overlapping Rains of Fire add up; the ability
// deals nothing and only shows the fire)
export class RainOfFire extends WeaponUpgradeRecipe {
  public readonly cooldown = 12;
  public readonly itemTypeId = FourCC("I06K");
  public readonly merchantItemTypeId = FourCC("I06L");
  public readonly recipe: number[] = [FourCC("I05E"), FourCC("I035")];

  private readonly timers = new Map<number, Timer>();
  private readonly dummyUnitId: number = FourCC("u000");
  private readonly rainAbilityId: number = FourCC("A05V");

  public onAcquire(
    vehicle: Vehicle,
    owner: MapPlayer,
    _item: Item,
    itemId: number,
    weaponIndex: number,
  ): void {
    const t: Timer = TimerUtils.newTimer();
    this.timers.set(itemId, t);
    const rain = () => {
      const hero = vehicle.unit;
      const enemies: Unit[] = [];
      const grp = Group.fromRange(800, hero.point);
      grp.for((u) => {
        if (!u.isAlive()) return;
        if (!u.isVisible(owner)) return;
        if (!u.isEnemy(owner)) return;
        if (u.isUnitType(UNIT_TYPE_STRUCTURE)) return;

        enemies.push(u);
      });
      grp.destroy();

      let x: number;
      let y: number;
      if (enemies.length === 0) {
        const angle = GetRandomReal(0, 2 * Math.PI);
        const dist = 800 * Math.sqrt(GetRandomReal(0, 1));
        x = hero.x + dist * Math.cos(angle);
        y = hero.y + dist * Math.sin(angle);
      } else {
        let target = enemies[0];
        let most = 0;
        for (const u of enemies) {
          let around = 0;
          for (const v of enemies) {
            const dx = v.x - u.x;
            const dy = v.y - u.y;
            if (dx * dx + dy * dy <= 250 * 250) around++;
          }
          if (around > most) {
            target = u;
            most = around;
          }
        }
        x = target.x;
        y = target.y;
      }

      hero.startAbilityCooldown(
        weaponDummyAbilityIds[weaponIndex],
        this.cooldown,
      );
      const dummy = Unit.create(owner, this.dummyUnitId, hero.x, hero.y);
      dummy.applyTimedLife(Globals.TIMED_LIFE_BUFF_ID, 8);
      dummy.addAbility(this.rainAbilityId);
      SpellWaves.cast(dummy, OrderId.Rainoffire, x, y, {
        count: 4,
        every: 1,
        damage: 160,
        radius: 250,
        air: true,
        ground: true,
        burn: { damage: 40, duration: 3 },
      });
    };
    t.start(this.cooldown, true, rain);
    rain();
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
}
