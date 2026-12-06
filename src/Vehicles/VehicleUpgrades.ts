import { WeaponUpgrade } from "./WeaponUpgrade";
import {
  AttributeBonus,
  Fortification,
  HardenedSkin,
  TrollRegeneration,
  SlowAura,
  BeltOfGiantStrength,
  BootsOfQuelThalas,
  RobeOfTheMagi,
  AdeptTraining,
} from "./Upgrades/Misc/Common/index";
import {
  Cannon,
  Shockwave,
  AirSupport,
  PocketFactory,
  SpiritTower,
  LightJavelin,
  SearingArrow,
  WaterElemental,
  Demolisher,
  ShadowBolt,
  RaiseDead,
  Treants,
  DryadSpear,
} from "./Upgrades/Weapons/Common/index";
import {
  Glyph,
  MagicSurge,
  WarDrums,
  FaerieFire,
} from "./Upgrades/Misc/Legendary/index";
import {
  ChainLightning,
  Tornado,
  Blizzard,
  FrostWyrm,
  Inferno,
  LocustSwarm,
  Blademaster,
  Earthquake,
  Tranquility,
  Illidan,
  FlameStrike,
  Phoenix,
} from "./Upgrades/Weapons/Legendary/index";
import {
  CriticalStrike,
  MagicSentry,
  Thorns,
  ScourgeBoneChimes,
} from "./Upgrades/Misc/Rare/index";
import {
  Impale,
  LongRifle,
  OrbOfFire,
  Cripple,
  WarStomp,
  FeralSpirit,
  ShadowStrike,
  FanOfKnives,
  OrbOfLightning,
  OrbOfCorruption,
  OrbOfVenom,
  HealingWard,
  Heal,
} from "./Upgrades/Weapons/Rare/index";
import {
  ManaLeech,
  Evasion,
  InnerFire,
  Berserk,
} from "./Upgrades/Misc/Uncommon/index";
import {
  GoblinLandMine,
  PermanentImmolation,
  ClusterRockets,
  Burrow,
  FrostNova,
  ThunderClap,
  StormBolt,
  Ensnare,
  CarrionSwarm,
  EntanglingRoots,
} from "./Upgrades/Weapons/Uncommon/index";
import { VehicleUpgrade } from "./VehicleUpgrade";

export const commonUpgrades: VehicleUpgrade[] = [
  new Cannon(),
  new AttributeBonus(),
  new Fortification(),
  new Shockwave(),
  new AirSupport(),
  new HardenedSkin(),
  new TrollRegeneration(),
  new SlowAura(),
  new PocketFactory(),
  new BeltOfGiantStrength(),
  new BootsOfQuelThalas(),
  new RobeOfTheMagi(),
  new AdeptTraining(),
  new SpiritTower(),
  new LightJavelin(),
  new SearingArrow(),
  new WaterElemental(),
  new Demolisher(),
  new ShadowBolt(),
  new RaiseDead(),
  new Treants(),
  new DryadSpear(),
];

export const uncommonUpgrades: VehicleUpgrade[] = [
  new Evasion(),
  new PermanentImmolation(),
  new GoblinLandMine(),
  new ManaLeech(),
  new InnerFire(),
  new ClusterRockets(),
  new Berserk(),
  new Burrow(),
  new FrostNova(),
  new ThunderClap(),
  new StormBolt(),
  new Ensnare(),
  new CarrionSwarm(),
  new EntanglingRoots(),
];

export const rareUpgrades: VehicleUpgrade[] = [
  new Impale(),
  new CriticalStrike(),
  new MagicSentry(),
  new Thorns(),
  new ScourgeBoneChimes(),
  new OrbOfFire(),
  new LongRifle(),
  new Cripple(),
  new WarStomp(),
  new FeralSpirit(),
  new ShadowStrike(),
  new FanOfKnives(),
  new OrbOfLightning(),
  new OrbOfCorruption(),
  new OrbOfVenom(),
  new HealingWard(),
  new Heal(),
];

export const legendaryUpgrades: VehicleUpgrade[] = [
  new Glyph(),
  new MagicSurge(),
  new WarDrums(),
  new FaerieFire(),
  new ChainLightning(),
  new Tornado(),
  new Blizzard(),
  new FrostWyrm(),
  new Inferno(),
  new LocustSwarm(),
  new Blademaster(),
  new Earthquake(),
  new Tranquility(),
  new Illidan(),
  new FlameStrike(),
  new Phoenix(),
];

export const vehicleUpgrades: VehicleUpgrade[] = [
  ...commonUpgrades,
  ...uncommonUpgrades,
  ...rareUpgrades,
  ...legendaryUpgrades,
];

// The base weapon whose item this is
export function weaponOfItem(itemTypeId: number): WeaponUpgrade | undefined {
  return vehicleUpgrades.find(
    (upgrade) =>
      upgrade instanceof WeaponUpgrade && upgrade.itemTypeId === itemTypeId,
  ) as WeaponUpgrade | undefined;
}
