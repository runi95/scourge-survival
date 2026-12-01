import { Effect, Item, MapPlayer, Point, Timer, Unit } from "w3ts";
import { TimerUtils } from "../../../Utility/TimerUtils";
import { Vehicle } from "../../Vehicle";
import { Globals } from "../../../Utility/Globals";
import { weaponDummyAbilityIds } from "../../../Utility/WeaponDummyAbilityIds";
import { WeaponUpgradeRecipe } from "../../WeaponUpgradeRecipe";
import { Group } from "../../../Utility/Group";
import { GameMap } from "../../../Game/GameMap";

const MULT = Math.PI / 180;

interface Line {
  timer: Timer;
  spear: Effect;
  rope: lightning | undefined;
  at: Point;
  // Every enemy this line has caught
  caught: Set<unit>;
}

interface Wire {
  timer: Timer;
  lines: Line[];
}

export class Tripwire extends WeaponUpgradeRecipe {
  public readonly cooldown = 3;
  public readonly itemTypeId = FourCC("I09O");
  public readonly merchantItemTypeId = FourCC("I09P");
  public readonly recipe: number[] = [FourCC("I02L"), FourCC("I05G")];

  private readonly wires = new Map<number, Wire>();
  private readonly dummyUnitId: number = FourCC("u000");
  private readonly netAbilityId: number = FourCC("A042");

  public onAcquire(
    vehicle: Vehicle,
    owner: MapPlayer,
    _item: Item,
    itemId: number,
    weaponIndex: number,
  ): void {
    const wire: Wire = { timer: TimerUtils.newTimer(), lines: [] };
    this.wires.set(itemId, wire);

    const hurl = () => {
      const hero = vehicle.unit;
      hero.startAbilityCooldown(
        weaponDummyAbilityIds[weaponIndex],
        this.cooldown,
      );
      this.hurl(hero, owner, wire);
    };
    wire.timer.start(this.cooldown, true, hurl);
    hurl();
  }

  public onDrop(
    _vehicle: Vehicle,
    _owner: MapPlayer,
    _item: Item,
    itemId: number,
    _weaponIndex: number,
  ): void {
    const wire = this.wires.get(itemId);
    this.wires.delete(itemId);
    if (wire == null) return;
    TimerUtils.releaseTimer(wire.timer);
    for (let i = wire.lines.length - 1; i >= 0; i--) {
      this.cut(wire, wire.lines[i]);
    }
  }

  // A spear 200 past the largest group of enemy units within 800 (400 to
  // 1000 out), or 600 the way the hero faces when there are none. It flies
  // for 0.5 s, then the line runs from it to the hero for 8 s
  private hurl(hero: Unit, owner: MapPlayer, wire: Wire) {
    const target = this.largestGroup(hero, owner);
    let angle = hero.facing * MULT;
    let distance = 600;
    if (target != null) {
      angle = Atan2(target.y - hero.y, target.x - hero.x);
      distance = Math.sqrt((target.x - hero.x) ** 2 + (target.y - hero.y) ** 2);
      distance = Math.max(400, Math.min(1000, distance + 200));
    }
    const sx = hero.x;
    const sy = hero.y;
    let tx = sx + distance * Math.cos(angle);
    let ty = sy + distance * Math.sin(angle);
    const area = GameMap.PLAYER_AREAS[owner.id];
    if (area != null) {
      tx = Math.max(area.minX + 64, Math.min(area.maxX - 64, tx));
      ty = Math.max(area.minY + 64, Math.min(area.maxY - 64, ty));
    }
    distance = Math.max(1, Math.sqrt((tx - sx) ** 2 + (ty - sy) ** 2));

    const spear = Effect.create(
      "Abilities/Weapons/huntermissile/huntermissile.mdl",
      sx,
      sy,
    );
    spear.setYaw(angle);
    const line: Line = {
      timer: TimerUtils.newTimer(),
      spear,
      rope: undefined,
      at: Point.create(sx, sy),
      caught: new Set<unit>(),
    };
    wire.lines.push(line);

    let ticks = 0;
    let stakeZ = 60;
    line.timer.start(0.05, true, () => {
      ticks++;
      if (ticks <= 10) {
        // In flight, an arc 150 high
        const k = ticks / 10;
        const x = sx + (tx - sx) * k;
        const y = sy + (ty - sy) * k;
        line.at.setPosition(x, y);
        spear.setPosition(x, y, line.at.z + 40 + 600 * k * (1 - k));
        spear.setPitch(Atan2(600 * (2 * k - 1), distance));
        if (ticks < 10) return;
        // Stuck in the ground, point first
        spear.setPitch(1);
        stakeZ = line.at.z + 60;
        line.rope = AddLightningEx(
          "LEAS",
          false,
          tx,
          ty,
          stakeZ,
          hero.x,
          hero.y,
          hero.z + 60,
        );
      }

      const hx = hero.x;
      const hy = hero.y;
      MoveLightningEx(line.rope, false, tx, ty, stakeZ, hx, hy, hero.z + 60);
      if ((hx - tx) ** 2 + (hy - ty) ** 2 > 1200 * 1200 || ticks >= 170) {
        this.cut(wire, line);
        return;
      }
      this.sweep(hero, owner, line, tx, ty, hx, hy);
    });
  }

  // Every enemy unit within 70 of the line, once
  private sweep(
    hero: Unit,
    owner: MapPlayer,
    line: Line,
    tx: number,
    ty: number,
    hx: number,
    hy: number,
  ) {
    const dx = hx - tx;
    const dy = hy - ty;
    const length2 = Math.max(1, dx * dx + dy * dy);
    line.at.setPosition((tx + hx) / 2, (ty + hy) / 2);
    const grp = Group.fromRange(Math.sqrt(length2) / 2 + 70, line.at);
    grp.for((u) => {
      if (!u.isAlive()) return;
      if (!u.isEnemy(owner)) return;
      if (u.isUnitType(UNIT_TYPE_STRUCTURE)) return;
      if (line.caught.has(u.handle)) return;
      const k = Math.max(
        0,
        Math.min(1, ((u.x - tx) * dx + (u.y - ty) * dy) / length2),
      );
      const ox = u.x - (tx + k * dx);
      const oy = u.y - (ty + k * dy);
      if (ox * ox + oy * oy > 70 * 70) return;

      line.caught.add(u.handle);
      this.catch(hero, owner, u);
    });
    grp.destroy();
  }

  private catch(hero: Unit, owner: MapPlayer, u: Unit) {
    Effect.create(
      "Abilities/Weapons/huntermissile/huntermissile.mdl",
      u.x,
      u.y,
    ).destroy();
    hero.damageTarget(
      u.handle,
      180,
      false,
      false,
      ATTACK_TYPE_PIERCE,
      DAMAGE_TYPE_NORMAL,
      WEAPON_TYPE_WHOKNOWS,
    );
    if (!u.isAlive() || !u.isVisible(owner)) return;

    const dummy = Unit.create(owner, this.dummyUnitId, u.x, u.y);
    dummy.applyTimedLife(Globals.TIMED_LIFE_BUFF_ID, 1);
    dummy.addAbility(this.netAbilityId);
    dummy.issueTargetOrder("ensnare", u);
  }

  private cut(wire: Wire, line: Line) {
    TimerUtils.releaseTimer(line.timer);
    line.spear.destroy();
    if (line.rope != null) DestroyLightning(line.rope);
    line.at.destroy();
    const i = wire.lines.indexOf(line);
    if (i >= 0) wire.lines.splice(i, 1);
  }

  // The enemy unit within 800 of the hero with the most others within 300
  private largestGroup(hero: Unit, owner: MapPlayer): Unit | undefined {
    const enemies: Unit[] = [];
    const grp = Group.fromRange(800, hero.point);
    grp.for((u) => {
      if (!u.isAlive()) return;
      if (!u.isVisible(owner)) return;
      if (!u.isEnemy(owner)) return;
      if (u.isUnitType(UNIT_TYPE_STRUCTURE)) return;

      enemies.push(u);
    });
    grp.destroy();

    let target: Unit | undefined;
    let most = 0;
    for (const u of enemies) {
      let around = 0;
      for (const v of enemies) {
        const ox = v.x - u.x;
        const oy = v.y - u.y;
        if (ox * ox + oy * oy <= 300 * 300) around++;
      }
      if (around > most) {
        target = u;
        most = around;
      }
    }
    return target;
  }
}
