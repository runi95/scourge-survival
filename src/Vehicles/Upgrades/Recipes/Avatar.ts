import { Effect, Item, MapPlayer, Timer, Unit } from "w3ts";
import { TimerUtils } from "../../../Utility/TimerUtils";
import { Vehicle } from "../../Vehicle";
import { Globals } from "../../../Utility/Globals";
import { weaponDummyAbilityIds } from "../../../Utility/WeaponDummyAbilityIds";
import { WeaponUpgradeRecipe } from "../../WeaponUpgradeRecipe";
import { Group } from "../../../Utility/Group";

interface Form {
  slam: number;
  left: number;
  avatarSlams: number;
  scale: number | undefined;
  effect: Effect | undefined;
  timer: Timer;
}

export class Avatar extends WeaponUpgradeRecipe {
  public readonly cooldown = 8;
  public readonly itemTypeId = FourCC("I076");
  public readonly merchantItemTypeId = FourCC("I077");
  public readonly recipe: number[] = [FourCC("I05C"), FourCC("I05C")];

  private readonly forms = new Map<number, Form>();
  private readonly dummyUnitId: number = FourCC("u000");
  private readonly clapAbilityId: number = FourCC("A03Z");
  private readonly avatarClapAbilityId: number = FourCC("A05N");
  private readonly buildUp: number[] = [6, 5, 4, 3, 2, 1.5, 0.5];

  public onAcquire(
    vehicle: Vehicle,
    owner: MapPlayer,
    _item: Item,
    itemId: number,
    weaponIndex: number,
  ): void {
    const form: Form = {
      // (the first slam at once)
      slam: 0,
      left: 0,
      avatarSlams: 0,
      scale: undefined,
      effect: undefined,
      timer: TimerUtils.newTimer(),
    };
    this.forms.set(itemId, form);
    const startCooldown = (seconds: number) => {
      vehicle.unit.startAbilityCooldown(
        weaponDummyAbilityIds[weaponIndex],
        seconds,
      );
    };

    const tick = () => {
      const hero = vehicle.unit;
      form.left -= 0.1;
      if (form.left > 0.01) return;

      if (form.avatarSlams > 0) {
        form.avatarSlams--;
        this.clap(hero, owner, this.avatarClapAbilityId);
        if (form.avatarSlams > 0) {
          form.left = 1;
          startCooldown(1);
          return;
        }
        // The last Avatar slam: a second later it starts over (its whole wait
        // on the icon now, so that a drop in that second keeps it)
        form.slam = 0;
        form.left = 1 + this.cooldown;
        startCooldown(form.left);
        const shrink = TimerUtils.newTimer();
        shrink.start(1, false, () => {
          TimerUtils.releaseTimer(shrink);
          if (form.scale != null) this.shrink(form, vehicle.unit);
        });
        return;
      }

      if (!this.enemiesWithin(owner, hero, 800)) {
        form.left = 0;
        return;
      }

      if (form.slam < this.buildUp.length) {
        this.clap(hero, owner, this.clapAbilityId);
        form.left = this.buildUp[form.slam];
        form.slam++;
        startCooldown(form.left);
        return;
      }

      // 30 seconds in (22 after a pickup, whose first slam is at once)
      this.grow(form, hero);
      this.clap(hero, owner, this.avatarClapAbilityId);
      form.avatarSlams = 4;
      form.left = 1;
      startCooldown(1);
    };
    form.timer.start(0.1, true, tick);
    tick();
  }

  public onDrop(
    vehicle: Vehicle,
    _owner: MapPlayer,
    _item: Item,
    itemId: number,
    _weaponIndex: number,
  ): void {
    const form = this.forms.get(itemId);
    this.forms.delete(itemId);
    if (form == null) return;
    TimerUtils.releaseTimer(form.timer);
    if (form.scale != null) this.shrink(form, vehicle.unit);
  }

  private clap(hero: Unit, owner: MapPlayer, abilityId: number) {
    const dummy = Unit.create(owner, this.dummyUnitId, hero.x, hero.y);
    dummy.applyTimedLife(Globals.TIMED_LIFE_BUFF_ID, 1);
    dummy.addAbility(abilityId);
    dummy.issueImmediateOrder("thunderclap");
    const effect = Effect.create(
      "Abilities/Spells/Human/ThunderClap/ThunderClapCaster.mdl",
      hero.x,
      hero.y,
    );
    if (abilityId === this.avatarClapAbilityId) effect.scale = 2;
    effect.destroy();
  }

  private grow(form: Form, hero: Unit) {
    if (form.scale != null) return;
    form.scale = BlzGetUnitRealField(hero.handle, UNIT_RF_SCALING_VALUE);
    hero.setScale(2 * form.scale, 2 * form.scale, 2 * form.scale);
    Effect.create(
      "Abilities/Spells/Human/Avatar/AvatarCaster.mdl",
      hero.x,
      hero.y,
    ).destroy();
    form.effect = Effect.createAttachment(
      "Abilities/Spells/Human/Avatar/AvatarCaster.mdl",
      hero,
      "origin",
    );
  }

  private shrink(form: Form, hero: Unit) {
    hero.setScale(form.scale, form.scale, form.scale);
    form.scale = undefined;
    if (form.effect != null) form.effect.destroy();
    form.effect = undefined;
  }

  private enemiesWithin(owner: MapPlayer, hero: Unit, range: number): boolean {
    let found = false;
    const grp = Group.fromRange(range, hero.point);
    grp.for((u) => {
      if (!u.isAlive()) return;
      if (!u.isEnemy(owner)) return;
      if (u.isUnitType(UNIT_TYPE_STRUCTURE)) return;
      if (u.isUnitType(UNIT_TYPE_FLYING)) return;

      found = true;
    });
    grp.destroy();
    return found;
  }
}
