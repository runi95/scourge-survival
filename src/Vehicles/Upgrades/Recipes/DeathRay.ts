import { Item, MapPlayer, Point, Unit } from "w3ts";
import { TimerUtils } from "../../../Utility/TimerUtils";
import { Vehicle } from "../../Vehicle";
import { Globals } from "../../../Utility/Globals";
import { weaponDummyAbilityIds } from "../../../Utility/WeaponDummyAbilityIds";
import { WeaponUpgradeRecipe } from "../../WeaponUpgradeRecipe";
import { Group } from "../../../Utility/Group";
import { WeaponTimers } from "../../../Utility/WeaponTimers";
import { densest, enemiesInRange, isTarget } from "../../../Utility/Enemies";

const MULT = Math.PI / 180;

export class DeathRay extends WeaponUpgradeRecipe {
  public readonly cooldown = 4;
  public readonly itemTypeId = FourCC("I0BQ");
  public readonly merchantItemTypeId = FourCC("I0BR");
  public readonly recipe: number[] = [];

  private readonly timers = new WeaponTimers();
  private readonly dummyUnitId: number = FourCC("u000");
  // Shadow Bolt curse; its level is the number of curses
  private readonly curseAbilityId: number = FourCC("A016");

  public onAcquire(
    vehicle: Vehicle,
    owner: MapPlayer,
    _item: Item,
    itemId: number,
    weaponIndex: number,
  ): void {
    const ray = () => {
      vehicle.unit.startAbilityCooldown(
        weaponDummyAbilityIds[weaponIndex],
        this.cooldown,
      );

      const target = densest(
        enemiesInRange(owner, vehicle.unit.x, vehicle.unit.y, 600),
        250,
      );
      if (target == null) return;

      const { x, y } = vehicle.unit;
      this.sweep(owner, vehicle.unit, Math.atan2(target.y - y, target.x - x));
    };

    this.timers.start(itemId, this.cooldown, ray);
    ray();
  }

  public onDrop(
    _vehicle: Vehicle,
    _owner: MapPlayer,
    _item: Item,
    itemId: number,
    _weaponIndex: number,
  ): void {
    this.timers.release(itemId);
  }

  private sweep(owner: MapPlayer, hero: Unit, middle: number): void {
    let angle = middle - 45 * MULT;
    const ray = AddLightningEx(
      "AFOD",
      false,
      hero.x,
      hero.y,
      60,
      hero.x + 600 * Math.cos(angle),
      hero.y + 600 * Math.sin(angle),
      30,
    );
    const dummy = Unit.create(owner, this.dummyUnitId, hero.x, hero.y);
    dummy.applyTimedLife(Globals.TIMED_LIFE_BUFF_ID, 2);
    const at = Point.create(hero.x, hero.y);
    const struck = new Set<number>();
    let steps = 0;
    const t = TimerUtils.newTimer();
    t.start(0.1, true, () => {
      const { x, y } = hero;
      const dx = Math.cos(angle);
      const dy = Math.sin(angle);
      MoveLightningEx(ray, false, x, y, 60, x + 600 * dx, y + 600 * dy, 30);
      at.setPosition(x + 300 * dx, y + 300 * dy);
      const grp = Group.fromRange(320, at);
      grp.for((u) => {
        if (!isTarget(u, owner, { unseen: true })) return;
        if (struck.has(u.id)) return;
        // Within 75 of the ray, on its side of the hero
        const along = (u.x - x) * dx + (u.y - y) * dy;
        const across = Math.abs((u.y - y) * dx - (u.x - x) * dy);
        if (along < 0 || along > 600 || across > 75) return;

        struck.add(u.id);
        const curses = u.getAbilityLevel(this.curseAbilityId);
        dummy.damageTarget(
          u.handle,
          100 * (1 + 0.1 * curses),
          false,
          false,
          ATTACK_TYPE_NORMAL,
          DAMAGE_TYPE_MAGIC,
          WEAPON_TYPE_WHOKNOWS,
        );
        if (curses === 0) u.addAbility(this.curseAbilityId);
        else if (curses < 10)
          u.setAbilityLevel(this.curseAbilityId, curses + 1);
      });
      grp.destroy();

      steps++;
      angle += 6 * MULT;
      if (steps <= 15) return;

      TimerUtils.releaseTimer(t);
      at.destroy();
      DestroyLightning(ray);
    });
  }
}
