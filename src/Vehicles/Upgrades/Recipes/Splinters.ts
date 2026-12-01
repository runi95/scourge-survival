import { Effect, Item, MapPlayer, Timer, Trigger, Unit } from "w3ts";
import { TimerUtils } from "../../../Utility/TimerUtils";
import { Vehicle } from "../../Vehicle";
import { Globals } from "../../../Utility/Globals";
import { weaponDummyAbilityIds } from "../../../Utility/WeaponDummyAbilityIds";
import { WeaponUpgradeRecipe } from "../../WeaponUpgradeRecipe";
import { TreantSummons } from "../../../Utility/TreantSummons";

const MULT = Math.PI / 180;

export class Splinters extends WeaponUpgradeRecipe {
  public readonly cooldown = 20;
  public readonly itemTypeId = FourCC("I0EE");
  public readonly merchantItemTypeId = FourCC("I0EF");
  public readonly recipe: number[] = [FourCC("I05R"), FourCC("I05R")];

  private readonly timers = new Map<number, Timer>();
  private readonly holders = new Map<number, MapPlayer>();
  private readonly dummyUnitId: number = FourCC("u000");
  private readonly fanAbilityId: number = FourCC("A065");

  public onInitialize(): void {
    const trig = Trigger.create();
    trig.registerAnyUnitEvent(EVENT_PLAYER_UNIT_DEATH);
    trig.addAction(() => {
      if (this.holders.size == 0) return;
      const dying = Unit.fromEvent();
      // IsUnitType SUMMONED is true for anything with timed life, dummies too
      if (!IsUnitIdType(dying.typeId, UNIT_TYPE_SUMMONED)) return;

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
      const radians = (hero.facing + 90) * MULT;
      const tx = hero.x + 150 * Math.cos(radians);
      const ty = hero.y + 150 * Math.sin(radians);
      Effect.create(
        "Abilities/Spells/Orc/Treants/feralspirittarget.mdl",
        tx,
        ty,
      ).destroy();
      const treant = TreantSummons.create(owner, tx, ty, hero.facing);
      treant.applyTimedLife(Globals.TIMED_LIFE_BUFF_ID, 10);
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
