import { Effect, Item, MapPlayer, Unit } from "w3ts";
import { Vehicle } from "../../Vehicle";
import { weaponDummyAbilityIds } from "../../../Utility/WeaponDummyAbilityIds";
import { WeaponUpgradeRecipe } from "../../WeaponUpgradeRecipe";
import { Group } from "../../../Utility/Group";
import { WeaponTimers } from "../../../Utility/WeaponTimers";
import { isTarget } from "../../../Utility/Enemies";

interface Fevered {
  unit: Unit;
  // Next burn's damage, and seconds until it wears off
  burn: number;
  left: number;
}

export class Fever extends WeaponUpgradeRecipe {
  public readonly cooldown = 1;
  public readonly itemTypeId = FourCC("I0DY");
  public readonly merchantItemTypeId = FourCC("I0DZ");
  public readonly recipe: number[] = [];

  private readonly timers = new WeaponTimers();
  private readonly flames = new Map<number, Effect>();

  public onAcquire(
    vehicle: Vehicle,
    owner: MapPlayer,
    _item: Item,
    itemId: number,
    weaponIndex: number,
  ): void {
    this.flames.set(
      itemId,
      Effect.createAttachment(
        "Abilities/Spells/NightElf/Immolation/ImmolationTarget.mdl",
        vehicle.unit,
        "origin",
      ),
    );

    const fevers = new Map<number, Fevered>();
    const tick = () => {
      const hero = vehicle.unit;
      hero.startAbilityCooldown(
        weaponDummyAbilityIds[weaponIndex],
        this.cooldown,
      );

      const grp = Group.fromRange(220, hero.point);
      grp.for((u) => {
        if (!isTarget(u, owner, { unseen: true })) return;

        const fevered = fevers.get(u.id);
        if (fevered != null) fevered.left = 4;
        else fevers.set(u.id, { unit: u, burn: 20, left: 4 });
      });
      grp.destroy();

      const cured: number[] = [];
      for (const [id, fevered] of fevers) {
        if (!fevered.unit.isAlive() || fevered.left <= 0) {
          cured.push(id);
          continue;
        }
        fevered.left -= 1;
        Effect.createAttachment(
          fevered.burn >= 40
            ? "Abilities/Spells/Other/ImmolationRed/ImmolationRedDamage.mdl"
            : "Abilities/Spells/NightElf/Immolation/ImmolationDamage.mdl",
          fevered.unit,
          "head",
        ).destroy();
        hero.damageTarget(
          fevered.unit.handle,
          fevered.burn,
          false,
          false,
          ATTACK_TYPE_NORMAL,
          DAMAGE_TYPE_MAGIC,
          WEAPON_TYPE_WHOKNOWS,
        );
        fevered.burn = Math.min(60, fevered.burn + 10);
      }
      for (const id of cured) fevers.delete(id);
    };
    this.timers.start(itemId, this.cooldown, tick);
    tick();
  }

  public onDrop(
    _vehicle: Vehicle,
    _owner: MapPlayer,
    _item: Item,
    itemId: number,
    _weaponIndex: number,
  ): void {
    this.timers.release(itemId);

    this.flames.get(itemId)?.destroy();
    this.flames.delete(itemId);
  }
}
