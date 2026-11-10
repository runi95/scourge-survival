import { Effect, Item, MapPlayer, Timer, Trigger, Unit } from "w3ts";
import { TimerUtils } from "../../../Utility/TimerUtils";
import { Vehicle } from "../../Vehicle";
import { weaponDummyAbilityIds } from "../../../Utility/WeaponDummyAbilityIds";
import { WeaponUpgradeRecipe } from "../../WeaponUpgradeRecipe";
import { RandomNumberGenerator } from "../../../Utility/RandomNumberGenerator";
import { Globals } from "../../../Utility/Globals";

const MULT = Math.PI / 180;

interface Flood {
  hero: Unit;
  elementals: Set<Unit>;
  summon: Timer;
  leash: Timer;
}

// Every 30 seconds a great Water Elemental (h00H: 900 life, 70 - 80 a
// second, 20 s) by the hero. When it dies or its time runs out it splits into
// 2 Water Elementals (h00I: 450 life, 38 - 44, 15 s), and each of those into
// 2 lesser ones (h00J: 225 life, 20 - 24, 15 s). Elementals more than 700
// from the hero are sent back to it
export class Cascade extends WeaponUpgradeRecipe {
  public readonly cooldown = 30;
  public readonly itemTypeId = FourCC("I064");
  public readonly merchantItemTypeId = FourCC("I065");
  public readonly recipe: number[] = [FourCC("I00O"), FourCC("I00M")];

  private readonly floods = new Map<number, Flood>();
  private readonly greatUnitId: number = FourCC("h00H");
  private readonly middleUnitId: number = FourCC("h00I");
  private readonly lesserUnitId: number = FourCC("h00J");

  public onInitialize(): void {
    const trig = Trigger.create();
    trig.registerAnyUnitEvent(EVENT_PLAYER_UNIT_DEATH);
    trig.addAction(() => {
      const dying = Unit.fromEvent();
      const typeId = dying.typeId;
      if (
        typeId != this.greatUnitId &&
        typeId != this.middleUnitId &&
        typeId != this.lesserUnitId
      ) {
        return;
      }
      for (const [_itemId, flood] of this.floods) {
        if (!flood.elementals.delete(dying)) continue;
        if (typeId == this.lesserUnitId) return;

        Effect.create(
          "Objects/Spawnmodels/Naga/NagaDeath/NagaDeath.mdl",
          dying.x,
          dying.y,
        ).destroy();
        const smaller =
          typeId == this.greatUnitId ? this.middleUnitId : this.lesserUnitId;
        const radians = dying.facing * MULT + Math.PI / 2;
        for (const side of [-1, 1]) {
          this.rise(
            flood,
            smaller,
            dying.x + side * 60 * Math.cos(radians),
            dying.y + side * 60 * Math.sin(radians),
            dying.facing,
            15,
          );
        }
        return;
      }
    });
  }

  public onAcquire(
    vehicle: Vehicle,
    _owner: MapPlayer,
    _item: Item,
    itemId: number,
    weaponIndex: number,
  ): void {
    const flood: Flood = {
      hero: vehicle.unit,
      elementals: new Set<Unit>(),
      summon: TimerUtils.newTimer(),
      leash: TimerUtils.newTimer(),
    };
    this.floods.set(itemId, flood);

    const summon = () => {
      const hero = vehicle.unit;
      flood.hero = hero;
      hero.startAbilityCooldown(
        weaponDummyAbilityIds[weaponIndex],
        this.cooldown,
      );
      const radians = RandomNumberGenerator.random(0, 359) * MULT;
      this.rise(
        flood,
        this.greatUnitId,
        hero.x + 200 * Math.cos(radians),
        hero.y + 200 * Math.sin(radians),
        hero.facing,
        20,
      );
    };
    summon();
    flood.summon.start(this.cooldown, true, summon);

    flood.leash.start(2, true, () => {
      const hero = vehicle.unit;
      for (const elemental of flood.elementals) {
        const dx = elemental.x - hero.x;
        const dy = elemental.y - hero.y;
        if (dx * dx + dy * dy > 490000) {
          elemental.issueOrderAt("move", hero.x, hero.y);
        } else if (elemental.currentOrder == 0) {
          elemental.issueOrderAt("attack", hero.x, hero.y);
        }
      }
    });
  }

  public onDrop(
    _vehicle: Vehicle,
    _owner: MapPlayer,
    _item: Item,
    itemId: number,
    _weaponIndex: number,
  ): void {
    const flood = this.floods.get(itemId);
    this.floods.delete(itemId);
    if (flood == null) return;
    TimerUtils.releaseTimer(flood.summon);
    TimerUtils.releaseTimer(flood.leash);
    // No longer in a flood, so they don't split
    for (const elemental of flood.elementals) elemental.kill();
  }

  private rise(
    flood: Flood,
    unitId: number,
    x: number,
    y: number,
    facing: number,
    seconds: number,
  ) {
    const elemental = Unit.create(flood.hero.owner, unitId, x, y, facing);
    elemental.applyTimedLife(Globals.TIMED_LIFE_BUFF_ID, seconds);
    elemental.setAnimation("birth");
    elemental.queueAnimation("stand");
    flood.elementals.add(elemental);
  }
}
