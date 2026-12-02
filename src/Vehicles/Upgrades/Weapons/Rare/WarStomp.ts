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

export class WarStomp extends WeaponUpgrade {
  public readonly name = "War Stomp";
  public readonly rarity = VehicleUpgradeRarity.RARE;
  public readonly race = Race.ORC;
  public readonly icon = "ReplaceableTextures/CommandButtons/BTNWarStomp.blp";
  public readonly cost = 300;
  public readonly cooldown = 4;
  public readonly itemTypeId = FourCC("I05H");
  public readonly description =
    () => `Stomps the ground, hurting and stunning every enemy ground unit around your hero.

Damage: |cffffcc00100|r
Stun duration: |cffffcc001.5s|r
Cooldown: |cffffcc004s|r
Area of effect: |cffffcc00300|r
Targets: |cffffcc00ground only!|r
Damage type: |cffffcc00spell|r`;

  private readonly timers = new WeaponTimers();
  private readonly dummyUnitId: number = FourCC("u000");
  private readonly warStompAbilityId: number = FourCC("A043");

  public onAcquire(
    vehicle: Vehicle,
    owner: MapPlayer,
    _item: Item,
    itemId: number,
    weaponIndex: number,
  ): void {
    const stomp = () => {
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
      dummy.addAbility(this.warStompAbilityId);
      dummy.issueImmediateOrder("stomp");
      Effect.create(
        "Abilities/Spells/Orc/WarStomp/WarStompCaster.mdl",
        x,
        y,
      ).destroy();
    };

    this.timers.start(itemId, this.cooldown, stomp);
    stomp();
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
