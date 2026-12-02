import { Effect, Item, MapPlayer, Trigger, Unit } from "w3ts";
import { Vehicle } from "../../Vehicle";
import { Globals } from "../../../Utility/Globals";
import { weaponDummyAbilityIds } from "../../../Utility/WeaponDummyAbilityIds";
import { WeaponUpgradeRecipe } from "../../WeaponUpgradeRecipe";
import { Group } from "../../../Utility/Group";
import { GameMap } from "../../../Game/GameMap";
import { IncinerateDamageEvent } from "../../../Utility/DamageEngine/DamageEvents/IncinerateDamageEvent";
import { WeaponTimers } from "../../../Utility/WeaponTimers";
import { isTarget } from "../../../Utility/Enemies";

export class Incinerate extends WeaponUpgradeRecipe {
  public readonly cooldown = 0.5;
  public readonly itemTypeId = FourCC("I01K");
  public readonly merchantItemTypeId = FourCC("I01L");
  public readonly recipe: number[] = [FourCC("I00V"), FourCC("I00Y")];

  private readonly timers = new WeaponTimers();
  private readonly targets = new Map<number, Unit>();
  private readonly rocketUnitId: number = FourCC("u00Q");
  private deathTrigger: Trigger;

  public onInitialize(): void {
    this.deathTrigger = Trigger.create();
    this.deathTrigger.addAction(() => {
      const dying = Unit.fromHandle(GetTriggerUnit());
      const fire = IncinerateDamageEvent.FIRES.get(dying.id);
      if (fire == null) return;
      IncinerateDamageEvent.FIRES.delete(dying.id);
      fire.effect.destroy();

      const source = GameMap.PLAYER_VEHICLES[fire.playerId].unit;
      if (source == null) return;
      const owner = source.owner;
      Effect.create(
        "Abilities/Spells/Other/Incinerate/FireLordDeathExplode.mdl",
        dying.x,
        dying.y,
      ).destroy();
      const caught: Unit[] = [];
      const grp = Group.fromRange(200, dying.point);
      grp.for((u) => {
        if (u === dying) return;
        if (!isTarget(u, owner, { unseen: true })) return;

        caught.push(u);
      });
      grp.destroy();
      for (const u of caught) {
        // Lit first, so whatever the blast kills explodes in turn
        IncinerateDamageEvent.ignite(u, fire.playerId, 1);
        source.damageTarget(
          u.handle,
          25 * fire.stacks,
          false,
          false,
          ATTACK_TYPE_NORMAL,
          DAMAGE_TYPE_MAGIC,
          WEAPON_TYPE_WHOKNOWS,
        );
      }
    });
    this.deathTrigger.registerAnyUnitEvent(EVENT_PLAYER_UNIT_DEATH);
  }

  public onAcquire(
    vehicle: Vehicle,
    owner: MapPlayer,
    _item: Item,
    itemId: number,
    weaponIndex: number,
  ): void {
    const fire = () => {
      const hero = vehicle.unit;
      hero.startAbilityCooldown(
        weaponDummyAbilityIds[weaponIndex],
        this.cooldown,
      );

      let target = this.targets.get(itemId);
      if (
        target == null ||
        !target.isAlive() ||
        !target.isVisible(owner) ||
        (target.x - hero.x) * (target.x - hero.x) +
          (target.y - hero.y) * (target.y - hero.y) >
          650 * 650
      ) {
        target = undefined;
        let nearest = 0;
        const grp = Group.fromRange(650, hero.point);
        grp.for((u) => {
          if (!isTarget(u, owner)) return;

          const dx = u.x - hero.x;
          const dy = u.y - hero.y;
          if (target == null || dx * dx + dy * dy < nearest) {
            target = u;
            nearest = dx * dx + dy * dy;
          }
        });
        grp.destroy();
        if (target == null) {
          this.targets.delete(itemId);
          return;
        }
        this.targets.set(itemId, target);
      }

      const rocket = Unit.create(owner, this.rocketUnitId, hero.x, hero.y);
      rocket.applyTimedLife(Globals.TIMED_LIFE_BUFF_ID, 1.5);
      rocket.issueTargetOrder("attack", target);
    };
    this.timers.start(itemId, this.cooldown, fire);
    fire();
  }

  public onDrop(
    _vehicle: Vehicle,
    _owner: MapPlayer,
    _item: Item,
    itemId: number,
    _weaponIndex: number,
  ): void {
    this.timers.release(itemId);
    this.targets.delete(itemId);
  }
}
