import { Effect, Item, MapPlayer, Point, Timer } from "w3ts";
import { Vehicle } from "../../Vehicle";
import { TimerUtils } from "../../../Utility/TimerUtils";
import { weaponDummyAbilityIds } from "../../../Utility/WeaponDummyAbilityIds";
import { WeaponUpgradeRecipe } from "../../WeaponUpgradeRecipe";
import { RandomNumberGenerator } from "../../../Utility/RandomNumberGenerator";
import { Group } from "../../../Utility/Group";

const MULT = Math.PI / 180;

interface Fire {
  pit: Effect;
  flame: Effect | undefined;
  x: number;
  y: number;
  // 0 is unlit, 3 is as big as it gets
  stage: number;
  // Seconds until the next stoking, or until it burns out at stage 3
  left: number;
  // Stokings in a row the hero wasn't close for
  missed: number;
}

interface Pit {
  fire: Fire | undefined;
  timers: Timer[];
}

export class Bonfire extends WeaponUpgradeRecipe {
  public readonly cooldown = 5;
  public readonly itemTypeId = FourCC("I056");
  public readonly merchantItemTypeId = FourCC("I057");
  public readonly recipe: number[] = [FourCC("I005"), FourCC("I05P")];

  private readonly pits = new Map<number, Pit>();
  // The flame of each lit stage: the same fire in red (ours), orange and blue
  private readonly flames: { model: string; scale: number }[] = [
    { model: "war3mapImported/BonfireFlameRed.mdx", scale: 0.45 },
    {
      model:
        "Doodads/Cinematic/TownBurningFireEmitter/TownBurningFireEmitter.mdl",
      scale: 0.65,
    },
    {
      model:
        "Doodads/Cinematic/TownBurningFireEmitterBlue/TownBurningFireEmitterBlue.mdl",
      scale: 0.9,
    },
  ];

  public onAcquire(
    vehicle: Vehicle,
    owner: MapPlayer,
    _item: Item,
    itemId: number,
    weaponIndex: number,
  ): void {
    const pit: Pit = { fire: undefined, timers: [] };
    this.pits.set(itemId, pit);

    const startCooldown = (seconds: number) => {
      vehicle.unit.startAbilityCooldown(
        weaponDummyAbilityIds[weaponIndex],
        seconds,
      );
    };

    const build = () => {
      const hero = vehicle.unit;
      if (pit.fire != null) this.putOut(pit.fire);
      startCooldown(this.cooldown);
      const start = RandomNumberGenerator.random(0, 359);
      let x = hero.x;
      let y = hero.y;
      for (let i = 0; i < 12; i++) {
        const radians = (start + 30 * i) * MULT;
        x = hero.x + 150 * Math.cos(radians);
        y = hero.y + 150 * Math.sin(radians);
        if (!IsTerrainPathable(x, y, PATHING_TYPE_WALKABILITY)) break;
      }
      pit.fire = {
        pit: Effect.create(
          "Doodads/Northrend/Props/FirePitTrashed/FirePitTrashed.mdl",
          x,
          y,
        ),
        flame: undefined,
        x,
        y,
        stage: 0,
        left: this.cooldown,
        missed: 0,
      };
    };
    build();

    const burning = TimerUtils.newTimer();
    burning.start(1, true, () => {
      const hero = vehicle.unit;
      const fire = pit.fire;
      fire.left--;
      if (fire.left <= 0) {
        // Burned out
        if (fire.stage === 3) {
          build();
          return;
        }
        const d = (hero.x - fire.x) ** 2 + (hero.y - fire.y) ** 2;
        if (d <= 350 * 350) {
          this.stoke(fire);
          fire.missed = 0;
          fire.left = fire.stage === 3 ? 10 : this.cooldown;
        } else {
          fire.missed++;
          fire.left = this.cooldown;
          // Left behind for good: the hero gets a new one
          if (fire.missed >= 3) {
            build();
            return;
          }
        }
        startCooldown(fire.left);
      }
      if (fire.stage === 0) return;

      const at = Point.create(fire.x, fire.y);
      const grp = Group.fromRange(225 + 25 * fire.stage, at);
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
          7 + 15 * fire.stage,
          false,
          false,
          ATTACK_TYPE_NORMAL,
          DAMAGE_TYPE_NORMAL,
          WEAPON_TYPE_WHOKNOWS,
        );
      });
      grp.destroy();
      at.destroy();
    });

    pit.timers.push(burning);
  }

  public onDrop(
    _vehicle: Vehicle,
    _owner: MapPlayer,
    _item: Item,
    itemId: number,
    _weaponIndex: number,
  ): void {
    const pit = this.pits.get(itemId);
    this.pits.delete(itemId);
    if (pit == null) return;
    for (const t of pit.timers) TimerUtils.releaseTimer(t);
    if (pit.fire != null) this.putOut(pit.fire);
  }

  private stoke(fire: Fire) {
    if (fire.flame != null) fire.flame.destroy();
    const { model, scale } = this.flames[fire.stage];
    fire.flame = Effect.create(model, fire.x, fire.y);
    fire.flame.scale = scale;
    fire.stage++;
    fire.pit.scale = 1 + 0.2 * fire.stage;
    Effect.create(
      "Abilities/Spells/Other/Incinerate/FireLordDeathExplode.mdl",
      fire.x,
      fire.y,
    ).destroy();
  }

  private putOut(fire: Fire) {
    if (fire.flame != null) fire.flame.destroy();
    fire.pit.destroy();
  }
}
