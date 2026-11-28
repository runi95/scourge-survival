import { Item, MapPlayer, Point, Timer, Trigger, Unit } from "w3ts";
import { OrderId } from "w3ts/globals/order";
import { Vehicle } from "../../../Vehicle";
import { VehicleUpgradeRarity } from "../../../VehicleUpgradeRarity";
import { TimerUtils } from "../../../../Utility/TimerUtils";
import { WeaponUpgrade } from "../../../WeaponUpgrade";
import { weaponDummyAbilityIds } from "../../../../Utility/WeaponDummyAbilityIds";
import { Group } from "../../../../Utility/Group";
import { Race } from "../../../../Game/Race";

interface Show {
  unit: Unit;
  // The hero he came to help: he fights the enemies around it
  hero: Unit;
  // The enemy he Wind Walks up to strike, and where it was
  target: Unit;
  targetX: number;
  targetY: number;
  // His Mirror Image's images, fighting beside him
  images: Unit[];
  timer: Timer;
  // Tenths of a second since he appeared
  tick: number;
}

export class Blademaster extends WeaponUpgrade {
  public readonly name = "Blademaster";
  public readonly rarity = VehicleUpgradeRarity.LEGENDARY;
  public readonly race = Race.ORC;
  public readonly icon =
    "ReplaceableTextures/CommandButtons/BTNHeroBlademaster.blp";
  public readonly cost = 500;
  public readonly cooldown = 35;
  public readonly itemTypeId = FourCC("I0FA");
  public readonly description = (
    _level: number,
  ) => `Every 35 seconds a Blademaster comes Wind Walking from behind the largest group of enemy ground units near your hero and strikes one of them, then casts Mirror Image. He and his three images cut into them for 20 seconds, their blows sometimes striking for four times their damage.

Damage: |cffffcc00100 - 110|r (Blademaster), |cffffcc0025 - 28|r (images)
Backstab: |cffffcc00100|r more damage on his first strike out of Wind Walk
Critical strike: |cffffcc0025%|r chance for |cffffcc004x|r damage
Images: |cffffcc003|r
Cooldown: |cffffcc0035s|r
Range: |cffffcc00900|r
Duration: |cffffcc0020s|r
Targets: |cffffcc00ground only!|r
Damage type: |cffffcc00normal|r`;

  private readonly timers = new Map<number, Timer>();
  private readonly shows = new Map<number, Show[]>();
  // Blademaster handle id -> his show, to give it his images as they appear
  private readonly showsByUnit = new Map<number, Show>();
  private readonly blademasterUnitTypeId: number = FourCC("o00F");
  private summonTrigger: Trigger;

  public onAcquire(
    vehicle: Vehicle,
    owner: MapPlayer,
    _item: Item,
    itemId: number,
    weaponIndex: number,
  ): void {
    this.registerImages();
    const shows: Show[] = [];
    this.shows.set(itemId, shows);

    // Seconds until the next Blademaster may come
    let wait = 0;
    const tick = () => {
      if (wait > 0) {
        wait -= 1;
        return;
      }

      const hero = vehicle.unit;
      const target = this.largestGroup(hero.x, hero.y, 900, owner);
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

  // Mirror Image's images are summoned: each joins its Blademaster's show
  // (made on the first pickup: triggers made as the map loads stop firing)
  private registerImages(): void {
    if (this.summonTrigger != null) return;
    this.summonTrigger = Trigger.create();
    this.summonTrigger.registerAnyUnitEvent(EVENT_PLAYER_UNIT_SUMMON);
    this.summonTrigger.addAction(() => {
      const show = this.showsByUnit.get(GetHandleId(GetSummoningUnit()));
      const summoned = GetSummonedUnit();
      if (show == null || summoned == null) return;
      const image = Unit.fromHandle(summoned);
      image.acquireRange = show.unit.acquireRange;
      show.images.push(image);
    });
  }

  private appear(owner: MapPlayer, hero: Unit, target: Unit, shows: Show[]) {
    const { x, y } = this.spawnPoint(hero, target);
    // Facing his target
    const facing = Math.atan2(target.y - y, target.x - x) * bj_RADTODEG;
    const unit = Unit.create(owner, this.blademasterUnitTypeId, x, y, facing);
    unit.acquireRange = 500;
    unit.setVertexColor(255, 255, 255, 0);

    const show: Show = {
      unit,
      hero,
      target,
      targetX: target.x,
      targetY: target.y,
      images: [],
      timer: TimerUtils.newTimer(),
      tick: 0,
    };
    shows.push(show);
    this.showsByUnit.set(unit.id, show);
    // Wind Walk (first: cast after an order, it clears it), and on towards
    // his target; the attack is ordered once he has faded out (step)
    unit.issueImmediateOrder(OrderId.Windwalk);
    unit.issueOrderAt(OrderId.Move, target.x, target.y);
    show.timer.start(0.1, true, () => this.step(show, owner, shows));
  }

  // 500 past the target on the far side from the hero, turning to either
  // side when that ground is not walkable
  private spawnPoint(hero: Unit, target: Unit): { x: number; y: number } {
    const away = Math.atan2(target.y - hero.y, target.x - hero.x);
    for (const turn of [0, 30, -30, 60, -60, 90, -90]) {
      const angle = away + turn * bj_DEGTORAD;
      const x = target.x + 500 * Math.cos(angle);
      const y = target.y + 500 * Math.sin(angle);
      if (!IsTerrainPathable(x, y, PATHING_TYPE_WALKABILITY)) return { x, y };
    }
    return { x: target.x, y: target.y };
  }

  private step(show: Show, owner: MapPlayer, shows: Show[]) {
    show.tick++;
    const { unit, hero, tick } = show;

    if (tick <= 3) {
      unit.setVertexColor(255, 255, 255, Math.floor((255 * tick) / 3));
    }
    // Wind Walk's fade (0.6 s) over (turning invisible drops an attack
    // order): he runs up to strike his target, then goes on to where it
    // stood, in case it dies before he reaches it. A queued order is carried
    // out first and the current one put back after it, so the attack-move
    // is given first
    if (tick === 7) {
      const { target } = show;
      if (target.isAlive()) {
        show.targetX = target.x;
        show.targetY = target.y;
      }
      unit.issueOrderAt(OrderId.Attack, show.targetX, show.targetY);
      if (target.isAlive()) {
        BlzQueueTargetOrderById(unit.handle, OrderId.Attack, target.handle);
      }
    }
    // Mirror Image, which ends his Wind Walk: he and his images step out
    // 0.8 s later
    if (tick === 20) unit.issueImmediateOrder(OrderId.Mirrorimage);
    // Fighting: every second, each sent at the enemies round the hero when
    // idle, and back to the hero when more than 900 from it
    if (tick >= 30 && tick < 210 && tick % 10 === 0) {
      let next: Unit | undefined;
      let looked = false;
      for (const u of this.fighters(show)) {
        const dx = u.x - hero.x;
        const dy = u.y - hero.y;
        if (dx * dx + dy * dy > 900 * 900) {
          u.issueOrderAt(OrderId.Move, hero.x, hero.y);
        } else if (u.currentOrder === 0) {
          if (!looked) {
            next = this.largestGroup(hero.x, hero.y, 900, owner);
            looked = true;
          }
          if (next != null) u.issueOrderAt(OrderId.Attack, next.x, next.y);
        }
      }
    }
    if (tick === 210) {
      for (const u of this.fighters(show)) {
        u.acquireRange = 0;
        u.issueImmediateOrder(OrderId.Stop);
        u.setAnimation("stand victory");
        u.queueAnimation("stand");
      }
    }
    if (tick === 230) {
      // His images vanish as he dissipates
      for (const image of show.images) if (image.isAlive()) image.kill();
      unit.setAnimation("dissipate");
    }
    if (tick > 230) {
      unit.setVertexColor(
        255,
        255,
        255,
        Math.max(0, Math.floor((255 * (240 - tick)) / 10)),
      );
    }
    if (tick >= 240) this.end(show, shows);
  }

  // The Blademaster and his living images
  private fighters(show: Show): Unit[] {
    const fighters = [show.unit];
    for (const image of show.images) if (image.isAlive()) fighters.push(image);
    return fighters;
  }

  private end(show: Show, shows: Show[]) {
    TimerUtils.releaseTimer(show.timer);
    this.showsByUnit.delete(show.unit.id);
    for (const image of show.images) if (image.isAlive()) image.kill();
    show.unit.destroy();
    const i = shows.indexOf(show);
    if (i >= 0) shows.splice(i, 1);
  }

  // The enemy ground unit within range of (x, y) with the most enemy ground
  // units within 300 of it, or undefined when there is none
  private largestGroup(
    x: number,
    y: number,
    range: number,
    owner: MapPlayer,
  ): Unit | undefined {
    const enemies = this.enemies(x, y, range, owner);
    let best: Unit | undefined;
    let most = 0;
    for (const u of enemies) {
      let around = 0;
      for (const v of enemies) {
        const dx = v.x - u.x;
        const dy = v.y - u.y;
        if (dx * dx + dy * dy <= 300 * 300) around++;
      }
      if (around > most) {
        best = u;
        most = around;
      }
    }
    return best;
  }

  // The visible enemy ground units within range of (x, y)
  private enemies(x: number, y: number, range: number, owner: MapPlayer) {
    const enemies: Unit[] = [];
    const at = Point.create(x, y);
    const grp = Group.fromRange(range, at);
    grp.for((u) => {
      if (!u.isAlive()) return;
      if (!u.isVisible(owner)) return;
      if (!u.isEnemy(owner)) return;
      if (u.isUnitType(UNIT_TYPE_STRUCTURE)) return;
      if (u.isUnitType(UNIT_TYPE_FLYING)) return;

      enemies.push(u);
    });
    grp.destroy();
    at.destroy();
    return enemies;
  }
}
