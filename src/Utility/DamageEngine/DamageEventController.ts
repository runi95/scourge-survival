import { DamageEngine, DamageEventType, DamageInstance } from "./DamageEngine";
import { BansheeShellDamageEvent } from "./DamageEvents/BansheeShellDamageEvent";
import { OverdriveDamageEvent } from "./DamageEvents/OverdriveDamageEvent";
import { AntiMagicShellDamageEvent } from "./DamageEvents/AntiMagicShellDamageEvent";
import { BerserkDamageEvent } from "./DamageEvents/BerserkDamageEvent";
import { CriticalStrikeDamageEvent } from "./DamageEvents/CriticalStrikeDamageEvent";
import { IncinerateDamageEvent } from "./DamageEvents/IncinerateDamageEvent";
import { HeatSeekersDamageEvent } from "./DamageEvents/HeatSeekersDamageEvent";
import { InnerFireDamageEvent } from "./DamageEvents/InnerFireDamageEvent";
import { LocustSwarmDamageEvent } from "./DamageEvents/LocustSwarmDamageEvent";
import { LongRifleDamageEvent } from "./DamageEvents/LongRifleDamageEvent";
import { ShadowBoltDamageEvent } from "./DamageEvents/ShadowBoltDamageEvent";
import { MagicSurgeDamageEvent } from "./DamageEvents/MagicSurgeDamageEvent";
import { MarksmanDamageEvent } from "./DamageEvents/MarksmanDamageEvent";
import { ScattergunDamageEvent } from "./DamageEvents/ScattergunDamageEvent";
import { ScourgeBoneChimesDamageEvent } from "./DamageEvents/ScourgeBoneChimesDamageEvent";
import { StrengthInNumbersDamageEvent } from "./DamageEvents/StrengthInNumbersDamageEvent";
import { ThornsDamageEvent } from "./DamageEvents/ThornsDamageEvent";
import { WarDrumsDamageEvent } from "./DamageEvents/WarDrumsDamageEvent";
import { ElunesVeilDamageEvent } from "./DamageEvents/ElunesVeilDamageEvent";
import { IronhideDamageEvent } from "./DamageEvents/IronhideDamageEvent";
import { RavenousWyrmDamageEvent } from "./DamageEvents/RavenousWyrmDamageEvent";
import { InfernalWyrmDamageEvent } from "./DamageEvents/InfernalWyrmDamageEvent";
import { CoupDeGraceDamageEvent } from "./DamageEvents/CoupDeGraceDamageEvent";
import { BoobyTrapDamageEvent } from "./DamageEvents/BoobyTrapDamageEvent";
import { SmokeBombDamageEvent } from "./DamageEvents/SmokeBombDamageEvent";
import { RetributionDamageEvent } from "./DamageEvents/RetributionDamageEvent";
import { SpiritBarrierDamageEvent } from "./DamageEvents/SpiritBarrierDamageEvent";
import { UpkeepDamageEvent } from "./DamageEvents/UpkeepDamageEvent";
import { GiantSkeletonCrippleDamageEvent } from "./DamageEvents/GiantSkeletonCrippleDamageEvent";
import { HibernateDamageEvent } from "./DamageEvents/HibernateDamageEvent";
import {
  DeathlessNecromancerDamageEvent,
  DeathlessNecromancerHealEvent,
} from "./DamageEvents/DeathlessNecromancerDamageEvent";
import { ColossalGargoyleLandingDamageEvent } from "./DamageEvents/ColossalGargoyleLandingDamageEvent";
import { TasteForBloodDamageEvent } from "./DamageEvents/TasteForBloodDamageEvent";

export interface ExtendedDamageInstance extends DamageInstance {
  sourceOwningPlayer: player;
  sourceOwningPlayerId: number;
  targetOwningPlayerId: number;
  sourceUnitId: number;
  targetUnitId: number;
  sourceUnitTypeId: number;
}

export class DamageEventController {
  constructor() {
    DamageEngine.registerTransformer((d: ExtendedDamageInstance) => {
      d.sourceOwningPlayer = GetOwningPlayer(d.source);
      d.sourceOwningPlayerId = GetPlayerId(d.sourceOwningPlayer);
      d.targetOwningPlayerId = GetPlayerId(GetOwningPlayer(d.target));
      d.sourceUnitId = GetHandleId(d.source);
      d.targetUnitId = GetHandleId(d.target);
      d.sourceUnitTypeId = GetUnitTypeId(d.source);

      return d;
    });

    // They run in the order they are registered
    const onDamage = [
      new UpkeepDamageEvent(),
      new LongRifleDamageEvent(),
      new ShadowBoltDamageEvent(),
      new ScattergunDamageEvent(),
      new MagicSurgeDamageEvent(),
      new WarDrumsDamageEvent(),
      new BerserkDamageEvent(),
      new AntiMagicShellDamageEvent(),
      new StrengthInNumbersDamageEvent(),
      new CriticalStrikeDamageEvent(),
      new OverdriveDamageEvent(),
      new MarksmanDamageEvent(),
      new ElunesVeilDamageEvent(),
      new IronhideDamageEvent(),
      new BansheeShellDamageEvent(),
      new SpiritBarrierDamageEvent(),
      new SmokeBombDamageEvent(),
      // After the others that lower the damage the hero takes
      new HibernateDamageEvent(),
      new IncinerateDamageEvent(),
      // After the others: the hit it lands from is the one they settled on
      new ColossalGargoyleLandingDamageEvent(),
      // Last: it spreads out the damage the others have settled on
      new DeathlessNecromancerDamageEvent(),
    ];
    for (const e of onDamage) {
      DamageEngine.register(e, DamageEventType.OnDamageEvent);
    }

    const afterDamage = [
      new HeatSeekersDamageEvent(),
      new InnerFireDamageEvent(),
      new ScourgeBoneChimesDamageEvent(),
      new ThornsDamageEvent(),
      new LocustSwarmDamageEvent(),
      new RavenousWyrmDamageEvent(),
      new InfernalWyrmDamageEvent(),
      new CoupDeGraceDamageEvent(),
      new BoobyTrapDamageEvent(),
      new RetributionDamageEvent(),
      new GiantSkeletonCrippleDamageEvent(),
      new TasteForBloodDamageEvent(),
      // Last: the others see the hit as it landed
      new DeathlessNecromancerHealEvent(),
    ];
    for (const e of afterDamage) {
      DamageEngine.register(e, DamageEventType.AfterDamageEvent);
    }
  }
}
