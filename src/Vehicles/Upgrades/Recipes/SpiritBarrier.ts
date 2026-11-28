import { Effect, Item, MapPlayer, Point, Timer, Unit } from "w3ts";
import { TimerUtils } from "../../../Utility/TimerUtils";
import { Vehicle } from "../../Vehicle";
import { Globals } from "../../../Utility/Globals";
import { weaponDummyAbilityIds } from "../../../Utility/WeaponDummyAbilityIds";
import { WeaponUpgradeRecipe } from "../../WeaponUpgradeRecipe";
import { Group } from "../../../Utility/Group";
import { RandomNumberGenerator } from "../../../Utility/RandomNumberGenerator";
import {
  SpiritBarrierDamageEvent,
  SpiritBarrierState,
} from "../../../Utility/DamageEngine/DamageEvents/SpiritBarrierDamageEvent";

interface Held {
  barrier: SpiritBarrierState;
  heroId: number;
  timer: Timer;
}

// A barrier of up to 999 (the item's charges) takes the damage scourge units
// deal to the hero (SpiritBarrierDamageEvent). Every 100 it soaks up goes
// out as a thin arc of lightning (75) at an enemy within 600 of the hero.
// When it breaks it bursts (250 and a purge to every enemy within 400) and is
// whole again once its cooldown is over, hit or not. A damaged one mends 40 a
// second once nothing has hurt the hero for 5 s
export class SpiritBarrier extends WeaponUpgradeRecipe {
  public readonly cooldown = 12;
  public readonly itemTypeId = FourCC("I0GO");
  public readonly merchantItemTypeId = FourCC("I0GP");
  public readonly recipe: number[] = [FourCC("I0F6"), FourCC("I0GA")];

  private readonly held = new Map<number, Held>();
  // The bubble round each hero with a barrier left, by the hero's handle id
  private readonly bubbles = new Map<number, Effect>();
  private readonly dummyUnitId: number = FourCC("u000");
  private readonly purgeAbilityId: number = FourCC("A071");

  public onAcquire(
    vehicle: Vehicle,
    owner: MapPlayer,
    item: Item,
    itemId: number,
    weaponIndex: number,
  ): void {
    const heroId = vehicle.unit.id;
    // What was left of it at a drop (the item's user data, + 1; a new item's
    // 0). One dropped broken is whole: WeaponUpgradeSystem has waited out the
    // rest of its cooldown before this
    const kept = item.userData - 1;
    const barrier: SpiritBarrierState = {
      life: kept > 0 ? kept : 999,
      calm: 5,
      broken: false,
      stored: 0,
    };
    const barriers = SpiritBarrierDamageEvent.BARRIERS.get(heroId) ?? [];
    barriers.push(barrier);
    SpiritBarrierDamageEvent.BARRIERS.set(heroId, barriers);
    item.charges = Math.ceil(barrier.life);

    // Ticks until a broken barrier is whole again
    let recharge = 0;
    const timer = TimerUtils.newTimer();
    this.held.set(itemId, { barrier, heroId, timer });
    timer.start(0.1, true, () => {
      const hero = vehicle.unit;
      if (barrier.broken) {
        barrier.broken = false;
        this.burst(hero, owner);
        recharge = Math.round(this.cooldown / 0.1);
        hero.startAbilityCooldown(
          weaponDummyAbilityIds[weaponIndex],
          this.cooldown,
        );
      }
      while (barrier.stored >= 100) {
        barrier.stored -= 100;
        this.arc(hero, owner);
      }

      if (recharge > 0) {
        recharge--;
        if (recharge === 0) barrier.life = 999;
      } else {
        // (calm is 0.1 on the tick after a blow, so the wait is over once it
        // is past 5; half a tick more for the sums' rounding)
        barrier.calm += 0.1;
        if (barrier.calm > 5.05 && barrier.life < 999) {
          barrier.life = Math.min(999, barrier.life + 4);
        }
      }

      const shown = Math.ceil(barrier.life);
      if (item.charges !== shown) item.charges = shown;
      this.showBubble(hero, heroId);
    });
    this.showBubble(vehicle.unit, heroId);
  }

  public onDrop(
    vehicle: Vehicle,
    owner: MapPlayer,
    item: Item,
    itemId: number,
    weaponIndex: number,
  ): void {
    const held = this.held.get(itemId);
    if (held == null) return;
    this.held.delete(itemId);
    TimerUtils.releaseTimer(held.timer);
    const { barrier } = held;
    // Broken since the last tick: it bursts, and its cooldown goes on the
    // icon for WeaponUpgradeSystem to keep through the drop
    if (barrier.broken) {
      barrier.broken = false;
      this.burst(vehicle.unit, owner);
      vehicle.unit.startAbilityCooldown(
        weaponDummyAbilityIds[weaponIndex],
        this.cooldown,
      );
    }
    item.userData = Math.ceil(barrier.life) + 1;

    const barriers = SpiritBarrierDamageEvent.BARRIERS.get(held.heroId);
    if (barriers == null) return;
    const i = barriers.indexOf(held.barrier);
    if (i >= 0) barriers.splice(i, 1);
    if (barriers.length === 0) {
      SpiritBarrierDamageEvent.BARRIERS.delete(held.heroId);
    }
    this.showBubble(vehicle.unit, held.heroId);
  }

  // The bubble while the hero's barriers have anything left, as clear as
  // they are strong. SpiritBarrier.mdx is Mana Shield's caster art with a
  // Death sequence (the game's has none, so a destroyed one stood on): gone
  // as soon as it is destroyed
  private showBubble(hero: Unit, heroId: number): void {
    let life = 0;
    for (const b of SpiritBarrierDamageEvent.BARRIERS.get(heroId) ?? []) {
      life += b.life;
    }
    let bubble = this.bubbles.get(heroId);
    if (life <= 0) {
      if (bubble == null) return;
      this.bubbles.delete(heroId);
      bubble.destroy();
      return;
    }

    if (bubble == null) {
      bubble = Effect.createAttachment(
        "war3mapImported/SpiritBarrier.mdx",
        hero,
        "origin",
      );
      this.bubbles.set(heroId, bubble);
    }
    bubble.setAlpha(Math.round(70 + 185 * Math.min(1, life / 999)));
  }

  // The lightning in a broken barrier bursts out at every enemy around the
  // hero
  private burst(hero: Unit, owner: MapPlayer): void {
    const { x, y } = hero;
    Effect.create(
      "Abilities/Spells/Other/Monsoon/MonsoonBoltTarget.mdl",
      x,
      y,
    ).destroy();

    const enemies = this.enemiesAround(hero, owner, 400);
    const at = Point.create(x, y);
    const z = at.z + hero.getflyHeight() + 60;

    const arcs: lightning[] = [];
    for (const u of enemies) {
      at.setPosition(u.x, u.y);
      arcs.push(
        AddLightningEx(
          "CLPB",
          false,
          x,
          y,
          z,
          u.x,
          u.y,
          at.z + u.getflyHeight() + 60,
        ),
      );
      Effect.createAttachment(
        "Abilities/Weapons/Bolt/BoltImpact.mdl",
        u,
        "origin",
      ).destroy();
      hero.damageTarget(
        u.handle,
        200,
        false,
        false,
        ATTACK_TYPE_NORMAL,
        DAMAGE_TYPE_MAGIC,
        WEAPON_TYPE_WHOKNOWS,
      );
      if (!u.isAlive()) continue;

      const dummy = Unit.create(owner, this.dummyUnitId, x, y);
      dummy.applyTimedLife(Globals.TIMED_LIFE_BUFF_ID, 1);
      dummy.addAbility(this.purgeAbilityId);
      dummy.issueTargetOrder("purge", u);
    }
    at.destroy();

    const fade = TimerUtils.newTimer();
    fade.start(0.4, false, () => {
      TimerUtils.releaseTimer(fade);
      for (const arc of arcs) DestroyLightning(arc);
    });
  }

  // A thin arc of the lightning the barrier soaked up: 75 to a random
  // visible enemy unit within 600 of the hero
  private arc(hero: Unit, owner: MapPlayer): void {
    const enemies = this.enemiesAround(hero, owner, 600);
    if (enemies.length === 0) return;
    const target = enemies[RandomNumberGenerator.random(0, enemies.length - 1)];

    const at = Point.create(hero.x, hero.y);
    const z = at.z + hero.getflyHeight() + 60;
    at.setPosition(target.x, target.y);
    const arc = AddLightningEx(
      "CLSB",
      false,
      hero.x,
      hero.y,
      z,
      target.x,
      target.y,
      at.z + target.getflyHeight() + 60,
    );
    at.destroy();
    Effect.createAttachment(
      "Abilities/Weapons/Bolt/BoltImpact.mdl",
      target,
      "origin",
    ).destroy();
    hero.damageTarget(
      target.handle,
      75,
      false,
      false,
      ATTACK_TYPE_NORMAL,
      DAMAGE_TYPE_MAGIC,
      WEAPON_TYPE_WHOKNOWS,
    );

    const fade = TimerUtils.newTimer();
    fade.start(0.25, false, () => {
      TimerUtils.releaseTimer(fade);
      DestroyLightning(arc);
    });
  }

  // The visible enemy units within range of the hero
  private enemiesAround(hero: Unit, owner: MapPlayer, range: number): Unit[] {
    const enemies: Unit[] = [];
    const at = Point.create(hero.x, hero.y);
    const grp = Group.fromRange(range, at);
    grp.for((u) => {
      if (!u.isAlive()) return;
      if (!u.isVisible(owner)) return;
      if (!u.isEnemy(owner)) return;
      if (u.isUnitType(UNIT_TYPE_STRUCTURE)) return;

      enemies.push(u);
    });
    grp.destroy();
    at.destroy();
    return enemies;
  }
}
