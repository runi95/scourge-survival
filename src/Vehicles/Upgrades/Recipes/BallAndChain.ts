import { Effect, Item, MapPlayer, Point, Timer, Unit } from "w3ts";
import { TimerUtils } from "../../../Utility/TimerUtils";
import { Vehicle } from "../../Vehicle";
import { weaponDummyAbilityIds } from "../../../Utility/WeaponDummyAbilityIds";
import { WeaponUpgradeRecipe } from "../../WeaponUpgradeRecipe";
import { Group } from "../../../Utility/Group";

interface Chain {
  enemy: Unit;
  rope: lightning;
}

interface Stake {
  unit: Unit;
  // Seconds until it is armed, then (sprung) until its chains come off
  wait: number;
  sprung: boolean;
  chains: Chain[];
}

interface Stakes {
  stakes: Stake[];
  timers: Timer[];
  ticks: number;
}

// Every 3 seconds a stake (n01B, 30 s) under the hero, up to 4 unsprung (the
// oldest goes), armed 2 s later. An enemy ground unit within 175 of an armed
// stake springs it: up to 6 enemy ground units within 250 of it take 120 and
// are chained to it for 6 s. A chained enemy can't get more than 300 from its
// stake, and takes 30 twice a second while it strains at the end of its chain
// (280 or more from the stake)
export class BallAndChain extends WeaponUpgradeRecipe {
  public readonly cooldown = 3;
  public readonly itemTypeId = FourCC("I09M");
  public readonly merchantItemTypeId = FourCC("I09N");
  public readonly recipe: number[] = [FourCC("I003"), FourCC("I05G")];

  private readonly sets = new Map<number, Stakes>();
  private readonly stakeUnitId: number = FourCC("n01B");
  // Every chained enemy, so no enemy wears two chains
  private readonly chained = new Set<Unit>();

  public onAcquire(
    vehicle: Vehicle,
    owner: MapPlayer,
    _item: Item,
    itemId: number,
    weaponIndex: number,
  ): void {
    const set: Stakes = { stakes: [], timers: [], ticks: 0 };
    this.sets.set(itemId, set);

    const place = TimerUtils.newTimer();
    place.start(this.cooldown, true, () => {
      const hero = vehicle.unit;
      hero.startAbilityCooldown(
        weaponDummyAbilityIds[weaponIndex],
        this.cooldown,
      );
      const unsprung = set.stakes.filter((stake) => !stake.sprung);
      if (unsprung.length >= 4) this.pull(set, unsprung[0]);
      set.stakes.push({
        unit: Unit.create(owner, this.stakeUnitId, hero.x, hero.y),
        wait: 2,
        sprung: false,
        chains: [],
      });
    });

    const watch = TimerUtils.newTimer();
    watch.start(0.1, true, () => {
      const hero = vehicle.unit;
      set.ticks++;
      for (let i = set.stakes.length - 1; i >= 0; i--) {
        const stake = set.stakes[i];
        stake.wait -= 0.1;
        if (!stake.sprung) {
          // Unsprung stakes go after 30 s (2 s arming + 28)
          if (stake.wait <= -28) this.pull(set, stake);
          else if (stake.wait <= 0) this.spring(hero, owner, stake);
          continue;
        }
        if (stake.wait <= 0) {
          this.pull(set, stake);
          continue;
        }
        this.hold(hero, stake, set.ticks % 5 == 0);
      }
    });
    set.timers.push(place, watch);
  }

  public onDrop(
    _vehicle: Vehicle,
    _owner: MapPlayer,
    _item: Item,
    itemId: number,
    _weaponIndex: number,
  ): void {
    const set = this.sets.get(itemId);
    this.sets.delete(itemId);
    if (set == null) return;
    for (const t of set.timers) TimerUtils.releaseTimer(t);
    for (const stake of [...set.stakes]) this.pull(set, stake);
  }

  // Takes the stake and its chains away
  private pull(set: Stakes, stake: Stake) {
    for (const chain of stake.chains) {
      DestroyLightning(chain.rope);
      this.chained.delete(chain.enemy);
    }
    stake.chains = [];
    stake.unit.destroy();
    const i = set.stakes.indexOf(stake);
    if (i >= 0) set.stakes.splice(i, 1);
  }

  private spring(hero: Unit, owner: MapPlayer, stake: Stake) {
    const sx = stake.unit.x;
    const sy = stake.unit.y;
    const near: Unit[] = [];
    let stepped = false;
    const at = Point.create(sx, sy);
    const grp = Group.fromRange(250, at);
    grp.for((u) => {
      if (!u.isAlive()) return;
      if (!u.isEnemy(owner)) return;
      if (u.isUnitType(UNIT_TYPE_STRUCTURE)) return;
      if (u.isUnitType(UNIT_TYPE_FLYING)) return;
      if (this.chained.has(u)) return;

      near.push(u);
      if ((u.x - sx) ** 2 + (u.y - sy) ** 2 <= 30625) stepped = true;
    });
    grp.destroy();
    at.destroy();
    if (!stepped) return;

    stake.sprung = true;
    stake.wait = 6;
    Effect.create(
      "Abilities/Spells/Orc/Ensnare/ensnareTarget.mdl",
      sx,
      sy,
    ).destroy();
    for (const u of near.slice(0, 6)) {
      this.chained.add(u);
      stake.chains.push({
        enemy: u,
        rope: AddLightningEx("LEAS", false, sx, sy, 20, u.x, u.y, 50),
      });
      hero.damageTarget(
        u.handle,
        120,
        false,
        false,
        ATTACK_TYPE_NORMAL,
        DAMAGE_TYPE_MAGIC,
        WEAPON_TYPE_WHOKNOWS,
      );
    }
  }

  private hold(hero: Unit, stake: Stake, strain: boolean) {
    const sx = stake.unit.x;
    const sy = stake.unit.y;
    for (let i = stake.chains.length - 1; i >= 0; i--) {
      const { enemy, rope } = stake.chains[i];
      if (!enemy.isAlive()) {
        DestroyLightning(rope);
        this.chained.delete(enemy);
        stake.chains.splice(i, 1);
        continue;
      }
      const dx = enemy.x - sx;
      const dy = enemy.y - sy;
      const d = Math.sqrt(dx * dx + dy * dy);
      if (d > 300) {
        enemy.x = sx + (300 * dx) / d;
        enemy.y = sy + (300 * dy) / d;
      }
      MoveLightningEx(rope, false, sx, sy, 20, enemy.x, enemy.y, 50);
      if (!strain || d < 280) continue;
      hero.damageTarget(
        enemy.handle,
        30,
        false,
        false,
        ATTACK_TYPE_NORMAL,
        DAMAGE_TYPE_MAGIC,
        WEAPON_TYPE_WHOKNOWS,
      );
    }
  }
}
