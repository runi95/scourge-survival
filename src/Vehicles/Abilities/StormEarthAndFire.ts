import { Effect, Trigger, Unit } from "w3ts";
import { AreaBurn } from "../../Utility/AreaBurn";
import { RandomNumberGenerator } from "../../Utility/RandomNumberGenerator";
import { TimerUtils } from "../../Utility/TimerUtils";

const RING = 400;

export class StormEarthAndFire {
  private readonly stormAbilityId = FourCC("A07N");
  private readonly lightningDamage = [400, 600, 800];
  private readonly burnDamage = [25, 40, 55];
  private readonly rockDestructableId = FourCC("LTrc");

  constructor() {
    const trig = Trigger.create();
    trig.addAction(() => {
      if (GetSpellAbilityId() !== this.stormAbilityId) return;

      this.call(Unit.fromEvent(), GetSpellTargetX(), GetSpellTargetY());
    });
    trig.registerAnyUnitEvent(EVENT_PLAYER_UNIT_SPELL_EFFECT);
  }

  private call(shaman: Unit, x: number, y: number): void {
    const level = shaman.getAbilityLevel(this.stormAbilityId);

    const bolt = Effect.create(
      "Abilities/Spells/Other/Monsoon/MonsoonBoltTarget.mdl",
      x,
      y,
    );
    bolt.scale = 2;
    bolt.destroy();
    Effect.create(
      "Abilities/Spells/Human/ThunderClap/ThunderClapCaster.mdl",
      x,
      y,
    ).destroy();
    AreaBurn.hit({
      source: shaman,
      x,
      y,
      rings: [{ radius: 200, damage: this.lightningDamage[level - 1] }],
      air: true,
      ground: true,
    });

    const rocks = this.raiseRocks(x, y);
    const fires = this.light(x, y);
    const burn = AreaBurn.start({
      source: shaman,
      x,
      y,
      rings: [{ radius: RING, damage: this.burnDamage[level - 1] }],
      every: 1,
      ticks: 6,
      air: true,
      ground: true,
    });

    const t = TimerUtils.newTimer();
    t.start(6, false, () => {
      burn.stop();
      for (const e of fires) e.destroy();
      // Crumbling, they no longer block; gone once their Death has played
      for (const rock of rocks) KillDestructable(rock);
      t.start(3, false, () => {
        TimerUtils.releaseTimer(t);
        for (const rock of rocks) RemoveDestructable(rock);
      });
    });
  }

  // Rock Chunks, each 4x4 cells of pathing: 24 of them leave no gap
  private raiseRocks(x: number, y: number): destructable[] {
    const rocks: destructable[] = [];
    const count = 24;
    for (let i = 0; i < count; i++) {
      const angle = (2 * Math.PI * i) / count;
      const rx = x + RING * Math.cos(angle);
      const ry = y + RING * Math.sin(angle);
      const rock = CreateDestructable(
        this.rockDestructableId,
        rx,
        ry,
        RandomNumberGenerator.random(0, 359),
        1,
        RandomNumberGenerator.random(0, 5),
      );
      SetDestructableInvulnerable(rock, true);
      rocks.push(rock);
      Effect.create(
        "Objects/Spawnmodels/Undead/ImpaleTargetDust/ImpaleTargetDust.mdl",
        rx,
        ry,
      ).destroy();
    }
    return rocks;
  }

  private light(x: number, y: number): Effect[] {
    const fires: Effect[] = [];
    for (let i = 0; i < 7; i++) {
      const angle = RandomNumberGenerator.random(0, 359) * bj_DEGTORAD;
      const r = i === 0 ? 0 : RandomNumberGenerator.random(120, RING - 80);
      fires.push(
        Effect.create(
          i % 2 === 0
            ? "Environment/LargeBuildingFire/LargeBuildingFire1.mdl"
            : "Environment/SmallBuildingFire/SmallBuildingFire2.mdl",
          x + r * Math.cos(angle),
          y + r * Math.sin(angle),
        ),
      );
    }
    return fires;
  }
}
