import { Effect, Item, MapPlayer, Timer, Unit } from "w3ts";
import { TimerUtils } from "../../../Utility/TimerUtils";
import { Vehicle } from "../../Vehicle";
import { weaponDummyAbilityIds } from "../../../Utility/WeaponDummyAbilityIds";
import { WeaponUpgradeRecipe } from "../../WeaponUpgradeRecipe";
import { Group } from "../../../Utility/Group";
import { StunUtils } from "../../../Utility/StunUtils";

interface Haul {
  unit: Unit;
  rope: lightning;
  // Start offset from the hero
  dx: number;
  dy: number;
}

export class Roundup extends WeaponUpgradeRecipe {
  public readonly cooldown = 4;
  public readonly itemTypeId = FourCC("I096");
  public readonly merchantItemTypeId = FourCC("I097");
  public readonly recipe: number[] = [];

  private readonly timers = new Map<number, Timer>();

  public onAcquire(
    vehicle: Vehicle,
    owner: MapPlayer,
    _item: Item,
    itemId: number,
    weaponIndex: number,
  ): void {
    const t: Timer = TimerUtils.newTimer();
    this.timers.set(itemId, t);
    const lasso = () => {
      const hero = vehicle.unit;
      const far: { unit: Unit; d: number }[] = [];
      const grp = Group.fromRange(800, hero.point);
      grp.for((u) => {
        if (!u.isAlive()) return;
        if (!u.isVisible(owner)) return;
        if (!u.isEnemy(owner)) return;
        if (u.isUnitType(UNIT_TYPE_STRUCTURE)) return;

        // Flyers first, at any distance
        const d = (u.x - hero.x) ** 2 + (u.y - hero.y) ** 2;
        if (u.isUnitType(UNIT_TYPE_FLYING)) far.push({ unit: u, d: d + 1e9 });
        else if (d >= 300 * 300) far.push({ unit: u, d });
      });
      grp.destroy();

      hero.startAbilityCooldown(
        weaponDummyAbilityIds[weaponIndex],
        this.cooldown,
      );
      if (far.length === 0) {
        this.stomp(hero, owner, []);
        return;
      }
      far.sort((a, b) => b.d - a.d);
      const hauls: Haul[] = far.slice(0, 3).map(({ unit }) => {
        BlzPauseUnitEx(unit.handle, true);
        return {
          unit,
          rope: AddLightningEx(
            "LEAS",
            false,
            hero.x,
            hero.y,
            60,
            unit.x,
            unit.y,
            60,
          ),
          dx: unit.x - hero.x,
          dy: unit.y - hero.y,
        };
      });
      this.haul(hero, owner, hauls);
    };
    t.start(this.cooldown, true, lasso);
    lasso();
  }

  public onDrop(
    _vehicle: Vehicle,
    _owner: MapPlayer,
    _item: Item,
    itemId: number,
    _weaponIndex: number,
  ): void {
    const t = this.timers.get(itemId);
    this.timers.delete(itemId);
    TimerUtils.releaseTimer(t);
  }

  private haul(hero: Unit, owner: MapPlayer, hauls: Haul[]) {
    let step = 0;
    const t = TimerUtils.newTimer();
    t.start(0.03, true, () => {
      step++;
      const f = step / 20;
      for (const haul of hauls) {
        const d = Math.sqrt(haul.dx * haul.dx + haul.dy * haul.dy);
        const r = d + (130 - d) * f;
        const x = hero.x + (haul.dx * r) / d;
        const y = hero.y + (haul.dy * r) / d;
        if (haul.unit.isAlive()) {
          haul.unit.x = x;
          haul.unit.y = y;
        }
        MoveLightningEx(haul.rope, false, hero.x, hero.y, 60, x, y, 60);
      }
      if (step < 20) return;

      TimerUtils.releaseTimer(t);
      for (const haul of hauls) {
        DestroyLightning(haul.rope);
        BlzPauseUnitEx(haul.unit.handle, false);
        // setPosition moves it onto pathable ground
        if (haul.unit.isAlive())
          haul.unit.setPosition(haul.unit.x, haul.unit.y);
      }
      this.stomp(
        hero,
        owner,
        hauls.map((h) => h.unit),
      );
    });
  }

  private stomp(hero: Unit, owner: MapPlayer, hauled: Unit[]) {
    Effect.create(
      "Abilities/Spells/Orc/WarStomp/WarStompCaster.mdl",
      hero.x,
      hero.y,
    ).destroy();
    const struck = new Set<Unit>(hauled);
    const grp = Group.fromRange(300, hero.point);
    grp.for((u) => {
      if (!u.isUnitType(UNIT_TYPE_FLYING)) struck.add(u);
    });
    grp.destroy();
    for (const u of struck) {
      if (!u.isAlive()) continue;
      if (!u.isEnemy(owner)) continue;
      if (u.isUnitType(UNIT_TYPE_STRUCTURE)) continue;

      hero.damageTarget(
        u.handle,
        120,
        false,
        false,
        ATTACK_TYPE_NORMAL,
        DAMAGE_TYPE_MAGIC,
        WEAPON_TYPE_WHOKNOWS,
      );
      if (u.isAlive()) StunUtils.stunUnit(u.handle, 1.5);
    }
  }
}
