import { Item, MapPlayer, Timer, Unit } from "w3ts";
import { Vehicle } from "../../Vehicle";
import { TimerUtils } from "../../../Utility/TimerUtils";
import { weaponDummyAbilityIds } from "../../../Utility/WeaponDummyAbilityIds";
import { WeaponUpgradeRecipe } from "../../WeaponUpgradeRecipe";
import { RandomNumberGenerator } from "../../../Utility/RandomNumberGenerator";

const MULT = Math.PI / 180;

interface Team {
  unit: Unit | undefined;
  back: number;
  timer: Timer;
}

export class MortarTeam extends WeaponUpgradeRecipe {
  public readonly cooldown = 15;
  public readonly itemTypeId = FourCC("I01M");
  public readonly merchantItemTypeId = FourCC("I01N");
  public readonly recipe: number[] = [FourCC("I000"), FourCC("I00M")];

  private readonly teams = new Map<number, Team>();
  private readonly mortarTeamUnitTypeId: number = FourCC("h006");

  public onAcquire(
    vehicle: Vehicle,
    owner: MapPlayer,
    _item: Item,
    itemId: number,
    weaponIndex: number,
  ): void {
    const team: Team = {
      unit: undefined,
      back: 0,
      timer: TimerUtils.newTimer(),
    };
    this.teams.set(itemId, team);

    const tick = () => {
      const hero = vehicle.unit;
      const { unit } = team;
      if (unit == null || !unit.isAlive()) {
        if (unit != null) {
          team.unit = undefined;
          team.back = this.cooldown;
          hero.startAbilityCooldown(
            weaponDummyAbilityIds[weaponIndex],
            this.cooldown,
          );
          // Counted from the next tick, so it ends with the icon's cooldown
          return;
        }
        team.back -= 0.5;
        if (team.back <= 0) this.summon(hero, owner, team);
        return;
      }

      // A longer leash than other summons: it shells from afar
      const dx = unit.x - hero.x;
      const dy = unit.y - hero.y;
      if (dx * dx + dy * dy > 1200 * 1200) {
        unit.issueOrderAt("move", hero.x, hero.y);
      } else if (unit.currentOrder === 0 && dx * dx + dy * dy > 300 * 300) {
        unit.issueOrderAt("attack", hero.x, hero.y);
      }
    };
    tick();
    team.timer.start(0.5, true, tick);
  }

  public onDrop(
    vehicle: Vehicle,
    _owner: MapPlayer,
    _item: Item,
    itemId: number,
    weaponIndex: number,
  ): void {
    const team = this.teams.get(itemId);
    this.teams.delete(itemId);
    if (team == null) return;
    TimerUtils.releaseTimer(team.timer);
    const { unit } = team;
    if (unit != null && unit.isAlive()) unit.kill();
    // Fell since the last tick: its wait goes on the icon to last through the drop
    else if (unit != null) {
      vehicle.unit.startAbilityCooldown(
        weaponDummyAbilityIds[weaponIndex],
        this.cooldown,
      );
    }
  }

  private summon(hero: Unit, owner: MapPlayer, team: Team) {
    const radians = RandomNumberGenerator.random(0, 359) * MULT;
    team.unit = Unit.create(
      owner,
      this.mortarTeamUnitTypeId,
      hero.x + 300 * Math.cos(radians),
      hero.y + 300 * Math.sin(radians),
      hero.facing,
    );
  }
}
