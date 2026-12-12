import {
  Effect,
  MapPlayer,
  Sound,
  Timer,
  TimerDialog,
  Trigger,
  Unit,
} from "w3ts";
import { OrderId } from "w3ts/globals/order";
import { TimerUtils } from "../Utility/TimerUtils";
import { CREEP_TYPE, GameMap } from "./GameMap";
import { Creep } from "./Creep";
import { PortalWave, Wave } from "./Waves/index";
import { Scoreboard } from "./Scoreboard";
import { VehicleUpgradeSystem } from "./VehicleUpgradeSystem";
import { UpkeepDamageEvent } from "../Utility/DamageEngine/DamageEvents/UpkeepDamageEvent";
import { BlightRule, hasRule } from "./Blight";
import { Champions } from "./Champions";
import { CreepingBlight } from "./CreepingBlight";

// Killed, a gargoyle turns to stone and hatches again 30 seconds later
const GARGOYLE_MORPHING = FourCC("A011");

// What a creep plays over a fallen hero: its victory where its model has one
const CLAIM_ANIMATIONS = new Map<number, string>([
  [CREEP_TYPE.SKELETON_WARRIOR, "stand victory"],
  [CREEP_TYPE.GIANT_SKELETON_WARRIOR, "stand victory"],
  [CREEP_TYPE.GHOUL, "stand victory"],
  [CREEP_TYPE.CRAZED_GHOUL, "stand victory"],
  [CREEP_TYPE.NECROMANCER, "stand victory"],
  [CREEP_TYPE.DEATHLESS_NECROMANCER, "stand victory"],
  [CREEP_TYPE.FROST_WYRM, "spell slam"],
  [CREEP_TYPE.ELDER_FROST_WYRM, "spell slam"],
]);

export class Spawner {
  private readonly scoreboard: Scoreboard;
  private readonly vehicleUpgradeSystem: VehicleUpgradeSystem;

  private readonly waveTimers: (Timer | undefined)[] = [];
  private isWaveTimerPaused = false;
  private readonly positionTimer: Timer;
  private readonly attackTimer: Timer;
  private readonly runningPortals: number[] = [];
  private readonly completed: boolean[] = [];
  private readonly onComplete: (this: void, playerId: number) => void;
  private readonly champions = new Champions();
  private readonly creepingBlight = new CreepingBlight();

  private readonly deathTrigger = Trigger.create();

  constructor(
    scoreboard: Scoreboard,
    vehicleUpgradeSystem: VehicleUpgradeSystem,
    onComplete: (this: void, playerId: number) => void,
  ) {
    this.scoreboard = scoreboard;
    this.onComplete = onComplete;
    this.vehicleUpgradeSystem = vehicleUpgradeSystem;
    this.positionTimer = TimerUtils.newTimer();
    this.attackTimer = TimerUtils.newTimer();
  }

  private giveFreeRerolls(playerId: number, wave: Wave): void {
    const scarce = hasRule(playerId, BlightRule.SCARCE_REROLLS);
    if (!scarce) {
      this.vehicleUpgradeSystem.addFreeRerolls(playerId, wave.freeRerolls);
    }

    // Created for every player, so handles stay in step
    const sound =
      wave.sound != null
        ? Sound.create(wave.sound, false, false, true, 10, 10, "DefaultEAXON")
        : null;

    if (GetPlayerId(GetLocalPlayer()) !== playerId) return;

    sound?.start();
    if (wave.message != null) {
      DisplayTextToPlayer(GetLocalPlayer(), 0, 0, wave.message);
    }
    if (!scarce) {
      DisplayTextToPlayer(
        GetLocalPlayer(),
        0,
        0,
        `Free rerolls: |cffffcc00+${wave.freeRerolls}|r`,
      );
    }

    const playerArea = GameMap.PLAYER_AREAS[playerId];
    PingMinimapEx(
      playerArea.maxX - 640,
      playerArea.minY + 640,
      4,
      255,
      0,
      0,
      true,
    );
  }

  // The creeps are the player's food used; under upkeep they deal as much
  // more damage as it taxes the player's gold (30% low, 60% high)
  private setCreepCount(playerId: number, count: number): void {
    const player = Player(playerId);
    SetPlayerState(player, PLAYER_STATE_RESOURCE_FOOD_USED, count);
    UpkeepDamageEvent.MULTIPLIER[playerId + 9] =
      1 + GetPlayerState(player, PLAYER_STATE_GOLD_UPKEEP_RATE) / 100;
  }

  private removeCreep(creepUnit: unit): void {
    const creepPlayerId = GetPlayerId(GetOwningPlayer(creepUnit));
    const playerId = creepPlayerId - 9;
    const handleId = GetHandleId(creepUnit);
    const creeps = GameMap.REMAINING_PLAYER_CREEPS[creepPlayerId];
    if (creeps == null || !creeps.delete(handleId)) return;
    const newPlayerCreepCount = creeps.size;
    this.setCreepCount(playerId, newPlayerCreepCount);

    if (newPlayerCreepCount > 0 || this.runningPortals[playerId] !== 0) return;

    if (GameMap.PLAYER_WAVES[playerId] >= GameMap.WAVES.length) {
      if (this.completed[playerId] || GameMap.IS_PLAYER_DEFEATED[playerId])
        return;
      this.completed[playerId] = true;
      GameMap.IS_PLAYER_VICTORIOUS[playerId] = true;
      if (this.waveTimers[playerId] != null) {
        TimerUtils.releaseTimer(this.waveTimers[playerId]);
        this.waveTimers[playerId] = undefined;
      }
      this.onComplete(playerId);
      return;
    }

    if (this.waveTimers[playerId] != null && !this.isWaveTimerPaused) {
      TimerUtils.releaseTimer(this.waveTimers[playerId]);
      this.waveTimers[playerId] = undefined;
      if (hasRule(playerId, BlightRule.RESTLESS)) {
        this.nextWave(playerId);
      } else {
        this.pauseBeforeNextWave(playerId);
      }
    }
  }

  // A cleared wave gives a breather before the next, until Restless
  private pauseBeforeNextWave(playerId: number): void {
    const t = TimerUtils.newTimer();
    // Made for every player, so handles stay in step; only its player sees it
    const dialog = TimerDialog.create(t);
    dialog.setTitle("Next wave in");
    dialog.display = GetPlayerId(GetLocalPlayer()) === playerId;

    this.waveTimers[playerId] = t;
    t.start(5, false, () => {
      dialog.destroy();
      TimerUtils.releaseTimer(t);
      this.waveTimers[playerId] = undefined;
      this.nextWave(playerId);
    });
  }

  public initializeAI() {
    this.deathTrigger.addAction(() => {
      const dyingUnit = GetTriggerUnit();
      if (dyingUnit == null) return;

      this.removeCreep(dyingUnit);
    });

    for (let i = 0; i < GameMap.ONLINE_PLAYER_ID_LIST.length; i++) {
      GameMap.REMAINING_PLAYER_CREEPS[GameMap.ONLINE_PLAYER_ID_LIST[i] + 9] =
        new Map<number, Creep>();
      this.deathTrigger.registerPlayerUnitEvent(
        MapPlayer.fromIndex(GameMap.ONLINE_PLAYER_ID_LIST[i] + 9),
        EVENT_PLAYER_UNIT_DEATH,
        undefined,
      );
    }

    this.positionTimer.start(1, true, () => {
      for (let i = 0; i < GameMap.ONLINE_PLAYER_ID_LIST.length; i++) {
        const playerId = GameMap.ONLINE_PLAYER_ID_LIST[i];
        const vehicle = GameMap.PLAYER_VEHICLES[playerId];
        if (vehicle.unit == null) continue;

        const tracked =
          vehicle.isArriving && vehicle.transport != null
            ? vehicle.transport
            : vehicle.unit;
        const { x, y } = tracked;
        vehicle.lastKnownX = x;
        vehicle.lastKnownY = y;
      }
    });

    this.attackTimer.start(0.1, true, () => {
      for (let i = 0; i < GameMap.ONLINE_PLAYER_ID_LIST.length; i++) {
        const playerId = GameMap.ONLINE_PLAYER_ID_LIST[i];
        const vehicle = GameMap.PLAYER_VEHICLES[playerId];
        if (vehicle.unit == null) continue;
        if (GameMap.IS_PLAYER_DEFEATED[playerId]) continue;

        let counter = 0;
        for (const [_id, creep] of GameMap.REMAINING_PLAYER_CREEPS[
          playerId + 9
        ]) {
          if (creep.tauntTarget != null) continue;
          if (!creep.unit.isAlive()) continue;
          if (creep.attackOrderPosition == null) {
            if (creep.attackMoveIndex <= 0) {
              creep.attackMoveIndex = 0;
              creep.attackOrderPosition = [creep.spawnX, creep.spawnY];
            } else {
              creep.attackMoveIndex -= 0.1;
              continue;
            }
          } else {
            const dist = Math.sqrt(
              Math.pow(creep.attackOrderPosition[0] - vehicle.lastKnownX, 2) +
                Math.pow(creep.attackOrderPosition[1] - vehicle.lastKnownY, 2),
            );
            if (dist < 500) {
              if (creep.unit.currentOrder !== 0) {
                creep.idleTicks = 0;
                continue;
              }
              if (++creep.idleTicks < 10) continue;
            }
          }
          creep.idleTicks = 0;

          const attackX = vehicle.lastKnownX;
          const attackY = vehicle.lastKnownY;
          creep.attackOrderPosition[0] = attackX;
          creep.attackOrderPosition[1] = attackY;
          if (!creep.unit.issueOrderAt(OrderId.Attack, attackX, attackY)) {
            continue;
          }
          if (++counter > 11) break;
        }
      }
    });
  }

  public startFirstWave(playerId: number) {
    const t: Timer = TimerUtils.newTimer();
    this.waveTimers[playerId] = t;
    t.start(1, false, () => {
      if (GetPlayerId(GetLocalPlayer()) === playerId) {
        const playerArea = GameMap.PLAYER_AREAS[playerId];
        PingMinimapEx(
          playerArea.minX + 640,
          playerArea.maxY - 640,
          4,
          255,
          0,
          0,
          true,
        );
      }
      TimerUtils.releaseTimer(t);
      this.waveTimers[playerId] = undefined;
      this.startWave(playerId);
    });
  }

  public toggleWaveTimerPause(): boolean {
    this.isWaveTimerPaused = !this.isWaveTimerPaused;
    for (const waveTimer of this.waveTimers) {
      if (waveTimer == null) continue;
      if (this.isWaveTimerPaused) {
        waveTimer.pause();
      } else {
        waveTimer.resume();
      }
    }
    return this.isWaveTimerPaused;
  }

  // A defeated player's creeps celebrate where they stand and crumble away
  public claimIsland(playerId: number, x: number, y: number): void {
    const creeps = GameMap.REMAINING_PLAYER_CREEPS[playerId + 9];
    if (creeps == null) return;

    // Nothing of the player's left alive draws them away
    MapPlayer.fromIndex(playerId + 9).setAlliance(
      MapPlayer.fromIndex(playerId),
      ALLIANCE_PASSIVE,
      true,
    );
    const units: Unit[] = [];
    for (const [_id, creep] of creeps) {
      creep.tauntTarget = null;
      const { unit } = creep;
      unit.issueImmediateOrder(OrderId.Stop);
      unit.facing = Math.atan2(y - unit.y, x - unit.x) * bj_RADTODEG;
      unit.setAnimation(CLAIM_ANIMATIONS.get(unit.typeId) ?? "attack");
      unit.queueAnimation("stand");
      units.push(unit);
    }

    const distance = (u: Unit) => (u.x - x) * (u.x - x) + (u.y - y) * (u.y - y);
    const t = TimerUtils.newTimer();
    t.start(2, false, () => {
      units.sort((a, b) => distance(a) - distance(b));
      let next = 0;
      t.start(Math.min(0.15, 3 / units.length), true, () => {
        while (next < units.length && !units[next].isAlive()) next++;
        if (next >= units.length) {
          TimerUtils.releaseTimer(t);
          return;
        }
        const unit = units[next++];
        Effect.create(
          "Objects\\Spawnmodels\\Undead\\UndeadDissipate\\UndeadDissipate.mdl",
          unit.x,
          unit.y,
        ).destroy();
        unit.removeAbility(GARGOYLE_MORPHING);
        unit.kill();
      });
    });
  }

  private nextWave(playerId: number) {
    if (GameMap.WAVES.length > GameMap.PLAYER_WAVES[playerId]) {
      this.startWave(playerId);
    } else if (GetPlayerId(GetLocalPlayer()) === playerId) {
      DisplayTextToPlayer(
        GetLocalPlayer(),
        0,
        0,
        "No more waves! Defeat the remaining scourge.",
      );
    }
  }

  private startWave(playerId: number) {
    if (GameMap.IS_PLAYER_DEFEATED[playerId]) return;

    const vehicle = GameMap.PLAYER_VEHICLES[playerId];
    if (vehicle.unit != null) {
      const { x, y } = vehicle.unit;
      vehicle.lastKnownX = x;
      vehicle.lastKnownY = y;
    }

    const waveIndex = GameMap.PLAYER_WAVES[playerId];
    const { wave } = GameMap.WAVES[waveIndex];
    if (waveIndex > 0) {
      this.scoreboard.unlockWaveUpgrade(playerId, waveIndex);
    }
    const waveNumber = ++GameMap.PLAYER_WAVES[playerId];
    if (GetPlayerId(GetLocalPlayer()) === playerId) {
      DisplayTextToPlayer(
        GetLocalPlayer(),
        0,
        0,
        `Wave ${waveNumber} incoming!`,
      );
    }

    if (wave.freeRerolls != null) this.giveFreeRerolls(playerId, wave);

    const scourgePlayer = MapPlayer.fromIndex(playerId + 9);
    const plan = GameMap.PLAYER_CREEP_UPGRADES[playerId];
    for (const { upgrade, level } of plan?.waves[waveIndex] ?? []) {
      upgrade.apply(scourgePlayer, level);
    }
    this.creepingBlight.spread(playerId, waveIndex);

    if (waveNumber > 1) {
      this.payIncome(playerId);
    }

    this.champions.waveStarted(playerId, wave);
    const [firstPortal, secondPortal] = wave.portals;
    this.runningPortals[playerId] = 0;
    this.spawnPortal(playerId, firstPortal, 0, true);
    this.spawnPortal(playerId, secondPortal, 0, false);

    const t: Timer = TimerUtils.newTimer();
    this.waveTimers[playerId] = t;
    if (this.isWaveTimerPaused) t.pause();
    t.start(60, false, () => {
      TimerUtils.releaseTimer(t);
      this.waveTimers[playerId] = undefined;
      this.nextWave(playerId);
    });
  }

  private payIncome(playerId: number) {
    const player = MapPlayer.fromIndex(playerId);
    const gold = player.getState(PLAYER_STATE_RESOURCE_GOLD);
    if (hasRule(playerId, BlightRule.NO_INCOME)) return;
    const income = Math.floor(0.1 * gold);
    if (income < 1) return;

    const upkeepMult =
      (100 - player.getState(PLAYER_STATE_GOLD_UPKEEP_RATE)) * 0.01;
    const realIncome = Math.floor(income * upkeepMult);
    if (realIncome < 1) return;

    player.setState(PLAYER_STATE_RESOURCE_GOLD, gold + realIncome);
    if (GetPlayerId(GetLocalPlayer()) === playerId) {
      DisplayTextToPlayer(
        GetLocalPlayer(),
        0,
        0,
        `Income: |cffffcc00+${realIncome}|r`,
      );
    }
  }

  private spawnPortal(
    playerId: number,
    portalWaves: PortalWave[],
    index: number,
    isFirstPortal: boolean,
  ) {
    if (portalWaves.length === 0) return;
    if (index === 0) this.runningPortals[playerId]++;
    let { count } = portalWaves[index];
    const { delay, unitTypeId, attackImmediately } = portalWaves[index];
    const t: Timer = TimerUtils.newTimer();
    t.start(delay, true, () => {
      if (GameMap.IS_PLAYER_DEFEATED[playerId]) {
        TimerUtils.releaseTimer(t);
        return;
      }

      if (count > 0) {
        const scourgePlayer = MapPlayer.fromIndex(playerId + 9);
        const x = isFirstPortal
          ? GameMap.PLAYER_AREAS[playerId].minX + 640
          : GameMap.PLAYER_AREAS[playerId].maxX - 640;
        const y = isFirstPortal
          ? GameMap.PLAYER_AREAS[playerId].maxY - 640
          : GameMap.PLAYER_AREAS[playerId].minY + 640;
        const scourgeUnit = Unit.create(
          scourgePlayer,
          unitTypeId,
          x,
          y,
          isFirstPortal ? 315.0 : 135.0,
        );
        RemoveGuardPosition(scourgeUnit.handle);
        this.champions.spawned(playerId, scourgeUnit);

        const creep = new Creep(scourgeUnit, x, y, count);
        const creeps = GameMap.REMAINING_PLAYER_CREEPS[playerId + 9];
        creeps.set(scourgeUnit.id, creep);
        this.setCreepCount(playerId, creeps.size);

        if (attackImmediately) {
          const vehicle = GameMap.PLAYER_VEHICLES[playerId];
          const attackX = vehicle.lastKnownX;
          const attackY = vehicle.lastKnownY;
          creep.attackOrderPosition = [attackX, attackY];
          creep.unit.issueOrderAt(OrderId.Attack, attackX, attackY);
        }
      }

      if (--count <= 0) {
        TimerUtils.releaseTimer(t);
        if (portalWaves.length - 1 > index) {
          this.spawnPortal(playerId, portalWaves, index + 1, isFirstPortal);
        } else {
          this.runningPortals[playerId]--;
        }
      }
    });
  }
}
