import { addDays, startOfWeek } from "@/features/meal-planner/dates";
import { createSqliteMealPlanRepository } from "@/repositories/sqliteMealPlanRepository";
import { createSqliteRecipeRepository } from "@/repositories/sqliteRecipeRepository";
import { SAMPLE_INGREDIENTS } from "@/services/ingredients/sampleIngredients";
import { hasAllowedKeys } from "@/services/userData/remoteDocuments";
import { runMigrations } from "@/storage/migrations";
import { createNodeSqliteDatabase } from "@/testing/nodeSqliteDatabase";
import { cleanText } from "@/validation/clean";
import { storedMealPlanEntrySchema } from "@/validation/mealPlanSchema";
import { ID_PATTERN } from "@/validation/patterns";
import { storedRecipeSchema } from "@/validation/recipeSchema";
import {
  FIXTURE_IDS,
  buildSeedDocuments,
  longStep,
  recipeIdFor,
  type SeedDocument,
  type SeedIngredient,
  type SeedOptions,
} from "../buildSeedDocuments";

const NOW = Date.UTC(2026, 11, 4, 18);
const TODAY = "2026-12-04"; // a Friday: the week is Nov 30 to Dec 6
const CATALOG: SeedIngredient[] = SAMPLE_INGREDIENTS.map(({ name, gramsPerCup, gramsPerPiece, allergens }) => ({
  name,
  gramsPerCup,
  gramsPerPiece,
  allergens,
}));

const options = (patch: Partial<SeedOptions> = {}): SeedOptions => ({
  recipeCount: 50,
  weeks: 1,
  fixtures: true,
  catalog: CATALOG,
  existingIds: new Set(),
  now: NOW,
  today: TODAY,
  ...patch,
});

const ids = (documents: SeedDocument[]) => documents.map((document) => document.id);
const rowsOf = (document: SeedDocument) => document.data.ingredients as { name: string; quantity: number; unit: string }[];

describe("buildSeedDocuments (A3 seed data)", () => {
  it("builds the typical account: 50 recipes, 3 fixtures and one week of 21 entries", () => {
    const plan = buildSeedDocuments(options());
    expect(plan.recipes).toHaveLength(53);
    expect(plan.entries).toHaveLength(21);
    expect(plan.alreadyThere).toEqual({ recipes: 0, entries: 0 });
    expect(ids(plan.recipes).slice(0, 2)).toEqual(["a3_recipe_0001", "a3_recipe_0002"]);
    expect(ids(plan.recipes)).toEqual(expect.arrayContaining(Object.values(FIXTURE_IDS)));
  });

  it("gives every document a valid, unique ID and exactly the keys the Rules allow", () => {
    const plan = buildSeedDocuments(options({ recipeCount: 300, weeks: 4 }));
    const all = [...plan.recipes, ...plan.entries];
    expect(new Set(ids(all)).size).toBe(all.length);
    for (const document of all) {
      expect(document.id).toMatch(ID_PATTERN);
      expect(hasAllowedKeys(document.collection, document.data)).toBe(true);
      expect(document.data).not.toHaveProperty("id");
    }
    for (const recipe of plan.recipes) expect(storedRecipeSchema.safeParse(recipe.data).success).toBe(true);
    for (const entry of plan.entries) expect(storedMealPlanEntrySchema.safeParse(entry.data).success).toBe(true);
  });

  it("downloads cleanly: a phone's repositories apply every document (none skipped, no duplicates)", async () => {
    const plan = buildSeedDocuments(options());
    const db = createNodeSqliteDatabase();
    await runMigrations(db);
    const recipes = createSqliteRecipeRepository(db, () => NOW);
    const mealPlans = createSqliteMealPlanRepository(db, () => NOW);
    for (const { id, data } of plan.recipes) expect(await recipes.mergeIncoming(id, data)).toBe("applied");
    for (const { id, data } of plan.entries) expect(await mealPlans.mergeIncoming(id, data)).toBe("applied");
    expect(await recipes.list()).toHaveLength(53);
    const week = await mealPlans.listBetween("2026-11-30", "2026-12-06");
    expect(week).toHaveLength(21);
  });

  it("plans one entry per slot for each day, ending with this week's Sunday, using seeded recipes", () => {
    const plan = buildSeedDocuments(options({ recipeCount: 1000, weeks: 52, fixtures: true }));
    expect(plan.recipes).toHaveLength(1003);
    expect(plan.entries).toHaveLength(52 * 7 * 3);
    const dates = plan.entries.map((entry) => entry.data.date as string).sort();
    const sunday = addDays(startOfWeek(TODAY), 6);
    expect(dates[dates.length - 1]).toBe(sunday);
    expect(dates[0]).toBe(addDays(sunday, -(52 * 7 - 1)));
    const seeded = new Set(Array.from({ length: 1000 }, (_, i) => recipeIdFor(i + 1)));
    for (const entry of plan.entries) {
      expect(seeded.has(entry.data.recipeId as string)).toBe(true);
      expect(entry.data.servings).toBeGreaterThanOrEqual(1);
      expect(entry.data.servings).toBeLessThanOrEqual(8);
    }
  });

  it("adds only what is missing on a second run (ramping 50 -> 60 recipes)", () => {
    const first = buildSeedDocuments(options());
    const existingIds = new Set([...ids(first.recipes), ...ids(first.entries)]);
    const second = buildSeedDocuments(options({ recipeCount: 60, existingIds }));
    expect(ids(second.recipes)).toEqual(Array.from({ length: 10 }, (_, i) => recipeIdFor(51 + i)));
    expect(second.entries).toEqual([]);
    expect(second.alreadyThere).toEqual({ recipes: 53, entries: 21 });
  });

  it("is deterministic apart from the clock", () => {
    expect(buildSeedDocuments(options())).toEqual(buildSeedDocuments(options()));
  });

  it("uses catalog names, with about one row in six unmatched and a milk row in every third recipe", () => {
    const plan = buildSeedDocuments(options({ recipeCount: 600, weeks: 0, fixtures: false }));
    const rows = plan.recipes.flatMap(rowsOf);
    const unmatched = rows.filter((row) => row.name.startsWith("A3 house spice")).length / rows.length;
    expect(unmatched).toBeGreaterThan(0.1);
    expect(unmatched).toBeLessThan(0.25);
    const milkNames = new Set(CATALOG.filter((item) => item.allergens.includes("milk")).map((item) => item.name));
    const withMilk = plan.recipes.filter((recipe) => rowsOf(recipe).some((row) => milkNames.has(row.name))).length;
    expect(withMilk).toBeGreaterThanOrEqual(200);
    expect(new Set(rows.map((row) => row.unit)).size).toBeGreaterThanOrEqual(3);
  });

  it("with no catalog, every row is unmatched (still valid)", () => {
    const plan = buildSeedDocuments(options({ catalog: [], fixtures: false, weeks: 0 }));
    expect(plan.recipes.flatMap(rowsOf).every((row) => row.name.startsWith("A3 house spice"))).toBe(true);
  });

  describe("fixtures", () => {
    const plan = buildSeedDocuments(options({ recipeCount: 1, weeks: 0 }));
    const fixture = (id: string) => plan.recipes.find((recipe) => recipe.id === id)!.data;

    it("Test Lasagna has every recipe field filled", () => {
      const lasagna = fixture(FIXTURE_IDS.lasagna);
      expect(lasagna.title).toBe("Test Lasagna (A3 fixture)");
      for (const key of ["description", "prepTimeMinutes", "cookTimeMinutes", "notes"]) expect(lasagna[key]).toBeDefined();
      for (const key of ["mealTypes", "ingredients", "steps", "dietTags", "allergens"]) {
        expect((lasagna[key] as unknown[]).length).toBeGreaterThan(0);
      }
    });

    it("Grandma’s Jalapeño Mac & Cheese keeps its exact title and has one step of exactly 1,000 characters", () => {
      const mac = fixture(FIXTURE_IDS.macAndCheese);
      expect(mac.title).toBe("Grandma’s Jalapeño Mac & Cheese");
      const steps = mac.steps as string[];
      expect(steps.filter((step) => [...step].length === 1000)).toHaveLength(1);
      expect(longStep()).toHaveLength(1000);
      expect(cleanText(longStep())).toBe(longStep());
    });

    it("Max Recipe has 1 serving and 50 rows, one of them 100,000 g", () => {
      const max = fixture(FIXTURE_IDS.max);
      expect(max.servings).toBe(1);
      const rows = max.ingredients as { quantity: number; unit: string }[];
      expect(rows).toHaveLength(50);
      expect(rows.filter((row) => row.quantity === 100000 && row.unit === "g")).toHaveLength(1);
    });
  });

  it.each([
    ["0 recipes", { recipeCount: 0 }],
    ["2,001 recipes", { recipeCount: 2001 }],
    ["1.5 recipes", { recipeCount: 1.5 }],
    ["53 weeks", { weeks: 53 }],
    ["-1 weeks", { weeks: -1 }],
  ])("refuses %s", (_label, patch) => {
    expect(() => buildSeedDocuments(options(patch))).toThrow();
  });
});
