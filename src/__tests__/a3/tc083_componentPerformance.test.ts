// A3 TC083 (quality targets, UC-16): component timing in Jest (Dev, laptop), Chapter 9.4.
// 1. Assess, filter and sort 1,000 recipes x 50 rows with the profile allergy filter on:
//    median of 5 runs, 300 ms or less.
// 2. Generate the grocery list for a 21-meal week from a 1,000-recipe library: median of
//    5 runs, 1 s or less.
// Data built like src/features/recipes/filter/__tests__/performance.test.ts. Each run
// builds a new catalog snapshot and memo, so every run does all the work.
import { generateGroceryList } from "@/features/grocery/generateGroceryList";
import { createAssessmentMemo } from "@/features/recipes/filter/assessmentMemo";
import { deriveRecipeListState } from "@/features/recipes/filter/recipeListState";
import { buildIngredientCatalog } from "@/repositories/ingredientCatalogIndex";
import { manyIngredients } from "@/testing/ingredientFixtures";
import { makeRecipe, row } from "@/testing/recipeFixtures";
import { DEFAULT_RECIPE_FILTER } from "@/validation/recipeFilterSchema";
import type { Unit } from "@/features/grocery/units";

const RUNS = 5;
const FILTER_BUDGET_MS = 300;
const GROCERY_BUDGET_MS = 1000;

const median = (values: number[]) => {
  const sorted = [...values].sort((a, b) => a - b);
  return sorted[Math.floor(sorted.length / 2)];
};

// 2,000 ingredients, every tenth listing milk and every seventh reviewed.
const ingredients = manyIngredients(2000).map((ingredient, n) => ({
  ...ingredient,
  allergens: n % 10 === 0 ? (["milk"] as const).slice() : [],
  allergensReviewed: n % 7 === 0,
}));

// 1,000 recipes x 50 rows. About one row in six names an ingredient the catalog doesn't
// have, and units vary so some grocery lines can't combine.
const UNITS: Unit[] = ["g", "cup", "piece", "tbsp", "kg", "ml"];
const recipes = Array.from({ length: 1000 }, (_, r) =>
  makeRecipe(`a3_recipe_${String(r).padStart(4, "0")}`, {
    title: `Recipe ${(r * 7919) % 1000}`,
    updatedAt: Date.UTC(2026, 9, 1) + r,
    prepTimeMinutes: r % 9 === 0 ? undefined : r % 90,
    dietTags: r % 4 === 0 ? ["vegetarian"] : [],
    mealTypes: r % 3 === 0 ? ["dinner"] : ["lunch"],
    ingredients: Array.from({ length: 50 }, (_, i) =>
      row(`Ingredient ${(r * 13 + i * 31) % 2400}`, { quantity: 1 + (i % 9), unit: UNITS[(r + i) % UNITS.length] }),
    ),
  }),
);
const recipesById = new Map(recipes.map((recipe) => [recipe.id, recipe]));

function timeFilterRun(): number {
  const catalog = buildIngredientCatalog(ingredients);
  const memo = createAssessmentMemo();
  const started = performance.now();
  const state = deriveRecipeListState({
    recipesLoaded: true,
    recipes,
    profile: { status: "ready", restrictions: { allergens: ["milk"], diets: [] } },
    profileFilterOn: true,
    filters: { ...DEFAULT_RECIPE_FILTER, sort: "title" },
    catalogStatus: "ready",
    assess: memo.forCatalog(catalog, recipes),
  });
  const elapsed = performance.now() - started;
  expect(state.kind).toBe("ready");
  return elapsed;
}

function timeGroceryRun(): number {
  const catalog = buildIngredientCatalog(ingredients);
  // 21 meals (7 days x 3 slots), spread across the library, servings 1 to 8.
  const entries = Array.from({ length: 21 }, (_, i) => ({
    recipeId: recipes[(i * 47) % recipes.length].id,
    servings: 1 + (i % 8),
  }));
  const started = performance.now();
  const list = generateGroceryList({ entries, recipesById, catalog });
  const elapsed = performance.now() - started;
  expect(list.skippedEntries).toBe(0);
  expect(list.lines.length).toBeGreaterThan(100);
  return elapsed;
}

describe("TC083 component timing (Dev, Jest on a laptop)", () => {
  it(`filter and sort 1,000 recipes x 50 rows: median of ${RUNS} runs is ${FILTER_BUDGET_MS} ms or less`, () => {
    const runs = Array.from({ length: RUNS }, timeFilterRun);
    const result = median(runs);
    console.log(`TC083 filter runs (ms): ${runs.map((ms) => ms.toFixed(1)).join(", ")}; median ${result.toFixed(1)}`);
    expect(result).toBeLessThanOrEqual(FILTER_BUDGET_MS);
  });

  it(`grocery list for a 21-meal week from a 1,000-recipe library: median of ${RUNS} runs is ${GROCERY_BUDGET_MS} ms or less`, () => {
    const runs = Array.from({ length: RUNS }, timeGroceryRun);
    const result = median(runs);
    console.log(`TC083 grocery runs (ms): ${runs.map((ms) => ms.toFixed(1)).join(", ")}; median ${result.toFixed(1)}`);
    expect(result).toBeLessThanOrEqual(GROCERY_BUDGET_MS);
  });
});
