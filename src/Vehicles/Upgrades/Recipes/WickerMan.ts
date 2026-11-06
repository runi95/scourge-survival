import { Effect, Item, MapPlayer, Point, Timer, Unit } from "w3ts";
import { TimerUtils } from "../../../Utility/TimerUtils";
import { Vehicle } from "../../Vehicle";
import { Globals } from "../../../Utility/Globals";
import { weaponDummyAbilityIds } from "../../../Utility/WeaponDummyAbilityIds";
import { WeaponUpgradeRecipe } from "../../WeaponUpgradeRecipe";
import { Group } from "../../../Utility/Group";

interface Effigy {
  figure: Effect;
  flames: Effect | undefined;
  x: number;
  y: number;
  held: Set<Unit>;
  // Seconds it has been weaving, and fires left
  age: number;
  burns: number;
  burn: number;
}

interface Wickers {
  effigies: Effigy[];
  timers: Timer[];
}

// Every 6 seconds a wicker man in the largest group of enemy ground units within
// 800. For 3 seconds it roots (A05Q: 15 a second, disarmed, 6 s) every enemy
// ground unit that comes within 250. Then an arrow (1200 a second) from the hero
// lights it: 3 fires a second apart, 30 + 8 per enemy it holds, up to 5, to every
// enemy within 250
export class WickerMan extends WeaponUpgradeRecipe {
  public readonly cooldown = 6;
  public readonly itemTypeId = FourCC("I0EC");
  public readonly merchantItemTypeId = FourCC("I0ED");
  public readonly recipe: number[] = [FourCC("I04P"), FourCC("I05P")];

  private readonly sets = new Map<number, Wickers>();
  private readonly dummyUnitId: number = FourCC("u000");
  private readonly rootsAbilityId: number = FourCC("A05Q");

  public onAcquire(
    vehicle: Vehicle,
    owner: MapPlayer,
    _item: Item,
    itemId: number,
    weaponIndex: number,
  ): void {
    const set: Wickers = { effigies: [], timers: [] };
    this.sets.set(itemId, set);

    const weaving = TimerUtils.newTimer();
    weaving.start(this.cooldown, true, () => {
      const hero = vehicle.unit;
      const heart = this.largestGroup(hero, owner);
      if (heart == null) return;
      hero.startAbilityCooldown(
        weaponDummyAbilityIds[weaponIndex],
        this.cooldown,
      );
      const { x, y } = heart;
      Effect.create(
        "Abilities/Spells/NightElf/EntanglingRoots/EntanglingRootsTarget.mdl",
        x,
        y,
      ).destroy();
      const figure = Effect.create("Units/NightElf/Ent/Ent.mdl", x, y);
      figure.scale = 2;
      figure.setColorByPlayer(owner);
      figure.setColor(255, 210, 130);
      set.effigies.push({
        figure,
        flames: undefined,
        x,
        y,
        held: new Set<Unit>(),
        age: 0,
        burns: 0,
        burn: 0,
      });
    });

    const tending = TimerUtils.newTimer();
    tending.start(0.25, true, () => {
      for (let i = set.effigies.length - 1; i >= 0; i--) {
        if (!this.tend(vehicle.unit, owner, set.effigies[i])) {
          this.remove(set.effigies[i]);
          set.effigies.splice(i, 1);
        }
      }
    });
    set.timers.push(weaving, tending);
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
    for (const effigy of set.effigies) this.remove(effigy);
    set.effigies.length = 0;
  }

  private remove(effigy: Effigy) {
    effigy.burns = -1;
    if (effigy.flames != null) effigy.flames.destroy();
    effigy.figure.setAlpha(0);
    effigy.figure.setTimeScale(0);
    effigy.figure.destroy();
  }

  private enemiesAround(
    owner: MapPlayer,
    x: number,
    y: number,
    radius: number,
  ): Unit[] {
    const enemies: Unit[] = [];
    const at = Point.create(x, y);
    const grp = Group.fromRange(radius, at);
    grp.for((u) => {
      if (!u.isAlive()) return;
      if (!u.isEnemy(owner)) return;
      if (u.isUnitType(UNIT_TYPE_STRUCTURE)) return;

      enemies.push(u);
    });
    grp.destroy();
    at.destroy();
    return enemies;
  }

  private largestGroup(hero: Unit, owner: MapPlayer): Unit | undefined {
    const ground = this.enemiesAround(owner, hero.x, hero.y, 800).filter(
      (u) => u.isVisible(owner) && !u.isUnitType(UNIT_TYPE_FLYING),
    );
    let heart: Unit | undefined;
    let most = 0;
    for (const u of ground) {
      let around = 0;
      for (const other of ground) {
        const d = (u.x - other.x) ** 2 + (u.y - other.y) ** 2;
        if (d <= 250 * 250) around++;
      }
      if (around > most) {
        heart = u;
        most = around;
      }
    }
    return heart;
  }

  // False once it has burned down
  private tend(hero: Unit, owner: MapPlayer, effigy: Effigy): boolean {
    effigy.age += 0.25;
    if (effigy.age < 3) {
      this.grab(owner, effigy);
      return true;
    }
    if (effigy.flames == null) {
      if (effigy.age === 3) this.shoot(hero, effigy);
      return true;
    }
    effigy.burn -= 0.25;
    if (effigy.burn > 0) return true;
    effigy.burn = 1;
    effigy.burns--;
    if (effigy.burns < 0) return false;
    this.burn(hero, owner, effigy);
    return true;
  }

  private grab(owner: MapPlayer, effigy: Effigy) {
    for (const u of this.enemiesAround(owner, effigy.x, effigy.y, 250)) {
      if (u.isUnitType(UNIT_TYPE_FLYING)) continue;
      if (effigy.held.has(u)) continue;

      effigy.held.add(u);
      const dummy = Unit.create(owner, this.dummyUnitId, u.x, u.y);
      dummy.applyTimedLife(Globals.TIMED_LIFE_BUFF_ID, 7);
      dummy.addAbility(this.rootsAbilityId);
      dummy.issueTargetOrder("entanglingroots", u);
    }
  }

  private shoot(hero: Unit, effigy: Effigy) {
    const missile = Effect.create(
      "Abilities/Weapons/SearingArrow/SearingArrowMissile.mdl",
      hero.x,
      hero.y,
    );
    missile.z = 90;
    const t = TimerUtils.newTimer();
    t.start(0.03, true, () => {
      const dx = effigy.x - missile.x;
      const dy = effigy.y - missile.y;
      const d = Math.sqrt(dx * dx + dy * dy);
      if (d > 36) {
        missile.x += (36 * dx) / d;
        missile.y += (36 * dy) / d;
        missile.setYaw(Atan2(dy, dx));
        return;
      }
      TimerUtils.releaseTimer(t);
      missile.destroy();
      // Taken away with the weapon
      if (effigy.burns < 0) return;

      Effect.create(
        "Abilities/Spells/Other/Incinerate/FireLordDeathExplode.mdl",
        effigy.x,
        effigy.y,
      ).destroy();
      effigy.flames = Effect.create(
        "Abilities/Spells/Other/ImmolationRed/ImmolationRedTarget.mdl",
        effigy.x,
        effigy.y,
      );
      effigy.flames.scale = 3;
      effigy.burns = 3;
    });
  }

  private burn(hero: Unit, owner: MapPlayer, effigy: Effigy) {
    let holding = 0;
    for (const u of effigy.held) if (u.isAlive()) holding++;
    const damage = 30 + 8 * Math.min(5, holding);
    for (const u of this.enemiesAround(owner, effigy.x, effigy.y, 250)) {
      Effect.createAttachment(
        "Abilities/Spells/NightElf/Immolation/ImmolationDamage.mdl",
        u,
        "head",
      ).destroy();
      hero.damageTarget(
        u.handle,
        damage,
        false,
        false,
        ATTACK_TYPE_NORMAL,
        DAMAGE_TYPE_MAGIC,
        WEAPON_TYPE_WHOKNOWS,
      );
    }
  }
}
