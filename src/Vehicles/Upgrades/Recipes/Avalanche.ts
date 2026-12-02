import { Effect, Item, MapPlayer, Point, Unit } from "w3ts";
import { TimerUtils } from "../../../Utility/TimerUtils";
import { Vehicle } from "../../Vehicle";
import { Globals } from "../../../Utility/Globals";
import { weaponDummyAbilityIds } from "../../../Utility/WeaponDummyAbilityIds";
import { WeaponUpgradeRecipe } from "../../WeaponUpgradeRecipe";
import { Group } from "../../../Utility/Group";
import { WeaponTimers } from "../../../Utility/WeaponTimers";
import { densest, enemiesInRange, isTarget } from "../../../Utility/Enemies";

export class Avalanche extends WeaponUpgradeRecipe {
  public readonly cooldown = 4;
  public readonly itemTypeId = FourCC("I0AI");
  public readonly merchantItemTypeId = FourCC("I0AJ");
  public readonly recipe: number[] = [];

  private readonly timers = new WeaponTimers();
  private readonly dummyUnitId: number = FourCC("u000");
  private readonly chillAbilityId: number = FourCC("A04X");
  private readonly frostNovaAbilityId: number = FourCC("A03B");

  public onAcquire(
    vehicle: Vehicle,
    owner: MapPlayer,
    _item: Item,
    itemId: number,
    weaponIndex: number,
  ): void {
    const avalanche = () => {
      vehicle.unit.startAbilityCooldown(
        weaponDummyAbilityIds[weaponIndex],
        this.cooldown,
      );

      const target = densest(
        enemiesInRange(owner, vehicle.unit.x, vehicle.unit.y, 800, {
          ground: true,
        }),
        250,
      );
      if (target == null) return;

      const { x, y } = vehicle.unit;
      const angle = Math.atan2(target.y - y, target.x - x);
      const distance =
        Math.sqrt(
          (target.x - x) * (target.x - x) + (target.y - y) * (target.y - y),
        ) + 200;
      this.roll(
        owner,
        x + distance * Math.cos(angle),
        y + distance * Math.sin(angle),
        angle + Math.PI,
        distance + 300,
      );
    };

    this.timers.start(itemId, this.cooldown, avalanche);
    avalanche();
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

  private roll(
    owner: MapPlayer,
    x: number,
    y: number,
    angle: number,
    distance: number,
  ): void {
    const ball = Effect.create(
      "Abilities/Weapons/FrostWyrmMissile/FrostWyrmMissile.mdl",
      x,
      y,
    );
    ball.setYaw(angle);
    ball.setHeight(40);
    ball.scale = 0.8;
    const at = Point.create(x, y);
    const caught = new Set<number>();
    let rolled = 0;
    const t = TimerUtils.newTimer();
    t.start(0.05, true, () => {
      rolled += 30;
      x += 30 * Math.cos(angle);
      y += 30 * Math.sin(angle);
      ball.x = x;
      ball.y = y;
      at.setPosition(x, y);
      const grp = Group.fromRange(100 + 15 * caught.size, at);
      grp.for((u) => {
        if (!isTarget(u, owner, { ground: true, unseen: true })) return;
        if (caught.has(u.id)) return;

        caught.add(u.id);
        const dummy = Unit.create(owner, this.dummyUnitId, u.x, u.y);
        dummy.applyTimedLife(Globals.TIMED_LIFE_BUFF_ID, 1);
        dummy.addAbility(this.chillAbilityId);
        dummy.setAbilityLevel(this.chillAbilityId, 3);
        dummy.issueTargetOrder("slow", u);
        dummy.damageTarget(
          u.handle,
          75,
          false,
          false,
          ATTACK_TYPE_NORMAL,
          DAMAGE_TYPE_MAGIC,
          WEAPON_TYPE_WHOKNOWS,
        );
      });
      grp.destroy();
      ball.scale = 0.8 + 0.15 * Math.min(caught.size, 10);
      if (rolled < distance) return;

      TimerUtils.releaseTimer(t);
      at.destroy();
      ball.destroy();
      this.burst(owner, x, y, Math.min(caught.size, 10));
    });
  }

  private burst(owner: MapPlayer, x: number, y: number, size: number): void {
    Effect.create(
      "Abilities/Spells/Undead/FrostNova/FrostNovaTarget.mdl",
      x,
      y,
    ).destroy();
    const dummy = Unit.create(owner, this.dummyUnitId, x, y);
    dummy.applyTimedLife(Globals.TIMED_LIFE_BUFF_ID, 1);
    dummy.addAbility(this.frostNovaAbilityId);
    let novaTarget: Unit | undefined;
    const grp = Group.fromRange(150 + 15 * size, dummy.point);
    grp.for((u) => {
      if (!isTarget(u, owner, { unseen: true })) return;

      novaTarget ??= u;
      dummy.damageTarget(
        u.handle,
        50 + 25 * size,
        false,
        false,
        ATTACK_TYPE_NORMAL,
        DAMAGE_TYPE_MAGIC,
        WEAPON_TYPE_WHOKNOWS,
      );
    });
    grp.destroy();
    if (novaTarget?.isAlive()) dummy.issueTargetOrder("frostnova", novaTarget);
  }
}
