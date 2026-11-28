import { Effect, FogModifier, Item, MapPlayer, Point, Timer, Unit } from "w3ts";
import { TimerUtils } from "../../../Utility/TimerUtils";
import { Vehicle } from "../../Vehicle";
import { Globals } from "../../../Utility/Globals";
import { weaponDummyAbilityIds } from "../../../Utility/WeaponDummyAbilityIds";
import { WeaponUpgradeRecipe } from "../../WeaponUpgradeRecipe";
import { RandomNumberGenerator } from "../../../Utility/RandomNumberGenerator";
import { Group } from "../../../Utility/Group";
import { SmokeBombDamageEvent } from "../../../Utility/DamageEngine/DamageEvents/SmokeBombDamageEvent";

interface Cloud {
  x: number;
  y: number;
  sight: FogModifier;
  at: Point;
  effects: Effect[];
  age: number;
  // When each enemy was last struck, in the cloud's age
  struck: Map<Unit, number>;
}

// Every 15 seconds a smoke bomb (350 around where it fell, 8 s). Enemies inside
// deal half damage (SmokeBombDamageEvent), and every 0.5 s a dagger (A05A:
// 200 + 30 every 3s for 9s, -50% movement speed) strikes a random one of them
// that hasn't been struck by this cloud in the last 4 s
export class SmokeBomb extends WeaponUpgradeRecipe {
  public readonly cooldown = 15;
  public readonly itemTypeId = FourCC("I0E4");
  public readonly merchantItemTypeId = FourCC("I0E5");
  public readonly recipe: number[] = [FourCC("I05Q")];

  private readonly timers = new Map<number, Timer[]>();
  private readonly itemClouds = new Map<number, Cloud[]>();
  private readonly dummyUnitId: number = FourCC("u000");
  private readonly abilityId: number = FourCC("A05A");

  public onAcquire(
    vehicle: Vehicle,
    owner: MapPlayer,
    _item: Item,
    itemId: number,
    weaponIndex: number,
  ): void {
    const clouds: Cloud[] = [];
    this.itemClouds.set(itemId, clouds);
    SmokeBombDamageEvent.CLOUDS[owner.id] = clouds;

    const bomb = () => {
      const hero = vehicle.unit;
      hero.startAbilityCooldown(
        weaponDummyAbilityIds[weaponIndex],
        this.cooldown,
      );
      clouds.push(this.drop(owner, hero.x, hero.y));
    };
    const drop = TimerUtils.newTimer();
    drop.start(this.cooldown, true, bomb);
    bomb();

    const watch = TimerUtils.newTimer();
    watch.start(0.5, true, () => {
      for (let i = clouds.length - 1; i >= 0; i--) {
        const cloud = clouds[i];
        cloud.age += 0.5;
        if (cloud.age >= 8) {
          clouds.splice(i, 1);
          this.clear(cloud);
          continue;
        }
        // Fresh puffs every second, so the smoke stays thick for as long as
        // it works
        if (cloud.age % 1 === 0) this.billow(cloud);
        this.strike(owner, cloud);
      }
    });
    this.timers.set(itemId, [drop, watch]);
  }

  public onDrop(
    _vehicle: Vehicle,
    owner: MapPlayer,
    _item: Item,
    itemId: number,
    _weaponIndex: number,
  ): void {
    for (const t of this.timers.get(itemId) ?? []) TimerUtils.releaseTimer(t);
    this.timers.delete(itemId);
    for (const cloud of this.itemClouds.get(itemId) ?? []) this.clear(cloud);
    this.itemClouds.delete(itemId);
    SmokeBombDamageEvent.CLOUDS[owner.id] = [];
  }

  private drop(owner: MapPlayer, x: number, y: number): Cloud {
    Effect.create("Abilities/Weapons/Mortar/MortarMissile.mdl", x, y).destroy();
    // From inside the smoke the daggers see everyone in it
    const sight = FogModifier.create(
      owner,
      FOG_OF_WAR_VISIBLE,
      x,
      y,
      600,
      true,
      false,
    );
    sight.start();
    const cloud: Cloud = {
      x,
      y,
      sight,
      at: Point.create(x, y),
      effects: [],
      age: 0,
      struck: new Map<Unit, number>(),
    };
    this.billow(cloud);
    return cloud;
  }

  private billow(cloud: Cloud) {
    for (const e of cloud.effects) e.destroy();
    cloud.effects.length = 0;
    const center = Effect.create(
      "Abilities/Spells/Human/CloudOfFog/CloudOfFog.mdl",
      cloud.x,
      cloud.y,
    );
    center.scale = 1.2;
    cloud.effects.push(center);
    for (let i = 0; i < 6; i++) {
      const a = (i * Math.PI) / 3;
      const e = Effect.create(
        "Abilities/Spells/Human/CloudOfFog/CloudOfFog.mdl",
        cloud.x + 220 * Math.cos(a),
        cloud.y + 220 * Math.sin(a),
      );
      e.scale = 1.2;
      cloud.effects.push(e);
    }
  }

  private strike(owner: MapPlayer, cloud: Cloud) {
    const inside: Unit[] = [];
    const grp = Group.fromRange(350, cloud.at);
    grp.for((u) => {
      if (!u.isAlive()) return;
      if (!u.isEnemy(owner)) return;
      if (u.isUnitType(UNIT_TYPE_STRUCTURE)) return;
      const struck = cloud.struck.get(u);
      if (struck != null && cloud.age - struck < 4) return;

      inside.push(u);
    });
    grp.destroy();
    if (inside.length === 0) return;

    const target = inside[RandomNumberGenerator.random(0, inside.length - 1)];
    cloud.struck.set(target, cloud.age);
    const dummy = Unit.create(owner, this.dummyUnitId, cloud.x, cloud.y);
    dummy.applyTimedLife(Globals.TIMED_LIFE_BUFF_ID, 11);
    dummy.addAbility(this.abilityId);
    dummy.issueTargetOrder("shadowstrike", target);
  }

  private clear(cloud: Cloud) {
    for (const e of cloud.effects) e.destroy();
    cloud.effects.length = 0;
    cloud.struck.clear();
    cloud.sight.destroy();
    cloud.at.destroy();
  }
}
