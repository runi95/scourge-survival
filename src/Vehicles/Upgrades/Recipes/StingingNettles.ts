import { Effect, Item, MapPlayer, Point, Timer, Unit } from "w3ts";
import { TimerUtils } from "../../../Utility/TimerUtils";
import { Vehicle } from "../../Vehicle";
import { weaponDummyAbilityIds } from "../../../Utility/WeaponDummyAbilityIds";
import { WeaponUpgradeRecipe } from "../../WeaponUpgradeRecipe";
import { RandomNumberGenerator } from "../../../Utility/RandomNumberGenerator";
import { Group } from "../../../Utility/Group";

const MULT = Math.PI / 180;

interface Patch {
  center: Point | undefined;
  nettles: Effect[];
  // Where each enemy ground unit in the nettles stood at the last look, by
  // handle id
  walkers: Map<number, { x: number; y: number }>;
  timers: Timer[];
}

// Every 10 seconds a ring of nettles springs up 250 to 550 around the hero,
// where the last ring withers. Every 0.1 s each enemy ground unit in the ring
// is stung 1 for every unit of distance it walked since the last look (at
// most 60 a look, so a knockback isn't a walk). An enemy's first look in the
// ring only marks where it stood, and one that leaves it is forgotten
export class StingingNettles extends WeaponUpgradeRecipe {
  public readonly cooldown = 10;
  public readonly itemTypeId = FourCC("I0E8");
  public readonly merchantItemTypeId = FourCC("I0E9");
  public readonly recipe: number[] = [FourCC("I05Q"), FourCC("I05P")];

  private readonly patches = new Map<number, Patch>();

  public onAcquire(
    vehicle: Vehicle,
    owner: MapPlayer,
    _item: Item,
    itemId: number,
    weaponIndex: number,
  ): void {
    const patch: Patch = {
      center: undefined,
      nettles: [],
      walkers: new Map(),
      timers: [],
    };
    this.patches.set(itemId, patch);

    const grow = () => {
      const hero = vehicle.unit;
      hero.startAbilityCooldown(
        weaponDummyAbilityIds[weaponIndex],
        this.cooldown,
      );
      this.wither(patch);
      patch.center = Point.create(hero.x, hero.y);
      for (let ring = 0; ring < 3; ring++) {
        const radius = 300 + 100 * ring;
        const count = 11 + 4 * ring;
        const offset = RandomNumberGenerator.random(0, 359);
        for (let i = 0; i < count; i++) {
          const angle =
            (offset + (360 * i) / count + GetRandomReal(-8, 8)) * MULT;
          const distance = radius + GetRandomReal(-30, 30);
          const nettle = Effect.create(
            `Doodads/Felwood/Plants/Felwood_Thorns/Felwood_Thorns${RandomNumberGenerator.random(0, 6)}.mdl`,
            hero.x + distance * Math.cos(angle),
            hero.y + distance * Math.sin(angle),
          );
          nettle.scale = GetRandomReal(0.6, 0.9);
          nettle.setYaw(GetRandomReal(0, 2 * Math.PI));
          patch.nettles.push(nettle);
        }
      }
    };
    grow();
    const grows = TimerUtils.newTimer();
    grows.start(this.cooldown, true, grow);

    const stings = TimerUtils.newTimer();
    stings.start(0.1, true, () => this.sting(vehicle.unit, owner, patch));
    patch.timers.push(grows, stings);
  }

  public onDrop(
    _vehicle: Vehicle,
    _owner: MapPlayer,
    _item: Item,
    itemId: number,
    _weaponIndex: number,
  ): void {
    const patch = this.patches.get(itemId);
    this.patches.delete(itemId);
    if (patch == null) return;
    for (const t of patch.timers) TimerUtils.releaseTimer(t);
    this.wither(patch);
  }

  private wither(patch: Patch) {
    for (const nettle of patch.nettles) nettle.destroy();
    patch.nettles.length = 0;
    patch.center?.destroy();
    patch.center = undefined;
    patch.walkers.clear();
  }

  private sting(hero: Unit, owner: MapPlayer, patch: Patch) {
    const { center } = patch;
    if (center == null) return;

    const inside = new Map<number, { x: number; y: number }>();
    const grp = Group.fromRange(550, center);
    grp.for((u) => {
      if (!u.isAlive()) return;
      if (!u.isEnemy(owner)) return;
      if (u.isUnitType(UNIT_TYPE_STRUCTURE)) return;
      if (u.isUnitType(UNIT_TYPE_FLYING)) return;
      const cx = u.x - center.x;
      const cy = u.y - center.y;
      if (cx * cx + cy * cy < 250 * 250) return;

      inside.set(u.id, { x: u.x, y: u.y });
      const last = patch.walkers.get(u.id);
      if (last == null) return;

      const walked = Math.min(
        60,
        Math.sqrt((u.x - last.x) ** 2 + (u.y - last.y) ** 2),
      );
      if (walked < 1) return;
      hero.damageTarget(
        u.handle,
        walked,
        false,
        false,
        ATTACK_TYPE_NORMAL,
        DAMAGE_TYPE_MAGIC,
        WEAPON_TYPE_WHOKNOWS,
      );
      if (GetRandomInt(1, 6) === 1) {
        Effect.createAttachment(
          "Abilities/Weapons/PoisonSting/PoisonStingMissile.mdl",
          u,
          "chest",
        ).destroy();
      }
    });
    grp.destroy();
    patch.walkers = inside;
  }
}
