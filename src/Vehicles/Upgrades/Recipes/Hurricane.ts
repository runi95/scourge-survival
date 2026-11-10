import { Effect, Item, MapPlayer, Point, Timer, Unit } from "w3ts";
import { TimerUtils } from "../../../Utility/TimerUtils";
import { Vehicle } from "../../Vehicle";
import { weaponDummyAbilityIds } from "../../../Utility/WeaponDummyAbilityIds";
import { WeaponUpgradeRecipe } from "../../WeaponUpgradeRecipe";
import { RandomNumberGenerator } from "../../../Utility/RandomNumberGenerator";
import { Group } from "../../../Utility/Group";
import { StunUtils } from "../../../Utility/StunUtils";
import { Globals } from "../../../Utility/Globals";

interface Storm {
  // Undefined between two hurricanes
  funnel: Effect | undefined;
  x: number;
  y: number;
  // The Treants still whirling in it
  trees: Effect[];
  time: number;
  timers: Timer[];
}

// Every 15 seconds a hurricane that has torn up 3 Treants forms on the hero
// and blows for 12 s. It drifts 150 a second after the enemy nearest it
// (within 900 of the hero) and batters every enemy within 300 of it for 30
// twice a second. Every 3 seconds it hurls one of its Treants at a random
// enemy ground unit within 600 of it: 150 to every enemy ground unit within
// 200 of where it lands, stunned for 1 s, and the Treant (e003: 41 - 43, 300
// life) fights on there for 12 s
export class Hurricane extends WeaponUpgradeRecipe {
  public readonly cooldown = 15;
  public readonly itemTypeId = FourCC("I0DC");
  public readonly merchantItemTypeId = FourCC("I0DD");
  public readonly recipe: number[] = [FourCC("I05N"), FourCC("I00X")];

  private readonly storms = new Map<number, Storm>();
  private readonly treantUnitId: number = FourCC("e003");

  public onAcquire(
    vehicle: Vehicle,
    owner: MapPlayer,
    _item: Item,
    itemId: number,
    weaponIndex: number,
  ): void {
    const storm: Storm = {
      funnel: undefined,
      x: 0,
      y: 0,
      trees: [],
      time: 0,
      timers: [],
    };
    this.storms.set(itemId, storm);

    const form = () => {
      const hero = vehicle.unit;
      hero.startAbilityCooldown(
        weaponDummyAbilityIds[weaponIndex],
        this.cooldown,
      );
      this.blowOut(storm);
      storm.x = hero.x;
      storm.y = hero.y;
      storm.time = 0;
      storm.funnel = Effect.create(
        "Abilities/Spells/Other/Tornado/TornadoElemental.mdl",
        hero.x,
        hero.y,
      );
      for (let i = 0; i < 3; i++) {
        const tree = Effect.create(
          "Units/NightElf/Ent/Ent.mdl",
          hero.x,
          hero.y,
        );
        tree.scale = 0.8;
        tree.playAnimation(ANIM_TYPE_WALK);
        storm.trees.push(tree);
      }
    };
    form();
    const cycle = TimerUtils.newTimer();
    cycle.start(this.cooldown, true, form);

    const blow = TimerUtils.newTimer();
    blow.start(0.05, true, () => {
      if (storm.funnel == null) return;
      const hero = vehicle.unit;
      const before = storm.time;
      storm.time += 0.05;
      if (storm.time >= 12) {
        this.blowOut(storm);
        return;
      }

      const prey = this.nearest(hero, owner, storm);
      if (prey != null) {
        const dx = prey.x - storm.x;
        const dy = prey.y - storm.y;
        const d = Math.sqrt(dx * dx + dy * dy);
        if (d > 30) {
          storm.x += (7.5 * dx) / d;
          storm.y += (7.5 * dy) / d;
        }
      }
      storm.funnel.x = storm.x;
      storm.funnel.y = storm.y;
      storm.trees.forEach((tree, i) => {
        // A turn every 1.5 s, 110 from the eye
        const angle = (storm.time * 2 * Math.PI) / 1.5 + (i * 2 * Math.PI) / 3;
        tree.x = storm.x + 110 * Math.cos(angle);
        tree.y = storm.y + 110 * Math.sin(angle);
        tree.z = 150 + 60 * i;
        tree.setYaw(angle + Math.PI / 2);
      });

      if (Math.floor(storm.time * 2) != Math.floor(before * 2)) {
        this.batter(hero, owner, storm.x, storm.y, 300, 30, false);
      }
      if (
        storm.trees.length > 0 &&
        Math.floor(storm.time / 3) != Math.floor(before / 3)
      ) {
        this.hurl(hero, owner, storm);
      }
    });
    storm.timers.push(cycle, blow);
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
    this.blowOut(storm);
  }

  private blowOut(storm: Storm) {
    storm.funnel?.destroy();
    storm.funnel = undefined;
    for (const tree of storm.trees) this.vanish(tree);
    storm.trees = [];
  }

  // Without the Treant model's death and its sound
  private vanish(tree: Effect) {
    tree.setAlpha(0);
    tree.setTimeScale(0);
    tree.destroy();
  }

  private nearest(
    hero: Unit,
    owner: MapPlayer,
    storm: Storm,
  ): Unit | undefined {
    let target: Unit | undefined;
    let nearest = 0;
    const grp = Group.fromRange(900, hero.point);
    grp.for((u) => {
      if (!u.isAlive()) return;
      if (!u.isEnemy(owner)) return;
      if (u.isUnitType(UNIT_TYPE_STRUCTURE)) return;

      const d = (u.x - storm.x) ** 2 + (u.y - storm.y) ** 2;
      if (target == null || d < nearest) {
        target = u;
        nearest = d;
      }
    });
    grp.destroy();
    return target;
  }

  private batter(
    hero: Unit,
    owner: MapPlayer,
    x: number,
    y: number,
    radius: number,
    damage: number,
    crash: boolean,
  ) {
    const at = Point.create(x, y);
    const grp = Group.fromRange(radius, at);
    grp.for((u) => {
      if (!u.isAlive()) return;
      if (!u.isEnemy(owner)) return;
      if (u.isUnitType(UNIT_TYPE_STRUCTURE)) return;
      if (crash && u.isUnitType(UNIT_TYPE_FLYING)) return;

      hero.damageTarget(
        u.handle,
        damage,
        false,
        false,
        ATTACK_TYPE_NORMAL,
        DAMAGE_TYPE_MAGIC,
        WEAPON_TYPE_WHOKNOWS,
      );
      if (crash && u.isAlive()) StunUtils.stunUnit(u.handle, 1);
    });
    grp.destroy();
    at.destroy();
  }

  private hurl(hero: Unit, owner: MapPlayer, storm: Storm) {
    const enemies: Unit[] = [];
    const at = Point.create(storm.x, storm.y);
    const grp = Group.fromRange(600, at);
    grp.for((u) => {
      if (!u.isAlive()) return;
      if (!u.isEnemy(owner)) return;
      if (u.isUnitType(UNIT_TYPE_STRUCTURE)) return;
      if (u.isUnitType(UNIT_TYPE_FLYING)) return;

      enemies.push(u);
    });
    grp.destroy();
    at.destroy();
    if (enemies.length == 0) return;

    const target = enemies[RandomNumberGenerator.random(0, enemies.length - 1)];
    const tree = storm.trees.pop();
    const sx = tree.x;
    const sy = tree.y;
    const sz = tree.z;
    const tx = target.x;
    const ty = target.y;
    tree.setYaw(Atan2(ty - sy, tx - sx));
    let step = 0;

    const t = TimerUtils.newTimer();
    t.start(0.05, true, () => {
      step++;
      const f = step / 12;
      tree.x = sx + (tx - sx) * f;
      tree.y = sy + (ty - sy) * f;
      tree.z = sz * (1 - f) + 600 * f * (1 - f);
      if (step < 12) return;

      TimerUtils.releaseTimer(t);
      this.vanish(tree);
      Effect.create(
        "Objects/Spawnmodels/Undead/ImpaleTargetDust/ImpaleTargetDust.mdl",
        tx,
        ty,
      ).destroy();
      this.batter(hero, owner, tx, ty, 200, 150, true);
      const treant = Unit.create(owner, this.treantUnitId, tx, ty);
      treant.applyTimedLife(Globals.TIMED_LIFE_BUFF_ID, 12);
    });
  }
}
