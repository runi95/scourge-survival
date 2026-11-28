import { Effect, Item, MapPlayer, Point, Timer, Unit } from "w3ts";
import { TimerUtils } from "../../../Utility/TimerUtils";
import { Vehicle } from "../../Vehicle";
import { Globals } from "../../../Utility/Globals";
import { weaponDummyAbilityIds } from "../../../Utility/WeaponDummyAbilityIds";
import { WeaponUpgradeRecipe } from "../../WeaponUpgradeRecipe";
import { Group } from "../../../Utility/Group";

const MULT = Math.PI / 180;

// Every 10 seconds a rocket on a vine, tied to the tree nearest the enemy
// unit within 800 of the hero with the most enemies within 250 of it, or
// nearest the hero when no enemy is that close (within 1600 of that spot;
// without a tree there is no maypole). The rocket flies out from the tree and
// whirls around it for 6 s, the vine as long as the tree is from that spot:
// 6 turns up to 400, 4 up to 800, 2 beyond, the last one ending on that spot.
// Every enemy unit within 110 of the rocket takes 60 (at most once a turn)
// and is wrapped in the vine. Then every wrapped enemy ground unit takes 130
// and is rooted (A046, Entangling Roots: 2.5 s, 50 a second)
export class Maypole extends WeaponUpgradeRecipe {
  public readonly cooldown = 10;
  public readonly itemTypeId = FourCC("I0DO");
  public readonly merchantItemTypeId = FourCC("I0DP");
  public readonly recipe: number[] = [FourCC("I00N"), FourCC("I05P")];

  private readonly timers = new Map<number, Timer>();
  private readonly dummyUnitId: number = FourCC("u000");
  private readonly rootsAbilityId: number = FourCC("A046");
  // The trees of the map: Lordaeron Summer Tree Wall and Cityscape Tree
  private readonly treeTypeId: number = FourCC("LTlt");
  private readonly cityTreeTypeId: number = FourCC("YTct");

  public onAcquire(
    vehicle: Vehicle,
    owner: MapPlayer,
    _item: Item,
    itemId: number,
    weaponIndex: number,
  ): void {
    const t: Timer = TimerUtils.newTimer();
    this.timers.set(itemId, t);
    const whirl = () => {
      const hero = vehicle.unit;
      const enemies: Unit[] = [];
      const grp = Group.fromRange(800, hero.point);
      grp.for((u) => {
        if (!u.isAlive()) return;
        if (!u.isVisible(owner)) return;
        if (!u.isEnemy(owner)) return;
        if (u.isUnitType(UNIT_TYPE_STRUCTURE)) return;

        enemies.push(u);
      });
      grp.destroy();

      // Without enemies close by it whirls around the hero instead
      let anchor = hero;
      let most = 0;
      for (const u of enemies) {
        let around = 0;
        for (const v of enemies) {
          if ((v.x - u.x) ** 2 + (v.y - u.y) ** 2 <= 250 * 250) around++;
        }
        if (around > most) {
          anchor = u;
          most = around;
        }
      }

      const tree = this.nearestTree(anchor.x, anchor.y);
      if (tree == null) return;
      hero.startAbilityCooldown(
        weaponDummyAbilityIds[weaponIndex],
        this.cooldown,
      );
      this.whirl(
        hero,
        owner,
        GetDestructableX(tree),
        GetDestructableY(tree),
        anchor.x,
        anchor.y,
      );
    };
    t.start(this.cooldown, true, whirl);
    whirl();
  }

  public onDrop(
    _vehicle: Vehicle,
    _owner: MapPlayer,
    _item: Item,
    itemId: number,
    _weaponIndex: number,
  ): void {
    const t = this.timers.get(itemId);
    this.timers.delete(itemId);
    TimerUtils.releaseTimer(t);
  }

  // The living tree nearest that spot, within 1600 of it
  private nearestTree(x: number, y: number): destructable | undefined {
    let tree: destructable | undefined;
    let nearest = 0;
    const area = Rect(x - 1600, y - 1600, x + 1600, y + 1600);
    EnumDestructablesInRect(area, null, () => {
      const d = GetEnumDestructable();
      const typeId = GetDestructableTypeId(d);
      if (typeId != this.treeTypeId && typeId != this.cityTreeTypeId) return;
      if (GetDestructableLife(d) <= 0) return;

      const distance =
        (GetDestructableX(d) - x) ** 2 + (GetDestructableY(d) - y) ** 2;
      if (tree == null || distance < nearest) {
        tree = d;
        nearest = distance;
      }
    });
    RemoveRect(area);
    return tree;
  }

  private whirl(
    hero: Unit,
    owner: MapPlayer,
    tx: number,
    ty: number,
    ax: number,
    ay: number,
  ) {
    const length = Math.max(
      150,
      Math.sqrt((ax - tx) * (ax - tx) + (ay - ty) * (ay - ty)),
    );
    const turns = length <= 400 ? 6 : length <= 800 ? 4 : 2;
    // Its last turn ends on the anchor
    const end = Atan2(ay - ty, ax - tx) / MULT;
    const pole = Effect.create(
      "Abilities/Spells/NightElf/EntanglingRoots/EntanglingRootsTarget.mdl",
      tx,
      ty,
    );
    const rocket = Effect.create(
      "Abilities/Weapons/RocketMissile/RocketMissile.mdl",
      tx,
      ty,
    );
    rocket.z = 60;
    const vine = AddLightningEx("LEAS", false, tx, ty, 150, tx, ty, 60);
    const at = Point.create(tx, ty);
    let hit = new Set<Unit>();
    const wrapped = new Set<Unit>();
    let turn = 0;
    let step = 0;

    const t = TimerUtils.newTimer();
    t.start(0.03, true, () => {
      step++;
      const f = step / 200;
      const degrees = end - 360 * turns * (1 - f);
      // Out from the tree over the first tenth of its flight
      const radius = length * Math.min(1, f * 10);
      const x = tx + radius * Math.cos(degrees * MULT);
      const y = ty + radius * Math.sin(degrees * MULT);
      rocket.x = x;
      rocket.y = y;
      rocket.setYaw((degrees + 90) * MULT);
      MoveLightningEx(vine, false, tx, ty, 150, x, y, 60);
      // A new turn: everyone can be struck again
      if (Math.floor(turns * f) != turn) {
        turn = Math.floor(turns * f);
        hit = new Set<Unit>();
      }

      at.setPosition(x, y);
      const grp = Group.fromRange(110, at);
      grp.for((u) => {
        if (hit.has(u)) return;
        if (!u.isAlive()) return;
        if (!u.isEnemy(owner)) return;
        if (u.isUnitType(UNIT_TYPE_STRUCTURE)) return;

        hit.add(u);
        wrapped.add(u);
        hero.damageTarget(
          u.handle,
          60,
          false,
          false,
          ATTACK_TYPE_NORMAL,
          DAMAGE_TYPE_MAGIC,
          WEAPON_TYPE_WHOKNOWS,
        );
      });
      grp.destroy();
      if (step < 200) return;

      TimerUtils.releaseTimer(t);
      DestroyLightning(vine);
      rocket.destroy();
      pole.destroy();
      at.destroy();
      this.tangle(hero, owner, wrapped);
    });
  }

  // The wound-up vine tangles everyone it wrapped
  private tangle(hero: Unit, owner: MapPlayer, wrapped: Set<Unit>) {
    for (const u of wrapped) {
      if (!u.isAlive()) continue;
      if (u.isUnitType(UNIT_TYPE_FLYING)) continue;

      hero.damageTarget(
        u.handle,
        130,
        false,
        false,
        ATTACK_TYPE_NORMAL,
        DAMAGE_TYPE_MAGIC,
        WEAPON_TYPE_WHOKNOWS,
      );
      // A dummy can't root what the player can't see
      if (!u.isAlive() || !u.isVisible(owner)) continue;
      const dummy = Unit.create(owner, this.dummyUnitId, u.x, u.y);
      dummy.applyTimedLife(Globals.TIMED_LIFE_BUFF_ID, 1);
      dummy.addAbility(this.rootsAbilityId);
      dummy.issueTargetOrder("entanglingroots", u);
    }
  }
}
