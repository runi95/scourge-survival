import { Effect, Timer, Trigger, Unit } from "w3ts";
import { AreaBurn } from "../../Utility/AreaBurn";
import { TimerUtils } from "../../Utility/TimerUtils";

interface Binding {
  timer: Timer;
  acquireRange: number;
}

// An Immolation: the game takes its cost and cooldown, drains its mana and
// turns it off when the mana runs out; it is on while its buff is
export class Earthbound {
  private readonly earthboundAbilityId = FourCC("A07L");
  private readonly earthboundBuffId = FourCC("B010");
  // Share of maximum life a second
  private readonly regeneration = [0.02, 0.025, 0.03, 0.035, 0.04];
  private readonly stompDamage = [25, 40, 55, 70, 85];
  // By unit handle id
  private readonly bound = new Map<number, Binding>();

  constructor() {
    const trig = Trigger.create();
    trig.addAction(() => {
      if (GetSpellAbilityId() !== this.earthboundAbilityId) return;

      this.bind(Unit.fromEvent());
    });
    trig.registerAnyUnitEvent(EVENT_PLAYER_UNIT_SPELL_EFFECT);
  }

  // A propulsion window of 0 keeps it from walking but not from turning to
  // shoot; with Move disabled it could only hit what it faced. It takes up
  // no target beyond its reach meanwhile, as it can't chase one
  private bind(shaman: Unit): void {
    if (this.bound.has(shaman.id)) return;

    const level = shaman.getAbilityLevel(this.earthboundAbilityId);
    SetUnitPropWindow(shaman.handle, 0);
    const { acquireRange } = shaman;
    shaman.acquireRange = BlzGetUnitWeaponRealField(
      shaman.handle,
      UNIT_WEAPON_RF_ATTACK_RANGE,
      0,
    );
    Effect.create(
      "Abilities/Spells/Orc/WarStomp/WarStompCaster.mdl",
      shaman.x,
      shaman.y,
    ).destroy();
    AreaBurn.hit({
      source: shaman,
      x: shaman.x,
      y: shaman.y,
      rings: [{ radius: 250, damage: this.stompDamage[level - 1] }],
      air: false,
      ground: true,
    });
    const timer = TimerUtils.newTimer();
    this.bound.set(shaman.id, { timer, acquireRange });
    timer.start(0.1, true, () => {
      if (
        !shaman.isAlive() ||
        shaman.getAbilityLevel(this.earthboundBuffId) < 1
      ) {
        this.release(shaman);
        return;
      }

      const level = shaman.getAbilityLevel(this.earthboundAbilityId);
      shaman.life += shaman.maxLife * this.regeneration[level - 1] * 0.1;
    });
  }

  private release(shaman: Unit): void {
    const binding = this.bound.get(shaman.id);
    if (binding == null) return;

    this.bound.delete(shaman.id);
    TimerUtils.releaseTimer(binding.timer);
    SetUnitPropWindow(
      shaman.handle,
      GetUnitDefaultPropWindow(shaman.handle) * bj_DEGTORAD,
    );
    shaman.acquireRange = binding.acquireRange;
  }
}
