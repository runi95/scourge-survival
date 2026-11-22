import { Effect, Item, MapPlayer, Timer, Unit } from "w3ts";
import { Vehicle } from "../../Vehicle";
import { TimerUtils } from "../../../Utility/TimerUtils";
import { RandomNumberGenerator } from "../../../Utility/RandomNumberGenerator";
import { WeaponUpgradeRecipe } from "../../WeaponUpgradeRecipe";
import { weaponDummyAbilityIds } from "../../../Utility/WeaponDummyAbilityIds";
import { Globals } from "../../../Utility/Globals";
import { Group } from "../../../Utility/Group";

const MULT = Math.PI / 180;

interface Ritual {
  timer: Timer;
  // The pentagram being drawn, and its timer (the summon, then its end)
  circle: Effect | undefined;
  step: Timer | undefined;
  infernals: Unit[];
}

// On purchase and every 60 s a pentagram (war3mapImported/Pentagram.mdx) is
// drawn under the enemy ground unit within 900 of the hero with the most enemy
// ground units within 250 of it (the Inferno's aim), or 200 from the hero in
// a random direction when there is none. 5.2 s later, when it lights up and
// plays the Dark Portal's summon, a Greater Infernal (n027: the Inferno's n024
// at 1.6 scale, 4000 life, 101 - 112 chaos, A06I burning 50 a second within
// 350) rises in its middle and fights for 60 s. The pentagram fades once the
// summon is over, 7.8 s in. Dropping the item stops a ritual in progress and
// kills its Greater Infernals
export class SummoningRitual extends WeaponUpgradeRecipe {
  public readonly cooldown = 60;
  public readonly itemTypeId = FourCC("I0FM");
  public readonly merchantItemTypeId = FourCC("I0FN");
  public readonly recipe: number[] = [FourCC("I06U"), FourCC("I06U")];

  private readonly rituals = new Map<number, Ritual>();
  private readonly infernalUnitTypeId: number = FourCC("n027");

  public onAcquire(
    vehicle: Vehicle,
    owner: MapPlayer,
    _item: Item,
    itemId: number,
    weaponIndex: number,
  ): void {
    const ritual: Ritual = {
      timer: TimerUtils.newTimer(),
      circle: undefined,
      step: undefined,
      infernals: [],
    };
    this.rituals.set(itemId, ritual);

    const begin = () => {
      const hero = vehicle.unit;
      hero.startAbilityCooldown(
        weaponDummyAbilityIds[weaponIndex],
        this.cooldown,
      );
      this.finish(ritual);
      ritual.infernals = ritual.infernals.filter((u) => u.isAlive());

      const [x, y] = this.aim(hero, owner);
      ritual.circle = Effect.create("war3mapImported/Pentagram.mdx", x, y);
      const step = TimerUtils.newTimer();
      ritual.step = step;
      step.start(5.2, false, () => {
        const infernal = Unit.create(owner, this.infernalUnitTypeId, x, y, 270);
        infernal.setAnimation("birth");
        infernal.queueAnimation("stand");
        infernal.applyTimedLife(Globals.TIMED_LIFE_BUFF_ID, 60);
        ritual.infernals.push(infernal);
        step.start(2.6, false, () => this.finish(ritual));
      });
    };
    ritual.timer.start(this.cooldown, true, begin);
    begin();
  }

  public onDrop(
    _vehicle: Vehicle,
    _owner: MapPlayer,
    _item: Item,
    itemId: number,
    _weaponIndex: number,
  ): void {
    const ritual = this.rituals.get(itemId);
    this.rituals.delete(itemId);
    if (ritual == null) return;
    TimerUtils.releaseTimer(ritual.timer);
    this.finish(ritual);
    for (const infernal of ritual.infernals) {
      if (infernal.isAlive()) infernal.kill();
    }
  }

  // The pentagram fades (its Death) and its timer stops
  private finish(ritual: Ritual): void {
    if (ritual.step != null) {
      TimerUtils.releaseTimer(ritual.step);
      ritual.step = undefined;
    }
    ritual.circle?.destroy();
    ritual.circle = undefined;
  }

  // The enemy ground unit within 900 with the most enemy ground units within
  // 250 of it, or a spot 200 from the hero when there is none
  private aim(hero: Unit, owner: MapPlayer): [number, number] {
    const enemies: Unit[] = [];
    const grp = Group.fromRange(900, hero.point);
    grp.for((u) => {
      if (!u.isAlive()) return;
      if (!u.isVisible(owner)) return;
      if (!u.isEnemy(owner)) return;
      if (u.isUnitType(UNIT_TYPE_STRUCTURE)) return;
      if (u.isUnitType(UNIT_TYPE_FLYING)) return;

      enemies.push(u);
    });
    grp.destroy();

    if (enemies.length === 0) {
      const radians = RandomNumberGenerator.random(0, 359) * MULT;
      return [
        hero.x + 200 * Math.cos(radians),
        hero.y + 200 * Math.sin(radians),
      ];
    }

    let target = enemies[0];
    let most = 0;
    for (const u of enemies) {
      let around = 0;
      for (const v of enemies) {
        const dx = v.x - u.x;
        const dy = v.y - u.y;
        if (dx * dx + dy * dy <= 250 * 250) around++;
      }
      if (around > most) {
        target = u;
        most = around;
      }
    }
    return [target.x, target.y];
  }
}
