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

// On purchase and every 2 seconds a dummy at the hero casts Heal (A06U, the
// Priest's: 75) on the player's unit within 800 of the hero missing the most
// life (the hero too; not mechanical ones, which Heal can't heal). Heal is an
// order that goes on healing its target till it is whole, so A06U costs 1
// mana and the dummy is left 1: one heal a cast. The game keeps Heal's buff
// (Bhea) on its target for 1 s after and refuses another caster's Heal on it
// meanwhile, and each cast comes from a new dummy: a hurt unit still under
// that buff is passed over, and with only such units hurt the cast waits for
// it, looked for every 0.25 s (so two Heals take turns instead of wasting
// one). With none hurt it is the hero: the game refuses Heal on a unit at
// full life, so only its light is shown on it. Holy Light without the burning
// of the undead (Heal can't hurt them); Heal + Heal is Holy Light
export class Heal extends WeaponUpgrade {
  public readonly name = "Heal";
  public readonly rarity = VehicleUpgradeRarity.RARE;
  public readonly race = Race.HUMAN;
  public readonly icon = "ReplaceableTextures/CommandButtons/BTNHeal.blp";
  public readonly cost = 300;
  public readonly cooldown = 2;
  public readonly itemTypeId = FourCC("I0GD");
  public readonly description = (
    _level: number,
  ) => `Every 2 seconds heals the most hurt of your units near your hero, your hero included.

Healing: |cffffcc0075|r
Cooldown: |cffffcc002s|r
Range: |cffffcc00800|r
Targets: |cffffcc00your units|r`;

  private readonly timers = new Map<number, Timer>();
  private readonly dummyUnitTypeId: number = FourCC("u000");
  private readonly healAbilityId: number = FourCC("A06U");
  private readonly healBuffId: number = FourCC("Bhea");

  public onAcquire(
    vehicle: Vehicle,
    owner: MapPlayer,
    _item: Item,
    itemId: number,
    weaponIndex: number,
  ): void {
    // Seconds until the next Heal may come
    let wait = 0;
    const tick = () => {
      if (wait > 0) {
        wait -= 0.25;
        return;
      }

      const hero = vehicle.unit;
      const [target, hurt] = this.mostHurt(hero, owner);
      // (only units another Heal just healed are hurt: try again soon)
      if (target == null && hurt) return;

      hero.startAbilityCooldown(
        weaponDummyAbilityIds[weaponIndex],
        this.cooldown,
      );
      wait = this.cooldown - 0.25;
      if (target == null) {
        Effect.createAttachment(
          "Abilities/Spells/Human/Heal/HealTarget.mdl",
          hero,
          "origin",
        ).destroy();
        return;
      }

      const dummy = Unit.create(owner, this.dummyUnitTypeId, hero.x, hero.y);
      dummy.applyTimedLife(Globals.TIMED_LIFE_BUFF_ID, 1);
      dummy.addAbility(this.healAbilityId);
      // (the order would go on healing till the target is whole: mana for
      // one heal)
      dummy.mana = 1;
      dummy.issueTargetOrder(OrderId.Heal, target);
    };

    const t: Timer = TimerUtils.newTimer();
    this.timers.set(itemId, t);
    t.start(0.25, true, tick);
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
  }

  // The player's unit within 800 of the hero missing the most life, of those
  // Heal heals (not mechanical) and not under another Heal's buff, and
  // whether any of them is hurt at all
  private mostHurt(hero: Unit, owner: MapPlayer): [Unit | undefined, boolean] {
    let best: Unit | undefined;
    let most = 1;
    let hurt = false;
    const at = Point.create(hero.x, hero.y);
    const grp = Group.fromRange(800, at);
    grp.for((u) => {
      if (!u.isAlive()) return;
      if (u.owner.id !== owner.id) return;
      if (u.isUnitType(UNIT_TYPE_STRUCTURE)) return;
      if (u.isUnitType(UNIT_TYPE_MECHANICAL)) return;
      if (u.isIllusion()) return;

      const missing = u.maxLife - u.life;
      if (missing <= 1) return;
      hurt = true;
      if (u.getAbilityLevel(this.healBuffId) > 0) return;
      if (missing > most) {
        best = u;
        most = missing;
      }
    });
    grp.destroy();
    at.destroy();
    return [best, hurt];
  }
}
