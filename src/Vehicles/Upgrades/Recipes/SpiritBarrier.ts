import { Effect, Item, MapPlayer, Point, Timer, Unit } from "w3ts";
import { TimerUtils } from "../../../Utility/TimerUtils";
import { Vehicle } from "../../Vehicle";
import { Globals } from "../../../Utility/Globals";
import { weaponDummyAbilityIds } from "../../../Utility/WeaponDummyAbilityIds";
import { WeaponUpgradeRecipe } from "../../WeaponUpgradeRecipe";
import { Group } from "../../../Utility/Group";
import {
  SpiritBarrierDamageEvent,
  SpiritBarrierState,
} from "../../../Utility/DamageEngine/DamageEvents/SpiritBarrierDamageEvent";

interface Held {
  barrier: SpiritBarrierState;
  heroId: number;
  timer: Timer;
}

// Orb of Lightning + Healing Ward: a barrier of 500 for as long as the item is
// held, shown as its charges, that takes the damage scourge units deal to the
// hero (SpiritBarrierDamageEvent). Barriers stack: the one held longest takes
// the blows, the next one once it has broken. A blow that breaks one sets off
// its burst (looked for every 0.1 s): Monsoon's bolt on the hero and a chain
// lightning arc from it to every visible enemy unit within 400, air and
// ground, each taking 250 and purged by a dummy (A071, the Shaman's Purge as
// Orb of Lightning has it: held for 1 s, slowed for 3 s more). Once no
// scourge unit has hurt the hero for 5 s (the item's cooldown shows the wait
// while it is damaged), a damaged barrier mends 20 a second until it is
// whole. Dropped and picked up again, it keeps what was left of it (in the
// item's user data, + 1)
export class SpiritBarrier extends WeaponUpgradeRecipe {
  public readonly cooldown = 5;
  public readonly itemTypeId = FourCC("I0GO");
  public readonly merchantItemTypeId = FourCC("I0GP");
  public readonly recipe: number[] = [FourCC("I0F6"), FourCC("I0GA")];

  private readonly held = new Map<number, Held>();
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
    const kept = item.userData;
    const barrier: SpiritBarrierState = {
      life: kept > 0 ? kept - 1 : 500,
      calm: 0,
      broken: false,
    };
    const barriers = SpiritBarrierDamageEvent.BARRIERS.get(heroId) ?? [];
    barriers.push(barrier);
    SpiritBarrierDamageEvent.BARRIERS.set(heroId, barriers);
    item.charges = Math.ceil(barrier.life);

    const timer = TimerUtils.newTimer();
    this.held.set(itemId, { barrier, heroId, timer });
    timer.start(0.1, true, () => {
      const hero = vehicle.unit;
      if (barrier.broken) {
        barrier.broken = false;
        this.burst(hero, owner);
      }

      // Hurt since the last look: the mending waits 5 s from now
      if (barrier.calm === 0 && barrier.life < 500) {
        hero.startAbilityCooldown(weaponDummyAbilityIds[weaponIndex], 5);
      }
      barrier.calm += 0.1;
      if (barrier.calm >= 5 && barrier.life < 500) {
        barrier.life = Math.min(500, barrier.life + 2);
      }

      const shown = Math.ceil(barrier.life);
      if (item.charges !== shown) item.charges = shown;
    });
  }

  public onDrop(
    _vehicle: Vehicle,
    _owner: MapPlayer,
    item: Item,
    itemId: number,
    _weaponIndex: number,
  ): void {
    const held = this.held.get(itemId);
    if (held == null) return;
    this.held.delete(itemId);
    TimerUtils.releaseTimer(held.timer);
    item.userData = Math.ceil(held.barrier.life) + 1;

    const barriers = SpiritBarrierDamageEvent.BARRIERS.get(held.heroId);
    if (barriers == null) return;
    const i = barriers.indexOf(held.barrier);
    if (i >= 0) barriers.splice(i, 1);
    if (barriers.length === 0) {
      SpiritBarrierDamageEvent.BARRIERS.delete(held.heroId);
    }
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

    const enemies: Unit[] = [];
    const at = Point.create(x, y);
    const z = at.z + hero.getflyHeight() + 60;
    const grp = Group.fromRange(400, at);
    grp.for((u) => {
      if (!u.isAlive()) return;
      if (!u.isVisible(owner)) return;
      if (!u.isEnemy(owner)) return;
      if (u.isUnitType(UNIT_TYPE_STRUCTURE)) return;

      enemies.push(u);
    });
    grp.destroy();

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
        250,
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
}
