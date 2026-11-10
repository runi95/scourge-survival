import { Effect, Item, MapPlayer, Timer, Trigger, Unit } from "w3ts";
import { TimerUtils } from "../../../Utility/TimerUtils";
import { Vehicle } from "../../Vehicle";
import { weaponDummyAbilityIds } from "../../../Utility/WeaponDummyAbilityIds";
import { WeaponUpgradeRecipe } from "../../WeaponUpgradeRecipe";
import { Group } from "../../../Utility/Group";
import { StunUtils } from "../../../Utility/StunUtils";
import { Globals } from "../../../Utility/Globals";

interface Pack {
  hero: Unit;
  wolves: Unit[];
  // Enemies stunned by the last stomp
  stunned: Set<Unit>;
  timer: Timer;
}

// Every 4 seconds the hero stomps: 80 + 10 per wolf in its pack to every
// enemy ground unit within 300 + 25 per wolf, stunned for 1.5 s. An enemy
// that dies while stunned by it rises as a Spirit Wolf (o004: 46 - 47, 15% x2
// crit, 20 s) where it fell, up to 4 in the pack. A stomp with fewer than 2
// wolves in the pack calls one to the hero
export class CallOfTheWild extends WeaponUpgradeRecipe {
  public readonly cooldown = 4;
  public readonly itemTypeId = FourCC("I08Y");
  public readonly merchantItemTypeId = FourCC("I08Z");
  public readonly recipe: number[] = [FourCC("I05H"), FourCC("I05I")];

  private readonly packs = new Map<number, Pack>();
  private readonly wolfUnitId: number = FourCC("o004");

  public onInitialize(): void {
    const trig = Trigger.create();
    trig.registerAnyUnitEvent(EVENT_PLAYER_UNIT_DEATH);
    trig.addAction(() => {
      if (this.packs.size == 0) return;
      const dying = Unit.fromEvent();
      for (const [_itemId, pack] of this.packs) {
        if (!pack.stunned.delete(dying)) continue;
        this.join(pack, dying.x, dying.y);
        return;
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
    const pack: Pack = {
      hero: vehicle.unit,
      wolves: [],
      stunned: new Set<Unit>(),
      timer: TimerUtils.newTimer(),
    };
    this.packs.set(itemId, pack);

    pack.timer.start(this.cooldown, true, () => {
      const hero = vehicle.unit;
      pack.hero = hero;
      pack.wolves = pack.wolves.filter((wolf) => wolf.isAlive());
      // The last stomp's stuns have worn off
      pack.stunned.clear();

      const size = pack.wolves.length;
      const enemies: Unit[] = [];
      const grp = Group.fromRange(300 + 25 * size, hero.point);
      grp.for((u) => {
        if (!u.isAlive()) return;
        if (!u.isEnemy(owner)) return;
        if (u.isUnitType(UNIT_TYPE_STRUCTURE)) return;
        if (u.isUnitType(UNIT_TYPE_FLYING)) return;

        enemies.push(u);
      });
      grp.destroy();
      if (enemies.length == 0) return;

      hero.startAbilityCooldown(
        weaponDummyAbilityIds[weaponIndex],
        this.cooldown,
      );
      const stomp = Effect.create(
        "Abilities/Spells/Orc/WarStomp/WarStompCaster.mdl",
        hero.x,
        hero.y,
      );
      stomp.scale = 1 + 0.08 * size;
      stomp.destroy();
      if (size < 2) this.join(pack, hero.x + 120, hero.y);

      for (const u of enemies) {
        // Stunned before it is hurt, so one the stomp kills joins the pack
        pack.stunned.add(u);
        StunUtils.stunUnit(u.handle, 1.5);
        hero.damageTarget(
          u.handle,
          80 + 10 * size,
          false,
          false,
          ATTACK_TYPE_NORMAL,
          DAMAGE_TYPE_MAGIC,
          WEAPON_TYPE_WHOKNOWS,
        );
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
    const pack = this.packs.get(itemId);
    this.packs.delete(itemId);
    if (pack == null) return;
    TimerUtils.releaseTimer(pack.timer);
    for (const wolf of pack.wolves) {
      if (wolf.isAlive()) wolf.kill();
    }
  }

  private join(pack: Pack, x: number, y: number) {
    pack.wolves = pack.wolves.filter((wolf) => wolf.isAlive());
    if (pack.wolves.length >= 4) return;
    Effect.create(
      "Abilities/Spells/Orc/FeralSpirit/feralspirittarget.mdl",
      x,
      y,
    ).destroy();
    const wolf = Unit.create(pack.hero.owner, this.wolfUnitId, x, y);
    wolf.applyTimedLife(Globals.TIMED_LIFE_BUFF_ID, 20);
    pack.wolves.push(wolf);
  }
}
