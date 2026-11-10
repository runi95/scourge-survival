import { Item, MapPlayer, Timer, Unit } from "w3ts";
import { TimerUtils } from "../../../Utility/TimerUtils";
import { Vehicle } from "../../Vehicle";
import { weaponDummyAbilityIds } from "../../../Utility/WeaponDummyAbilityIds";
import { WeaponUpgradeRecipe } from "../../WeaponUpgradeRecipe";
import { Group } from "../../../Utility/Group";
import { Globals } from "../../../Utility/Globals";

const MULT = Math.PI / 180;

// A 12 second round. 10 seconds in, a net (A042, Ensnare: 3 s) and 60 for
// every enemy unit within 400 of the hero. 2 seconds later, with the catch
// still held, 12 shockwaves (A05Z: 80, 800 long, 150 wide) from the hero in
// all directions, 30 degrees apart
export class Dragnet extends WeaponUpgradeRecipe {
  public readonly cooldown = 12;
  public readonly itemTypeId = FourCC("I080");
  public readonly merchantItemTypeId = FourCC("I081");
  public readonly recipe: number[] = [FourCC("I002"), FourCC("I05G")];

  private readonly timers = new Map<number, Timer>();
  private readonly dummyUnitId: number = FourCC("u000");
  private readonly netAbilityId: number = FourCC("A042");
  private readonly shockwaveAbilityId: number = FourCC("A05Z");

  public onAcquire(
    vehicle: Vehicle,
    owner: MapPlayer,
    _item: Item,
    itemId: number,
    weaponIndex: number,
  ): void {
    const hero = vehicle.unit;
    hero.startAbilityCooldown(
      weaponDummyAbilityIds[weaponIndex],
      this.cooldown,
    );
    let seconds = 0;
    const t: Timer = TimerUtils.newTimer();
    this.timers.set(itemId, t);
    t.start(1, true, () => {
      seconds++;
      if (seconds == 10) {
        this.nets(vehicle.unit, owner);
      } else if (seconds == 12) {
        seconds = 0;
        vehicle.unit.startAbilityCooldown(
          weaponDummyAbilityIds[weaponIndex],
          this.cooldown,
        );
        this.shockwaves(vehicle.unit, owner);
      }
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

  private nets(hero: Unit, owner: MapPlayer) {
    const grp = Group.fromRange(400, hero.point);
    grp.for((u) => {
      if (!u.isAlive()) return;
      if (!u.isVisible(owner)) return;
      if (!u.isEnemy(owner)) return;
      if (u.isUnitType(UNIT_TYPE_STRUCTURE)) return;

      const dummy = Unit.create(owner, this.dummyUnitId, hero.x, hero.y);
      dummy.applyTimedLife(Globals.TIMED_LIFE_BUFF_ID, 2);
      dummy.addAbility(this.netAbilityId);
      dummy.issueTargetOrder("ensnare", u);
      hero.damageTarget(
        u.handle,
        60,
        false,
        false,
        ATTACK_TYPE_NORMAL,
        DAMAGE_TYPE_MAGIC,
        WEAPON_TYPE_WHOKNOWS,
      );
    });
    grp.destroy();
  }

  private shockwaves(hero: Unit, owner: MapPlayer) {
    for (let angle = 0; angle < 360; angle += 30) {
      const radians = angle * MULT;
      const dummy = Unit.create(owner, this.dummyUnitId, hero.x, hero.y);
      dummy.applyTimedLife(Globals.TIMED_LIFE_BUFF_ID, 3);
      dummy.addAbility(this.shockwaveAbilityId);
      dummy.issueOrderAt(
        "shockwave",
        hero.x + 400 * Math.cos(radians),
        hero.y + 400 * Math.sin(radians),
      );
    }
  }
}
