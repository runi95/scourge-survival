import type { Unit } from "w3ts";
import { WeaponUpgradeRecipe } from "./WeaponUpgradeRecipe";

export class Vehicle {
  public readonly upgradeMap = new Map<string, number>();
  public readonly skillMap = new Map<number, number>();
  // Item type ids of the weapons held
  public readonly weapons: number[] = [];
  public readonly availableWeaponRecipes = new Map<
    number,
    WeaponUpgradeRecipe
  >();
  public unit: Unit | null = null;
  public weaponRecipeShop: Unit | null = null;
  public lastKnownX: number = 0;
  public lastKnownY: number = 0;
  // A loaded unit keeps the position it was picked up at: weapons wait to land
  public isArriving: boolean = false;
  public transport: Unit | null = null;

  public get availableWeaponSlots(): number {
    return 6 - this.weapons.length;
  }
}
