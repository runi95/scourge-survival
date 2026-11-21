import { Effect, Item, MapPlayer, Point, Timer, Unit } from "w3ts";
import { OrderId } from "w3ts/globals/order";
import { Vehicle } from "../../../Vehicle";
import { VehicleUpgradeRarity } from "../../../VehicleUpgradeRarity";
import { TimerUtils } from "../../../../Utility/TimerUtils";
import { WeaponUpgrade } from "../../../WeaponUpgrade";
import { weaponDummyAbilityIds } from "../../../../Utility/WeaponDummyAbilityIds";
import { Globals } from "../../../../Utility/Globals";
import { Group } from "../../../../Utility/Group";
import { Race } from "../../../../Game/Race";

// On purchase and every 40 seconds a dummy at the hero channels Tranquility
// (A06E) for 12 s: light rains within 800 of where the hero stood, healing
// the hero and the player's other units there 25 a second (the ability's own
// heal goes to the dummy's allies). Every second the light also burns every
// enemy unit in it for 40, from the hero
export class Tranquility extends WeaponUpgrade {
  public readonly name = "Tranquility";
  public readonly rarity = VehicleUpgradeRarity.LEGENDARY;
  public readonly race = Race.NIGHT_ELF;
  public readonly icon =
    "ReplaceableTextures/CommandButtons/BTNTranquility.blp";
  public readonly cost = 500;
  public readonly cooldown = 40;
  public readonly itemTypeId = FourCC("I0FC");
  public readonly description = (
    _level: number,
  ) => `Every 40 seconds a rain of light falls around your hero for 12 seconds. It heals your hero and your other units in it, and burns every enemy unit in it.

Damage: |cffffcc0040 per second|r
Healing: |cffffcc0025 per second|r
Cooldown: |cffffcc0040s|r
Area of effect: |cffffcc00800|r
Duration: |cffffcc0012s|r
Targets: |cffffcc00air & ground|r
Damage type: |cffffcc00spell|r`;

  private readonly timers = new Map<number, Timer>();
  private readonly dummyUnitId: number = FourCC("u000");
  private readonly tranquilityAbilityId: number = FourCC("A06E");

  public onAcquire(
    vehicle: Vehicle,
    owner: MapPlayer,
    _item: Item,
    itemId: number,
    weaponIndex: number,
  ): void {
    const rain = () => {
      const hero = vehicle.unit;
      hero.startAbilityCooldown(
        weaponDummyAbilityIds[weaponIndex],
        this.cooldown,
      );

      const { x, y } = hero;
      const dummy = Unit.create(owner, this.dummyUnitId, x, y);
      dummy.applyTimedLife(Globals.TIMED_LIFE_BUFF_ID, 13);
      dummy.addAbility(this.tranquilityAbilityId);
      if (!dummy.issueImmediateOrder(OrderId.Tranquility)) return;

      let ticks = 0;
      const burn = TimerUtils.newTimer();
      burn.start(1, true, () => {
        ticks++;
        for (const u of this.enemies(x, y, owner)) {
          Effect.create(
            "Abilities/Spells/Human/HolyBolt/HolyBoltSpecialArt.mdl",
            u.x,
            u.y,
          ).destroy();
          vehicle.unit.damageTarget(
            u.handle,
            40,
            false,
            false,
            ATTACK_TYPE_NORMAL,
            DAMAGE_TYPE_MAGIC,
            WEAPON_TYPE_WHOKNOWS,
          );
        }
        if (ticks >= 12) TimerUtils.releaseTimer(burn);
      });
    };

    const t: Timer = TimerUtils.newTimer();
    this.timers.set(itemId, t);
    t.start(this.cooldown, true, rain);
    rain();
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

  // The enemy units within 800 of (x, y)
  private enemies(x: number, y: number, owner: MapPlayer) {
    const enemies: Unit[] = [];
    const at = Point.create(x, y);
    const grp = Group.fromRange(800, at);
    grp.for((u) => {
      if (!u.isAlive()) return;
      if (!u.isEnemy(owner)) return;
      if (u.isUnitType(UNIT_TYPE_STRUCTURE)) return;

      enemies.push(u);
    });
    grp.destroy();
    at.destroy();
    return enemies;
  }
}
