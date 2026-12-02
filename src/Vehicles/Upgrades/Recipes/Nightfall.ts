import { Effect, Item, MapPlayer, Point, Unit } from "w3ts";
import { TimerUtils } from "../../../Utility/TimerUtils";
import { Vehicle } from "../../Vehicle";
import { Globals } from "../../../Utility/Globals";
import { weaponDummyAbilityIds } from "../../../Utility/WeaponDummyAbilityIds";
import { WeaponUpgradeRecipe } from "../../WeaponUpgradeRecipe";
import { Group } from "../../../Utility/Group";
import { WeaponTimers } from "../../../Utility/WeaponTimers";
import { isTarget } from "../../../Utility/Enemies";

export class Nightfall extends WeaponUpgradeRecipe {
  public readonly cooldown = 16;
  public readonly itemTypeId = FourCC("I0A2");
  public readonly merchantItemTypeId = FourCC("I0A3");
  public readonly recipe: number[] = [FourCC("I05L"), FourCC("I05L")];

  private readonly timers = new WeaponTimers();
  private readonly dummyUnitId: number = FourCC("u000");

  public onAcquire(
    vehicle: Vehicle,
    owner: MapPlayer,
    _item: Item,
    itemId: number,
    weaponIndex: number,
  ): void {
    const fall = () => {
      vehicle.unit.startAbilityCooldown(
        weaponDummyAbilityIds[weaponIndex],
        this.cooldown,
      );
      this.spiral(owner, vehicle.unit);
    };
    this.timers.start(itemId, this.cooldown, fall);
    fall();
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

  private spiral(owner: MapPlayer, hero: Unit): void {
    const dummy = Unit.create(owner, this.dummyUnitId, hero.x, hero.y);
    dummy.applyTimedLife(Globals.TIMED_LIFE_BUFF_ID, 6);
    const swarms: Effect[] = [];
    for (let i = 0; i < 4; i++) {
      const swarm = Effect.create(
        "Abilities/Spells/Undead/CarrionSwarm/CarrionSwarmMissile.mdl",
        hero.x,
        hero.y,
      );
      swarm.setHeight(80);
      swarms.push(swarm);
    }
    const at = Point.create(0, 0);
    const bitten = new Map<number, number>();
    let elapsed = 0;
    const t = TimerUtils.newTimer();
    t.start(0.03, true, () => {
      elapsed += 0.03;
      const radius = 150 + 400 * (elapsed / 5);
      const turn = (elapsed / 1.2) * 2 * Math.PI;
      for (let i = 0; i < swarms.length; i++) {
        const angle = turn + (i * Math.PI) / 2;
        const x = hero.x + radius * Math.cos(angle);
        const y = hero.y + radius * Math.sin(angle);
        swarms[i].x = x;
        swarms[i].y = y;
        swarms[i].setYaw(angle + Math.PI / 2);
        at.setPosition(x, y);

        const grp = Group.fromRange(125, at);
        grp.for((u) => {
          if (!isTarget(u, owner, { unseen: true })) return;
          if ((bitten.get(u.id) ?? 0) > elapsed) return;

          bitten.set(u.id, elapsed + 0.6);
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
      }
      if (elapsed < 5) return;

      TimerUtils.releaseTimer(t);
      at.destroy();
      for (const swarm of swarms) swarm.destroy();
    });
  }
}
