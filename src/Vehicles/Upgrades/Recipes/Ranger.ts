import { Effect, Item, MapPlayer, Timer, Unit } from "w3ts";
import { TimerUtils } from "../../../Utility/TimerUtils";
import { Vehicle } from "../../Vehicle";
import { weaponDummyAbilityIds } from "../../../Utility/WeaponDummyAbilityIds";
import { WeaponUpgradeRecipe } from "../../WeaponUpgradeRecipe";

interface Post {
  unit: Unit | undefined;
  back: number;
  timer: Timer;
}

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
          // Counted from the next tick, so it ends with the icon's cooldown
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
    // Fell since the last tick: its wait goes on the icon to last through the drop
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
