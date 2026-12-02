import { Item, MapPlayer, Unit } from "w3ts";
import { OrderId } from "w3ts/globals/order";
import { Vehicle } from "../../Vehicle";
import { Globals } from "../../../Utility/Globals";
import { weaponDummyAbilityIds } from "../../../Utility/WeaponDummyAbilityIds";
import { WeaponUpgradeRecipe } from "../../WeaponUpgradeRecipe";
import { SpellWaves } from "../../../Utility/SpellWaves";
import { WeaponTimers } from "../../../Utility/WeaponTimers";
import { enemiesInRange } from "../../../Utility/Enemies";

export class RainOfFire extends WeaponUpgradeRecipe {
  public readonly cooldown = 12;
  public readonly itemTypeId = FourCC("I06K");
  public readonly merchantItemTypeId = FourCC("I06L");
  public readonly recipe: number[] = [FourCC("I05E"), FourCC("I035")];

  private readonly timers = new WeaponTimers();
  private readonly dummyUnitId: number = FourCC("u000");
  private readonly rainAbilityId: number = FourCC("A05V");

  public onAcquire(
    vehicle: Vehicle,
    owner: MapPlayer,
    _item: Item,
    itemId: number,
    weaponIndex: number,
  ): void {
    const rain = () => {
      const hero = vehicle.unit;
      const enemies = enemiesInRange(owner, hero.x, hero.y, 800);

      let x: number;
      let y: number;
      if (enemies.length === 0) {
        const angle = GetRandomReal(0, 2 * Math.PI);
        const dist = 800 * Math.sqrt(GetRandomReal(0, 1));
        x = hero.x + dist * Math.cos(angle);
        y = hero.y + dist * Math.sin(angle);
      } else {
        let target = enemies[0];
        let most = 0;
        for (const u of enemies) {
          let around = 0;
          for (const v of enemies) {
            const dx = v.x - u.x;
            const dy = v.y - u.y;
            if (dx * dx + dy * dy <= 250 * 250) around++;
          }
          if (around > most) {
            target = u;
            most = around;
          }
        }
        x = target.x;
        y = target.y;
      }

      hero.startAbilityCooldown(
        weaponDummyAbilityIds[weaponIndex],
        this.cooldown,
      );
      const dummy = Unit.create(owner, this.dummyUnitId, hero.x, hero.y);
      dummy.applyTimedLife(Globals.TIMED_LIFE_BUFF_ID, 8);
      dummy.addAbility(this.rainAbilityId);
      SpellWaves.cast(dummy, OrderId.Rainoffire, x, y, {
        count: 4,
        every: 1,
        damage: 160,
        radius: 250,
        air: true,
        ground: true,
        burn: { damage: 40, duration: 3 },
      });
    };
    this.timers.start(itemId, this.cooldown, rain);
    rain();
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
}
