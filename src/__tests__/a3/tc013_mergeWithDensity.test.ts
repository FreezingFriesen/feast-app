// A3 TC013 (N-07 and N-08 merge, UC-07): different units of one ingredient merge using
// density data.
// Test data (CSV): flour with grams per cup 120, spinach with no density. 2 cup flour +
// 250 g flour, and 1 cup spinach + 100 g spinach.
// Hand calculation (A3 revision, the app's 250 ml cup): 2 cups = 500 ml = 2 x 120 g =
// 240 g, plus 250 g = 490 g.
// Expected (CSV): flour merges to one line of 490 g. Spinach stays as two lines flagged
// "cannot convert", and no combined number is shown.
import { formatAmount } from "@/features/grocery/formatQuantity";
import { generateGroceryList, type RecipeForList } from "@/features/grocery/generateGroceryList";
import { UNCOMBINED_CAPTION } from "@/features/grocery/groceryView";
import type { Unit } from "@/features/grocery/units";
import type { CatalogMatch, IngredientCatalog } from "@/repositories/IngredientCatalog";

const STUB: Record<string, CatalogMatch> = {
  flour: { id: "a3_flour", name: "Flour", gramsPerCup: 120 },
  spinach: { id: "a3_spinach", name: "Spinach" },
};
const catalog: IngredientCatalog = { find: ({ name }) => STUB[name.toLowerCase()] };

const recipeWith = (name: string, quantity: number, unit: Unit): RecipeForList => ({
  servings: 4,
  ingredients: [{ name, quantity, unit }],
});

// Two planned recipes, each at its own 4 servings, so amounts aren't scaled.
function listOf(a: RecipeForList, b: RecipeForList) {
  return generateGroceryList({
    entries: [
      { recipeId: "a", servings: 4 },
      { recipeId: "b", servings: 4 },
    ],
    recipesById: new Map([
      ["a", a],
      ["b", b],
    ]),
    catalog,
  });
}

describe("TC013 different units of one ingredient merge using density data", () => {
  it("merges 2 cup flour + 250 g flour into one line of 490 g", () => {
    const list = listOf(recipeWith("Flour", 2, "cup"), recipeWith("Flour", 250, "g"));
    expect(list.lines).toHaveLength(1);
    const [line] = list.lines;
    expect(line.family).toBe("mass");
    expect(line.unit).toBe("g");
    expect(line.quantity).toBeCloseTo(490, 9);
    expect(line.uncombined).toBe(false);
    expect(formatAmount(line.quantity, line.unit)).toBe("490 g");
  });

  it("keeps 1 cup spinach + 100 g spinach as two lines flagged 'cannot convert', with no combined number", () => {
    const list = listOf(recipeWith("Spinach", 1, "cup"), recipeWith("Spinach", 100, "g"));
    expect(list.lines).toHaveLength(2);
    expect(list.lines.every((line) => line.uncombined)).toBe(true);
    const amounts = list.lines.map((line) => formatAmount(line.quantity, line.unit)).sort();
    expect(amounts).toEqual(["1 cup", "100 g"]);
    // The flag the screen turns into this caption under each line.
    expect(UNCOMBINED_CAPTION).toMatch(/can't combine without conversion data/);
  });
});
