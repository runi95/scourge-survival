import { Effect, Item, MapPlayer, Timer, Unit } from "w3ts";
import { OrderId } from "w3ts/globals/order";
import { Vehicle } from "../../Vehicle";
import { TimerUtils } from "../../../Utility/TimerUtils";
import { RandomNumberGenerator } from "../../../Utility/RandomNumberGenerator";
import { WeaponUpgradeRecipe } from "../../WeaponUpgradeRecipe";
import { weaponDummyAbilityIds } from "../../../Utility/WeaponDummyAbilityIds";
import { Globals } from "../../../Utility/Globals";
import { Group } from "../../../Utility/Group";

const MULT = Math.PI / 180;

interface Toughened {
  unit: Unit;
  // The life and armor it was given, taken back if the item goes
  life: number;
}

interface Squad {
  timer: Timer;
  // Seconds into the 8 s cycle
  second: number;
  riflemen: Unit[];
  // The player's summoned units toughened by this item, by handle id
  toughened: Map<number, Toughened>;
}

// Heal + Long Rifle: on purchase and every 8 s a Rifleman (h00P: the game's
// Rifleman, summoned, 24 - 30 every 1.4 s, with long rifles: range 700) blinks in 150 - 300 from
// the hero (Long Rifle's blink) and fights for 40 s, at most 5 at once.
// They are leashed like the other summons: one more than 600 from the hero
// is sent back to it, an idle one more than 300 away attack-moves to it.
// While the item is held every summoned unit of the player's (by its type's
// classification, so no dummies), these Riflemen too, is toughened once:
// +50% of its most life (its life too) and +5 armor, both taken back if the
// item is dropped. Checked every 0.5 s
export class Reinforcements extends WeaponUpgradeRecipe {
  public readonly cooldown = 8;
  public readonly itemTypeId = FourCC("I0GI");
  public readonly merchantItemTypeId = FourCC("I0GJ");
  public readonly recipe: number[] = [FourCC("I0GD"), FourCC("I00Y")];

  private readonly squads = new Map<number, Squad>();
  private readonly riflemanUnitTypeId: number = FourCC("h00P");

  public onAcquire(
    vehicle: Vehicle,
    owner: MapPlayer,
    _item: Item,
    itemId: number,
    weaponIndex: number,
  ): void {
    const squad: Squad = {
      timer: TimerUtils.newTimer(),
      second: 0,
      riflemen: [],
      toughened: new Map(),
    };
    this.squads.set(itemId, squad);

    let half = 0;
    const tick = () => {
      const hero = vehicle.unit;
      this.toughen(owner, squad);
      squad.riflemen = squad.riflemen.filter((u) => u.isAlive());

      if (half % 2 === 0) {
        if (squad.second === 0 && squad.riflemen.length < 5) {
          hero.startAbilityCooldown(
            weaponDummyAbilityIds[weaponIndex],
            this.cooldown,
          );
          this.call(owner, hero, squad);
        }
        squad.second = squad.second >= this.cooldown - 1 ? 0 : squad.second + 1;
      }
      half++;

      for (const u of squad.riflemen) {
        const dx = u.x - hero.x;
        const dy = u.y - hero.y;
        if (dx * dx + dy * dy > 600 * 600) {
          u.issueOrderAt(OrderId.Move, hero.x, hero.y);
        } else if (u.currentOrder === 0 && dx * dx + dy * dy > 300 * 300) {
          u.issueOrderAt(OrderId.Attack, hero.x, hero.y);
        }
      }
    };
    tick();
    squad.timer.start(0.5, true, tick);
  }

  public onDrop(
    _vehicle: Vehicle,
    _owner: MapPlayer,
    _item: Item,
    itemId: number,
    _weaponIndex: number,
  ): void {
    const squad = this.squads.get(itemId);
    this.squads.delete(itemId);
    if (squad == null) return;
    TimerUtils.releaseTimer(squad.timer);
    for (const u of squad.riflemen) {
      if (u.isAlive()) u.kill();
    }
    // The toughening goes with the item
    for (const t of squad.toughened.values()) {
      if (!t.unit.isAlive()) continue;
      t.unit.maxLife = t.unit.maxLife - t.life;
      t.unit.armor = t.unit.armor - 5;
    }
    squad.toughened.clear();
  }

  // A Rifleman blinks in near the hero
  private call(owner: MapPlayer, hero: Unit, squad: Squad): void {
    const radians = RandomNumberGenerator.random(0, 359) * MULT;
    const distance = RandomNumberGenerator.random(150, 300);
    const x = hero.x + distance * Math.cos(radians);
    const y = hero.y + distance * Math.sin(radians);
    Effect.create(
      "Abilities/Spells/NightElf/Blink/BlinkTarget.mdl",
      x,
      y,
    ).destroy();
    const rifleman = Unit.create(
      owner,
      this.riflemanUnitTypeId,
      x,
      y,
      hero.facing,
    );
    rifleman.applyTimedLife(Globals.TIMED_LIFE_BUFF_ID, 40);
    squad.riflemen.push(rifleman);
  }

  // Every summoned unit of the player's not toughened yet: +50% life, +5 armor
  private toughen(owner: MapPlayer, squad: Squad): void {
    for (const [id, t] of squad.toughened) {
      if (!t.unit.isAlive()) squad.toughened.delete(id);
    }
    const g = CreateGroup();
    GroupEnumUnitsOfPlayer(g, owner.handle, null);
    const grp = Group.fromHandle(g);
    grp.for((u) => {
      if (!u.isAlive()) return;
      if (squad.toughened.has(u.id)) return;
      if (!IsUnitIdType(u.typeId, UNIT_TYPE_SUMMONED)) return;

      const life = Math.floor(u.maxLife * 0.5);
      u.maxLife = u.maxLife + life;
      u.life = u.life + life;
      u.armor = u.armor + 5;
      squad.toughened.set(u.id, { unit: u, life });
      Effect.createAttachment(
        "Abilities/Spells/Human/Heal/HealTarget.mdl",
        u,
        "origin",
      ).destroy();
    });
    grp.destroy();
  }
}
