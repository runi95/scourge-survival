import { Effect, Item, MapPlayer, Point, Unit } from "w3ts";
import { Vehicle } from "../../Vehicle";
import { TimerUtils } from "../../../Utility/TimerUtils";
import { weaponDummyAbilityIds } from "../../../Utility/WeaponDummyAbilityIds";
import { WeaponUpgradeRecipe } from "../../WeaponUpgradeRecipe";
import { RandomNumberGenerator } from "../../../Utility/RandomNumberGenerator";
import { Group } from "../../../Utility/Group";
import { WeaponTimers } from "../../../Utility/WeaponTimers";
import { enemiesInRange, isTarget } from "../../../Utility/Enemies";

export class KamikazeGyros extends WeaponUpgradeRecipe {
  public readonly cooldown = 10;
  public readonly itemTypeId = FourCC("I02R");
  public readonly merchantItemTypeId = FourCC("I02S");
  public readonly recipe: number[] = [FourCC("I006"), FourCC("I006")];

  private readonly timers = new WeaponTimers();
  private readonly flyingMachineUnitTypeId: number = FourCC("h000");
  private readonly itemFlyingMachines = new Map<number, Unit[]>();

  public onAcquire(
    vehicle: Vehicle,
    owner: MapPlayer,
    _item: Item,
    itemId: number,
    weaponIndex: number,
  ): void {
    const flyingMachines: Unit[] = [];
    this.itemFlyingMachines.set(itemId, flyingMachines);
    for (let i = 0; i < 3; i++) {
      flyingMachines.push(this.takeOff(vehicle, owner));
    }

    // A countdown, not %: the game's float % is inexact (5.0 % 3.0 = 1.9999999)
    let wait = 0;
    const tick = () => {
      wait -= 2;
      if (wait <= 0 && this.dive(vehicle, owner, itemId, weaponIndex)) {
        wait = this.cooldown;
      }

      const { x, y } = vehicle.unit;
      for (const flyingMachine of flyingMachines) {
        const dist = Math.sqrt(
          Math.pow(flyingMachine.x - x, 2) + Math.pow(flyingMachine.y - y, 2),
        );
        flyingMachine.issueOrderAt(
          dist < 1000 ? "attack" : "move",
          x + RandomNumberGenerator.random(-250, 250),
          y + RandomNumberGenerator.random(-250, 250),
        );
      }
    };
    this.timers.start(itemId, 2, tick);
    tick();
  }

  public onDrop(
    _vehicle: Vehicle,
    _owner: MapPlayer,
    _item: Item,
    itemId: number,
    _weaponIndex: number,
  ): void {
    this.timers.release(itemId);

    const flyingMachines = this.itemFlyingMachines.get(itemId);
    this.itemFlyingMachines.delete(itemId);
    if (flyingMachines == null) return;

    for (const flyingMachine of flyingMachines) {
      flyingMachine.kill();
    }
  }

  private takeOff(vehicle: Vehicle, owner: MapPlayer): Unit {
    const { x, y } = vehicle.unit;
    const flyingMachine = Unit.create(
      owner,
      this.flyingMachineUnitTypeId,
      x + RandomNumberGenerator.random(-100, 100),
      y + RandomNumberGenerator.random(-100, 100),
    );
    flyingMachine.issueTargetOrder("patrol", vehicle.unit);

    return flyingMachine;
  }

  // Returns false when there is nothing to dive at
  private dive(
    vehicle: Vehicle,
    owner: MapPlayer,
    itemId: number,
    weaponIndex: number,
  ): boolean {
    const flyingMachines = this.itemFlyingMachines.get(itemId);
    if (flyingMachines == null || flyingMachines.length === 0) return false;

    const target = this.randomEnemy(vehicle.unit, owner);
    if (target == null) return false;

    vehicle.unit.startAbilityCooldown(
      weaponDummyAbilityIds[weaponIndex],
      this.cooldown,
    );

    const flyingMachine = flyingMachines.shift();
    let targetX = target.x;
    let targetY = target.y;
    flyingMachine.issueOrderAt("move", targetX, targetY);

    let elapsed = 0;
    const t = TimerUtils.newTimer();
    t.start(0.1, true, () => {
      elapsed += 0.1;
      if (target.isAlive()) {
        targetX = target.x;
        targetY = target.y;
        flyingMachine.issueOrderAt("move", targetX, targetY);
      }

      const dist = Math.sqrt(
        Math.pow(flyingMachine.x - targetX, 2) +
          Math.pow(flyingMachine.y - targetY, 2),
      );
      if (dist > 75 && elapsed < 3) return;

      TimerUtils.releaseTimer(t);
      this.crash(vehicle.unit, owner, flyingMachine.x, flyingMachine.y);
      flyingMachine.kill();

      if (this.itemFlyingMachines.get(itemId) === flyingMachines) {
        flyingMachines.push(this.takeOff(vehicle, owner));
      }
    });
    return true;
  }

  private crash(source: Unit, owner: MapPlayer, x: number, y: number): void {
    Effect.create(
      "Objects/Spawnmodels/Other/NeutralBuildingExplosion/NeutralBuildingExplosion.mdl",
      x,
      y,
    ).destroy();

    const loc = Point.create(x, y);
    const grp = Group.fromRange(250, loc);
    grp.for((u) => {
      if (!isTarget(u, owner, { unseen: true })) return;

      source.damageTarget(
        u.handle,
        250,
        false,
        false,
        ATTACK_TYPE_SIEGE,
        DAMAGE_TYPE_NORMAL,
        WEAPON_TYPE_WHOKNOWS,
      );
    });
    grp.destroy();
    loc.destroy();
  }

  private randomEnemy(source: Unit, owner: MapPlayer): Unit | undefined {
    const enemies = enemiesInRange(owner, source.x, source.y, 800);

    if (enemies.length === 0) return undefined;
    return enemies[RandomNumberGenerator.random(0, enemies.length - 1)];
  }
}
