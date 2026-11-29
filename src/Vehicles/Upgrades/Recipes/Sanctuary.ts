import { Effect, Item, MapPlayer, Point, Timer, Unit } from "w3ts";
import { OrderId } from "w3ts/globals/order";
import { Vehicle } from "../../Vehicle";
import { TimerUtils } from "../../../Utility/TimerUtils";
import { WeaponUpgradeRecipe } from "../../WeaponUpgradeRecipe";
import { weaponDummyAbilityIds } from "../../../Utility/WeaponDummyAbilityIds";
import { Globals } from "../../../Utility/Globals";

export class Sanctuary extends WeaponUpgradeRecipe {
  public readonly cooldown = 40;
  public readonly itemTypeId = FourCC("I0FS");
  public readonly merchantItemTypeId = FourCC("I0FT");
  public readonly recipe: number[] = [FourCC("I0FC"), FourCC("I0FC")];

  private readonly timers = new Map<number, Timer>();
  private readonly dummyUnitId: number = FourCC("u000");
  private readonly tranquilityAbilityId: number = FourCC("A06M");
  private readonly auraAbilityId: number = FourCC("A06N");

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
      dummy.addAbility(this.auraAbilityId);
      if (!dummy.issueImmediateOrder(OrderId.Tranquility)) return;

      // The rings at 400 across, lowered so they lie on the ground (they
      // float 16 up at scale 1, so 58 at this scale)
      const rings = Effect.create(
        "Abilities/Spells/Human/Brilliance/Brilliance.mdl",
        x,
        y,
      );
      rings.scale = 3.65;
      const ground = Point.create(x, y);
      rings.z = ground.z - 45;
      ground.destroy();

      const end = TimerUtils.newTimer();
      end.start(12, false, () => {
        TimerUtils.releaseTimer(end);
        rings.destroy();
        // (the mana with them: the dummy itself lives a second longer)
        dummy.removeAbility(this.auraAbilityId);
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
}
