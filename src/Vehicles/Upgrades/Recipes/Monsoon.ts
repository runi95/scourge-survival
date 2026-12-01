import { Effect, Item, MapPlayer, Timer, Unit } from "w3ts";
import { Vehicle } from "../../Vehicle";
import { GameMap } from "../../../Game/GameMap";
import { TimerUtils } from "../../../Utility/TimerUtils";
import { Group } from "../../../Utility/Group";
import { RandomNumberGenerator } from "../../../Utility/RandomNumberGenerator";
import { weaponDummyAbilityIds } from "../../../Utility/WeaponDummyAbilityIds";
import { WeaponUpgradeRecipe } from "../../WeaponUpgradeRecipe";

interface Storm {
  // A batch of bolts every 5 s while the storm lasts
  timer: Timer;
  // Batches still striking
  bolts: Timer[];
  // In the middle of the player's area, with the Monsoon aura
  dummy: Unit;
  rain: weathereffect;
}

export class Monsoon extends WeaponUpgradeRecipe {
  public readonly cooldown = 120;
  public readonly itemTypeId = FourCC("I004");
  public readonly merchantItemTypeId = FourCC("I00W");
  public readonly recipe: number[] = [FourCC("I00Q"), FourCC("I0FB")];

  private readonly timers = new Map<number, Timer>();
  private readonly storms = new Map<number, Storm>();
  private readonly dummyUnitId: number = FourCC("u000");
  private readonly auraAbilityId: number = FourCC("A07E");

  public onAcquire(
    vehicle: Vehicle,
    owner: MapPlayer,
    _item: Item,
    itemId: number,
    weaponIndex: number,
  ): void {
    const rise = () => {
      vehicle.unit.startAbilityCooldown(
        weaponDummyAbilityIds[weaponIndex],
        this.cooldown,
      );
      this.rise(vehicle, owner, itemId);
    };

    const t: Timer = TimerUtils.newTimer();
    this.timers.set(itemId, t);
    t.start(this.cooldown, true, rise);
    rise();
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
    this.calm(itemId);
  }

  // A storm over the player's area for 60 s: heavy rain, a dummy in the
  // middle whose Monsoon aura (A07E: 4500 around it) makes every friendly
  // unit move 20% and attack 25% faster, and a batch of lightning every 5 s
  private rise(vehicle: Vehicle, owner: MapPlayer, itemId: number) {
    this.calm(itemId);

    const area = GameMap.PLAYER_AREAS[owner.id];
    const dummy = Unit.create(
      owner,
      this.dummyUnitId,
      area.centerX,
      area.centerY,
    );
    dummy.addAbility(this.auraAbilityId);
    const rain = AddWeatherEffect(area.handle, FourCC("RAhr"));
    EnableWeatherEffect(rain, true);
    const storm: Storm = {
      timer: TimerUtils.newTimer(),
      bolts: [],
      dummy,
      rain,
    };
    this.storms.set(itemId, storm);

    // 12 batches, at 0 to 55 s
    let batches = 0;
    const batch = () => {
      batches++;
      if (batches > 30) {
        this.calm(itemId);
        return;
      }
      this.strike(vehicle, owner, storm);
    };
    storm.timer.start(2, true, batch);
    batch();
  }

  // 6 bolts 0.2 s apart, each on a random enemy unit in the player's area
  // (a lone enemy takes them all): 425
  private strike(vehicle: Vehicle, owner: MapPlayer, storm: Storm) {
    const area = GameMap.PLAYER_AREAS[owner.id];
    const scourgePlayer = MapPlayer.fromIndex(owner.id + 9);
    const t = TimerUtils.newTimer();
    storm.bolts.push(t);

    let bolts = 0;
    const bolt = () => {
      bolts++;
      const enemies: Unit[] = [];
      const grp: Group = Group.fromRectOfPlayer(area, scourgePlayer);
      grp.for((u) => {
        if (u.isAlive()) enemies.push(u);
      });
      grp.destroy();

      if (enemies.length > 0) {
        const u = enemies[RandomNumberGenerator.random(0, enemies.length - 1)];
        Effect.create(
          "Abilities/Spells/Other/Monsoon/MonsoonBoltTarget.mdl",
          u.x,
          u.y,
        ).destroy();
        vehicle.unit.damageTarget(
          u.handle,
          425,
          false,
          false,
          ATTACK_TYPE_NORMAL,
          DAMAGE_TYPE_NORMAL,
          WEAPON_TYPE_WHOKNOWS,
        );
      }

      if (bolts >= 2) {
        const i = storm.bolts.indexOf(t);
        if (i >= 0) storm.bolts.splice(i, 1);
        TimerUtils.releaseTimer(t);
      }
    };
    t.start(0.2, true, bolt);
    bolt();
  }

  private calm(itemId: number) {
    const storm = this.storms.get(itemId);
    this.storms.delete(itemId);
    if (storm == null) return;
    TimerUtils.releaseTimer(storm.timer);
    for (const t of storm.bolts) TimerUtils.releaseTimer(t);
    storm.bolts.length = 0;
    storm.dummy.kill();
    RemoveWeatherEffect(storm.rain);
  }
}
