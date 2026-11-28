import { Item, MapPlayer, Timer, Trigger, Unit } from "w3ts";
import { Vehicle } from "../../../Vehicle";
import { VehicleUpgradeRarity } from "../../../VehicleUpgradeRarity";
import { TimerUtils } from "../../../../Utility/TimerUtils";
import { RandomNumberGenerator } from "../../../../Utility/RandomNumberGenerator";
import { WeaponUpgrade } from "../../../WeaponUpgrade";
import { weaponDummyAbilityIds } from "../../../../Utility/WeaponDummyAbilityIds";
import { Globals } from "../../../../Utility/Globals";
import { Group } from "../../../../Utility/Group";
import { Race } from "../../../../Game/Race";
import { AreaBurn } from "../../../../Utility/AreaBurn";

const MULT = Math.PI / 180;

// At pickup and every 30 seconds a dummy at the hero casts Inferno (A05X,
// ANin: AUin is refused from a dummy in wc3-sim) on the enemy ground unit
// within 900 with the most enemy ground units within 250 of it, or 200 from
// the hero in a random direction when there is none: 1 second later an
// Infernal (n024: 1500 life, 60 s) lands there for 200 to every enemy ground
// unit within 250, stunned for 1.5 s. One kept alive fights alongside the
// next for 30 s. Dropping the item stops the casting; the Infernals already
// down live out their time. Each Infernal burns enemy units within 250 for
// 15 a second (an AreaBurn from its summoning, so two Infernals' burns add
// up; its Permanent Immolation, A05W, only shows the fire)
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
  ) => `Calls an Infernal down from the sky every 30 seconds onto the largest group of enemy ground units near your hero, stunning them. The Infernal fights by your side for 60 seconds and burns every enemy around it.

Damage: |cffffcc00200 (impact) + 49 - 60 (attack) + 15/s (burn)|r
Stun: |cffffcc001.5s|r
Cooldown: |cffffcc0030s|r
Range: |cffffcc00900|r
Area of effect: |cffffcc00250|r
Health: |cffffcc001500|r
Duration: |cffffcc0060s|r
Targets: |cffffcc00ground only! (impact, attack), air & ground (burn)|r
Damage type: |cffffcc00chaos (attack) + spell (impact, burn)|r`;

  private readonly timers = new Map<number, Timer>();
  private readonly dummyUnitId: number = FourCC("u000");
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
    // Made on the first pickup: a trigger made while the script loads stops
    // firing in game
    if (this.summons == null) {
      this.summons = Trigger.create();
      this.summons.registerAnyUnitEvent(EVENT_PLAYER_UNIT_SUMMON);
      this.summons.addAction(() => {
        // (none for some summons: a Blademaster's mirror images)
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
      const enemies: Unit[] = [];
      const grp = Group.fromRange(900, hero.point);
      grp.for((u) => {
        if (!u.isAlive()) return;
        if (!u.isVisible(owner)) return;
        if (!u.isEnemy(owner)) return;
        if (u.isUnitType(UNIT_TYPE_STRUCTURE)) return;
        if (u.isUnitType(UNIT_TYPE_FLYING)) return;

        enemies.push(u);
      });
      grp.destroy();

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

    const t: Timer = TimerUtils.newTimer();
    this.timers.set(itemId, t);
    t.start(this.cooldown, true, cast);
    cast();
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
  }
}
