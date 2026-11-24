import { Effect, Item, MapPlayer, Timer, Unit } from "w3ts";
import { TimerUtils } from "../../../Utility/TimerUtils";
import { Vehicle } from "../../Vehicle";
import { weaponDummyAbilityIds } from "../../../Utility/WeaponDummyAbilityIds";
import { WeaponUpgradeRecipe } from "../../WeaponUpgradeRecipe";
import {
  WarDanceDamageEvent,
  WarDanceTotem,
} from "../../../Utility/DamageEngine/DamageEvents/WarDanceDamageEvent";

interface Dance {
  timer: Timer;
  // The totem standing now, its place and level, and its seconds
  totem: Unit | undefined;
  entry: WarDanceTotem | undefined;
  seconds: number;
}

// Healing Ward + War Stomp: on purchase and every 40 s a War Dance Totem
// (o00H: the Tauren Totem's model at 0.45 scale, invulnerable) is put down at
// the hero for 30 s. The dance builds: level 1 at first, a level more every
// 3 s, and from 12 s on level 5 till it ends; each step a small War Stomp at
// the totem (its art only). At level n the player's units within 700 of the
// totem are healed (A06V, the Healing Ward's aura: 0.5, 1, 1.5, 2 and 3% of
// their most life a second) and deal 6n% more damage (WarDanceDamageEvent:
// to 30%, the dummies of the hero's weapons too); A06W, War Drums with no
// bonus of its own, shows its War Dance buff on them
export class WarDance extends WeaponUpgradeRecipe {
  public readonly cooldown = 40;
  public readonly itemTypeId = FourCC("I08Y");
  public readonly merchantItemTypeId = FourCC("I08Z");
  public readonly recipe: number[] = [FourCC("I0GA"), FourCC("I05H")];

  private readonly dances = new Map<number, Dance>();
  private readonly totemUnitTypeId: number = FourCC("o00H");
  private readonly healAbilityId: number = FourCC("A06V");

  public onAcquire(
    vehicle: Vehicle,
    owner: MapPlayer,
    _item: Item,
    itemId: number,
    weaponIndex: number,
  ): void {
    const dance: Dance = {
      timer: TimerUtils.newTimer(),
      totem: undefined,
      entry: undefined,
      seconds: 0,
    };
    this.dances.set(itemId, dance);

    const tick = () => {
      if (dance.seconds % this.cooldown === 0) {
        const hero = vehicle.unit;
        hero.startAbilityCooldown(
          weaponDummyAbilityIds[weaponIndex],
          this.cooldown,
        );
        this.begin(owner, hero, dance);
      } else if (dance.totem != null) {
        const step = dance.seconds % this.cooldown;
        if (step % 3 === 0 && dance.entry.level < 5) this.raise(dance);
        if (step >= 30) this.end(owner, dance);
      }
      dance.seconds++;
    };
    tick();
    dance.timer.start(1, true, tick);
  }

  public onDrop(
    _vehicle: Vehicle,
    owner: MapPlayer,
    _item: Item,
    itemId: number,
    _weaponIndex: number,
  ): void {
    const dance = this.dances.get(itemId);
    this.dances.delete(itemId);
    if (dance == null) return;
    TimerUtils.releaseTimer(dance.timer);
    this.end(owner, dance);
  }

  private begin(owner: MapPlayer, hero: Unit, dance: Dance): void {
    this.end(owner, dance);
    const { x, y } = hero;
    dance.totem = Unit.create(owner, this.totemUnitTypeId, x, y, 270);
    dance.entry = { x, y, level: 1 };
    const totems = WarDanceDamageEvent.TOTEMS.get(owner.id) ?? [];
    totems.push(dance.entry);
    WarDanceDamageEvent.TOTEMS.set(owner.id, totems);
    this.beat(x, y, 1);
  }

  // A level more: the healing up and the damage with it
  private raise(dance: Dance): void {
    const level = dance.entry.level + 1;
    dance.entry.level = level;
    dance.totem.setAbilityLevel(this.healAbilityId, level);
    this.beat(dance.entry.x, dance.entry.y, level);
  }

  // The dance's beat: a War Stomp at the totem, bigger as it builds
  private beat(x: number, y: number, level: number): void {
    const stomp = Effect.create(
      "Abilities/Spells/Orc/WarStomp/WarStompCaster.mdl",
      x,
      y,
    );
    stomp.scale = 0.4 + 0.1 * level;
    stomp.destroy();
  }

  private end(owner: MapPlayer, dance: Dance): void {
    if (dance.entry != null) {
      const totems = WarDanceDamageEvent.TOTEMS.get(owner.id) ?? [];
      const i = totems.indexOf(dance.entry);
      if (i >= 0) totems.splice(i, 1);
      dance.entry = undefined;
    }
    dance.totem?.destroy();
    dance.totem = undefined;
  }
}
