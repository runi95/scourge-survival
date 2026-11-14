import { Effect, Item, MapPlayer, Timer, Unit } from "w3ts";
import { TimerUtils } from "../../../Utility/TimerUtils";
import { Vehicle } from "../../Vehicle";
import { Globals } from "../../../Utility/Globals";
import { weaponDummyAbilityIds } from "../../../Utility/WeaponDummyAbilityIds";
import { WeaponUpgradeRecipe } from "../../WeaponUpgradeRecipe";
import { RandomNumberGenerator } from "../../../Utility/RandomNumberGenerator";
import { Group } from "../../../Utility/Group";

// Every 3 seconds a powder keg (n027: 80 life, no abilities, so it neither
// looks for enemies nor hides from them) is left under the hero for 15 s.
// Whenever a keg dies, destroyed by anyone or at the end of its time, it blows
// up: 120 to every enemy unit within 250, air too, and every other keg within
// 250 is destroyed and blows up in turn
export class PowderKeg extends WeaponUpgradeRecipe {
  public readonly cooldown = 3;
  public readonly itemTypeId = FourCC("I0DU");
  public readonly merchantItemTypeId = FourCC("I0DV");
  public readonly recipe: number[] = [FourCC("I04P"), FourCC("I003")];

  private readonly timers = new Map<number, Timer[]>();
  private readonly itemKegs = new Map<number, Unit[]>();
  private readonly kegUnitId: number = FourCC("n027");

  public onAcquire(
    vehicle: Vehicle,
    owner: MapPlayer,
    _item: Item,
    itemId: number,
    weaponIndex: number,
  ): void {
    const kegs: Unit[] = [];
    this.itemKegs.set(itemId, kegs);

    const place = TimerUtils.newTimer();
    place.start(this.cooldown, true, () => {
      const hero = vehicle.unit;
      hero.startAbilityCooldown(
        weaponDummyAbilityIds[weaponIndex],
        this.cooldown,
      );
      const keg = Unit.create(
        owner,
        this.kegUnitId,
        hero.x,
        hero.y,
        RandomNumberGenerator.random(0, 359),
      );
      keg.applyTimedLife(Globals.TIMED_LIFE_BUFF_ID, 15);
      kegs.push(keg);
    });

    // A keg that died since the last look blows up where it stood
    const watch = TimerUtils.newTimer();
    watch.start(0.1, true, () => {
      for (let i = kegs.length - 1; i >= 0; i--) {
        const keg = kegs[i];
        if (keg.isAlive()) continue;
        kegs.splice(i, 1);
        this.blowUp(vehicle.unit, owner, keg, kegs);
      }
    });
    this.timers.set(itemId, [place, watch]);
  }

  public onDrop(
    _vehicle: Vehicle,
    _owner: MapPlayer,
    _item: Item,
    itemId: number,
    _weaponIndex: number,
  ): void {
    for (const t of this.timers.get(itemId) ?? []) TimerUtils.releaseTimer(t);
    this.timers.delete(itemId);

    for (const keg of this.itemKegs.get(itemId) ?? []) keg.destroy();
    this.itemKegs.delete(itemId);
  }

  private blowUp(hero: Unit, owner: MapPlayer, keg: Unit, kegs: Unit[]) {
    const { x, y } = keg;
    const at = keg.point;
    keg.destroy();
    Effect.create(
      "Objects/Spawnmodels/Other/NeutralBuildingExplosion/NeutralBuildingExplosion.mdl",
      x,
      y,
    ).destroy();

    const grp = Group.fromRange(250, at);
    grp.for((u) => {
      if (!u.isAlive()) return;
      if (!u.isEnemy(owner)) return;
      if (u.isUnitType(UNIT_TYPE_STRUCTURE)) return;

      hero.damageTarget(
        u.handle,
        120,
        false,
        false,
        ATTACK_TYPE_NORMAL,
        DAMAGE_TYPE_MAGIC,
        WEAPON_TYPE_WHOKNOWS,
      );
    });
    grp.destroy();
    at.destroy();

    // The kegs in the blast go up a moment later, when the watch finds them
    for (const other of kegs) {
      if ((other.x - x) ** 2 + (other.y - y) ** 2 > 250 * 250) continue;
      if (other.isAlive()) other.kill();
    }
  }
}
