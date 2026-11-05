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
// it leaves. A fever burns every second for 20, 10 more each time, up to 60.
// Every 3 seconds a dagger (100) at the nearest enemy within 700 with no
// fever gives it one
export class Fever extends WeaponUpgradeRecipe {
  public readonly cooldown = 3;
  public readonly itemTypeId = FourCC("I0DY");
  public readonly merchantItemTypeId = FourCC("I0DZ");
  public readonly recipe: number[] = [FourCC("I05Q"), FourCC("I005")];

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
    let ticks = 0;
    const t: Timer = TimerUtils.newTimer();
    this.timers.set(itemId, t);
    t.start(1, true, () => {
      const hero = vehicle.unit;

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

      ticks++;
      if (ticks % this.cooldown !== 0) return;
      hero.startAbilityCooldown(
        weaponDummyAbilityIds[weaponIndex],
        this.cooldown,
      );
      const target = this.pickTarget(hero, owner, fevers);
      if (target != null) this.dagger(hero, target, fevers);
    });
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

  // The nearest enemy within 700 with no fever yet
  private pickTarget(
    hero: Unit,
    owner: MapPlayer,
    fevers: Map<number, Fevered>,
  ): Unit | undefined {
    let target: Unit | undefined;
    let nearest = 0;
    const grp = Group.fromRange(700, hero.point);
    grp.for((u) => {
      if (!u.isAlive()) return;
      if (!u.isVisible(owner)) return;
      if (!u.isEnemy(owner)) return;
      if (u.isUnitType(UNIT_TYPE_STRUCTURE)) return;
      if (fevers.has(u.id)) return;

      const d = (u.x - hero.x) ** 2 + (u.y - hero.y) ** 2;
      if (target == null || d < nearest) {
        target = u;
        nearest = d;
      }
    });
    grp.destroy();
    return target;
  }

  private dagger(hero: Unit, target: Unit, fevers: Map<number, Fevered>) {
    const missile = Effect.create(
      "Abilities/Spells/NightElf/shadowstrike/ShadowStrikeMissile.mdl",
      hero.x,
      hero.y,
    );
    missile.z = 90;
    const t = TimerUtils.newTimer();
    t.start(0.03, true, () => {
      // 1200 a second, following its target
      const dx = target.x - missile.x;
      const dy = target.y - missile.y;
      const d = Math.sqrt(dx * dx + dy * dy);
      if (d > 36) {
        missile.x += (36 * dx) / d;
        missile.y += (36 * dy) / d;
        missile.setYaw(Atan2(dy, dx));
        return;
      }
      TimerUtils.releaseTimer(t);
      missile.destroy();
      if (!target.isAlive()) return;
      hero.damageTarget(
        target.handle,
        100,
        false,
        false,
        ATTACK_TYPE_NORMAL,
        DAMAGE_TYPE_MAGIC,
        WEAPON_TYPE_WHOKNOWS,
      );
      if (target.isAlive() && !fevers.has(target.id)) {
        fevers.set(target.id, { unit: target, burn: 20, left: 4 });
      }
    });
  }
}
