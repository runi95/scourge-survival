import { Effect, Item, MapPlayer, Timer, Trigger, Unit } from "w3ts";
import { TimerUtils } from "../../../Utility/TimerUtils";
import { Vehicle } from "../../Vehicle";
import { Globals } from "../../../Utility/Globals";
import { SkeletonWarriors } from "../../../Utility/SkeletonWarriors";
import { weaponDummyAbilityIds } from "../../../Utility/WeaponDummyAbilityIds";
import { WeaponUpgradeRecipe } from "../../WeaponUpgradeRecipe";
import { Group } from "../../../Utility/Group";

const MULT = Math.PI / 180;

interface Grave {
  item: Item;
  owner: MapPlayer;
  skeletons: Unit[];
  timer: Timer;
}

// The item's charges are its stacks, 1 to start with. Every enemy killed by
// one of the player's units adds a stack, up to 3. Every 5 seconds as many
// Skeleton Warriors (u01A: 300 life, 20 s) as there are stacks rise around
// the hero, and the stacks go back to 1
export class Uprising extends WeaponUpgradeRecipe {
  public readonly cooldown = 9;
  public readonly itemTypeId = FourCC("I0A4");
  public readonly merchantItemTypeId = FourCC("I0A5");
  public readonly recipe: number[] = [FourCC("I05K"), FourCC("I00O")];

  private readonly graves = new Map<number, Grave>();

  public onInitialize(): void {
    const trig = Trigger.create();
    trig.registerAnyUnitEvent(EVENT_PLAYER_UNIT_DEATH);
    trig.addAction(() => {
      const killer = GetKillingUnit();
      if (killer == null) return;
      const killerOwner = GetPlayerId(GetOwningPlayer(killer));
      const dying = GetTriggerUnit();
      this.graves.forEach((grave) => {
        if (grave.owner.id !== killerOwner) return;
        if (!IsUnitEnemy(dying, grave.owner.handle)) return;
        if (grave.item.charges < 3) grave.item.charges += 1;
      });
    });
  }

  public onAcquire(
    vehicle: Vehicle,
    owner: MapPlayer,
    item: Item,
    itemId: number,
    weaponIndex: number,
  ): void {
    item.charges = 1;
    const grave: Grave = {
      item,
      owner,
      skeletons: [],
      timer: TimerUtils.newTimer(),
    };
    this.graves.set(itemId, grave);

    const rise = () => {
      const hero = vehicle.unit;
      hero.startAbilityCooldown(
        weaponDummyAbilityIds[weaponIndex],
        this.cooldown,
      );
      const count = Math.max(1, item.charges);
      item.charges = 1;
      grave.skeletons = grave.skeletons.filter((s) => s.isAlive());
      // Side by side on the nearest enemy's side (or behind the hero), so they
      // never box the hero in
      const center = this.nearestEnemyAngle(hero, owner) ?? hero.facing + 180;
      for (let i = 0; i < count; i++) {
        const radians = (center + 35 * (i - (count - 1) / 2)) * MULT;
        const x = hero.x + 150 * Math.cos(radians);
        const y = hero.y + 150 * Math.sin(radians);
        Effect.create(
          "Abilities/Spells/Undead/RaiseSkeletonWarrior/RaiseSkeleton.mdl",
          x,
          y,
        ).destroy();
        const skeleton = SkeletonWarriors.create(owner, x, y, radians / MULT);
        skeleton.applyTimedLife(Globals.TIMED_LIFE_BUFF_ID, 20);
        skeleton.setAnimation("birth");
        skeleton.queueAnimation("stand");
        grave.skeletons.push(skeleton);
      }
    };
    grave.timer.start(this.cooldown, true, rise);
    rise();
  }

  public onDrop(
    _vehicle: Vehicle,
    _owner: MapPlayer,
    _item: Item,
    itemId: number,
    _weaponIndex: number,
  ): void {
    const grave = this.graves.get(itemId);
    this.graves.delete(itemId);
    if (grave == null) return;
    TimerUtils.releaseTimer(grave.timer);
    for (const skeleton of grave.skeletons) {
      if (skeleton.isAlive()) skeleton.kill();
    }
  }

  // Degrees from the hero to the nearest ground enemy within 1000
  private nearestEnemyAngle(hero: Unit, owner: MapPlayer): number | undefined {
    const at = hero.point;
    const grp = Group.fromRange(1000, at);
    const enemies: Unit[] = [];
    grp.for((u) => {
      if (!u.isAlive()) return;
      if (!u.isVisible(owner)) return;
      if (!u.isEnemy(owner)) return;
      if (u.isUnitType(UNIT_TYPE_STRUCTURE)) return;
      if (u.isUnitType(UNIT_TYPE_FLYING)) return;

      enemies.push(u);
    });
    grp.destroy();
    at.destroy();

    let nearest: Unit | undefined;
    let best = 0;
    for (const u of enemies) {
      const d = (u.x - hero.x) ** 2 + (u.y - hero.y) ** 2;
      if (nearest == null || d < best) {
        nearest = u;
        best = d;
      }
    }
    if (nearest == null) return undefined;
    return Atan2(nearest.y - hero.y, nearest.x - hero.x) / MULT;
  }
}
