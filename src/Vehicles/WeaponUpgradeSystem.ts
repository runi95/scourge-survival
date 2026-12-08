import { Item, MapPlayer, Timer, Trigger, Unit } from "w3ts";
import { WeaponUpgrade, WeaponUpgradeI } from "./WeaponUpgrade";
import { vehicleUpgrades } from "./VehicleUpgrades";
import { GameMap } from "../Game/GameMap";
import { weaponDummyAbilityIds } from "../Utility/WeaponDummyAbilityIds";
import { WeaponUpgradeRecipe } from "./WeaponUpgradeRecipe";
import { weaponRecipes } from "./WeaponUpgradeRecipes";
import { TimerUtils } from "../Utility/TimerUtils";
import { DroppedCooldowns } from "../Utility/DroppedCooldowns";

// Where in held each of the recipe's ingredients is, each used once, or
// undefined when one is missing
function matchRecipe(recipe: number[], held: number[]): number[] | undefined {
  const matched: number[] = [];
  for (const typeId of recipe) {
    let found = -1;
    for (let i = 0; i < held.length; i++) {
      if (held[i] === typeId && matched.indexOf(i) < 0) {
        found = i;
        break;
      }
    }
    if (found < 0) return undefined;
    matched.push(found);
  }
  return matched;
}

interface PendingWeapon {
  upgrade: WeaponUpgradeI;
  item: Item;
  itemId: number;
  weaponIndex: number;
}

export class WeaponUpgradeSystem {
  // Each player's free weapon cooldown slots
  private readonly playerWeaponIndex: number[][] = [];
  private readonly itemIdToIndex = new Map<number, number>();
  private readonly weaponUpgradesMap = new Map<number, WeaponUpgradeI>();
  private readonly weaponRecipeMap = new Map<number, WeaponUpgradeRecipe[]>();
  private readonly weaponRecipeMerchantItemMap = new Map<
    number,
    WeaponUpgradeRecipe
  >();
  private readonly pendingWeapons = new Map<number, PendingWeapon[]>();
  private readonly coolingWeapons = new Map<number, Timer>();
  // Sold to a shop: the pawn event comes before the drop event
  private readonly soldItems = new Set<number>();
  private readonly watchedItems = new Set<number>();
  private dropItemTrig: Trigger;
  private acquireItemTrig: Trigger;
  private itemSoldTrig: Trigger;
  private itemPawnTrig: Trigger;
  private itemDeathTrig: Trigger;
  private readonly onWeaponsChanged: (this: void, playerId: number) => void;

  constructor(onWeaponsChanged: (this: void, playerId: number) => void) {
    this.onWeaponsChanged = onWeaponsChanged;
    for (let i = 0; i < 9; i++) {
      this.playerWeaponIndex.push([0, 1, 2, 3, 4, 5]);
    }

    for (const vehicleUpgrade of vehicleUpgrades) {
      if (vehicleUpgrade instanceof WeaponUpgrade) {
        this.weaponUpgradesMap.set(vehicleUpgrade.itemTypeId, vehicleUpgrade);
      }
    }

    for (const weaponRecipe of weaponRecipes) {
      weaponRecipe.onInitialize();
      for (const ingredient of weaponRecipe.recipe) {
        const arr = this.weaponRecipeMap.get(ingredient) ?? [];
        arr.push(weaponRecipe);
        this.weaponRecipeMap.set(ingredient, arr);
      }

      this.weaponRecipeMerchantItemMap.set(
        weaponRecipe.merchantItemTypeId,
        weaponRecipe,
      );
      this.weaponUpgradesMap.set(weaponRecipe.itemTypeId, weaponRecipe);
    }

    this.acquireItemTrig = Trigger.create();
    this.acquireItemTrig.addAction(() => {
      const item = Item.fromEvent();
      const trig = Unit.fromEvent();
      const { typeId } = item;
      const upgrade = this.weaponUpgradesMap.get(typeId);
      if (upgrade == null) return;
      // Mirror images carry copies of the hero's items
      if (trig.isIllusion()) return;

      const { owner } = trig;
      const { id: ownerId } = owner;
      const vehicle = GameMap.PLAYER_VEHICLES[ownerId];
      if (vehicle == null) return;

      vehicle.weapons.push(typeId);
      this.onWeaponsChanged(ownerId);

      const weaponCooldownIndex = this.playerWeaponIndex[ownerId].pop();
      const weaponDummyAbilityId = weaponDummyAbilityIds[weaponCooldownIndex];
      item.addAbility(weaponDummyAbilityId);
      BlzSetAbilityRealLevelField(
        item.getAbility(weaponDummyAbilityId),
        ABILITY_RLF_COOLDOWN,
        0,
        upgrade.cooldown,
      );
      BlzSetItemIntegerField(
        item.handle,
        ITEM_IF_COOLDOWN_GROUP,
        weaponDummyAbilityId,
      );

      const itemId = item.id;
      this.itemIdToIndex.set(itemId, weaponCooldownIndex);
      const left = DroppedCooldowns.take(item);
      if (vehicle.isArriving) {
        const pending = this.pendingWeapons.get(ownerId) ?? [];
        pending.push({
          upgrade,
          item,
          itemId,
          weaponIndex: weaponCooldownIndex,
        });
        this.pendingWeapons.set(ownerId, pending);
      } else if (left > 0) {
        vehicle.unit.startAbilityCooldown(weaponDummyAbilityId, left);
        const t = TimerUtils.newTimer();
        this.coolingWeapons.set(itemId, t);
        t.start(left, false, () => {
          this.coolingWeapons.delete(itemId);
          TimerUtils.releaseTimer(t);
          upgrade.onAcquire(vehicle, owner, item, itemId, weaponCooldownIndex);
        });
      } else {
        upgrade.onAcquire(vehicle, owner, item, itemId, weaponCooldownIndex);
      }

      for (const weaponRecipe of this.weaponRecipeMap.get(typeId) ?? []) {
        if (vehicle.availableWeaponRecipes.has(weaponRecipe.itemTypeId))
          continue;
        if (matchRecipe(weaponRecipe.recipe, vehicle.weapons) == null) continue;

        vehicle.availableWeaponRecipes.set(
          weaponRecipe.itemTypeId,
          weaponRecipe,
        );
        vehicle.weaponRecipeShop.addItemToStock(
          weaponRecipe.merchantItemTypeId,
          1,
          1,
        );
      }
    });
    this.acquireItemTrig.registerAnyUnitEvent(EVENT_PLAYER_UNIT_PICKUP_ITEM);

    this.dropItemTrig = Trigger.create();
    this.dropItemTrig.addAction(() => {
      const item = Item.fromEvent();
      const trig = Unit.fromEvent();
      const { typeId } = item;
      const upgrade = this.weaponUpgradesMap.get(typeId);
      if (upgrade == null) return;
      // Mirror images carry copies of the hero's items
      if (trig.isIllusion()) return;

      const { owner } = trig;
      const { id: ownerId } = owner;
      const vehicle = GameMap.PLAYER_VEHICLES[ownerId];
      if (vehicle == null) return;

      const held = vehicle.weapons.indexOf(typeId);
      if (held >= 0) {
        vehicle.weapons.splice(held, 1);
        this.onWeaponsChanged(ownerId);
      }

      const itemId = item.id;
      const weaponCooldownIndex = this.itemIdToIndex.get(itemId);
      if (weaponCooldownIndex == null) return;

      const left = this.stop(trig, item, upgrade, weaponCooldownIndex);
      if (left != null) this.keep(item, left);
      // Left on the item, a pickup into another slot gives it two cooldowns
      item.removeAbility(weaponDummyAbilityIds[weaponCooldownIndex]);

      for (const weaponRecipe of this.weaponRecipeMap.get(typeId) ?? []) {
        if (!vehicle.availableWeaponRecipes.has(weaponRecipe.itemTypeId))
          continue;
        if (matchRecipe(weaponRecipe.recipe, vehicle.weapons) != null) continue;

        vehicle.availableWeaponRecipes.delete(weaponRecipe.itemTypeId);
        vehicle.weaponRecipeShop.removeItemFromStock(
          weaponRecipe.merchantItemTypeId,
        );
      }
    });
    this.dropItemTrig.registerAnyUnitEvent(EVENT_PLAYER_UNIT_DROP_ITEM);

    this.itemSoldTrig = Trigger.create();
    this.itemSoldTrig.addAction(() => {
      const item = Item.fromHandle(GetSoldItem());
      const trig = Unit.fromHandle(GetBuyingUnit());

      const { typeId } = item;
      const weaponUpgrade = this.weaponRecipeMerchantItemMap.get(typeId);
      if (weaponUpgrade == null) return;

      const { owner } = trig;
      const { id: ownerId } = owner;
      const vehicle = GameMap.PLAYER_VEHICLES[ownerId];
      if (vehicle == null) return;

      const held: Item[] = [];
      for (let i = 0; i < 6; i++) {
        const itemInSlot = vehicle.unit.getItemInSlot(i);
        if (itemInSlot != null) held.push(itemInSlot);
      }
      const matched = matchRecipe(
        weaponUpgrade.recipe,
        held.map((h) => h.typeId),
      );
      if (matched == null) return;

      for (const i of matched) {
        const itemToDestroy = held[i];
        const itemId = itemToDestroy.id;
        itemToDestroy.destroy();
        // After destroy: its drop event keeps a cooldown
        DroppedCooldowns.forget(itemId);
      }

      vehicle.unit.addItemById(weaponUpgrade.itemTypeId);
    });
    this.itemSoldTrig.registerAnyUnitEvent(EVENT_PLAYER_UNIT_SELL_ITEM);

    this.itemPawnTrig = Trigger.create();
    this.itemPawnTrig.addAction(() => {
      const itemId = GetHandleId(GetSoldItem());
      DroppedCooldowns.forget(itemId);
      if (this.itemIdToIndex.has(itemId)) this.soldItems.add(itemId);
    });
    this.itemPawnTrig.registerAnyUnitEvent(EVENT_PLAYER_UNIT_PAWN_ITEM);

    this.itemDeathTrig = Trigger.create();
    this.itemDeathTrig.addAction(() => {
      DroppedCooldowns.forget(GetHandleId(GetTriggerWidget()));
    });
  }

  // A dead hero's weapons stop; their items stay in its inventory
  public stopWeapons(hero: Unit): void {
    for (let slot = 0; slot < 6; slot++) {
      const item = hero.getItemInSlot(slot);
      if (item == null) continue;
      const upgrade = this.weaponUpgradesMap.get(item.typeId);
      const weaponIndex = this.itemIdToIndex.get(item.id);
      if (upgrade == null || weaponIndex == null) continue;
      this.stop(hero, item, upgrade, weaponIndex);
    }
  }

  // Ends a held weapon's wait for the landing, its pickup cooldown or the
  // weapon itself. Returns the cooldown left on its icon, none while waiting
  private stop(
    hero: Unit,
    item: Item,
    upgrade: WeaponUpgradeI,
    weaponIndex: number,
  ): number | null {
    const { owner } = hero;
    const itemId = item.id;
    this.playerWeaponIndex[owner.id].push(weaponIndex);
    this.itemIdToIndex.delete(itemId);

    const pending = this.pendingWeapons.get(owner.id);
    const pendingIndex = pending?.findIndex((p) => p.itemId === itemId) ?? -1;
    if (pendingIndex >= 0) {
      pending.splice(pendingIndex, 1);
      return null;
    }

    const cooling = this.coolingWeapons.get(itemId);
    if (cooling != null) {
      const left = cooling.remaining;
      this.coolingWeapons.delete(itemId);
      TimerUtils.releaseTimer(cooling);
      return left;
    }

    const vehicle = GameMap.PLAYER_VEHICLES[owner.id];
    upgrade.onDrop(vehicle, owner, item, itemId, weaponIndex);
    // After onDrop, which may start a cooldown; the item is still held
    return hero.getAbilityCooldownRemaining(weaponDummyAbilityIds[weaponIndex]);
  }

  private keep(item: Item, left: number) {
    const itemId = item.id;
    if (this.soldItems.delete(itemId)) return;
    DroppedCooldowns.keep(item, left);
    if (left > 0 && !this.watchedItems.has(itemId)) {
      this.watchedItems.add(itemId);
      this.itemDeathTrig.registerDeathEvent(item);
    }
  }

  public land(playerId: number): void {
    const vehicle = GameMap.PLAYER_VEHICLES[playerId];
    vehicle.isArriving = false;

    const pending = this.pendingWeapons.get(playerId) ?? [];
    this.pendingWeapons.delete(playerId);
    const owner = MapPlayer.fromIndex(playerId);
    for (const { upgrade, item, itemId, weaponIndex } of pending) {
      upgrade.onAcquire(vehicle, owner, item, itemId, weaponIndex);
    }
  }
}
