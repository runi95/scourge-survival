import { Effect, Item, MapPlayer, Timer, Unit } from "w3ts";
import { Vehicle } from "../../Vehicle";
import { TimerUtils } from "../../../Utility/TimerUtils";
import { weaponDummyAbilityIds } from "../../../Utility/WeaponDummyAbilityIds";
import { WeaponUpgradeRecipe } from "../../WeaponUpgradeRecipe";
import { Group } from "../../../Utility/Group";

interface Fury {
  flames: Effect;
  fury: number;
  // Seconds left as a demon
  demon: number;
  timer: Timer;
}

// Flames: 30 a second to every enemy within 220, 1 fury per enemy burned. At
// 80 fury the hero is a demon for 12 seconds: the Demon Huntress's skin (e001)
// and 500 more life, flames of 60 within 300, and a chaos bolt of 140 at the
// nearest enemy within 600 every second
export class Metamorphosis extends WeaponUpgradeRecipe {
  public readonly cooldown = 12;
  public readonly itemTypeId = FourCC("I04M");
  public readonly merchantItemTypeId = FourCC("I04N");
  public readonly recipe: number[] = [FourCC("I005"), FourCC("I005")];

  private readonly furies = new Map<number, Fury>();
  private readonly demonSkinId: number = FourCC("e001");

  public onAcquire(
    vehicle: Vehicle,
    owner: MapPlayer,
    _item: Item,
    itemId: number,
    weaponIndex: number,
  ): void {
    const timer: Timer = TimerUtils.newTimer();
    const state: Fury = {
      flames: this.kindle(vehicle.unit),
      fury: 0,
      demon: 0,
      timer,
    };
    this.furies.set(itemId, state);

    timer.start(1, true, () => {
      const hero = vehicle.unit;
      const demon = state.demon > 0;
      let burned = 0;
      const grp = Group.fromRange(demon ? 300 : 220, hero.point);
      grp.for((u) => {
        if (!u.isAlive()) return;
        if (!u.isEnemy(owner)) return;
        if (u.isUnitType(UNIT_TYPE_STRUCTURE)) return;

        burned++;
        Effect.createAttachment(
          "Abilities/Spells/NightElf/Immolation/ImmolationDamage.mdl",
          u,
          "head",
        ).destroy();
        hero.damageTarget(
          u.handle,
          demon ? 60 : 30,
          false,
          false,
          ATTACK_TYPE_NORMAL,
          DAMAGE_TYPE_NORMAL,
          WEAPON_TYPE_WHOKNOWS,
        );
      });
      grp.destroy();

      if (demon) {
        this.chaosBolt(hero, owner);
        state.demon--;
        if (state.demon <= 0) this.revert(hero, state);
        return;
      }

      state.fury += burned;
      if (state.fury < 80) return;
      state.fury = 0;
      state.demon = 12;
      hero.startAbilityCooldown(weaponDummyAbilityIds[weaponIndex], 12);
      this.morph(hero, state);
    });
  }

  public onDrop(
    vehicle: Vehicle,
    _owner: MapPlayer,
    _item: Item,
    itemId: number,
    _weaponIndex: number,
  ): void {
    const state = this.furies.get(itemId);
    this.furies.delete(itemId);
    if (state == null) return;
    TimerUtils.releaseTimer(state.timer);
    if (state.demon > 0) this.revert(vehicle.unit, state);
    state.flames.destroy();
  }

  private kindle(hero: Unit): Effect {
    return Effect.createAttachment(
      "Abilities/Spells/NightElf/Immolation/ImmolationTarget.mdl",
      hero,
      "origin",
    );
  }

  private morph(hero: Unit, state: Fury) {
    Effect.create(
      "Abilities/Spells/Other/Doom/DoomDeath.mdl",
      hero.x,
      hero.y,
    ).destroy();
    BlzSetUnitSkin(hero.handle, this.demonSkinId);
    AddUnitAnimationProperties(hero.handle, "alternate", true);
    hero.maxLife += 500;
    hero.life += 500;
    // An effect does not stay on a model that is swapped under it
    state.flames.destroy();
    state.flames = this.kindle(hero);
  }

  private revert(hero: Unit, state: Fury) {
    state.demon = 0;
    AddUnitAnimationProperties(hero.handle, "alternate", false);
    BlzSetUnitSkin(hero.handle, hero.typeId);
    hero.maxLife -= 500;
    state.flames.destroy();
    state.flames = this.kindle(hero);
  }

  private chaosBolt(hero: Unit, owner: MapPlayer) {
    let target: Unit | undefined;
    let nearest = 0;
    const grp = Group.fromRange(600, hero.point);
    grp.for((u) => {
      if (!u.isAlive()) return;
      if (!u.isVisible(owner)) return;
      if (!u.isEnemy(owner)) return;
      if (u.isUnitType(UNIT_TYPE_STRUCTURE)) return;

      const d = (u.x - hero.x) ** 2 + (u.y - hero.y) ** 2;
      if (target == null || d < nearest) {
        target = u;
        nearest = d;
      }
    });
    grp.destroy();
    if (target == null) return;

    const missile = Effect.create(
      "Abilities/Weapons/DemonHunterMissile/DemonHunterMissile.mdl",
      hero.x,
      hero.y,
    );
    missile.z = 120;
    const t = TimerUtils.newTimer();
    t.start(0.03, true, () => {
      // 1000 a second, following the target
      const dx = target.x - missile.x;
      const dy = target.y - missile.y;
      const d = Math.sqrt(dx * dx + dy * dy);
      if (d > 30) {
        missile.x += (30 * dx) / d;
        missile.y += (30 * dy) / d;
        missile.setYaw(Atan2(dy, dx));
        return;
      }
      TimerUtils.releaseTimer(t);
      // Its death is the hit
      missile.destroy();
      if (!target.isAlive()) return;
      hero.damageTarget(
        target.handle,
        140,
        false,
        false,
        ATTACK_TYPE_CHAOS,
        DAMAGE_TYPE_NORMAL,
        WEAPON_TYPE_WHOKNOWS,
      );
    });
  }
}
