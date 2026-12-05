// A3 TC014 (allergen calculation, UC-05): allergens are computed correctly from a recipe's
// ingredients, using a stub of the reference data.
// Test data (CSV): Recipe A: milk, sugar. Recipe B: sugar, "grandma's spice mix" (no
// match). Recipe C: sugar, water.
// Expected (CSV): A contains milk. B "allergens unknown" (never "safe"). C "no allergens"
// only if every ingredient matched and blank cells mean "none" (TC002).
// A3 revision: C runs with a stub where sugar and water have allergensReviewed true and no
// allergens, so it can be fully checked. C2 is the same recipe with allergensReviewed
// false (as in all of today's real data): it must read as not fully checked.
import { assessRecipeAllergens } from "@/features/recipes/filter/allergenAssessment";
import { buildIngredientCatalog } from "@/repositories/ingredientCatalogIndex";
import { makeIngredient } from "@/testing/ingredientFixtures";
import { row } from "@/testing/recipeFixtures";

function stubCatalog(reviewed: boolean) {
  return buildIngredientCatalog([
    makeIngredient("a3_milk", "Milk", { allergens: ["milk"], allergensReviewed: reviewed }),
    makeIngredient("a3_wheat_flour", "Wheat flour", { allergens: ["wheat"], allergensReviewed: reviewed }),
    makeIngredient("a3_sugar", "Sugar", { allergensReviewed: reviewed }),
    makeIngredient("a3_water", "Water", { allergensReviewed: reviewed }),
  ]);
}

const recipeOf = (...names: string[]) => ({ ingredients: names.map((name) => row(name)) });

describe("TC014 allergens are computed correctly from a recipe's ingredients", () => {
  it("A (milk, sugar): contains milk", () => {
    const assessment = assessRecipeAllergens(recipeOf("Milk", "Sugar"), stubCatalog(true));
    expect(assessment.contains).toEqual(["milk"]);
  });

  it("B (sugar, grandma's spice mix): allergens unknown for the unmatched row, never fully checked", () => {
    const assessment = assessRecipeAllergens(recipeOf("Sugar", "grandma's spice mix"), stubCatalog(true));
    expect(assessment.unmatchedNames).toEqual(["grandma's spice mix"]);
    expect(assessment.fullyChecked).toBe(false);
    expect(assessment.contains).toEqual([]);
  });

  it("C (sugar, water, reviewed): no allergens, fully checked, because every row matched a reviewed ingredient", () => {
    const assessment = assessRecipeAllergens(recipeOf("Sugar", "Water"), stubCatalog(true));
    expect(assessment).toEqual({ contains: [], unmatchedNames: [], usesUnreviewedData: false, fullyChecked: true });
  });

  it("C2 (sugar, water, not reviewed): no allergens listed but NOT fully checked (allergens unknown)", () => {
    const assessment = assessRecipeAllergens(recipeOf("Sugar", "Water"), stubCatalog(false));
    expect(assessment.contains).toEqual([]);
    expect(assessment.unmatchedNames).toEqual([]);
    expect(assessment.usesUnreviewedData).toBe(true);
    expect(assessment.fullyChecked).toBe(false);
  });

  it("A with unreviewed data still contains milk (a listed allergen always counts)", () => {
    const assessment = assessRecipeAllergens(recipeOf("Milk", "Sugar"), stubCatalog(false));
    expect(assessment.contains).toEqual(["milk"]);
  });
});
