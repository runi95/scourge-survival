import { Effect, Item, MapPlayer, Unit } from "w3ts";
import { Vehicle } from "../../../Vehicle";
import { VehicleUpgradeRarity } from "../../../VehicleUpgradeRarity";
import { WeaponUpgrade } from "../../../WeaponUpgrade";
import { Globals } from "../../../../Utility/Globals";
import { weaponDummyAbilityIds } from "../../../../Utility/WeaponDummyAbilityIds";
import { Group } from "../../../../Utility/Group";
import { Race } from "../../../../Game/Race";
import { WeaponTimers } from "../../../../Utility/WeaponTimers";
import { isTarget } from "../../../../Utility/Enemies";

export class ThunderClap extends WeaponUpgrade {
  public readonly name = "Thunder Clap";
  public readonly rarity = VehicleUpgradeRarity.UNCOMMON;
  public readonly race = Race.HUMAN;
  public readonly icon =
    "ReplaceableTextures/CommandButtons/BTNThunderclap.blp";
  public readonly cost = 200;
  public readonly cooldown = 7;
  public readonly itemTypeId = FourCC("I05C");
  public readonly description =
    () => `Slams the ground, hurting and slowing every enemy ground unit around your hero.

Damage: |cffffcc0080|r
Slow: |cffffcc00-50% movement and attack speed|r
Cooldown: |cffffcc007s|r
Area of effect: |cffffcc00300|r
Duration: |cffffcc003s|r
Targets: |cffffcc00ground only!|r
Damage type: |cffffcc00spell|r`;

  private readonly timers = new WeaponTimers();
  private readonly dummyUnitId: number = FourCC("u000");
  private readonly thunderClapAbilityId: number = FourCC("A03Z");

  public onAcquire(
    vehicle: Vehicle,
    owner: MapPlayer,
    _item: Item,
    itemId: number,
    weaponIndex: number,
  ): void {
    const clap = () => {
      vehicle.unit.startAbilityCooldown(
        weaponDummyAbilityIds[weaponIndex],
        this.cooldown,
      );

      let found = false;
      const grp = Group.fromRange(300, vehicle.unit.point);
      grp.for((u) => {
        if (!isTarget(u, owner, { ground: true, unseen: true })) return;

        found = true;
      });
      grp.destroy();
      if (!found) return;

      const { x, y } = vehicle.unit;
      const dummy = Unit.create(owner, this.dummyUnitId, x, y);
      dummy.applyTimedLife(Globals.TIMED_LIFE_BUFF_ID, 1);
      dummy.addAbility(this.thunderClapAbilityId);
      dummy.issueImmediateOrder("thunderclap");
      Effect.create(
        "Abilities/Spells/Human/ThunderClap/ThunderClapCaster.mdl",
        x,
        y,
      ).destroy();
    };

    this.timers.start(itemId, this.cooldown, clap);
    clap();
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
