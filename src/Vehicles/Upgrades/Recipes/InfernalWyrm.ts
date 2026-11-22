import { Effect, Item, MapPlayer, Timer, Unit } from "w3ts";
import { Vehicle } from "../../Vehicle";
import { TimerUtils } from "../../../Utility/TimerUtils";
import { RandomNumberGenerator } from "../../../Utility/RandomNumberGenerator";
import { WeaponUpgradeRecipe } from "../../WeaponUpgradeRecipe";
import { weaponDummyAbilityIds } from "../../../Utility/WeaponDummyAbilityIds";
import { Globals } from "../../../Utility/Globals";

const MULT = Math.PI / 180;

// On purchase and every 30 s an Infernal Wyrm (u02X: the Frost Wyrm u01R
// without its Frost Attack slow, InfernalWyrm.mdx, a fire breath) bursts out
// of the fire within 200 of the hero and fights for 60 s, so two fight at
// once from the second on (the Inferno's rhythm). Its breath sets every enemy
// it hits on fire, hotter with every hit (InfernalWyrmDamageEvent). One more
// than 900 from the hero is sent back to it; an idle one more than 400 away
// attack-moves to it
export class InfernalWyrm extends WeaponUpgradeRecipe {
  public readonly cooldown = 30;
  public readonly itemTypeId = FourCC("I0FE");
  public readonly merchantItemTypeId = FourCC("I0FF");
  public readonly recipe: number[] = [FourCC("I05M"), FourCC("I06U")];

  private readonly timers = new Map<number, Timer>();
  private readonly wyrms = new Map<number, Unit[]>();
  private readonly wyrmUnitTypeId: number = FourCC("u02X");

  public onAcquire(
    vehicle: Vehicle,
    owner: MapPlayer,
    _item: Item,
    itemId: number,
    weaponIndex: number,
  ): void {
    const wyrms: Unit[] = [];
    this.wyrms.set(itemId, wyrms);

    const summon = () => {
      const hero = vehicle.unit;
      hero.startAbilityCooldown(
        weaponDummyAbilityIds[weaponIndex],
        this.cooldown,
      );

      const radians = RandomNumberGenerator.random(0, 359) * MULT;
      const x = hero.x + 200 * Math.cos(radians);
      const y = hero.y + 200 * Math.sin(radians);
      Effect.create(
        "Abilities/Spells/Other/Incinerate/FireLordDeathExplode.mdl",
        x,
        y,
      ).destroy();
      const wyrm = Unit.create(owner, this.wyrmUnitTypeId, x, y);
      wyrm.applyTimedLife(Globals.TIMED_LIFE_BUFF_ID, 60);
      wyrms.push(wyrm);
    };

    let since = 0;
    const t: Timer = TimerUtils.newTimer();
    this.timers.set(itemId, t);
    t.start(0.5, true, () => {
      since += 0.5;
      if (since >= this.cooldown) {
        since = 0;
        summon();
      }

      const hero = vehicle.unit;
      for (let i = wyrms.length - 1; i >= 0; i--) {
        const wyrm = wyrms[i];
        if (!wyrm.isAlive()) {
          wyrms.splice(i, 1);
          continue;
        }
        const dx = wyrm.x - hero.x;
        const dy = wyrm.y - hero.y;
        if (dx * dx + dy * dy > 810000) {
          wyrm.issueOrderAt("move", hero.x, hero.y);
        } else if (wyrm.currentOrder === 0 && dx * dx + dy * dy > 160000) {
          wyrm.issueOrderAt("attack", hero.x, hero.y);
        }
      }
    });
    summon();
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

    const wyrms = this.wyrms.get(itemId);
    this.wyrms.delete(itemId);
    if (wyrms == null) return;
    for (const wyrm of wyrms) {
      if (wyrm.isAlive()) wyrm.kill();
    }
  }
}
