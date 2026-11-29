import { Effect, Item, MapPlayer, Timer, Unit } from "w3ts";
import { TimerUtils } from "../../../Utility/TimerUtils";
import { Vehicle } from "../../Vehicle";
import { weaponDummyAbilityIds } from "../../../Utility/WeaponDummyAbilityIds";
import { WeaponUpgradeRecipe } from "../../WeaponUpgradeRecipe";

interface Post {
  unit: Unit | undefined;
  // Seconds until a fallen one is back
  back: number;
  timer: Timer;
}

// A Ranger (e00A) fights by the hero for as long as the item is held, a fallen
// one back 10 s later. Like the Quilbeasts, it runs back to the hero once more
// than 600 from it, and walks back to it fighting when idle more than 300 away
export class Ranger extends WeaponUpgradeRecipe {
  public readonly cooldown = 10;
  public readonly itemTypeId = FourCC("I0F0");
  public readonly merchantItemTypeId = FourCC("I0F1");
  public readonly recipe: number[] = [FourCC("I04P"), FourCC("I05N")];

  private readonly posts = new Map<number, Post>();
  private readonly rangerUnitTypeId: number = FourCC("e00A");

  public onAcquire(
    vehicle: Vehicle,
    owner: MapPlayer,
    _item: Item,
    itemId: number,
    weaponIndex: number,
  ): void {
    const post: Post = {
      unit: undefined,
      back: 0,
      timer: TimerUtils.newTimer(),
    };
    this.posts.set(itemId, post);

    const tick = () => {
      const hero = vehicle.unit;
      const { unit } = post;
      if (unit == null || !unit.isAlive()) {
        if (unit != null) {
          post.unit = undefined;
          post.back = this.cooldown;
          hero.startAbilityCooldown(
            weaponDummyAbilityIds[weaponIndex],
            this.cooldown,
          );
          // (counted down from the next tick: back as the icon's cooldown
          // ends)
          return;
        }
        post.back -= 0.5;
        if (post.back <= 0) this.summon(hero, owner, post);
        return;
      }

      const dx = unit.x - hero.x;
      const dy = unit.y - hero.y;
      if (dx * dx + dy * dy > 360000) {
        unit.issueOrderAt("move", hero.x, hero.y);
      } else if (unit.currentOrder == 0 && dx * dx + dy * dy > 90000) {
        unit.issueOrderAt("attack", hero.x, hero.y);
      }
    };
    tick();
    post.timer.start(0.5, true, tick);
  }

  public onDrop(
    vehicle: Vehicle,
    _owner: MapPlayer,
    _item: Item,
    itemId: number,
    weaponIndex: number,
  ): void {
    const post = this.posts.get(itemId);
    this.posts.delete(itemId);
    if (post == null) return;
    TimerUtils.releaseTimer(post.timer);
    const { unit } = post;
    if (unit != null && unit.isAlive()) unit.kill();
    // Fallen since the last tick: its 10 s on the icon, as the tick would have
    // put it, to be kept through the drop
    else if (unit != null) {
      vehicle.unit.startAbilityCooldown(
        weaponDummyAbilityIds[weaponIndex],
        this.cooldown,
      );
    }
  }

  private summon(hero: Unit, owner: MapPlayer, post: Post) {
    const x = hero.x + 150;
    const { y } = hero;
    Effect.create(
      "Abilities/Spells/NightElf/EntanglingRoots/EntanglingRootsTarget.mdl",
      x,
      y,
    ).destroy();
    post.unit = Unit.create(owner, this.rangerUnitTypeId, x, y, hero.facing);
  }
}
