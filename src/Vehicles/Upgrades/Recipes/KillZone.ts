import { Effect, Item, MapPlayer, Point, Timer, Unit } from "w3ts";
import { TimerUtils } from "../../../Utility/TimerUtils";
import { Vehicle } from "../../Vehicle";
import { Globals } from "../../../Utility/Globals";
import { weaponDummyAbilityIds } from "../../../Utility/WeaponDummyAbilityIds";
import { WeaponUpgradeRecipe } from "../../WeaponUpgradeRecipe";
import { Group } from "../../../Utility/Group";
import { RandomNumberGenerator } from "../../../Utility/RandomNumberGenerator";

interface Zone {
  stake: Unit | undefined;
  outline: Effect | undefined;
  // Ticks each enemy unit has been seen in the kill zone since it last came
  // in; a netted one stays at 5 until it has left
  seen: Map<unit, number>;
  // Seconds the current kill zone has left
  left: number;
  timers: Timer[];
}

export class KillZone extends WeaponUpgradeRecipe {
  public readonly cooldown = 30;
  public readonly itemTypeId = FourCC("I08K");
  public readonly merchantItemTypeId = FourCC("I08L");
  public readonly recipe: number[] = [FourCC("I05G"), FourCC("I02L")];

  private readonly zones = new Map<number, Zone>();
  private readonly stakeUnitId: number = FourCC("n01T");
  private readonly dummyUnitId: number = FourCC("u000");
  private readonly netAbilityId: number = FourCC("A042");

  public onAcquire(
    vehicle: Vehicle,
    owner: MapPlayer,
    _item: Item,
    itemId: number,
    weaponIndex: number,
  ): void {
    const zone: Zone = {
      stake: undefined,
      outline: undefined,
      seen: new Map(),
      left: 0,
      timers: [],
    };
    this.zones.set(itemId, zone);

    const plant = () => {
      const hero = vehicle.unit;
      hero.startAbilityCooldown(
        weaponDummyAbilityIds[weaponIndex],
        this.cooldown,
      );
      this.clear(zone);
      const { x, y } = hero;
      const stake = Unit.create(owner, this.stakeUnitId, x, y, 270);
      zone.stake = stake;
      zone.left = 20;

      // The kill zone is round the stake, wherever it was put. Command Aura's
      // ring (its flames reach 78 out, 16 up) scaled 5.8 to the zone's 450 at
      // half speed, lowered 77 to keep it on the ground
      const at = Point.create(stake.x, stake.y);
      const outline = Effect.create(
        "Abilities/Spells/Orc/CommandAura/CommandAura.mdl",
        stake.x,
        stake.y,
      );
      outline.scale = 5.8;
      outline.setTimeScale(0.5);
      outline.setPosition(stake.x, stake.y, at.z - 77);
      at.destroy();
      zone.outline = outline;
    };
    plant();
    const plants = TimerUtils.newTimer();
    plants.start(this.cooldown, true, plant);

    const barrage = TimerUtils.newTimer();
    barrage.start(0.4, true, () => {
      const { stake } = zone;
      if (stake == null) return;
      zone.left -= 0.4;
      if (zone.left <= 0) {
        this.clear(zone);
        return;
      }
      this.watch(zone, stake, owner);
      const inside = this.enemies(stake.x, stake.y, 450, owner);
      if (inside.length === 0) return;
      const target = inside[RandomNumberGenerator.random(0, inside.length - 1)];
      this.drop(vehicle.unit, owner, target.x, target.y);
    });
    zone.timers.push(plants, barrage);
  }

  public onDrop(
    _vehicle: Vehicle,
    _owner: MapPlayer,
    _item: Item,
    itemId: number,
    _weaponIndex: number,
  ): void {
    const zone = this.zones.get(itemId);
    this.zones.delete(itemId);
    if (zone == null) return;
    for (const t of zone.timers) TimerUtils.releaseTimer(t);
    zone.timers.length = 0;
    this.clear(zone);
  }

  private clear(zone: Zone) {
    if (zone.stake != null) zone.stake.kill();
    zone.stake = undefined;
    if (zone.outline != null) {
      // Command Aura has no Death to hide it, but no particles either
      zone.outline.setAlpha(0);
      zone.outline.setTimeScale(0);
      zone.outline.destroy();
    }
    zone.outline = undefined;
    zone.seen.clear();
  }

  // Every enemy unit spotted in the kill zone for 5 ticks (2 s) is netted
  // from the ranging stake, flying units too, and only once until it has
  // left the zone entirely
  private watch(zone: Zone, stake: Unit, owner: MapPlayer) {
    const inside = new Set<unit>();
    for (const u of this.enemies(stake.x, stake.y, 450, owner, true)) {
      inside.add(u.handle);
      const seen = zone.seen.get(u.handle) ?? 0;
      if (seen >= 5 || !u.isVisible(owner)) {
        zone.seen.set(u.handle, seen);
        continue;
      }
      zone.seen.set(u.handle, seen + 1);
      if (seen + 1 < 5) continue;

      const dummy = Unit.create(owner, this.dummyUnitId, stake.x, stake.y);
      dummy.applyTimedLife(Globals.TIMED_LIFE_BUFF_ID, 2);
      dummy.addAbility(this.netAbilityId);
      dummy.issueTargetOrder("ensnare", u);
    }
    const left: unit[] = [];
    for (const [u] of zone.seen) if (!inside.has(u)) left.push(u);
    for (const u of left) zone.seen.delete(u);
  }

  // A boulder falls onto the spot
  private drop(hero: Unit, owner: MapPlayer, x: number, y: number) {
    const fall = Effect.create(
      "Abilities/Weapons/DemolisherMissile/DemolisherMissile.mdl",
      x,
      y,
    );
    fall.scale = 1.5;
    let height = 800;
    fall.setHeight(height);

    const t = TimerUtils.newTimer();
    t.start(0.05, true, () => {
      height -= 100;
      if (height > 0) {
        fall.setHeight(height);
        return;
      }
      TimerUtils.releaseTimer(t);
      fall.destroy();
      for (const u of this.enemies(x, y, 150, owner)) {
        hero.damageTarget(
          u.handle,
          32,
          false,
          false,
          ATTACK_TYPE_SIEGE,
          DAMAGE_TYPE_NORMAL,
          WEAPON_TYPE_WHOKNOWS,
        );
      }
    });
  }

  private enemies(
    x: number,
    y: number,
    range: number,
    owner: MapPlayer,
    flying = false,
  ) {
    const enemies: Unit[] = [];
    const at = Point.create(x, y);
    const grp = Group.fromRange(range, at);
    grp.for((u) => {
      if (!u.isAlive()) return;
      if (!u.isEnemy(owner)) return;
      if (u.isUnitType(UNIT_TYPE_STRUCTURE)) return;
      if (!flying && u.isUnitType(UNIT_TYPE_FLYING)) return;

      enemies.push(u);
    });
    grp.destroy();
    at.destroy();
    return enemies;
  }
}
