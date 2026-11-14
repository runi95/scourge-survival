import { Effect, Item, MapPlayer, Timer, Trigger, Unit } from "w3ts";
import { TimerUtils } from "../../../Utility/TimerUtils";
import { Vehicle } from "../../Vehicle";
import { Globals } from "../../../Utility/Globals";
import { weaponDummyAbilityIds } from "../../../Utility/WeaponDummyAbilityIds";
import { WeaponUpgradeRecipe } from "../../WeaponUpgradeRecipe";

const MULT = Math.PI / 180;

// 2 Treants (e003: 41 - 43, 300 life) next to the hero every 10 seconds, for
// 10 s. Whenever a unit fighting for the hero's player dies (anything that
// can move, but no hero and no dummies), killed or at the end of its time, a
// fan of splinters bursts from it (A065, Fan of Knives: 240 to every enemy
// unit within 300)
export class Splinters extends WeaponUpgradeRecipe {
  public readonly cooldown = 10;
  public readonly itemTypeId = FourCC("I0EE");
  public readonly merchantItemTypeId = FourCC("I0EF");
  public readonly recipe: number[] = [FourCC("I05N"), FourCC("I05R")];

  private readonly timers = new Map<number, Timer>();
  // The players holding one, by item
  private readonly holders = new Map<number, MapPlayer>();
  private readonly treantUnitId: number = FourCC("e003");
  private readonly dummyUnitId: number = FourCC("u000");
  private readonly fanAbilityId: number = FourCC("A065");
  private readonly locustAbilityId: number = FourCC("Aloc");

  public onInitialize(): void {
    const trig = Trigger.create();
    trig.registerAnyUnitEvent(EVENT_PLAYER_UNIT_DEATH);
    trig.addAction(() => {
      if (this.holders.size == 0) return;
      const dying = Unit.fromEvent();
      if (dying.isUnitType(UNIT_TYPE_HERO)) return;
      if (dying.isUnitType(UNIT_TYPE_STRUCTURE)) return;
      if (dying.getAbilityLevel(this.locustAbilityId) > 0) return;
      if (dying.defaultMoveSpeed <= 0) return;

      const owner = GetOwningPlayer(dying.handle);
      for (const [_itemId, holder] of this.holders) {
        if (holder.handle !== owner) continue;
        this.burst(holder, dying.x, dying.y);
      }
    });
  }

  public onAcquire(
    vehicle: Vehicle,
    owner: MapPlayer,
    _item: Item,
    itemId: number,
    weaponIndex: number,
  ): void {
    this.holders.set(itemId, owner);
    const summon = () => {
      const hero = vehicle.unit;
      hero.startAbilityCooldown(
        weaponDummyAbilityIds[weaponIndex],
        this.cooldown,
      );
      for (const side of [-90, 90]) {
        const radians = (hero.facing + side) * MULT;
        const tx = hero.x + 150 * Math.cos(radians);
        const ty = hero.y + 150 * Math.sin(radians);
        Effect.create(
          "Abilities/Spells/Orc/Treants/feralspirittarget.mdl",
          tx,
          ty,
        ).destroy();
        const treant = Unit.create(
          owner,
          this.treantUnitId,
          tx,
          ty,
          hero.facing,
        );
        treant.applyTimedLife(Globals.TIMED_LIFE_BUFF_ID, 10);
      }
    };
    summon();
    const t = TimerUtils.newTimer();
    this.timers.set(itemId, t);
    t.start(this.cooldown, true, summon);
  }

  public onDrop(
    _vehicle: Vehicle,
    _owner: MapPlayer,
    _item: Item,
    itemId: number,
    _weaponIndex: number,
  ): void {
    this.holders.delete(itemId);
    const t = this.timers.get(itemId);
    this.timers.delete(itemId);
    TimerUtils.releaseTimer(t);
  }

  private burst(owner: MapPlayer, x: number, y: number) {
    Effect.create(
      "Abilities/Spells/NightElf/FanOfKnives/FanOfKnivesCaster.mdl",
      x,
      y,
    ).destroy();
    const dummy = Unit.create(owner, this.dummyUnitId, x, y);
    dummy.applyTimedLife(Globals.TIMED_LIFE_BUFF_ID, 1);
    dummy.addAbility(this.fanAbilityId);
    dummy.issueImmediateOrder("fanofknives");
  }
}
