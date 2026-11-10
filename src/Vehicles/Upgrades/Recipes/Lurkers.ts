import { Effect, Item, MapPlayer, Point, Timer, Unit } from "w3ts";
import { OrderId } from "w3ts/globals/order";
import { TimerUtils } from "../../../Utility/TimerUtils";
import { Vehicle } from "../../Vehicle";
import { weaponDummyAbilityIds } from "../../../Utility/WeaponDummyAbilityIds";
import { WeaponUpgradeRecipe } from "../../WeaponUpgradeRecipe";
import { Group } from "../../../Utility/Group";
import { StunUtils } from "../../../Utility/StunUtils";

interface Lurker {
  unit: Unit | undefined;
  buried: boolean;
  // Fallen and turned into an ethereal wolf (o00E) for a while
  ethereal: boolean;
  // Seconds until it can burst out again, fights on, or comes back
  wait: number;
}

interface Pack {
  lurkers: Lurker[];
  timer: Timer;
}

// 2 Spirit Wolves (o00D) lie buried (hidden) 150 from the hero. An enemy
// ground unit within 250 of a buried one brings it bursting out: 180 to
// every enemy ground unit within 250, stunned for 1 s. It fights for 6 s,
// then burrows where it stands, ready to burst out again 1 s later. A buried
// wolf more than 800 from the hero burrows back up to it. A wolf that falls
// doesn't die (A060, Phoenix): it turns into an ethereal wolf (o00E: no
// attack, the player can move it) and 10 seconds later back into a Spirit
// Wolf, which fights for 6 s before it burrows. An ethereal wolf that is
// killed comes back buried by the hero 10 seconds later
export class Lurkers extends WeaponUpgradeRecipe {
  public readonly cooldown = 10;
  public readonly itemTypeId = FourCC("I09C");
  public readonly merchantItemTypeId = FourCC("I09D");
  public readonly recipe: number[] = [FourCC("I05I"), FourCC("I003")];

  private readonly packs = new Map<number, Pack>();
  private readonly wolfUnitTypeId: number = FourCC("o00D");
  private readonly etherealUnitTypeId: number = FourCC("o00E");

  public onAcquire(
    vehicle: Vehicle,
    owner: MapPlayer,
    _item: Item,
    itemId: number,
    weaponIndex: number,
  ): void {
    const pack: Pack = { lurkers: [], timer: TimerUtils.newTimer() };
    this.packs.set(itemId, pack);
    for (let i = 0; i < 2; i++) {
      const lurker: Lurker = {
        unit: undefined,
        buried: true,
        ethereal: false,
        wait: 0,
      };
      this.summon(vehicle.unit, owner, lurker, i * 180);
      pack.lurkers.push(lurker);
    }

    pack.timer.start(0.25, true, () => {
      const hero = vehicle.unit;
      pack.lurkers.forEach((lurker, i) => {
        lurker.wait -= 0.25;
        const wolf = lurker.unit;
        if (wolf == null || !wolf.isAlive()) {
          if (lurker.unit != null) {
            // It fell: back in 10 seconds
            lurker.unit = undefined;
            lurker.wait = 10;
            hero.startAbilityCooldown(
              weaponDummyAbilityIds[weaponIndex],
              this.cooldown,
            );
          }
          if (lurker.wait <= 0) this.summon(hero, owner, lurker, i * 180);
          return;
        }

        if (wolf.typeId == this.etherealUnitTypeId) {
          if (!lurker.ethereal) {
            lurker.ethereal = true;
            lurker.buried = false;
            wolf.show = true;
            hero.startAbilityCooldown(
              weaponDummyAbilityIds[weaponIndex],
              this.cooldown,
            );
          }
          return;
        }
        if (lurker.ethereal) {
          // A Spirit Wolf again
          lurker.ethereal = false;
          lurker.wait = 6;
        }

        const far = (wolf.x - hero.x) ** 2 + (wolf.y - hero.y) ** 2 > 800 * 800;
        if (!lurker.buried) {
          if (far) wolf.issueOrderAt(OrderId.Attack, hero.x, hero.y);
          if (lurker.wait > 0) return;
          this.burrow(wolf, lurker);
          return;
        }
        if (far) {
          this.bury(hero, wolf, i * 180);
          return;
        }
        if (lurker.wait > 0) return;
        if (!this.near(wolf.x, wolf.y, owner)) return;
        this.burst(hero, owner, wolf, lurker);
      });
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
    for (const lurker of pack.lurkers) {
      if (lurker.unit != null && lurker.unit.isAlive()) lurker.unit.kill();
    }
  }

  private summon(hero: Unit, owner: MapPlayer, lurker: Lurker, angle: number) {
    const wolf = Unit.create(owner, this.wolfUnitTypeId, hero.x, hero.y);
    lurker.unit = wolf;
    this.bury(hero, wolf, angle);
    lurker.buried = true;
    lurker.ethereal = false;
    lurker.wait = 1;
  }

  // Hidden in the ground 150 from the hero
  private bury(hero: Unit, wolf: Unit, angle: number) {
    const radians = ((angle + GetRandomReal(-30, 30)) * Math.PI) / 180;
    wolf.show = false;
    wolf.setPosition(
      hero.x + 150 * Math.cos(radians),
      hero.y + 150 * Math.sin(radians),
    );
  }

  private burrow(wolf: Unit, lurker: Lurker) {
    Effect.create(
      "Objects/Spawnmodels/Undead/ImpaleTargetDust/ImpaleTargetDust.mdl",
      wolf.x,
      wolf.y,
    ).destroy();
    wolf.issueImmediateOrder(OrderId.Stop);
    wolf.show = false;
    lurker.buried = true;
    lurker.wait = 1;
  }

  private burst(hero: Unit, owner: MapPlayer, wolf: Unit, lurker: Lurker) {
    wolf.show = true;
    lurker.buried = false;
    lurker.wait = 6;
    Effect.create(
      "Objects/Spawnmodels/Undead/ImpaleTargetDust/ImpaleTargetDust.mdl",
      wolf.x,
      wolf.y,
    ).destroy();
    Effect.create(
      "Abilities/Spells/Orc/FeralSpirit/feralspirittarget.mdl",
      wolf.x,
      wolf.y,
    ).destroy();
    const at = Point.create(wolf.x, wolf.y);
    const grp = Group.fromRange(250, at);
    grp.for((u) => {
      if (!this.isPrey(u, owner)) return;

      hero.damageTarget(
        u.handle,
        180,
        false,
        false,
        ATTACK_TYPE_NORMAL,
        DAMAGE_TYPE_MAGIC,
        WEAPON_TYPE_WHOKNOWS,
      );
      if (u.isAlive()) StunUtils.stunUnit(u.handle, 1);
    });
    grp.destroy();
    at.destroy();
  }

  private near(x: number, y: number, owner: MapPlayer): boolean {
    let found = false;
    const at = Point.create(x, y);
    const grp = Group.fromRange(250, at);
    grp.for((u) => {
      if (!found && this.isPrey(u, owner)) found = true;
    });
    grp.destroy();
    at.destroy();
    return found;
  }

  private isPrey(u: Unit, owner: MapPlayer): boolean {
    if (!u.isAlive()) return false;
    if (!u.isEnemy(owner)) return false;
    if (u.isUnitType(UNIT_TYPE_STRUCTURE)) return false;
    if (u.isUnitType(UNIT_TYPE_FLYING)) return false;
    return true;
  }
}
