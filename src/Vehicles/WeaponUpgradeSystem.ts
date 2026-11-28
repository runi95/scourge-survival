import { Item, MapPlayer, Timer, Trigger, Unit } from "w3ts";
import { WeaponUpgrade, WeaponUpgradeI } from "./WeaponUpgrade";
import { vehicleUpgrades } from "./VehicleUpgrades";
import { GameMap } from "../Game/GameMap";
import { LinkedList } from "../Utility/LinkedList";
import { weaponDummyAbilityIds } from "../Utility/WeaponDummyAbilityIds";
import { WeaponUpgradeRecipe } from "./WeaponUpgradeRecipe";
import { weaponRecipes } from "./WeaponUpgradeRecipes";
import { TimerUtils } from "../Utility/TimerUtils";
import { DroppedCooldowns } from "../Utility/DroppedCooldowns";

interface PendingWeapon {
  upgrade: WeaponUpgradeI;
  item: Item;
  itemId: number;
  weaponIndex: number;
}

export class WeaponUpgradeSystem {
  private readonly playerWeaponIndex: LinkedList<number>[] = [];
  private readonly itemIdToIndex = new Map<number, number>();
  private readonly weaponUpgradesMap = new Map<number, WeaponUpgradeI>();
  private readonly weaponRecipeMap = new Map<number, WeaponUpgradeRecipe[]>();
  private readonly weaponRecipeMerchantItemMap = new Map<
    number,
    WeaponUpgradeRecipe
  >();
  private readonly pendingWeapons = new Map<number, PendingWeapon[]>();
  // Weapons picked up again with some of their cooldown left: by item, the
  // timer that starts them once it is over
  private readonly coolingWeapons = new Map<number, Timer>();
  private readonly droppedCooldowns = new DroppedCooldowns();
  // Weapon items sold to a shop: its pawn event comes before the drop event
  private readonly soldItems = new Set<number>();
  // Weapon items whose death is registered, so their kept cooldown goes too
  private readonly watchedItems = new Set<number>();
  private dropItemTrig: Trigger;
  private acquireItemTrig: Trigger;
  private itemSoldTrig: Trigger;
  private itemPawnTrig: Trigger;
  private itemDeathTrig: Trigger;

  constructor() {
    for (let i = 0; i < 9; i++) {
      const weaponIndexLinkedList = new LinkedList<number>([0, 1, 2, 3, 4, 5]);
      this.playerWeaponIndex.push(weaponIndexLinkedList);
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

      const { owner } = trig;
      const { id: ownerId } = owner;
      const vehicle = GameMap.PLAYER_VEHICLES[ownerId];
      if (vehicle == null) return;

      vehicle.availableWeaponSlots--;
      vehicle.weapons.add(typeId);

      const weaponCooldownIndex = this.playerWeaponIndex[ownerId].pop();
      const weaponDummyAbilityId =
        weaponDummyAbilityIds[weaponCooldownIndex.value];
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
      this.itemIdToIndex.set(itemId, weaponCooldownIndex.value);
      // (what was left of its cooldown when it was dropped)
      const left = this.droppedCooldowns.take(item);
      if (vehicle.isArriving) {
        const pending = this.pendingWeapons.get(ownerId) ?? [];
        pending.push({
          upgrade,
          item,
          itemId,
          weaponIndex: weaponCooldownIndex.value,
        });
        this.pendingWeapons.set(ownerId, pending);
      } else if (left > 0) {
        // Dropped with some of its cooldown left: shown again, and the
        // weapon starts, firing, once it is over
        vehicle.unit.startAbilityCooldown(weaponDummyAbilityId, left);
        const t = TimerUtils.newTimer();
        this.coolingWeapons.set(itemId, t);
        t.start(left, false, () => {
          this.coolingWeapons.delete(itemId);
          TimerUtils.releaseTimer(t);
          upgrade.onAcquire(
            vehicle,
            owner,
            item,
            itemId,
            weaponCooldownIndex.value,
          );
        });
      } else {
        upgrade.onAcquire(
          vehicle,
          owner,
          item,
          itemId,
          weaponCooldownIndex.value,
        );
      }

      const weaponRecipes = this.weaponRecipeMap.get(typeId);
      if (weaponRecipes != null) {
        for (const weaponRecipe of weaponRecipes) {
          if (!vehicle.availableWeaponRecipes.has(weaponRecipe.itemTypeId)) {
            const equippedRecipeItems: boolean[] = [];
            const { recipe } = weaponRecipe;
            for (let i = 0; i < recipe.length; i++) {
              equippedRecipeItems.push(false);
            }

            let node = vehicle.weapons.getFirst();
            while (node != null) {
              for (let i = 0; i < recipe.length; i++) {
                if (equippedRecipeItems[i]) continue;
                if (node.value === recipe[i]) {
                  equippedRecipeItems[i] = true;
                  break;
                }
              }

              node = node.next;
            }

            let hasAllItems = true;
            for (let i = 0; i < equippedRecipeItems.length; i++) {
              if (equippedRecipeItems[i] === false) {
                hasAllItems = false;
                break;
              }
            }
            if (!hasAllItems) continue;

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
        }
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

      const { owner } = trig;
      const { id: ownerId } = owner;
      const vehicle = GameMap.PLAYER_VEHICLES[ownerId];
      if (vehicle == null) return;

      vehicle.availableWeaponSlots++;
      vehicle.weapons.removeItem(typeId);

      const itemId = item.id;
      const weaponCooldownIndex = this.itemIdToIndex.get(itemId);
      if (weaponCooldownIndex == null) return;

      this.playerWeaponIndex[ownerId].add(weaponCooldownIndex);
      this.itemIdToIndex.delete(itemId);
      const pending = this.pendingWeapons.get(ownerId);
      const pendingIndex = pending?.findIndex((p) => p.itemId === itemId) ?? -1;
      const cooling = this.coolingWeapons.get(itemId);
      if (pendingIndex >= 0) {
        pending.splice(pendingIndex, 1);
      } else if (cooling != null) {
        // Dropped again before it started: what was left of the wait is kept
        this.coolingWeapons.delete(itemId);
        this.keep(item, cooling.remaining);
        TimerUtils.releaseTimer(cooling);
      } else {
        upgrade.onDrop(vehicle, owner, item, itemId, weaponCooldownIndex);
        // What is left on its icon once onDrop is done (which may start it
        // for a summon that fell since the weapon last looked; the item is
        // still in the inventory at the drop event)
        this.keep(
          item,
          trig.getAbilityCooldownRemaining(
            weaponDummyAbilityIds[weaponCooldownIndex],
          ),
        );
      }
      // The slot's cooldown ability stays with the slot: left on the item, a
      // later pickup into another slot would give it two, its icon showing
      // the first (the other weapon's slot) and two of the hero's abilities
      // sharing an id
      item.removeAbility(weaponDummyAbilityIds[weaponCooldownIndex]);

      const weaponRecipes = this.weaponRecipeMap.get(typeId);
      if (weaponRecipes != null) {
        for (const weaponRecipe of weaponRecipes) {
          if (vehicle.availableWeaponRecipes.has(weaponRecipe.itemTypeId)) {
            const equippedRecipeItems: boolean[] = [];
            const { recipe } = weaponRecipe;
            for (let i = 0; i < recipe.length; i++) {
              equippedRecipeItems.push(false);
            }

            let node = vehicle.weapons.getFirst();
            while (node != null) {
              for (let i = 0; i < recipe.length; i++) {
                if (equippedRecipeItems[i]) continue;
                if (node.value === recipe[i]) {
                  equippedRecipeItems[i] = true;
                  break;
                }
              }

              node = node.next;
            }

            let hasAllItems = true;
            for (let i = 0; i < equippedRecipeItems.length; i++) {
              if (equippedRecipeItems[i] === false) {
                hasAllItems = false;
                break;
              }
            }
            if (hasAllItems) continue;

            vehicle.availableWeaponRecipes.delete(weaponRecipe.itemTypeId);
            vehicle.weaponRecipeShop.removeItemFromStock(
              weaponRecipe.merchantItemTypeId,
            );
          }
        }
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

      const requiredRecipeItems: boolean[] = [];
      const { recipe } = weaponUpgrade;
      for (let i = 0; i < recipe.length; i++) {
        requiredRecipeItems.push(false);
      }

      const itemsToDestroy: Item[] = [];
      for (let i = 0; i < 6; i++) {
        const itemInSlot = vehicle.unit.getItemInSlot(i);
        if (itemInSlot == null) continue;
        for (let k = 0; k < requiredRecipeItems.length; k++) {
          if (requiredRecipeItems[k]) continue;
          if (itemInSlot.typeId === recipe[k]) {
            requiredRecipeItems[k] = true;
            itemsToDestroy.push(itemInSlot);
            break;
          }
        }
      }

      let hasAllItems = true;
      for (let i = 0; i < requiredRecipeItems.length; i++) {
        if (!requiredRecipeItems[i]) {
          hasAllItems = false;
          break;
        }
      }

      if (!hasAllItems) return;

      for (const itemToDestroy of itemsToDestroy) {
        const itemId = itemToDestroy.id;
        itemToDestroy.destroy();
        // (its drop event kept its cooldown)
        DroppedCooldowns.forget(itemId);
      }

      vehicle.unit.addItemById(weaponUpgrade.itemTypeId);
    });
    this.itemSoldTrig.registerAnyUnitEvent(EVENT_PLAYER_UNIT_SELL_ITEM);

    // A weapon sold to a shop is gone: nothing kept for it
    this.itemPawnTrig = Trigger.create();
    this.itemPawnTrig.addAction(() => {
      const itemId = GetHandleId(GetSoldItem());
      DroppedCooldowns.forget(itemId);
      // (still held: its drop event comes next and keeps nothing)
      if (this.itemIdToIndex.has(itemId)) this.soldItems.add(itemId);
    });
    this.itemPawnTrig.registerAnyUnitEvent(EVENT_PLAYER_UNIT_PAWN_ITEM);

    // So is one that is destroyed lying on the ground
    this.itemDeathTrig = Trigger.create();
    this.itemDeathTrig.addAction(() => {
      DroppedCooldowns.forget(GetHandleId(GetTriggerWidget()));
    });
  }

  // A dropped weapon item's cooldown left, kept until it is picked up again
  private keep(item: Item, left: number) {
    const itemId = item.id;
    if (this.soldItems.delete(itemId)) return;
    this.droppedCooldowns.keep(item, left);
    if (left > 0 && !this.watchedItems.has(itemId)) {
      this.watchedItems.add(itemId);
      this.itemDeathTrig.registerDeathEvent(item);
    }
  }

  // The hero left its intro transport: start the weapons it got on the way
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
