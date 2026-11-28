import { Effect, Item, MapPlayer, Point, Timer, Unit } from "w3ts";
import { TimerUtils } from "../../../Utility/TimerUtils";
import { Vehicle } from "../../Vehicle";
import { weaponDummyAbilityIds } from "../../../Utility/WeaponDummyAbilityIds";
import { WeaponUpgradeRecipe } from "../../WeaponUpgradeRecipe";
import { Group } from "../../../Utility/Group";
import { StunUtils } from "../../../Utility/StunUtils";

const MULT = Math.PI / 180;

interface Ring {
  // A hammer that has struck is undefined until it is back, and the ticks
  // (0.05 s) until it is
  hammers: (Effect | undefined)[];
  back: number[];
  // Where the first hammer is on the circle, in degrees
  angle: number;
  timer: Timer;
}

// 3 storm hammers fly round the hero 450 out, 120 degrees apart, a turn every
// 4 seconds. The first enemy within 90 of a hammer takes 150 and a 1.5 s
// stun, and the hammer bursts in a thunderclap: 100 to every other enemy
// within 250 of it. A hammer that has struck is back in its place on the
// circle 4 seconds later
export class StormRing extends WeaponUpgradeRecipe {
  public readonly cooldown = 4;
  public readonly itemTypeId = FourCC("I05W");
  public readonly merchantItemTypeId = FourCC("I05X");
  public readonly recipe: number[] = [FourCC("I05D")];

  private readonly rings = new Map<number, Ring>();

  public onAcquire(
    vehicle: Vehicle,
    owner: MapPlayer,
    _item: Item,
    itemId: number,
    weaponIndex: number,
  ): void {
    const ring: Ring = {
      hammers: [],
      back: [0, 0, 0],
      angle: 0,
      timer: TimerUtils.newTimer(),
    };
    this.rings.set(itemId, ring);

    ring.timer.start(0.05, true, () => {
      const hero = vehicle.unit;
      ring.angle = (ring.angle + 4.5) % 360;
      for (let i = 0; i < 3; i++) {
        const radians = (ring.angle + 120 * i) * MULT;
        const x = hero.x + 450 * Math.cos(radians);
        const y = hero.y + 450 * Math.sin(radians);
        let hammer = ring.hammers[i];
        if (hammer == null) {
          ring.back[i]--;
          if (ring.back[i] > 0) continue;
          hammer = Effect.create(
            "Abilities/Spells/Human/StormBolt/StormBoltMissile.mdl",
            x,
            y,
          );
          ring.hammers[i] = hammer;
        }
        hammer.x = x;
        hammer.y = y;
        hammer.z = 80;
        hammer.setYaw(radians + Math.PI / 2);

        const struck = this.first(owner, x, y);
        if (struck == null) continue;
        hammer.destroy();
        ring.hammers[i] = undefined;
        // (back on the tick its cooldown ends)
        ring.back[i] = Math.round(this.cooldown / 0.05);
        hero.startAbilityCooldown(
          weaponDummyAbilityIds[weaponIndex],
          this.cooldown,
        );
        this.strike(hero, owner, struck, x, y);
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
    const ring = this.rings.get(itemId);
    this.rings.delete(itemId);
    if (ring == null) return;
    TimerUtils.releaseTimer(ring.timer);
    // Not for...of: it becomes ipairs, which stops at a struck hammer's hole
    for (let i = 0; i < 3; i++) ring.hammers[i]?.destroy();
  }

  // The enemy nearest the hammer that it touches
  private first(owner: MapPlayer, x: number, y: number): Unit | undefined {
    let struck: Unit | undefined;
    let nearest = 0;
    const at = Point.create(x, y);
    const grp = Group.fromRange(90, at);
    grp.for((u) => {
      if (!u.isAlive()) return;
      if (!u.isEnemy(owner)) return;
      if (u.isUnitType(UNIT_TYPE_STRUCTURE)) return;

      const d = (u.x - x) ** 2 + (u.y - y) ** 2;
      if (struck == null || d < nearest) {
        struck = u;
        nearest = d;
      }
    });
    grp.destroy();
    at.destroy();
    return struck;
  }

  private strike(
    hero: Unit,
    owner: MapPlayer,
    struck: Unit,
    x: number,
    y: number,
  ) {
    Effect.create(
      "Abilities/Spells/Human/StormBolt/StormBoltTarget.mdl",
      struck.x,
      struck.y,
    ).destroy();
    Effect.create(
      "Abilities/Spells/Human/ThunderClap/ThunderClapCaster.mdl",
      x,
      y,
    ).destroy();

    const at = Point.create(x, y);
    const grp = Group.fromRange(250, at);
    grp.for((u) => {
      if (!u.isAlive()) return;
      if (!u.isEnemy(owner)) return;
      if (u.isUnitType(UNIT_TYPE_STRUCTURE)) return;

      hero.damageTarget(
        u.handle,
        u == struck ? 150 : 100,
        false,
        false,
        ATTACK_TYPE_NORMAL,
        DAMAGE_TYPE_MAGIC,
        WEAPON_TYPE_WHOKNOWS,
      );
    });
    grp.destroy();
    at.destroy();
    if (struck.isAlive()) StunUtils.stunUnit(struck.handle, 1.5);
  }
}
