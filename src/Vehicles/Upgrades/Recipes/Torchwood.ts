import { Effect, Item, MapPlayer, Point, Timer, Unit } from "w3ts";
import { TimerUtils } from "../../../Utility/TimerUtils";
import { Vehicle } from "../../Vehicle";
import { Globals } from "../../../Utility/Globals";
import { weaponDummyAbilityIds } from "../../../Utility/WeaponDummyAbilityIds";
import { WeaponUpgradeRecipe } from "../../WeaponUpgradeRecipe";
import { RandomNumberGenerator } from "../../../Utility/RandomNumberGenerator";
import { Group } from "../../../Utility/Group";

const MULT = Math.PI / 180;

interface Torch {
  unit: Unit;
  flames: Effect | undefined;
  // An arrow on its way
  aimedAt: boolean;
}

interface Stand {
  torches: Torch[];
  timers: Timer[];
}

// Every 15 seconds 2 Treants (e003: 42, 300 life, 15 s). Every 3 seconds an
// arrow (1200 a second) at the unlit Treant with the most enemies within 200
// of it: it burns 20 a second to every enemy within 200 of it and loses 30 life
// a second. When a lit Treant falls: 60 to every enemy within 250
export class Torchwood extends WeaponUpgradeRecipe {
  public readonly cooldown = 15;
  public readonly itemTypeId = FourCC("I0F0");
  public readonly merchantItemTypeId = FourCC("I0F1");
  public readonly recipe: number[] = [FourCC("I04P"), FourCC("I05N")];

  private readonly stands = new Map<number, Stand>();
  private readonly treantUnitTypeId: number = FourCC("e003");

  public onAcquire(
    vehicle: Vehicle,
    owner: MapPlayer,
    _item: Item,
    itemId: number,
    weaponIndex: number,
  ): void {
    const stand: Stand = { torches: [], timers: [] };
    this.stands.set(itemId, stand);

    const summon = () => {
      const hero = vehicle.unit;
      hero.startAbilityCooldown(
        weaponDummyAbilityIds[weaponIndex],
        this.cooldown,
      );
      for (let i = 0; i < 2; i++) {
        const radians = RandomNumberGenerator.random(0, 359) * MULT;
        const unit = Unit.create(
          owner,
          this.treantUnitTypeId,
          hero.x + 150 * Math.cos(radians),
          hero.y + 150 * Math.sin(radians),
        );
        unit.applyTimedLife(Globals.TIMED_LIFE_BUFF_ID, 15);
        unit.setAnimation("birth");
        stand.torches.push({ unit, flames: undefined, aimedAt: false });
      }
    };
    summon();
    const summons = TimerUtils.newTimer();
    summons.start(this.cooldown, true, summon);

    const arrows = TimerUtils.newTimer();
    arrows.start(3, true, () => {
      const torch = this.pick(owner, stand);
      if (torch != null) this.shoot(vehicle.unit, torch);
    });

    const burn = TimerUtils.newTimer();
    burn.start(1, true, () => this.burn(vehicle.unit, owner, stand));
    stand.timers.push(summons, arrows, burn);
  }

  public onDrop(
    _vehicle: Vehicle,
    _owner: MapPlayer,
    _item: Item,
    itemId: number,
    _weaponIndex: number,
  ): void {
    const stand = this.stands.get(itemId);
    this.stands.delete(itemId);
    if (stand == null) return;
    for (const t of stand.timers) TimerUtils.releaseTimer(t);
    for (const torch of stand.torches) {
      if (torch.flames != null) torch.flames.destroy();
    }
    stand.torches.length = 0;
  }

  private enemiesAround(
    owner: MapPlayer,
    x: number,
    y: number,
    radius: number,
  ): Unit[] {
    const enemies: Unit[] = [];
    const at = Point.create(x, y);
    const grp = Group.fromRange(radius, at);
    grp.for((u) => {
      if (!u.isAlive()) return;
      if (!u.isEnemy(owner)) return;
      if (u.isUnitType(UNIT_TYPE_STRUCTURE)) return;

      enemies.push(u);
    });
    grp.destroy();
    at.destroy();
    return enemies;
  }

  private pick(owner: MapPlayer, stand: Stand): Torch | undefined {
    let best: Torch | undefined;
    let most = 0;
    for (const torch of stand.torches) {
      if (torch.flames != null || torch.aimedAt) continue;
      if (!torch.unit.isAlive()) continue;
      const around = this.enemiesAround(
        owner,
        torch.unit.x,
        torch.unit.y,
        200,
      ).length;
      if (around > most) {
        best = torch;
        most = around;
      }
    }
    return best;
  }

  private shoot(hero: Unit, torch: Torch) {
    torch.aimedAt = true;
    const missile = Effect.create(
      "Abilities/Weapons/SearingArrow/SearingArrowMissile.mdl",
      hero.x,
      hero.y,
    );
    missile.z = 90;
    const t = TimerUtils.newTimer();
    t.start(0.03, true, () => {
      const dx = torch.unit.x - missile.x;
      const dy = torch.unit.y - missile.y;
      const d = Math.sqrt(dx * dx + dy * dy);
      if (d > 36) {
        missile.x += (36 * dx) / d;
        missile.y += (36 * dy) / d;
        missile.setYaw(Atan2(dy, dx));
        return;
      }
      TimerUtils.releaseTimer(t);
      missile.destroy();
      if (!torch.unit.isAlive()) return;
      torch.flames = Effect.createAttachment(
        "Abilities/Spells/Other/ImmolationRed/ImmolationRedTarget.mdl",
        torch.unit,
        "origin",
      );
    });
  }

  private burn(hero: Unit, owner: MapPlayer, stand: Stand) {
    for (let i = stand.torches.length - 1; i >= 0; i--) {
      const torch = stand.torches[i];
      const { unit, flames } = torch;
      if (!unit.isAlive()) {
        stand.torches.splice(i, 1);
        if (flames != null) {
          flames.destroy();
          this.burst(hero, owner, unit.x, unit.y);
        }
        continue;
      }
      if (flames == null) continue;

      for (const u of this.enemiesAround(owner, unit.x, unit.y, 200)) {
        Effect.createAttachment(
          "Abilities/Spells/NightElf/Immolation/ImmolationDamage.mdl",
          u,
          "head",
        ).destroy();
        hero.damageTarget(
          u.handle,
          20,
          false,
          false,
          ATTACK_TYPE_NORMAL,
          DAMAGE_TYPE_MAGIC,
          WEAPON_TYPE_WHOKNOWS,
        );
      }
      if (unit.life > 30) unit.life -= 30;
      else unit.kill();
    }
  }

  private burst(hero: Unit, owner: MapPlayer, x: number, y: number) {
    Effect.create(
      "Abilities/Spells/Other/Incinerate/FireLordDeathExplode.mdl",
      x,
      y,
    ).destroy();
    for (const u of this.enemiesAround(owner, x, y, 250)) {
      hero.damageTarget(
        u.handle,
        60,
        false,
        false,
        ATTACK_TYPE_NORMAL,
        DAMAGE_TYPE_MAGIC,
        WEAPON_TYPE_WHOKNOWS,
      );
    }
  }
}
