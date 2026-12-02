import { Item, MapPlayer, Trigger, Unit } from "w3ts";
import { Vehicle } from "../../../Vehicle";
import { VehicleUpgradeRarity } from "../../../VehicleUpgradeRarity";
import { RandomNumberGenerator } from "../../../../Utility/RandomNumberGenerator";
import { WeaponUpgrade } from "../../../WeaponUpgrade";
import { weaponDummyAbilityIds } from "../../../../Utility/WeaponDummyAbilityIds";
import { Globals } from "../../../../Utility/Globals";
import { Race } from "../../../../Game/Race";
import { AreaBurn } from "../../../../Utility/AreaBurn";
import { WeaponTimers } from "../../../../Utility/WeaponTimers";
import { enemiesInRange } from "../../../../Utility/Enemies";

const MULT = Math.PI / 180;

export class Inferno extends WeaponUpgrade {
  public readonly name = "Inferno";
  public readonly rarity = VehicleUpgradeRarity.LEGENDARY;
  public readonly race = Race.UNDEAD;
  public readonly icon = "ReplaceableTextures/CommandButtons/BTNInfernal.blp";
  public readonly cost = 500;
  public readonly cooldown = 30;
  public readonly itemTypeId = FourCC("I06U");
  public readonly description = (
    _level: number,
  ) => `Calls an Infernal down on the largest group of enemy ground units near your hero, stunning them. It fights for you and burns every enemy around it.

Damage: |cffffcc00100|r (impact), |cffffcc0029 - 40|r (Infernal), |cffffcc0015 per second|r (burn)
Stun duration: |cffffcc001.5s|r
Cooldown: |cffffcc0030s|r
Range: |cffffcc00900|r
Area of effect: |cffffcc00250|r
Duration: |cffffcc0060s|r
Health: |cffffcc001500|r
Targets: |cffffcc00ground only!|r (impact, Infernal), |cffffcc00air & ground|r (burn)
Damage type: |cffffcc00spell|r (impact, burn), |cffffcc00chaos|r (Infernal)`;

  private readonly timers = new WeaponTimers();
  private readonly dummyUnitId: number = FourCC("u000");
  // ANin-based: wc3-sim refuses AUin from a dummy
  private readonly infernoAbilityId: number = FourCC("A05X");
  private readonly infernalUnitId: number = FourCC("n024");
  private summons: Trigger | undefined;

  public onAcquire(
    vehicle: Vehicle,
    owner: MapPlayer,
    _item: Item,
    itemId: number,
    weaponIndex: number,
  ): void {
    // Made on first pickup: triggers made at map load stop firing
    if (this.summons == null) {
      this.summons = Trigger.create();
      this.summons.registerAnyUnitEvent(EVENT_PLAYER_UNIT_SUMMON);
      this.summons.addAction(() => {
        // Nil for some summons (mirror images)
        const summoned = GetSummonedUnit();
        if (summoned == null) return;
        const infernal = Unit.fromHandle(summoned);
        if (infernal.typeId !== this.infernalUnitId) return;

        AreaBurn.start({
          source: infernal,
          around: infernal,
          rings: [{ radius: 250, damage: 15 }],
          every: 1,
          air: true,
          ground: true,
        });
      });
    }

    const cast = () => {
      const hero = vehicle.unit;
      const enemies = enemiesInRange(owner, hero.x, hero.y, 900, {
        ground: true,
      });

      let x: number;
      let y: number;
      if (enemies.length === 0) {
        const radians = RandomNumberGenerator.random(0, 359) * MULT;
        x = hero.x + 200 * Math.cos(radians);
        y = hero.y + 200 * Math.sin(radians);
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
      dummy.applyTimedLife(Globals.TIMED_LIFE_BUFF_ID, 3);
      dummy.addAbility(this.infernoAbilityId);
      dummy.issueOrderAt("inferno", x, y);
    };

    this.timers.start(itemId, this.cooldown, cast);
    cast();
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
