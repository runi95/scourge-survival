import { Effect, Item, MapPlayer, Point, Timer, Unit } from "w3ts";
import { Vehicle } from "../../Vehicle";
import { TimerUtils } from "../../../Utility/TimerUtils";
import { Globals } from "../../../Utility/Globals";
import { weaponDummyAbilityIds } from "../../../Utility/WeaponDummyAbilityIds";
import { WeaponUpgradeRecipe } from "../../WeaponUpgradeRecipe";
import { RandomNumberGenerator } from "../../../Utility/RandomNumberGenerator";
import { Group } from "../../../Utility/Group";
import { AreaBurn } from "../../../Utility/AreaBurn";

export class Whirlpool extends WeaponUpgradeRecipe {
  public readonly cooldown = 35;
  public readonly itemTypeId = FourCC("I01O");
  public readonly merchantItemTypeId = FourCC("I01P");
  public readonly recipe: number[] = [FourCC("I00X"), FourCC("I0FC")];

  private readonly timers = new Map<number, Timer>();
  private readonly pulseTimers = new Map<number, Timer>();
  private readonly whirlpoolUnitTypeId: number = FourCC("n008");
  private readonly itemWhirlpoolMap = new Map<number, Unit>();

  public onAcquire(
    vehicle: Vehicle,
    owner: MapPlayer,
    _item: Item,
    itemId: number,
    weaponIndex: number,
  ): void {
    const t: Timer = TimerUtils.newTimer();
    this.timers.set(itemId, t);

    t.start(this.cooldown, true, () => {
      this.spawnWhirlpool(vehicle, owner, itemId, weaponIndex);
    });

    this.spawnWhirlpool(vehicle, owner, itemId, weaponIndex);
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
    this.stopPulses(itemId);

    const whirlpool = this.itemWhirlpoolMap.get(itemId);
    if (whirlpool == null) return;

    this.itemWhirlpoolMap.delete(itemId);
    whirlpool.kill();
  }

  private spawnWhirlpool(
    vehicle: Vehicle,
    owner: MapPlayer,
    itemId: number,
    weaponIndex: number,
  ) {
    const { x, y } = vehicle.unit;
    const whirlpool = Unit.create(owner, this.whirlpoolUnitTypeId, x, y);
    whirlpool.applyTimedLife(Globals.TIMED_LIFE_BUFF_ID, 20);
    whirlpool.setAnimation("birth");
    whirlpool.queueAnimation("stand");
    this.itemWhirlpoolMap.set(itemId, whirlpool);
    AreaBurn.start({
      source: whirlpool,
      around: whirlpool,
      rings: [{ radius: 400, damage: 30 }],
      every: 1,
      ticks: 20,
      air: true,
      ground: true,
    });

    // The previous whirlpool has expired by now, so its pulses stop with it
    this.stopPulses(itemId);
    const pulseTimer = TimerUtils.newTimer();
    this.pulseTimers.set(itemId, pulseTimer);
    let pulses = 0;
    let geyserTicks = 0;
    const pulse = () => {
      pulses++;
      if (pulses > 20 || !whirlpool.isAlive()) {
        this.stopPulses(itemId);
        return;
      }

      this.heal(whirlpool, owner);
      if (geyserTicks < 2) {
        geyserTicks++;
      } else {
        geyserTicks = 0;
        this.eruptGeyser(whirlpool, owner);
      }
    };
    pulseTimer.start(1, true, pulse);
    pulse();

    vehicle.unit.startAbilityCooldown(
      weaponDummyAbilityIds[weaponIndex],
      this.cooldown,
    );
  }

  // Every friendly unit within the whirlpool that is hurt gets 25 life back
  private heal(whirlpool: Unit, owner: MapPlayer): void {
    const at = Point.create(whirlpool.x, whirlpool.y);
    const grp: Group = Group.fromRange(400, at);
    grp.for((u) => {
      if (!u.isAlive()) return;
      if (!u.isAlly(owner)) return;
      if (u.isUnitType(UNIT_TYPE_STRUCTURE)) return;
      if (u.life >= u.maxLife) return;

      u.life = u.life + 50;
      Effect.createAttachment(
        "Abilities/Spells/NightElf/Tranquility/TranquilityTarget.mdl",
        u,
        "origin",
      ).destroy();
    });
    grp.destroy();
    at.destroy();
  }

  private eruptGeyser(whirlpool: Unit, owner: MapPlayer): void {
    const enemies: Unit[] = [];
    const at = Point.create(whirlpool.x, whirlpool.y);
    const grp: Group = Group.fromRange(400, at);
    grp.for((u) => {
      if (!u.isAlive()) return;
      if (!u.isVisible(owner)) return;
      if (!u.isEnemy(owner)) return;

      enemies.push(u);
    });
    grp.destroy();
    at.destroy();

    if (enemies.length === 0) return;

    const target = enemies[RandomNumberGenerator.random(0, enemies.length - 1)];
    Effect.create(
      "Objects/Spawnmodels/Naga/NagaDeath/NagaDeath.mdl",
      target.x,
      target.y,
    ).destroy();
    whirlpool.damageTarget(
      target.handle,
      100,
      false,
      false,
      ATTACK_TYPE_NORMAL,
      DAMAGE_TYPE_MAGIC,
      WEAPON_TYPE_WHOKNOWS,
    );
  }

  private stopPulses(itemId: number): void {
    const pulseTimer = this.pulseTimers.get(itemId);
    if (pulseTimer == null) return;

    this.pulseTimers.delete(itemId);
    TimerUtils.releaseTimer(pulseTimer);
  }
}
