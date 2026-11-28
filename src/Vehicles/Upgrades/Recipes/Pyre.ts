import { Effect, Item, MapPlayer, Point, Timer, Trigger, Unit } from "w3ts";
import { Vehicle } from "../../Vehicle";
import { TimerUtils } from "../../../Utility/TimerUtils";
import { weaponDummyAbilityIds } from "../../../Utility/WeaponDummyAbilityIds";
import { WeaponUpgradeRecipe } from "../../WeaponUpgradeRecipe";
import { Group } from "../../../Utility/Group";

interface Fire {
  x: number;
  y: number;
  // Seconds it keeps burning
  left: number;
  effect: Effect;
}

interface Blaze {
  vehicle: Vehicle;
  owner: MapPlayer;
  flames: Effect;
  fires: Fire[];
  timer: Timer;
}

// Flames: 40 a second to every enemy within 220 of the hero. An enemy that
// dies within 220 of the hero, or within 200 of one of its pyres, leaves a
// pyre where it fell for 5 seconds, up to 8 at a time: 30 a second to every
// enemy within 200 of it
export class Pyre extends WeaponUpgradeRecipe {
  public readonly cooldown = 1;
  public readonly itemTypeId = FourCC("I04M");
  public readonly merchantItemTypeId = FourCC("I04N");
  public readonly recipe: number[] = [FourCC("I005"), FourCC("I005")];

  private readonly blazes = new Map<number, Blaze>();

  public onInitialize(): void {
    const trig = Trigger.create();
    trig.registerAnyUnitEvent(EVENT_PLAYER_UNIT_DEATH);
    trig.addAction(() => {
      const dying = GetTriggerUnit();
      const x = GetUnitX(dying);
      const y = GetUnitY(dying);
      this.blazes.forEach((blaze) => {
        if (!IsUnitEnemy(dying, blaze.owner.handle)) return;
        if (IsUnitType(dying, UNIT_TYPE_STRUCTURE)) return;
        if (blaze.fires.length >= 8) return;
        const hero = blaze.vehicle.unit;
        const inFlames =
          (x - hero.x) * (x - hero.x) + (y - hero.y) * (y - hero.y) <=
            220 * 220 ||
          blaze.fires.some(
            (f) => (x - f.x) * (x - f.x) + (y - f.y) * (y - f.y) <= 200 * 200,
          );
        if (!inFlames) return;

        const effect = Effect.create(
          "Environment/LargeBuildingFire/LargeBuildingFire1.mdl",
          x,
          y,
        );
        effect.scale = 0.8;
        blaze.fires.push({ x, y, left: 5, effect });
      });
    });
  }

  public onAcquire(
    vehicle: Vehicle,
    owner: MapPlayer,
    _item: Item,
    itemId: number,
    weaponIndex: number,
  ): void {
    const blaze: Blaze = {
      vehicle,
      owner,
      flames: Effect.createAttachment(
        "Abilities/Spells/NightElf/Immolation/ImmolationTarget.mdl",
        vehicle.unit,
        "origin",
      ),
      fires: [],
      timer: TimerUtils.newTimer(),
    };
    this.blazes.set(itemId, blaze);

    const burn = () => {
      const hero = vehicle.unit;
      hero.startAbilityCooldown(
        weaponDummyAbilityIds[weaponIndex],
        this.cooldown,
      );
      this.burn(hero, owner, hero.x, hero.y, 220, 30);
      for (let i = blaze.fires.length - 1; i >= 0; i--) {
        const fire = blaze.fires[i];
        this.burn(hero, owner, fire.x, fire.y, 200, 20);
        fire.left--;
        if (fire.left > 0) continue;
        fire.effect.destroy();
        blaze.fires.splice(i, 1);
      }
    };
    blaze.timer.start(this.cooldown, true, burn);
    burn();
  }

  public onDrop(
    _vehicle: Vehicle,
    _owner: MapPlayer,
    _item: Item,
    itemId: number,
    _weaponIndex: number,
  ): void {
    const blaze = this.blazes.get(itemId);
    this.blazes.delete(itemId);
    if (blaze == null) return;
    TimerUtils.releaseTimer(blaze.timer);
    blaze.flames.destroy();
    for (const fire of blaze.fires) fire.effect.destroy();
  }

  private burn(
    hero: Unit,
    owner: MapPlayer,
    x: number,
    y: number,
    radius: number,
    damage: number,
  ) {
    const at = Point.create(x, y);
    const grp = Group.fromRange(radius, at);
    grp.for((u) => {
      if (!u.isAlive()) return;
      if (!u.isEnemy(owner)) return;
      if (u.isUnitType(UNIT_TYPE_STRUCTURE)) return;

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
        DAMAGE_TYPE_NORMAL,
        WEAPON_TYPE_WHOKNOWS,
      );
    });
    grp.destroy();
    at.destroy();
  }
}
