import { Effect, TextTag, Trigger, Unit } from "w3ts";
import { OrderId } from "w3ts/globals/order";
import { GameMap } from "../../Game/GameMap";
import { enemiesInRange } from "../../Utility/Enemies";
import { Globals } from "../../Utility/Globals";
import { TimerUtils } from "../../Utility/TimerUtils";

// The radius, timings and direction are SweepingStrike.mdx's
// (tools/assets/sweeping_strike/model.py): its warning lasts WINDUP, then its
// slash crosses the half circle in front from right to left in SWEEP
const RADIUS = 450;
const WINDUP = 1.0;
const SWEEP = 0.35;
const RECOVERY = 0.35;
const TICK = 0.025;
const SWEEP_TICKS = Math.ceil(SWEEP / TICK);
const DAMAGE = 300;
const MODEL = "war3mapImported/SweepingStrike.mdx";
const WEAPON_GLOW =
  "Abilities/Weapons/SkeletalMageMissile/SkeletalMageMissile.mdl";
const IMPACT = "Abilities/Spells/Other/Stampede/StampedeMissileDeath.mdl";
// The Necromancer's Cripple, cast on the hero it hits
const CRIPPLE = FourCC("A00C");
const DUMMY = FourCC("u000");

// The Skeleton's "Attack - 2" (sequence 5 in SD and HD) coils to its right for
// its first 0.233 s and sweeps to its left by 0.567 (SD)
const SWING_ANIMATION = 5;
const COILED = 0.233;

// Anything that stops it acting: StunUtils' marker, stuns, hexes
const DISABLED = [
  FourCC("A02A"),
  FourCC("BSTN"),
  FourCC("BPSE"),
  FourCC("Bply"),
  FourCC("BOhx"),
];

// The blade's share of the arc after x of SWEEP: the model's sweep_curve
function sweepCurve(x: number): number {
  return 1 - (1 - x) * (1 - x);
}

// An angle brought into -pi..pi
function normalize(angle: number): number {
  while (angle > Math.PI) angle -= 2 * Math.PI;
  while (angle <= -Math.PI) angle += 2 * Math.PI;
  return angle;
}

export class SweepingStrike {
  // An Exhume Corpses copy: the Giant Skeleton Warrior casts it whenever its
  // mana is full
  private readonly sweepAbilityId = FourCC("A01K");
  private readonly striking = new Set<number>();

  constructor() {
    const trig = Trigger.create();
    trig.addAction(() => {
      if (GetSpellAbilityId() !== this.sweepAbilityId) return;

      const skeleton = Unit.fromEvent();
      if (this.striking.has(skeleton.id)) return;
      this.strike(skeleton);
    });
    trig.registerAnyUnitEvent(EVENT_PLAYER_UNIT_SPELL_CAST);
  }

  // Sweeps the half circle it faces
  private strike(skeleton: Unit) {
    this.striking.add(skeleton.id);
    const { x, y } = skeleton;
    const facing = skeleton.facing * bj_DEGTORAD;

    // Stopped where it stands, its swing slowed to coil over the warning
    skeleton.pauseEx(true);
    skeleton.setAnimation(SWING_ANIMATION);
    skeleton.queueAnimation("stand");
    skeleton.setTimeScale(COILED / WINDUP);

    const warning = Effect.create(MODEL, x, y);
    warning.setYaw(facing);
    const glow = Effect.createAttachment(WEAPON_GLOW, skeleton, "weapon");

    const finish = () => {
      glow.destroy();
      skeleton.setTimeScale(1);
      skeleton.pauseEx(false);
      this.striking.delete(skeleton.id);
    };

    const hit = new Set<number>();
    // The blade's angle from the facing at the last tick: -90 is its right
    let swept = -Math.PI / 2 - 0.01;
    let ticks = 0;
    const windupTicks = Math.round(WINDUP / TICK);
    const recoveryTicks = Math.round(RECOVERY / TICK);
    const t = TimerUtils.newTimer();
    t.start(TICK, true, () => {
      ticks++;
      if (ticks <= windupTicks) {
        if (!this.canAct(skeleton)) {
          TimerUtils.releaseTimer(t);
          warning.setAlpha(0);
          warning.destroy();
          finish();
          return;
        }
        // Into the swing at full speed
        if (ticks === windupTicks) skeleton.setTimeScale(1);
        return;
      }

      const sweepTick = ticks - windupTicks;
      if (sweepTick <= SWEEP_TICKS) {
        const blade =
          -Math.PI / 2 + Math.PI * sweepCurve(sweepTick / SWEEP_TICKS);
        this.cut(skeleton, x, y, facing, swept, blade, hit);
        swept = blade;
        return;
      }

      if (sweepTick < SWEEP_TICKS + recoveryTicks) return;
      TimerUtils.releaseTimer(t);
      warning.destroy();
      finish();
    });
  }

  // Hits what lies between the blade's last angle and this one
  private cut(
    skeleton: Unit,
    x: number,
    y: number,
    facing: number,
    from: number,
    to: number,
    hit: Set<number>,
  ) {
    const units = enemiesInRange(skeleton.owner, x, y, RADIUS + 100, {
      ground: true,
      unseen: true,
    });
    for (const u of units) {
      if (hit.has(u.id)) continue;
      if (!IsUnitInRangeXY(u.handle, x, y, RADIUS)) continue;
      const angle = normalize(Math.atan2(u.y - y, u.x - x) - facing);
      if (angle <= from || angle > to) continue;

      hit.add(u.id);
      const life = u.life;
      skeleton.damageTarget(
        u.handle,
        DAMAGE,
        false,
        false,
        ATTACK_TYPE_MELEE,
        DAMAGE_TYPE_NORMAL,
        WEAPON_TYPE_METAL_HEAVY_SLICE,
      );
      Effect.create(IMPACT, u.x, u.y).destroy();
      this.showDamage(u, life - Math.max(u.life, 0));
      if (u.isAlive() && this.isHero(u)) this.cripple(skeleton, u);
    }
  }

  private isHero(u: Unit): boolean {
    return GameMap.PLAYER_VEHICLES[u.owner.id]?.unit?.handle === u.handle;
  }

  private cripple(skeleton: Unit, hero: Unit) {
    const dummy = Unit.create(skeleton.owner, DUMMY, hero.x, hero.y);
    dummy.applyTimedLife(Globals.TIMED_LIFE_BUFF_ID, 1);
    dummy.addAbility(CRIPPLE);
    dummy.issueTargetOrder(OrderId.Cripple, hero);
  }

  private canAct(skeleton: Unit): boolean {
    if (!skeleton.isAlive()) return false;
    for (const id of DISABLED) {
      if (skeleton.getAbilityLevel(id) > 0) return false;
    }
    return true;
  }

  private showDamage(u: Unit, damage: number) {
    if (damage < 1) return;
    const text = TextTag.create();
    text.setText(`${Math.floor(damage)}!`, 0.023);
    text.setPos(u.x, u.y, 60);
    text.setColor(255, 40, 40, 255);
    text.setPermanent(false);
    text.setLifespan(2.5);
    text.setVelocity(0, 0.04);
    text.setFadepoint(1.5);
  }
}
