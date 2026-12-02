import { Timer } from "w3ts";
import { TimerUtils } from "./TimerUtils";

// A weapon's repeating timer for each of its items, by item handle id
export class WeaponTimers {
  private readonly timers = new Map<number, Timer>();

  public start(itemId: number, period: number, tick: (this: void) => void) {
    const t = TimerUtils.newTimer();
    this.timers.set(itemId, t);
    t.start(period, true, tick);
  }

  public release(itemId: number): void {
    const t = this.timers.get(itemId);
    if (t == null) return;
    this.timers.delete(itemId);
    TimerUtils.releaseTimer(t);
  }
}
