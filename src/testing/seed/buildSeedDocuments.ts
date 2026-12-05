// Test data for Assignment 3 (performance and fixture cases): recipes and meal plan
// entries in exactly the shape the app uploads, for scripts/seedTestData.ts to write.
// Pure and deterministic: the same options give the same documents, so a second run can
// add only what is missing.
//
// Every document is validated with the schemas a phone uses on download
// (storedRecipeSchema, storedMealPlanEntrySchema) and built with toRemoteDocument, so it
// has exactly the keys the Rules allow. If one fails, this throws: a document the phone
// would skip would make the performance setup invalid.
import { addDays, startOfWeek, type DateKey } from "@/features/meal-planner/dates";
import type { Allergen } from "@/repositories/IngredientCatalog";
import { hasAllowedKeys, toRemoteDocument } from "@/services/userData/remoteDocuments";
import type { RemoteCollection } from "@/services/userData/RemoteContentStore";
import { MEAL_PLAN_ENTRY_SCHEMA_VERSION, PLANNER_MEAL_TYPES, storedMealPlanEntrySchema } from "@/validation/mealPlanSchema";
import { ID_PATTERN } from "@/validation/patterns";
import { MAX_SEED_RECIPES, MAX_SEED_WEEKS, MIN_SEED_RECIPES } from "@/validation/seedArgsSchema";
import {
  MAX_STEP_LENGTH,
  RECIPE_SCHEMA_VERSION,
  ingredientRowSchema,
  storedRecipeSchema,
  type UNITS,
} from "@/validation/recipeSchema";

type Unit = (typeof UNITS)[number];

// One ingredient from the catalog CSV: only what the seed needs to pick names and units.
export type SeedIngredient = {
  name: string;
  gramsPerCup?: number;
  gramsPerPiece?: number;
  allergens: readonly Allergen[];
};

export type SeedOptions = {
  // Target total of numbered recipes (a3_recipe_0001 ...), fixtures not included.
  recipeCount: number;
  // Weeks of meal plans, ending with the week (Monday to Sunday) that contains `today`.
  weeks: number;
  // Add the three fixture recipes (TC026, TC029, TC032).
  fixtures: boolean;
  // Ingredient names to use (from the v6 CSV). Empty: every row is unmatched.
  catalog: readonly SeedIngredient[];
  // Document IDs already on the server: never built again.
  existingIds: ReadonlySet<string>;
  // createdAt and updatedAt (milliseconds) and today's date, from the person's clock.
  now: number;
  today: DateKey;
};

export type SeedDocument = { collection: RemoteCollection; id: string; data: Record<string, unknown> };

export type SeedPlan = {
  recipes: SeedDocument[];
  entries: SeedDocument[];
  // How many wanted documents were already there.
  alreadyThere: { recipes: number; entries: number };
};


export const FIXTURE_IDS = {
  lasagna: "a3_fixture_lasagna",
  macAndCheese: "a3_fixture_mac_cheese",
  max: "a3_fixture_max",
} as const;

export const recipeIdFor = (index: number) => `a3_recipe_${String(index).padStart(4, "0")}`;
export const entryIdFor = (date: DateKey, mealType: string) => `a3_entry_${date}_${mealType}`;

// Exactly MAX_STEP_LENGTH (1,000) characters, with a visible end so a person can tell the
// step isn't cut off on screen.
export function longStep(): string {
  const ending = " This is the end of the 1,000 character step.";
  const sentence = "Stir the sauce slowly over low heat, scraping the bottom of the pot, and keep tasting as you go. ";
  let body = "";
  while (body.length < MAX_STEP_LENGTH) body += sentence;
  return body.slice(0, MAX_STEP_LENGTH - ending.length).trimEnd().padEnd(MAX_STEP_LENGTH - ending.length, ".") + ending;
}

type Row = { name: string; quantity: number; unit: Unit; note?: string };

function fixtureRecipes(): { id: string; recipe: Record<string, unknown> }[] {
  const lasagna = {
    title: "Test Lasagna (A3 fixture)",
    description: "Vegetarian spinach lasagna with every recipe field filled, for the A3 detail screen check.",
    servings: 6,
    prepTimeMinutes: 30,
    cookTimeMinutes: 60,
    mealTypes: ["lunch", "dinner"],
    ingredients: [
      { name: "Lasagna noodles", quantity: 12, unit: "piece" },
      { name: "Cottage cheese", quantity: 2, unit: "cup" },
      { name: "Mozzarella", quantity: 300, unit: "g", note: "shredded" },
      { name: "Grated parmesan", quantity: 0.5, unit: "cup" },
      { name: "Spinach", quantity: 300, unit: "g" },
      { name: "Pasta sauce", quantity: 3, unit: "cup" },
      { name: "Whole raw egg", quantity: 1, unit: "piece", note: "beaten" },
      { name: "Garlic", quantity: 3, unit: "piece", note: "minced" },
      { name: "Olive oil", quantity: 1, unit: "tbsp" },
      { name: "Salt", quantity: 1, unit: "pinch" },
    ] satisfies Row[],
    steps: [
      "Heat the oven to 190 C.",
      "Mix the cottage cheese, egg, garlic and salt.",
      "Layer sauce, noodles, cheese mixture, spinach and mozzarella three times.",
      "Top with parmesan and bake for 45 minutes.",
    ],
    dietTags: ["vegetarian"],
    allergens: ["eggs", "milk", "wheat"],
    notes: "Rest for 10 minutes before cutting.",
  };
  const macAndCheese = {
    title: "Grandma’s Jalapeño Mac & Cheese",
    description: "A3 fixture with accented text and one 1,000 character step.",
    servings: 4,
    prepTimeMinutes: 10,
    cookTimeMinutes: 20,
    mealTypes: ["dinner"],
    ingredients: [
      { name: "Macaroni noodles", quantity: 2, unit: "cup" },
      { name: "Medium cheddar", quantity: 300, unit: "g", note: "grated" },
      { name: "whole milk", quantity: 1.5, unit: "cup" },
      { name: "Salted butter", quantity: 2, unit: "tbsp" },
      { name: "All-purpose flour", quantity: 2, unit: "tbsp" },
      { name: "Jalapeno pepper", quantity: 2, unit: "piece", note: "diced" },
      { name: "Salt", quantity: 1, unit: "pinch" },
    ] satisfies Row[],
    steps: ["Boil the macaroni until tender.", longStep(), "Serve hot."],
    dietTags: ["vegetarian"],
  };
  const maxUnits: Unit[] = ["g", "ml", "cup", "tbsp", "tsp", "piece", "pinch", "kg", "l", "oz", "lb"];
  const max = {
    title: "Max Recipe (A3 fixture)",
    servings: 1,
    mealTypes: ["lunch"],
    ingredients: Array.from({ length: 50 }, (_, i): Row =>
      i === 0
        ? { name: "Max row 01", quantity: 100000, unit: "g" }
        : { name: `Max row ${String(i + 1).padStart(2, "0")}`, quantity: i + 1, unit: maxUnits[i % maxUnits.length] },
    ),
    steps: ["Scale this recipe from 1 to 100 servings and scroll through every row."],
    dietTags: [],
  };
  return [
    { id: FIXTURE_IDS.lasagna, recipe: lasagna },
    { id: FIXTURE_IDS.macAndCheese, recipe: macAndCheese },
    { id: FIXTURE_IDS.max, recipe: max },
  ];
}

const FLAVOURS = ["Smoky", "Lemon", "Garlic", "Spicy", "Herb", "Honey", "Ginger", "Roasted", "Creamy", "Fresh"];
const DISHES = ["Chicken Bowl", "Pasta", "Soup", "Salad", "Stir Fry", "Tacos", "Curry", "Wrap", "Casserole", "Oats", "Skillet", "Chili"];
const MEAL_TYPE_SETS = [["breakfast"], ["lunch"], ["dinner"], ["lunch", "dinner"], ["breakfast", "lunch"]];

// Names the catalog will match (cleaned row names that pass the row schema), split so
// milk rows can be placed on purpose.
function namePools(catalog: readonly SeedIngredient[]) {
  const usable = catalog.filter((item) => ingredientRowSchema.shape.name.safeParse(item.name).success);
  return {
    withMilk: usable.filter((item) => item.allergens.includes("milk")),
    others: usable.filter((item) => !item.allergens.includes("milk")),
  };
}

function rowFor(item: SeedIngredient, seed: number): Row {
  const pick = seed % 2 === 0;
  if (item.gramsPerCup !== undefined) {
    return pick ? { name: item.name, quantity: 0.25 * (1 + (seed % 8)), unit: "cup" } : { name: item.name, quantity: 25 * (1 + (seed % 20)), unit: "g" };
  }
  if (item.gramsPerPiece !== undefined) {
    return pick ? { name: item.name, quantity: 1 + (seed % 4), unit: "piece" } : { name: item.name, quantity: 25 * (1 + (seed % 20)), unit: "g" };
  }
  return seed % 3 === 0 ? { name: item.name, quantity: 1 + (seed % 4), unit: "piece" } : { name: item.name, quantity: 25 * (1 + (seed % 20)), unit: "g" };
}

// Numbered recipe i (1-based). About one row in six is a name the catalog doesn't have,
// and every third recipe has one milk row (when the catalog lists milk ingredients).
function numberedRecipe(i: number, pools: ReturnType<typeof namePools>): Record<string, unknown> {
  const rowCount = 6 + (i % 10);
  const ingredients: Row[] = [];
  for (let j = 0; j < rowCount; j += 1) {
    const seed = i * 31 + j * 7;
    if (pools.others.length === 0 || (i * 7 + j * 3) % 6 === 0) {
      ingredients.push({ name: `A3 house spice ${(i + j) % 40}`, quantity: 1 + (seed % 3), unit: "tsp" });
    } else {
      ingredients.push(rowFor(pools.others[(i * 13 + j * 17) % pools.others.length], seed));
    }
  }
  if (i % 3 === 0 && pools.withMilk.length > 0) {
    ingredients[0] = rowFor(pools.withMilk[Math.floor(i / 3) % pools.withMilk.length], i);
  }
  return {
    title: `${FLAVOURS[i % FLAVOURS.length]} ${DISHES[Math.floor(i / FLAVOURS.length) % DISHES.length]} ${String(i).padStart(4, "0")}`,
    description: i % 2 === 0 ? "A3 seeded recipe for performance testing." : undefined,
    servings: 1 + (i % 8),
    prepTimeMinutes: i % 9 === 0 ? undefined : ((i * 7) % 60) + 5,
    cookTimeMinutes: i % 11 === 0 ? undefined : (i * 11) % 90,
    mealTypes: MEAL_TYPE_SETS[i % MEAL_TYPE_SETS.length],
    ingredients,
    steps: Array.from({ length: 2 + (i % 4) }, (_, k) => `Step ${k + 1} for recipe ${i}: prepare and cook.`),
    dietTags: i % 4 === 0 ? ["vegetarian"] : i % 10 === 1 ? ["vegan"] : [],
    notes: i % 7 === 0 ? "Seeded by the A3 seed script." : undefined,
  };
}

const describeIssue = (issue: { path: PropertyKey[]; message: string } | undefined) =>
  issue ? `${issue.path.map(String).join(".") || "document"}: ${issue.message}` : "unknown problem";

// Validates a recipe as a phone would on download and returns the upload-shaped document.
function recipeDocument(id: string, recipe: Record<string, unknown>, updatedAt: number): SeedDocument {
  const parsed = storedRecipeSchema.safeParse({
    ...recipe,
    createdAt: updatedAt,
    updatedAt,
    schemaVersion: RECIPE_SCHEMA_VERSION,
  });
  if (!parsed.success) throw new Error(`Seed recipe ${id} is invalid: ${describeIssue(parsed.error.issues[0])}`);
  return checked("recipes", id, toRemoteDocument("recipes", parsed.data));
}

function entryDocument(id: string, entry: Record<string, unknown>, updatedAt: number): SeedDocument {
  const parsed = storedMealPlanEntrySchema.safeParse({
    ...entry,
    createdAt: updatedAt,
    updatedAt,
    schemaVersion: MEAL_PLAN_ENTRY_SCHEMA_VERSION,
  });
  if (!parsed.success) throw new Error(`Seed entry ${id} is invalid: ${describeIssue(parsed.error.issues[0])}`);
  return checked("mealPlanEntries", id, toRemoteDocument("mealPlanEntries", parsed.data));
}

function checked(collection: RemoteCollection, id: string, data: Record<string, unknown>): SeedDocument {
  if (!ID_PATTERN.test(id)) throw new Error(`Seed ID ${id} doesn't match the ID pattern`);
  if (!hasAllowedKeys(collection, data)) throw new Error(`Seed document ${id} has keys the Rules don't allow`);
  return { collection, id, data };
}

export function buildSeedDocuments(options: SeedOptions): SeedPlan {
  const { recipeCount, weeks, fixtures, catalog, existingIds, now, today } = options;
  if (!Number.isInteger(recipeCount) || recipeCount < MIN_SEED_RECIPES || recipeCount > MAX_SEED_RECIPES) {
    throw new Error(`recipeCount must be a whole number from ${MIN_SEED_RECIPES} to ${MAX_SEED_RECIPES}`);
  }
  if (!Number.isInteger(weeks) || weeks < 0 || weeks > MAX_SEED_WEEKS) {
    throw new Error(`weeks must be a whole number from 0 to ${MAX_SEED_WEEKS}`);
  }

  const pools = namePools(catalog);
  const plan: SeedPlan = { recipes: [], entries: [], alreadyThere: { recipes: 0, entries: 0 } };

  // Numbered recipes: newer numbers get later updatedAt, so "Newest" sorts by number.
  for (let i = 1; i <= recipeCount; i += 1) {
    const id = recipeIdFor(i);
    if (existingIds.has(id)) {
      plan.alreadyThere.recipes += 1;
      continue;
    }
    plan.recipes.push(recipeDocument(id, numberedRecipe(i, pools), now - (recipeCount - i)));
  }

  if (fixtures) {
    for (const { id, recipe } of fixtureRecipes()) {
      if (existingIds.has(id)) {
        plan.alreadyThere.recipes += 1;
        continue;
      }
      plan.recipes.push(recipeDocument(id, recipe, now));
    }
  }

  // One entry per slot for every day of the weeks, ending with this week's Sunday.
  if (weeks > 0) {
    const firstDay = addDays(startOfWeek(today), -7 * (weeks - 1));
    for (let day = 0; day < weeks * 7; day += 1) {
      const date = addDays(firstDay, day);
      PLANNER_MEAL_TYPES.forEach((mealType, slot) => {
        const id = entryIdFor(date, mealType);
        if (existingIds.has(id)) {
          plan.alreadyThere.entries += 1;
          return;
        }
        const recipeId = recipeIdFor(1 + ((day * 3 + slot) % recipeCount));
        plan.entries.push(entryDocument(id, { date, mealType, recipeId, servings: 1 + ((day + slot) % 8) }, now));
      });
    }
  }
  return plan;
}
