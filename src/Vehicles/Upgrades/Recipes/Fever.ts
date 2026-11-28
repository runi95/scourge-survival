import { Effect, Item, MapPlayer, Timer, Unit } from "w3ts";
import { TimerUtils } from "../../../Utility/TimerUtils";
import { Vehicle } from "../../Vehicle";
import { weaponDummyAbilityIds } from "../../../Utility/WeaponDummyAbilityIds";
import { WeaponUpgradeRecipe } from "../../WeaponUpgradeRecipe";
import { Group } from "../../../Utility/Group";

interface Fevered {
  unit: Unit;
  // Damage of its next burn, and seconds until it wears off
  burn: number;
  left: number;
}

// Every enemy within 220 of the hero has a fever, and keeps it for 4 s after
// it leaves. A fever burns every second for 20, 10 more each time, up to 60
export class Fever extends WeaponUpgradeRecipe {
  public readonly cooldown = 1;
  public readonly itemTypeId = FourCC("I0DY");
  public readonly merchantItemTypeId = FourCC("I0DZ");
  public readonly recipe: number[] = [FourCC("I005")];

  private readonly timers = new Map<number, Timer>();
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
    const t: Timer = TimerUtils.newTimer();
    this.timers.set(itemId, t);
    const tick = () => {
      const hero = vehicle.unit;
      hero.startAbilityCooldown(
        weaponDummyAbilityIds[weaponIndex],
        this.cooldown,
      );

      // Everyone in the flames keeps a fever
      const grp = Group.fromRange(220, hero.point);
      grp.for((u) => {
        if (!u.isAlive()) return;
        if (!u.isEnemy(owner)) return;
        if (u.isUnitType(UNIT_TYPE_STRUCTURE)) return;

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
    t.start(this.cooldown, true, tick);
    tick();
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

    this.flames.get(itemId)?.destroy();
    this.flames.delete(itemId);
  }
}
