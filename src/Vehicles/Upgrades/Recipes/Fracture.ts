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

export class Fracture extends WeaponUpgradeRecipe {
  public readonly cooldown = 12;
  public readonly itemTypeId = FourCC("I0B8");
  public readonly merchantItemTypeId = FourCC("I0B9");
  public readonly recipe: number[] = [];

  private readonly timers = new WeaponTimers();
  private readonly dummyUnitId: number = FourCC("u000");
  // Impale, 120 long
  private readonly crackAbilityId: number = FourCC("A050");
  private readonly chillAbilityId: number = FourCC("A04W");

  public onAcquire(
    vehicle: Vehicle,
    owner: MapPlayer,
    _item: Item,
    itemId: number,
    weaponIndex: number,
  ): void {
    const fracture = () => {
      vehicle.unit.startAbilityCooldown(
        weaponDummyAbilityIds[weaponIndex],
        this.cooldown,
      );

      const target = densest(
        enemiesInRange(owner, vehicle.unit.x, vehicle.unit.y, 700, {
          ground: true,
        }),
        250,
      );
      if (target == null) return;

      const { x, y } = vehicle.unit;
      this.crack(owner, x, y, Math.atan2(target.y - y, target.x - x), 4);
    };
    this.timers.start(itemId, this.cooldown, fracture);
    fracture();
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

  private crack(
    owner: MapPlayer,
    x: number,
    y: number,
    angle: number,
    left: number,
  ): void {
    const toX = x + 120 * Math.cos(angle);
    const toY = y + 120 * Math.sin(angle);
    const dummy = Unit.create(owner, this.dummyUnitId, x, y);
    dummy.applyTimedLife(Globals.TIMED_LIFE_BUFF_ID, 2);
    dummy.addAbility(this.crackAbilityId);
    dummy.issueOrderAt("impale", toX, toY);

    const t = TimerUtils.newTimer();
    t.start(0.25, false, () => {
      TimerUtils.releaseTimer(t);
      this.chill(owner, x, y, toX, toY);
      if (left <= 1) return;

      this.crack(owner, toX, toY, angle - 40 * MULT, left - 1);
      this.crack(owner, toX, toY, angle + 40 * MULT, left - 1);
    });
  }

  private chill(
    owner: MapPlayer,
    ax: number,
    ay: number,
    bx: number,
    by: number,
  ): void {
    const at = Point.create((ax + bx) / 2, (ay + by) / 2);
    const grp = Group.fromRange(160, at);
    grp.for((u) => {
      if (!isTarget(u, owner, { ground: true, unseen: true })) return;

      const along = Math.max(
        0,
        Math.min(
          1,
          ((u.x - ax) * (bx - ax) + (u.y - ay) * (by - ay)) / (120 * 120),
        ),
      );
      const ox = u.x - (ax + along * (bx - ax));
      const oy = u.y - (ay + along * (by - ay));
      if (ox * ox + oy * oy > 100 * 100) return;

      const dummy = Unit.create(owner, this.dummyUnitId, u.x, u.y);
      dummy.applyTimedLife(Globals.TIMED_LIFE_BUFF_ID, 1);
      dummy.addAbility(this.chillAbilityId);
      dummy.issueTargetOrder("slow", u);
    });
    grp.destroy();
    at.destroy();
  }
}
