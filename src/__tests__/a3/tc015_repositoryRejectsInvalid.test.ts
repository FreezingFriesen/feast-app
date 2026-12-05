// A3 TC015 (validate everywhere, UC-01): the repository rejects invalid writes that
// bypass the form.
// Test data (CSV): a recipe object with a 101-character title, servings 0, 51 ingredients.
// Expected (CSV): each save is rejected with a validation error and nothing is written
// to storage. Run on both repositories the app uses: in-memory and SQLite.
import type { RecipeRepository } from "@/repositories/RecipeRepository";
import { createInMemoryRecipeRepository } from "@/repositories/inMemoryRecipeRepository";
import { createSqliteRecipeRepository } from "@/repositories/sqliteRecipeRepository";
import { runMigrations } from "@/storage/migrations";
import { createNodeSqliteDatabase } from "@/testing/nodeSqliteDatabase";

const NOW = Date.UTC(2026, 11, 4, 12);

const VALID = {
  title: "Chicken Stir Fry",
  servings: 4,
  ingredients: [{ name: "Chicken", quantity: 500, unit: "g" }],
  steps: ["Cook it."],
};

const INVALID: [string, Record<string, unknown>][] = [
  ["a 101-character title", { ...VALID, title: "a".repeat(101) }],
  ["servings 0", { ...VALID, servings: 0 }],
  [
    "51 ingredients",
    { ...VALID, ingredients: Array.from({ length: 51 }, (_, i) => ({ name: `Item ${i}`, quantity: 1, unit: "g" })) },
  ],
];

type Setup = { repo: RecipeRepository; storedRows: () => Promise<number> };

const BACKENDS: [string, () => Promise<Setup>][] = [
  [
    "in-memory",
    async () => {
      const repo = createInMemoryRecipeRepository(() => NOW);
      return { repo, storedRows: async () => (await repo.list()).length + (await repo.pendingCount()) };
    },
  ],
  [
    "SQLite",
    async () => {
      const db = createNodeSqliteDatabase();
      await runMigrations(db);
      const repo = createSqliteRecipeRepository(db, () => NOW);
      const count = () => (db.raw.prepare("SELECT COUNT(*) AS n FROM recipes").get() as { n: number }).n;
      return { repo, storedRows: async () => count() };
    },
  ],
];

describe("TC015 the repository rejects invalid writes that bypass the form", () => {
  describe.each(BACKENDS)("%s repository", (_name, setup) => {
    it.each(INVALID)("create() with %s is rejected with a validation error and writes nothing", async (_label, input) => {
      const { repo, storedRows } = await setup();
      const result = await repo.create(input);
      expect(result.ok).toBe(false);
      if (!result.ok) expect(result.error.issues.length).toBeGreaterThan(0);
      expect(await storedRows()).toBe(0);
      expect(await repo.list()).toEqual([]);
    });

    it.each(INVALID)("update() with %s is rejected and the saved recipe is unchanged", async (_label, input) => {
      const { repo } = await setup();
      const created = await repo.create(VALID);
      if (!created.ok) throw new Error("the valid recipe should save");
      const result = await repo.update(created.recipe.id, input);
      expect(result).toMatchObject({ ok: false, reason: "invalid" });
      expect(await repo.getById(created.recipe.id)).toEqual(created.recipe);
    });
  });
});
