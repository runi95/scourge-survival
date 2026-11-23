import { Effect, Item, MapPlayer, Point, Timer, Unit } from "w3ts";
import { OrderId } from "w3ts/globals/order";
import { Vehicle } from "../../Vehicle";
import { TimerUtils } from "../../../Utility/TimerUtils";
import { WeaponUpgradeRecipe } from "../../WeaponUpgradeRecipe";
import { weaponDummyAbilityIds } from "../../../Utility/WeaponDummyAbilityIds";
import { Globals } from "../../../Utility/Globals";
import { Group } from "../../../Utility/Group";

// Tranquility + Tranquility: on purchase and every 40 seconds a dummy at the
// hero channels a greater Tranquility (A06M) for 15 s: light rains within 900
// of where the hero stood, healing the hero and the player's other units
// there 50 a second, and every second it burns every enemy unit in it for
// 100, from the hero. The dummy also carries a Brilliance Aura (A06N, buff
// B00G "Sanctuary"): the player's units within 400 of the middle regain 5
// more mana a second. Brilliance's rings (radius 109 at scale 1) mark that
// area on the ground for as long as the rain falls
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
      dummy.applyTimedLife(Globals.TIMED_LIFE_BUFF_ID, 16);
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

      let ticks = 0;
      const burn = TimerUtils.newTimer();
      burn.start(1, true, () => {
        ticks++;
        for (const u of this.enemies(x, y, owner)) {
          Effect.create(
            "Abilities/Spells/Human/HolyBolt/HolyBoltSpecialArt.mdl",
            u.x,
            u.y,
          ).destroy();
          vehicle.unit.damageTarget(
            u.handle,
            100,
            false,
            false,
            ATTACK_TYPE_NORMAL,
            DAMAGE_TYPE_MAGIC,
            WEAPON_TYPE_WHOKNOWS,
          );
        }
        if (ticks >= 15) {
          TimerUtils.releaseTimer(burn);
          rings.destroy();
          // (the mana with them: the dummy itself lives a second longer)
          dummy.removeAbility(this.auraAbilityId);
        }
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

  // The enemy units within 900 of (x, y)
  private enemies(x: number, y: number, owner: MapPlayer) {
    const enemies: Unit[] = [];
    const at = Point.create(x, y);
    const grp = Group.fromRange(900, at);
    grp.for((u) => {
      if (!u.isAlive()) return;
      if (!u.isEnemy(owner)) return;
      if (u.isUnitType(UNIT_TYPE_STRUCTURE)) return;

      enemies.push(u);
    });
    grp.destroy();
    at.destroy();
    return enemies;
  }
}
