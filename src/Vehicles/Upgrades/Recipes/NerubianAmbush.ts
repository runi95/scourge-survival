import { Effect, Item, MapPlayer, Point, Timer, Unit } from "w3ts";
import { TimerUtils } from "../../../Utility/TimerUtils";
import { Vehicle } from "../../Vehicle";
import { GameMap } from "../../../Game/GameMap";
import { Globals } from "../../../Utility/Globals";
import { weaponDummyAbilityIds } from "../../../Utility/WeaponDummyAbilityIds";
import { WeaponUpgradeRecipe } from "../../WeaponUpgradeRecipe";
import { Group } from "../../../Utility/Group";

interface Hunt {
  busy: boolean;
  // Seconds until new spikes can set out
  wait: number;
  weaponIndex: number;
  timer: Timer;
  tick: (this: void) => void;
}

// Sends spikes burrowing after the enemy ground unit farthest from the hero
// anywhere in the player's area. They curve to follow it, impaling every enemy
// on their way (70), and erupt under it once they catch up (105 to what they
// toss, 175 more to the prey). New spikes set out 2 seconds after the last
// ones erupted
export class NerubianAmbush extends WeaponUpgradeRecipe {
  public readonly cooldown = 2;
  public readonly itemTypeId = FourCC("I04Y");
  public readonly merchantItemTypeId = FourCC("I04Z");
  public readonly recipe: number[] = [FourCC("I04O"), FourCC("I001")];

  private readonly hunts = new Map<number, Hunt>();
  // Items whose spikes are on their way: they keep going when the item is
  // dropped, and a hunt of the item picked up again waits for them
  private readonly burrowing = new Set<number>();
  private readonly dummyUnitId: number = FourCC("u000");
  private readonly impaleAbilityId: number = FourCC("A00A");

  public onAcquire(
    vehicle: Vehicle,
    owner: MapPlayer,
    _item: Item,
    itemId: number,
    weaponIndex: number,
  ): void {
    const hunt: Hunt = {
      busy: this.burrowing.has(itemId),
      wait: 0,
      weaponIndex,
      timer: TimerUtils.newTimer(),
      tick: undefined,
    };
    this.hunts.set(itemId, hunt);
    const playerId = owner.id;
    const area = GameMap.PLAYER_AREAS[playerId];
    const scourgePlayer = MapPlayer.fromIndex(playerId + 9);

    hunt.tick = () => {
      if (hunt.busy) return;
      hunt.wait -= 0.25;
      if (hunt.wait > 0) return;

      const { x, y } = vehicle.unit;
      let prey: Unit | undefined;
      let preyDistance = 0;
      const grp = Group.fromRectOfPlayer(area, scourgePlayer);
      grp.for((u) => {
        if (!u.isAlive()) return;
        if (u.isUnitType(UNIT_TYPE_STRUCTURE)) return;
        if (u.isUnitType(UNIT_TYPE_FLYING)) return;

        const distance = (u.x - x) * (u.x - x) + (u.y - y) * (u.y - y);
        if (prey != null && distance <= preyDistance) return;
        prey = u;
        preyDistance = distance;
      });
      grp.destroy();
      if (prey == null) return;

      hunt.busy = true;
      this.burrowing.add(itemId);
      this.burrow(vehicle.unit, owner, prey, () => {
        this.burrowing.delete(itemId);
        // (the hunt of the item as it is now: it may have been dropped, and
        // picked up again into another slot, while they burrowed)
        const now = this.hunts.get(itemId);
        if (now == null) return;
        now.busy = false;
        now.wait = this.cooldown;
        // (its ticks from now on, so that the wait ends with the cooldown)
        now.timer.start(0.25, true, now.tick);
        vehicle.unit.startAbilityCooldown(
          weaponDummyAbilityIds[now.weaponIndex],
          this.cooldown,
        );
      });
    };
    hunt.timer.start(0.25, true, hunt.tick);
  }

  public onDrop(
    _vehicle: Vehicle,
    _owner: MapPlayer,
    _item: Item,
    itemId: number,
    _weaponIndex: number,
  ): void {
    const hunt = this.hunts.get(itemId);
    this.hunts.delete(itemId);
    TimerUtils.releaseTimer(hunt.timer);
  }

  // The spikes' head moves 90 every 0.1 seconds towards where the prey is
  // now
  private burrow(
    hero: Unit,
    owner: MapPlayer,
    prey: Unit,
    done: (this: void) => void,
  ): void {
    let { x, y } = hero;
    const at = Point.create(x, y);
    const impaled = new Set<number>([prey.id]);
    let tx = prey.x;
    let ty = prey.y;
    const t = TimerUtils.newTimer();
    t.start(0.1, true, () => {
      if (prey.isAlive()) {
        tx = prey.x;
        ty = prey.y;
      }
      const angle = Math.atan2(ty - y, tx - x);
      const left = Math.sqrt((tx - x) * (tx - x) + (ty - y) * (ty - y));
      if (left > 90) {
        x += 90 * Math.cos(angle);
        y += 90 * Math.sin(angle);
        Effect.create(
          "Abilities/Spells/Undead/Impale/ImpaleMissTarget.mdl",
          x,
          y,
        ).destroy();
        at.setPosition(x, y);
        const grp = Group.fromRange(110, at);
        grp.for((u) => {
          if (!u.isAlive()) return;
          if (!u.isEnemy(owner)) return;
          if (u.isUnitType(UNIT_TYPE_STRUCTURE)) return;
          if (u.isUnitType(UNIT_TYPE_FLYING)) return;
          if (impaled.has(u.id)) return;

          impaled.add(u.id);
          hero.damageTarget(
            u.handle,
            70,
            false,
            false,
            ATTACK_TYPE_NORMAL,
            DAMAGE_TYPE_MAGIC,
            WEAPON_TYPE_WHOKNOWS,
          );
        });
        grp.destroy();
        return;
      }

      TimerUtils.releaseTimer(t);
      at.destroy();
      done();
      // They erupt under the prey, tossing it and what stands behind it
      const dummy = Unit.create(
        owner,
        this.dummyUnitId,
        x - 100 * Math.cos(angle),
        y - 100 * Math.sin(angle),
      );
      dummy.applyTimedLife(Globals.TIMED_LIFE_BUFF_ID, 3);
      dummy.addAbility(this.impaleAbilityId);
      BlzSetAbilityRealLevelField(
        dummy.getAbility(this.impaleAbilityId),
        ABILITY_RLF_DAMAGE_DEALT_UIM3,
        0,
        105,
      );
      dummy.issueOrderAt(
        "impale",
        x + 100 * Math.cos(angle),
        y + 100 * Math.sin(angle),
      );
      if (prey.isAlive() && left <= 150) {
        hero.damageTarget(
          prey.handle,
          175,
          false,
          false,
          ATTACK_TYPE_NORMAL,
          DAMAGE_TYPE_MAGIC,
          WEAPON_TYPE_WHOKNOWS,
        );
      }
    });
  }
}
