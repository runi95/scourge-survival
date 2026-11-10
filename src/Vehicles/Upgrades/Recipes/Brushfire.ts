import { Effect, Item, MapPlayer, Point, Timer, Unit } from "w3ts";
import { TimerUtils } from "../../../Utility/TimerUtils";
import { Vehicle } from "../../Vehicle";
import { weaponDummyAbilityIds } from "../../../Utility/WeaponDummyAbilityIds";
import { WeaponUpgradeRecipe } from "../../WeaponUpgradeRecipe";
import { Group } from "../../../Utility/Group";
import { Globals } from "../../../Utility/Globals";

const MULT = Math.PI / 180;

interface Brush {
  timer: Timer;
  // Where it grows, and its seconds since it started to
  x: number;
  y: number;
  time: number;
  // Its bushes, then their flames
  bushes: Effect[];
  flames: Effect[];
  entangled: Set<Unit>;
}

// A 7 second round. For 4 seconds brush grows where the hero stands, out to
// 350: the first 4 enemy ground units to wade into it are entangled (A04M,
// Entangling Roots: 2 s, 40 a second). Then it catches fire and burns for 3
// seconds: 25 + 2.5 per enemy it entangled, twice a second, to every enemy
// within 350 of it. The next brush grows where the hero stands then
export class Brushfire extends WeaponUpgradeRecipe {
  public readonly cooldown = 7;
  public readonly itemTypeId = FourCC("I0CK");
  public readonly merchantItemTypeId = FourCC("I0CL");
  public readonly recipe: number[] = [FourCC("I005"), FourCC("I05P")];

  private readonly brushes = new Map<number, Brush>();
  private readonly dummyUnitId: number = FourCC("u000");
  private readonly rootsAbilityId: number = FourCC("A04M");

  public onAcquire(
    vehicle: Vehicle,
    owner: MapPlayer,
    _item: Item,
    itemId: number,
    weaponIndex: number,
  ): void {
    const brush: Brush = {
      timer: TimerUtils.newTimer(),
      x: vehicle.unit.x,
      y: vehicle.unit.y,
      time: 0,
      bushes: [],
      flames: [],
      entangled: new Set<Unit>(),
    };
    this.brushes.set(itemId, brush);
    vehicle.unit.startAbilityCooldown(weaponDummyAbilityIds[weaponIndex], 4);

    brush.timer.start(0.5, true, () => {
      const hero = vehicle.unit;
      brush.time += 0.5;
      if (brush.time <= 4) {
        // A ring of bushes every second: 4 at 90, then 6, 8 and 10 out to 350
        if (brush.time % 1 == 0) this.grow(brush, brush.time);
        this.entangle(owner, brush);
        if (brush.time == 4) this.ignite(brush);
        return;
      }

      this.burn(hero, owner, brush);
      if (brush.time < 7) return;
      for (const flames of brush.flames) flames.destroy();
      brush.flames = [];
      brush.entangled.clear();
      brush.time = 0;
      brush.x = hero.x;
      brush.y = hero.y;
      hero.startAbilityCooldown(weaponDummyAbilityIds[weaponIndex], 4);
    });
  }

  public onDrop(
    _vehicle: Vehicle,
    _owner: MapPlayer,
    _item: Item,
    itemId: number,
    _weaponIndex: number,
  ): void {
    const brush = this.brushes.get(itemId);
    this.brushes.delete(itemId);
    if (brush == null) return;
    TimerUtils.releaseTimer(brush.timer);
    for (const bush of brush.bushes) bush.destroy();
    for (const flames of brush.flames) flames.destroy();
  }

  private grow(brush: Brush, ring: number) {
    const count = 2 + 2 * ring;
    const radius = 90 * ring - 10 * (ring - 1);
    for (let i = 0; i < count; i++) {
      const radians = ((360 / count) * i + 25 * ring) * MULT;
      brush.bushes.push(
        Effect.create(
          "Abilities/Spells/NightElf/EntanglingRoots/EntanglingRootsTarget.mdl",
          brush.x + radius * Math.cos(radians),
          brush.y + radius * Math.sin(radians),
        ),
      );
    }
  }

  private entangle(owner: MapPlayer, brush: Brush) {
    if (brush.entangled.size >= 4) return;
    // As far as it has grown
    const at = Point.create(brush.x, brush.y);
    const grp = Group.fromRange(30 + 80 * Math.ceil(brush.time), at);
    grp.for((u) => {
      if (brush.entangled.size >= 4) return;
      if (brush.entangled.has(u)) return;
      if (!u.isAlive()) return;
      if (!u.isVisible(owner)) return;
      if (!u.isEnemy(owner)) return;
      if (u.isUnitType(UNIT_TYPE_STRUCTURE)) return;
      if (u.isUnitType(UNIT_TYPE_FLYING)) return;

      brush.entangled.add(u);
      const dummy = Unit.create(owner, this.dummyUnitId, brush.x, brush.y);
      dummy.applyTimedLife(Globals.TIMED_LIFE_BUFF_ID, 2);
      dummy.addAbility(this.rootsAbilityId);
      dummy.issueTargetOrder("entanglingroots", u);
    });
    grp.destroy();
    at.destroy();
  }

  private ignite(brush: Brush) {
    brush.bushes.forEach((bush, i) => {
      // Every other bush gets flames of its own
      if (i % 2 == 0) {
        brush.flames.push(
          Effect.create(
            "Environment/LargeBuildingFire/LargeBuildingFire1.mdl",
            bush.x,
            bush.y,
          ),
        );
      }
      bush.destroy();
    });
    brush.bushes = [];
  }

  private burn(hero: Unit, owner: MapPlayer, brush: Brush) {
    const at = Point.create(brush.x, brush.y);
    const grp = Group.fromRange(350, at);
    grp.for((u) => {
      if (!u.isAlive()) return;
      if (!u.isEnemy(owner)) return;
      if (u.isUnitType(UNIT_TYPE_STRUCTURE)) return;

      hero.damageTarget(
        u.handle,
        25 + 2.5 * brush.entangled.size,
        false,
        false,
        ATTACK_TYPE_NORMAL,
        DAMAGE_TYPE_FIRE,
        WEAPON_TYPE_WHOKNOWS,
      );
    });
    grp.destroy();
    at.destroy();
  }
}
