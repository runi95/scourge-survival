import { Effect, Item, MapPlayer, Point, Timer, Unit } from "w3ts";
import { TimerUtils } from "../../../Utility/TimerUtils";
import { Vehicle } from "../../Vehicle";
import { Globals } from "../../../Utility/Globals";
import { weaponDummyAbilityIds } from "../../../Utility/WeaponDummyAbilityIds";
import { WeaponUpgradeRecipe } from "../../WeaponUpgradeRecipe";
import { Group } from "../../../Utility/Group";

const MULT = Math.PI / 180;

interface Storm {
  funnel: Effect;
  at: Point;
  // Units fighting for the player at the last count, up to 8
  band: number;
  timers: Timer[];
}

// 2 Treants (e003: 41 - 43, 300 life) next to the hero every 20 seconds, for
// 15 s. A storm stays with the hero's warband for as long as the item is
// held: it drifts 300 a second towards the middle of the hero and every unit
// fighting for its player within 1200 of it (anything that can move, but no
// dummies or hidden units). It grows with the warband: every 0.5 s it
// batters every enemy unit within 225 + 25 per unit fighting for the player
// for 15 + 4 per unit (30 + 8 a second), counting up to 8 units
export class GatheringStorm extends WeaponUpgradeRecipe {
  public readonly cooldown = 20;
  public readonly itemTypeId = FourCC("I0DC");
  public readonly merchantItemTypeId = FourCC("I0DD");
  public readonly recipe: number[] = [FourCC("I05N"), FourCC("I00X")];

  private readonly storms = new Map<number, Storm>();
  private readonly treantUnitId: number = FourCC("e003");
  private readonly locustAbilityId: number = FourCC("Aloc");

  public onAcquire(
    vehicle: Vehicle,
    owner: MapPlayer,
    _item: Item,
    itemId: number,
    weaponIndex: number,
  ): void {
    const hero = vehicle.unit;
    const funnel = Effect.create(
      "Abilities/Spells/Other/Tornado/TornadoElemental.mdl",
      hero.x,
      hero.y,
    );
    const storm: Storm = {
      funnel,
      at: Point.create(hero.x, hero.y),
      band: 0,
      timers: [],
    };
    this.storms.set(itemId, storm);

    const summon = () => {
      hero.startAbilityCooldown(
        weaponDummyAbilityIds[weaponIndex],
        this.cooldown,
      );
      for (const side of [-90, 90]) {
        const radians = (hero.facing + side) * MULT;
        const tx = hero.x + 150 * Math.cos(radians);
        const ty = hero.y + 150 * Math.sin(radians);
        Effect.create(
          "Abilities/Spells/Orc/Treants/feralspirittarget.mdl",
          tx,
          ty,
        ).destroy();
        const treant = Unit.create(
          owner,
          this.treantUnitId,
          tx,
          ty,
          hero.facing,
        );
        treant.applyTimedLife(Globals.TIMED_LIFE_BUFF_ID, 15);
      }
    };
    summon();
    const summons = TimerUtils.newTimer();
    summons.start(this.cooldown, true, summon);

    // Counting the warband and finding its middle
    let tx = hero.x;
    let ty = hero.y;
    const gather = () => {
      let x = hero.x;
      let y = hero.y;
      let count = 0;
      const grp = Group.fromRange(1200, hero.point);
      grp.for((u) => {
        if (u === hero) return;
        if (!u.isAlive()) return;
        if (GetOwningPlayer(u.handle) !== owner.handle) return;
        if (u.isUnitType(UNIT_TYPE_STRUCTURE)) return;
        if (u.isUnitType(UNIT_TYPE_HERO)) return;
        if (!u.show) return;
        if (u.getAbilityLevel(this.locustAbilityId) > 0) return;
        if (u.defaultMoveSpeed <= 0) return;

        x += u.x;
        y += u.y;
        count++;
      });
      grp.destroy();
      tx = x / (count + 1);
      ty = y / (count + 1);
      storm.band = Math.min(8, count);
      storm.funnel.scale = 0.7 + 0.1 * storm.band;
    };
    gather();
    const gathers = TimerUtils.newTimer();
    gathers.start(0.5, true, gather);

    const drifts = TimerUtils.newTimer();
    drifts.start(0.03125, true, () => {
      const dx = tx - storm.at.x;
      const dy = ty - storm.at.y;
      const left = Math.sqrt(dx * dx + dy * dy);
      if (left < 1) return;
      const step = Math.min(1, 9.375 / left);
      storm.at.setPosition(storm.at.x + dx * step, storm.at.y + dy * step);
      storm.funnel.x = storm.at.x;
      storm.funnel.y = storm.at.y;
    });

    const batters = TimerUtils.newTimer();
    batters.start(0.5, true, () => this.batter(hero, owner, storm));
    storm.timers.push(summons, gathers, drifts, batters);
  }

  public onDrop(
    _vehicle: Vehicle,
    _owner: MapPlayer,
    _item: Item,
    itemId: number,
    _weaponIndex: number,
  ): void {
    const storm = this.storms.get(itemId);
    this.storms.delete(itemId);
    if (storm == null) return;
    for (const t of storm.timers) TimerUtils.releaseTimer(t);
    storm.funnel.destroy();
    storm.at.destroy();
  }

  private batter(hero: Unit, owner: MapPlayer, storm: Storm) {
    const grp = Group.fromRange(225 + 25 * storm.band, storm.at);
    grp.for((u) => {
      if (!u.isAlive()) return;
      if (!u.isEnemy(owner)) return;
      if (u.isUnitType(UNIT_TYPE_STRUCTURE)) return;

      hero.damageTarget(
        u.handle,
        15 + 4 * storm.band,
        false,
        false,
        ATTACK_TYPE_NORMAL,
        DAMAGE_TYPE_MAGIC,
        WEAPON_TYPE_WHOKNOWS,
      );
    });
    grp.destroy();
  }
}
