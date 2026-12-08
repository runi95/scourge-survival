import { TimerUtils } from "./TimerUtils";

// Marker that only shows the stun stars
const stunAbilityId: number = FourCC("A02A");

// Anything that stops a unit acting: the marker, stuns, hexes
const DISABLED = [
  stunAbilityId,
  FourCC("BSTN"),
  FourCC("BPSE"),
  FourCC("Bply"),
  FourCC("BOhx"),
];

export class StunUtils {
  // Seconds of stun left, by unit handle id
  private static readonly STUNNED_UNITS_MAP = new Map<number, number>();

  protected constructor() {}

  public static isDisabled(u: unit): boolean {
    for (const id of DISABLED) {
      if (GetUnitAbilityLevel(u, id) > 0) return true;
    }
    return false;
  }

  public static stunUnit(u: unit, duration: number): void {
    const handleId: number = GetHandleId(u);
    const left = this.STUNNED_UNITS_MAP.get(handleId);
    if (left != null) {
      this.STUNNED_UNITS_MAP.set(handleId, left + duration);
      return;
    }

    this.STUNNED_UNITS_MAP.set(handleId, duration);
    UnitAddAbility(u, stunAbilityId);
    BlzPauseUnitEx(u, true);
    const t = TimerUtils.newTimer();
    t.start(0.05, true, () => {
      const remaining = this.STUNNED_UNITS_MAP.get(handleId) - 0.05;
      if (remaining > 0) {
        this.STUNNED_UNITS_MAP.set(handleId, remaining);
        return;
      }

      UnitRemoveAbility(u, stunAbilityId);
      BlzPauseUnitEx(u, false);
      this.STUNNED_UNITS_MAP.delete(handleId);
      TimerUtils.releaseTimer(t);
    });
  }
}
