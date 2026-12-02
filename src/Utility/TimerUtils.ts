import { Timer } from "w3ts";

export class TimerUtils {
  private static readonly QUANTITY = 256;
  private static readonly MAX_SIZE = 8190;

  private static readonly TIMER_QUEUE: Timer[] = [];

  protected constructor() {}

  static {
    for (let i = 0; i < this.QUANTITY; i++) {
      this.TIMER_QUEUE.push(Timer.create());
    }
  }

  public static newTimer(): Timer {
    return this.TIMER_QUEUE.pop() ?? Timer.create();
  }

  public static releaseTimer(t: Timer): void {
    if (t === undefined) {
      return print("Warning: attempt to release an undefined timer");
    }

    if (this.TIMER_QUEUE.length === this.MAX_SIZE) {
      print("Warning: Timer stack is full, destroying timer!!");
      t.destroy();
      return;
    }

    t.pause();
    this.TIMER_QUEUE.push(t);
  }
}
