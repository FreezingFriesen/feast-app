// A3 TC016 (soft deletes and last edit wins, UC-02 and UC-13): the merge a sync download
// runs (mergeIncoming), with a clock the test controls.
// Test data (CSV): local copy updatedAt 10:00, remote 10:05. A deleted record (deletedAt
// set) against an older remote edit. Two versions with equal timestamps.
// Expected (CSV): 1, the 10:05 version is kept, one record only. 2, the record stays
// deleted. 3, a deterministic winner and no duplicate (the design: a tie keeps the local
// copy). Run on both repositories the app uses.
import type { RecipeRepository } from "@/repositories/RecipeRepository";
import { createInMemoryRecipeRepository } from "@/repositories/inMemoryRecipeRepository";
import { createSqliteRecipeRepository } from "@/repositories/sqliteRecipeRepository";
import { runMigrations } from "@/storage/migrations";
import { createNodeSqliteDatabase } from "@/testing/nodeSqliteDatabase";
import { recipeDocument } from "@/testing/syncFixtures";

const AT_1000 = Date.UTC(2026, 11, 4, 10, 0);
const AT_1005 = Date.UTC(2026, 11, 4, 10, 5);
const MINUTE = 60_000;

const LOCAL = {
  title: "Local Soup",
  servings: 4,
  ingredients: [{ name: "Water", quantity: 1, unit: "l" }],
  steps: ["Boil."],
};

type Setup = { repo: RecipeRepository; setTime: (value: number) => void };

const BACKENDS: [string, () => Promise<Setup>][] = [
  [
    "in-memory",
    async () => {
      let time = AT_1000;
      return { repo: createInMemoryRecipeRepository(() => time), setTime: (value) => (time = value) };
    },
  ],
  [
    "SQLite",
    async () => {
      const db = createNodeSqliteDatabase();
      await runMigrations(db);
      let time = AT_1000;
      return { repo: createSqliteRecipeRepository(db, () => time), setTime: (value) => (time = value) };
    },
  ],
];

// A local recipe saved on this phone at 10:00.
async function localAt1000(repo: RecipeRepository) {
  const created = await repo.create(LOCAL);
  if (!created.ok) throw new Error("the local recipe should save");
  expect(created.recipe.updatedAt).toBe(AT_1000);
  return created.recipe;
}

describe("TC016 soft delete and last-edit-wins merge logic", () => {
  describe.each(BACKENDS)("%s repository", (_name, setup) => {
    it("1. local 10:00 vs remote 10:05: the 10:05 version is kept, one record only", async () => {
      const { repo } = await setup();
      const local = await localAt1000(repo);
      const remote = recipeDocument(AT_1005, { title: "Remote Soup", createdAt: local.createdAt });

      expect(await repo.mergeIncoming(local.id, remote)).toBe("applied");
      const all = await repo.list();
      expect(all).toHaveLength(1);
      expect(all[0]).toMatchObject({ id: local.id, title: "Remote Soup", updatedAt: AT_1005 });
    });

    it("2. a soft-deleted record against an older remote edit stays deleted", async () => {
      const { repo, setTime } = await setup();
      const local = await localAt1000(repo);
      setTime(AT_1000 + MINUTE);
      expect(await repo.remove(local.id)).toBe(true);
      const olderRemoteEdit = recipeDocument(AT_1000 + 30_000, { title: "Remote edit", createdAt: local.createdAt });

      expect(await repo.mergeIncoming(local.id, olderRemoteEdit)).toBe("kept_local");
      expect(await repo.getById(local.id)).toBeUndefined();
      expect(await repo.list()).toEqual([]);
      const pending = await repo.listPending(10);
      expect(pending).toHaveLength(1);
      expect(pending[0].data.deletedAt).toBe(AT_1000 + MINUTE);
    });

    it("2b. (design check) a newer live remote edit can't bring the deleted record back either", async () => {
      const { repo, setTime } = await setup();
      const local = await localAt1000(repo);
      setTime(AT_1000 + MINUTE);
      await repo.remove(local.id);
      const newerRemoteEdit = recipeDocument(AT_1005, { title: "Remote edit", createdAt: local.createdAt });
      expect(await repo.mergeIncoming(local.id, newerRemoteEdit)).toBe("kept_local");
      expect(await repo.getById(local.id)).toBeUndefined();
    });

    it("3. equal timestamps: a deterministic winner (the local copy), no duplicate", async () => {
      const { repo } = await setup();
      const local = await localAt1000(repo);
      const sameTime = recipeDocument(AT_1000, { title: "Remote Soup", createdAt: local.createdAt });

      expect(await repo.mergeIncoming(local.id, sameTime)).toBe("kept_local");
      expect(await repo.mergeIncoming(local.id, sameTime)).toBe("kept_local");
      const all = await repo.list();
      expect(all).toHaveLength(1);
      expect(all[0]).toMatchObject({ id: local.id, title: "Local Soup", updatedAt: AT_1000 });
    });
  });
});
