import { Item, MapPlayer, Timer, Unit } from "w3ts";
import { TimerUtils } from "../../../Utility/TimerUtils";
import { Vehicle } from "../../Vehicle";
import { Globals } from "../../../Utility/Globals";
import { weaponDummyAbilityIds } from "../../../Utility/WeaponDummyAbilityIds";
import { WeaponUpgradeRecipe } from "../../WeaponUpgradeRecipe";
import { Group } from "../../../Utility/Group";

// Every 30 seconds a dummy at the hero casts Inferno (A05X, ANin) on the enemy
// ground unit within 900 with the most enemy ground units within 250 of it:
// 1 second later an Infernal (n024: 1000 life, 45 s, A05W burning 40 a second
// within 220) lands there for 150 to every enemy ground unit within 250,
// stunned for 1 s. One kept alive is still there for the first 15 s of the
// next one
export class Inferno extends WeaponUpgradeRecipe {
  public readonly cooldown = 30;
  public readonly itemTypeId = FourCC("I06U");
  public readonly merchantItemTypeId = FourCC("I06V");
  public readonly recipe: number[] = [FourCC("I00V"), FourCC("I05C")];

  private readonly timers = new Map<number, Timer>();
  private readonly dummyUnitId: number = FourCC("u000");
  private readonly infernoAbilityId: number = FourCC("A05X");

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
      const enemies: Unit[] = [];
      const grp = Group.fromRange(900, hero.point);
      grp.for((u) => {
        if (!u.isAlive()) return;
        if (!u.isVisible(owner)) return;
        if (!u.isEnemy(owner)) return;
        if (u.isUnitType(UNIT_TYPE_STRUCTURE)) return;
        if (u.isUnitType(UNIT_TYPE_FLYING)) return;

        enemies.push(u);
      });
      grp.destroy();
      if (enemies.length === 0) return;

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

      hero.startAbilityCooldown(
        weaponDummyAbilityIds[weaponIndex],
        this.cooldown,
      );
      const dummy = Unit.create(owner, this.dummyUnitId, hero.x, hero.y);
      dummy.applyTimedLife(Globals.TIMED_LIFE_BUFF_ID, 3);
      dummy.addAbility(this.infernoAbilityId);
      dummy.issueOrderAt("inferno", target.x, target.y);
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
}
