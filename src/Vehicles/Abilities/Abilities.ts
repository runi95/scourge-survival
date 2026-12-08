import { AdeptTraining } from "./AdeptTraining";
import { AntiMagicShell } from "./AntiMagicShell";
import { Blizzard } from "./Blizzard";
import { GlyphAbility } from "./GlyphAbility";
import { MagicSentry } from "./MagicSentry";
import { ManaLeech } from "./ManaLeech";
import { Runes } from "./Runes";
import { Rockfall } from "./Rockfall";
import { UnholyFrenzy } from "./UnholyFrenzy";
import { Tentacles } from "./Tentacles";
import { Overdrive } from "./Overdrive";
import { BansheeShell } from "./BansheeShell";
import { MoonGlaive } from "./MoonGlaive";
import { Wail } from "./Wail";
import { ArtilleryStrike } from "./ArtilleryStrike";
import { Stampede } from "./Stampede";
import { Ironhide } from "./Ironhide";
import { Devour } from "./Devour";
import { FaerieFire } from "./FaerieFire";
import { WrathOfElune } from "./WrathOfElune";
import { SheepOMatic } from "./SheepOMatic";
import { BlinkDrive } from "./BlinkDrive";
import { Sentinel } from "./Sentinel";
import { SoulReap } from "./SoulReap";
import { CursedDoll } from "./CursedDoll";
import { GatheringSorrow } from "./GatheringSorrow";
import { SweepingStrike } from "./SweepingStrike";
import { CrazedGhoulGrowth } from "./CrazedGhoulGrowth";
import { ArcanePurge } from "./ArcanePurge";
import { WhirlingGlaive } from "./WhirlingGlaive";
import { Earthbound } from "./Earthbound";
import { StormEarthAndFire } from "./StormEarthAndFire";
import { Burrow } from "./Burrow";
import { ShedSkin } from "./ShedSkin";
import { Web } from "./Web";
import { BearForm } from "./BearForm";
import { OwlFlight } from "./OwlFlight";
import { Maul } from "./Maul";
import { StoneBarrage } from "./StoneBarrage";
import { Hailstorm } from "./Hailstorm";

export class Abilities {
  // Each sets up its own triggers
  public initialize() {
    new ManaLeech();
    new Runes();
    new MagicSentry();
    new SweepingStrike();
    new GlyphAbility();
    new Blizzard();
    new AdeptTraining();
    new AntiMagicShell();
    new Rockfall();
    new CrazedGhoulGrowth();
    new UnholyFrenzy();
    new Tentacles();
    new StoneBarrage();
    new Hailstorm();
    new FaerieFire();

    new Overdrive();
    new ArtilleryStrike();
    new SheepOMatic();
    new BlinkDrive();
    new BansheeShell();
    new MoonGlaive();
    new WrathOfElune();
    new Wail();
    new Stampede();
    new Ironhide();
    new Devour();
    new Sentinel();
    new SoulReap();
    new CursedDoll();
    new GatheringSorrow();

    new ArcanePurge();
    new WhirlingGlaive();
    new Earthbound();
    new StormEarthAndFire();
    new Burrow();
    new ShedSkin();
    new Web();
    new BearForm();
    new OwlFlight();
    new Maul();
  }
}
