import { Effect, Item, MapPlayer, Timer, Unit } from "w3ts";
import { TimerUtils } from "../../../Utility/TimerUtils";
import { Vehicle } from "../../Vehicle";
import { Globals } from "../../../Utility/Globals";
import { weaponDummyAbilityIds } from "../../../Utility/WeaponDummyAbilityIds";
import { WeaponUpgradeRecipe } from "../../WeaponUpgradeRecipe";
import { RandomNumberGenerator } from "../../../Utility/RandomNumberGenerator";

const MULT = Math.PI / 180;

interface Pack {
  wolves: Unit[];
  // The wolf whose turn it is to howl
  turn: number;
  timers: Timer[];
}

// Every 30 seconds 2 wolves (o004: 46 - 47, 15% x2 crit, 25 s). Every 2 seconds
// one of them, in turns, sends a shockwave (A05P: 80, 1000 long) through the
// other, or through the hero when it is alone
export class PackHowl extends WeaponUpgradeRecipe {
  public readonly cooldown = 30;
  public readonly itemTypeId = FourCC("I07Y");
  public readonly merchantItemTypeId = FourCC("I07Z");
  public readonly recipe: number[] = [FourCC("I002"), FourCC("I05I")];

  private readonly packs = new Map<number, Pack>();
  private readonly wolfUnitId: number = FourCC("o004");
  private readonly dummyUnitId: number = FourCC("u000");
  private readonly waveAbilityId: number = FourCC("A05P");

  public onAcquire(
    vehicle: Vehicle,
    owner: MapPlayer,
    _item: Item,
    itemId: number,
    weaponIndex: number,
  ): void {
    const pack: Pack = { wolves: [], turn: 0, timers: [] };
    this.packs.set(itemId, pack);

    const summon = () => {
      const hero = vehicle.unit;
      hero.startAbilityCooldown(
        weaponDummyAbilityIds[weaponIndex],
        this.cooldown,
      );
      const start = RandomNumberGenerator.random(0, 359);
      // On either side of the hero, so the first howl runs past it
      for (let i = 0; i < 2; i++) {
        const radians = (start + 180 * i) * MULT;
        const x = hero.x + 250 * Math.cos(radians);
        const y = hero.y + 250 * Math.sin(radians);
        Effect.create(
          "Abilities/Spells/Orc/FeralSpirit/feralspirittarget.mdl",
          x,
          y,
        ).destroy();
        const wolf = Unit.create(owner, this.wolfUnitId, x, y);
        wolf.applyTimedLife(Globals.TIMED_LIFE_BUFF_ID, 25);
        pack.wolves.push(wolf);
      }
    };
    summon();
    const summons = TimerUtils.newTimer();
    summons.start(this.cooldown, true, summon);

    const howls = TimerUtils.newTimer();
    howls.start(2, true, () => {
      pack.wolves = pack.wolves.filter((w) => w.isAlive());
      const { wolves } = pack;
      if (wolves.length === 0) return;
      pack.turn = (pack.turn + 1) % wolves.length;
      const howler = wolves[pack.turn];
      const other = wolves[(pack.turn + 1) % wolves.length];
      this.howl(owner, howler, other === howler ? vehicle.unit : other);
    });
    pack.timers.push(summons, howls);
  }

  public onDrop(
    _vehicle: Vehicle,
    _owner: MapPlayer,
    _item: Item,
    itemId: number,
    _weaponIndex: number,
  ): void {
    const pack = this.packs.get(itemId);
    this.packs.delete(itemId);
    if (pack == null) return;
    for (const t of pack.timers) TimerUtils.releaseTimer(t);
  }

  private howl(owner: MapPlayer, howler: Unit, to: Unit) {
    Effect.createAttachment(
      "Abilities/Spells/NightElf/BattleRoar/RoarCaster.mdl",
      howler,
      "origin",
    ).destroy();
    const dummy = Unit.create(owner, this.dummyUnitId, howler.x, howler.y);
    dummy.applyTimedLife(Globals.TIMED_LIFE_BUFF_ID, 2);
    dummy.addAbility(this.waveAbilityId);
    dummy.issueOrderAt("shockwave", to.x, to.y);
  }
}
