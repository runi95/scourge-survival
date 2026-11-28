import { Effect, Item, MapPlayer, Timer, Unit } from "w3ts";
import { TimerUtils } from "../../../Utility/TimerUtils";
import { Vehicle } from "../../Vehicle";
import { weaponDummyAbilityIds } from "../../../Utility/WeaponDummyAbilityIds";
import { WeaponUpgradeRecipe } from "../../WeaponUpgradeRecipe";
import { Group } from "../../../Utility/Group";
import { Globals } from "../../../Utility/Globals";
import { StunUtils } from "../../../Utility/StunUtils";

const MULT = Math.PI / 180;

// Every 12 seconds (the first as soon as the item is picked up) a net at
// every enemy unit within 400 of the hero (0.25 s flight): 60 and stunned for
// 3 s. 2 seconds later, with the catch still held, 12 shockwaves (A05Z: 80,
// 800 long, 150 wide) from the hero in all directions, 30 degrees apart
export class Dragnet extends WeaponUpgradeRecipe {
  public readonly cooldown = 12;
  public readonly itemTypeId = FourCC("I080");
  public readonly merchantItemTypeId = FourCC("I081");
  public readonly recipe: number[] = [FourCC("I05G")];

  private readonly timers = new Map<number, Timer>();
  private readonly dummyUnitId: number = FourCC("u000");
  private readonly shockwaveAbilityId: number = FourCC("A05Z");

  public onAcquire(
    vehicle: Vehicle,
    owner: MapPlayer,
    _item: Item,
    itemId: number,
    weaponIndex: number,
  ): void {
    // Seconds since the nets were thrown: again a cooldown after (the first
    // tick, at once, throws them), the shockwaves at 2
    let seconds = this.cooldown - 1;
    const tick = () => {
      seconds++;
      if (seconds >= this.cooldown) {
        seconds = 0;
        vehicle.unit.startAbilityCooldown(
          weaponDummyAbilityIds[weaponIndex],
          this.cooldown,
        );
        this.nets(vehicle.unit, owner);
      } else if (seconds == 2) {
        this.shockwaves(vehicle.unit, owner);
      }
    };

    const t: Timer = TimerUtils.newTimer();
    this.timers.set(itemId, t);
    t.start(1, true, tick);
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

  // A net thrown at every enemy close by, all landing 0.25 s later: 60, a 3 s
  // stun and the net over the unit while it lasts
  private nets(hero: Unit, owner: MapPlayer) {
    const thrown: { unit: Unit; net: Effect }[] = [];
    const grp = Group.fromRange(400, hero.point);
    grp.for((u) => {
      if (!u.isAlive()) return;
      if (!u.isVisible(owner)) return;
      if (!u.isEnemy(owner)) return;
      if (u.isUnitType(UNIT_TYPE_STRUCTURE)) return;

      const net = Effect.create(
        "Abilities/Spells/Orc/Ensnare/EnsnareMissile.mdl",
        hero.x,
        hero.y,
      );
      net.setHeight(60);
      thrown.push({ unit: u, net });
    });
    grp.destroy();
    if (thrown.length === 0) return;

    const sx = hero.x;
    const sy = hero.y;
    const caught: Effect[] = [];
    let step = 0;
    const t = TimerUtils.newTimer();
    t.start(0.05, true, () => {
      step++;
      for (const { unit, net } of thrown) {
        net.setYaw(Atan2(unit.y - sy, unit.x - sx));
        net.x = sx + ((unit.x - sx) * step) / 5;
        net.y = sy + ((unit.y - sy) * step) / 5;
      }
      if (step < 5) return;

      TimerUtils.releaseTimer(t);
      for (const { unit, net } of thrown) {
        net.destroy();
        if (!unit.isAlive()) continue;

        hero.damageTarget(
          unit.handle,
          60,
          false,
          false,
          ATTACK_TYPE_NORMAL,
          DAMAGE_TYPE_MAGIC,
          WEAPON_TYPE_WHOKNOWS,
        );
        if (!unit.isAlive()) continue;
        StunUtils.stunUnit(unit.handle, 3);
        caught.push(
          Effect.createAttachment(
            "Abilities/Spells/Orc/Ensnare/ensnareTarget.mdl",
            unit,
            "origin",
          ),
        );
      }
      if (caught.length === 0) return;

      const held = TimerUtils.newTimer();
      held.start(3, false, () => {
        TimerUtils.releaseTimer(held);
        for (const net of caught) net.destroy();
      });
    });
  }

  private shockwaves(hero: Unit, owner: MapPlayer) {
    for (let angle = 0; angle < 360; angle += 30) {
      const radians = angle * MULT;
      const dummy = Unit.create(owner, this.dummyUnitId, hero.x, hero.y);
      dummy.applyTimedLife(Globals.TIMED_LIFE_BUFF_ID, 3);
      dummy.addAbility(this.shockwaveAbilityId);
      dummy.issueOrderAt(
        "shockwave",
        hero.x + 400 * Math.cos(radians),
        hero.y + 400 * Math.sin(radians),
      );
    }
  }
}
