import { Effect, Item, MapPlayer, Timer, Unit } from "w3ts";
import { OrderId } from "w3ts/globals/order";
import { TimerUtils } from "../../../Utility/TimerUtils";
import { Vehicle } from "../../Vehicle";
import { weaponDummyAbilityIds } from "../../../Utility/WeaponDummyAbilityIds";
import { WeaponUpgradeRecipe } from "../../WeaponUpgradeRecipe";
import { RandomNumberGenerator } from "../../../Utility/RandomNumberGenerator";
import { densest, enemiesInRange } from "../../../Utility/Enemies";

interface Show {
  unit: Unit | undefined;
  hero: Unit;
  x: number;
  y: number;
  facing: number;
  arrival: Effect | undefined;
  timer: Timer;
  // Tenths of a second since the teleport began
  tick: number;
  bolt: number;
  clap: number;
}

export class MountainKing extends WeaponUpgradeRecipe {
  public readonly cooldown = 30;
  public readonly itemTypeId = FourCC("I078");
  public readonly merchantItemTypeId = FourCC("I079");
  public readonly recipe: number[] = [FourCC("I05C"), FourCC("I05D")];

  private readonly timers = new Map<number, Timer>();
  private readonly shows = new Map<number, Show[]>();
  private readonly mountainKingUnitTypeId: number = FourCC("h00Q");

  public onAcquire(
    vehicle: Vehicle,
    owner: MapPlayer,
    _item: Item,
    itemId: number,
    weaponIndex: number,
  ): void {
    const shows: Show[] = [];
    this.shows.set(itemId, shows);

    let wait = 0;
    const tick = () => {
      if (wait > 0) {
        wait -= 1;
        return;
      }

      const hero = vehicle.unit;
      const target = densest(
        enemiesInRange(owner, hero.x, hero.y, 900, { ground: true }),
        300,
      );
      if (target == null) return;

      hero.startAbilityCooldown(
        weaponDummyAbilityIds[weaponIndex],
        this.cooldown,
      );
      wait = this.cooldown - 1;
      this.appear(owner, hero, target, shows);
    };

    const t: Timer = TimerUtils.newTimer();
    this.timers.set(itemId, t);
    // Not inside the pickup event
    t.start(0, false, () => {
      tick();
      t.start(1, true, tick);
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

    const shows = this.shows.get(itemId);
    this.shows.delete(itemId);
    if (shows == null) return;
    for (const show of [...shows]) this.end(show, shows);
  }

  private appear(owner: MapPlayer, hero: Unit, target: Unit, shows: Show[]) {
    const towards = Math.atan2(target.y - hero.y, target.x - hero.x);
    let x = hero.x + 100 * Math.cos(towards);
    let y = hero.y + 100 * Math.sin(towards);
    if (IsTerrainPathable(x, y, PATHING_TYPE_WALKABILITY)) {
      x = hero.x;
      y = hero.y;
    }
    Effect.create(
      "Abilities/Spells/Human/MassTeleport/MassTeleportTarget.mdl",
      x,
      y,
    ).destroy();

    const show: Show = {
      unit: undefined,
      hero,
      x,
      y,
      facing: towards * bj_RADTODEG,
      arrival: undefined,
      timer: TimerUtils.newTimer(),
      tick: 0,
      bolt: 0,
      clap: -60,
    };
    shows.push(show);
    show.timer.start(0.1, true, () => this.step(show, owner, shows));
  }

  private step(show: Show, owner: MapPlayer, shows: Show[]) {
    show.tick++;
    const { hero, tick } = show;

    if (tick === 14) {
      show.unit = Unit.create(
        owner,
        this.mountainKingUnitTypeId,
        show.x,
        show.y,
        show.facing,
      );
      show.unit.acquireRange = 500;
      show.unit.setVertexColor(255, 255, 255, 0);
      show.arrival = Effect.create(
        "Abilities/Spells/Human/MassTeleport/MassTeleportTo.mdl",
        show.x,
        show.y,
      );
    }
    const { unit } = show;
    if (unit == null) return;

    if (tick <= 17) {
      unit.setVertexColor(255, 255, 255, Math.floor((255 * (tick - 14)) / 3));
    }
    if (tick === 15) this.stormBolt(show, owner);
    // The arrival light fades out through its Death
    if (tick === 24) {
      show.arrival?.destroy();
      show.arrival = undefined;
    }

    if (tick >= 20 && tick < 210) {
      const dx = unit.x - hero.x;
      const dy = unit.y - hero.y;
      const order = unit.currentOrder;
      if (dx * dx + dy * dy > 900 * 900) {
        if (tick % 5 === 0) unit.issueOrderAt(OrderId.Move, hero.x, hero.y);
      } else if (
        order === OrderId.Thunderbolt ||
        order === OrderId.Thunderclap
      ) {
        // Still casting
      } else if (
        tick % 5 === 0 &&
        tick - show.clap >= 60 &&
        enemiesInRange(owner, unit.x, unit.y, 250, { ground: true }).length >
          0 &&
        unit.issueImmediateOrder(OrderId.Thunderclap)
      ) {
        show.clap = tick;
      } else if (
        tick % 5 === 0 &&
        tick - show.bolt >= 50 &&
        this.stormBolt(show, owner)
      ) {
        // Thrown
      } else if (order === 0) {
        const next = densest(
          enemiesInRange(owner, hero.x, hero.y, 900, { ground: true }),
          300,
        );
        if (next != null) unit.issueOrderAt(OrderId.Attack, next.x, next.y);
      }
    }

    if (tick === 210) {
      unit.acquireRange = 0;
      unit.issueImmediateOrder(OrderId.Stop);
    }
    if (tick > 223) {
      unit.setVertexColor(
        255,
        255,
        255,
        Math.max(0, Math.floor((255 * (226 - tick)) / 3)),
      );
    }
    if (tick >= 226) this.end(show, shows);
  }

  private stormBolt(show: Show, owner: MapPlayer): boolean {
    const { unit } = show;
    const enemies = enemiesInRange(owner, unit.x, unit.y, 600);
    if (enemies.length === 0) return false;
    const target = enemies[RandomNumberGenerator.random(0, enemies.length - 1)];
    if (!unit.issueTargetOrder(OrderId.Thunderbolt, target)) return false;
    show.bolt = show.tick;
    return true;
  }

  private end(show: Show, shows: Show[]) {
    TimerUtils.releaseTimer(show.timer);
    show.arrival?.destroy();
    show.unit?.destroy();
    const i = shows.indexOf(show);
    if (i >= 0) shows.splice(i, 1);
  }
}
