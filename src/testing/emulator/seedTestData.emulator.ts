/// <reference types="node" />
// The A3 seed script (scripts/seedTestData.ts) on the Firebase emulators: the real command
// writes with the admin SDK (which skips the Rules, as on the real project), then a phone
// signs in and runs a real sync download into SQLite. Every seeded record must arrive,
// none skipped, no duplicates. A document a phone would skip would make the A3
// performance setup invalid.
import { startOfWeek, addDays, todayKey } from "@/features/meal-planner/dates";
import { createSqliteMealPlanRepository } from "@/repositories/sqliteMealPlanRepository";
import { createSqliteRecipeRepository } from "@/repositories/sqliteRecipeRepository";
import { createSyncService } from "@/services/sync/createSyncService";
import { createSqliteSyncMetaStore } from "@/services/sync/sqliteSyncMetaStore";
import { createFirebaseRemoteContentStore } from "@/services/userData/firebaseRemoteContentStore";
import { runMigrations } from "@/storage/migrations";
import { execFile } from "node:child_process";
import { join } from "node:path";
import { createFirebaseHarness, EMULATOR_PROJECT_ID } from "../contracts/firebaseHarness";
import { createFakeConnectivity } from "../fakes/fakeConnectivity";
import { createNodeSqliteDatabase } from "../nodeSqliteDatabase";
import { REPO_ROOT } from "./runIngredientImport";

const PASSWORD = "correct horse battery";
const CATALOG = "scripts/__fixtures__/ingredients-catalog.csv";
const harness = createFirebaseHarness();

afterAll(() => harness.dispose());

// Runs the real seed command. emulators:exec has set FIRESTORE_EMULATOR_HOST and
// FIREBASE_AUTH_EMULATOR_HOST; no credentials from the person's machine are used.
// Asynchronous on purpose: a blocking spawn would stall this process's event loop, and the
// Firebase client's kept-alive sockets would go stale while the command runs.
function runSeed(args: string[]): Promise<{ status: number; stdout: string; stderr: string }> {
  const env: NodeJS.ProcessEnv = { ...process.env };
  delete env.GOOGLE_APPLICATION_CREDENTIALS;
  return new Promise((resolve) => {
    execFile(
      process.execPath,
      [join(REPO_ROOT, "node_modules/tsx/dist/cli.mjs"), "scripts/seedTestData.ts", ...args],
      { cwd: REPO_ROOT, env, encoding: "utf8" },
      (error, stdout, stderr) => resolve({ status: error ? Number(error.code ?? 1) : 0, stdout, stderr }),
    );
  });
}

const seedArgs = (email: string, recipes: number, extra: string[] = []) => [
  "--email",
  email,
  "--recipes",
  String(recipes),
  "--catalog",
  CATALOG,
  "--expect-project",
  EMULATOR_PROJECT_ID,
  ...extra,
  "--write",
];

// A phone: its own Firebase client, SQLite database, repositories and sync engine.
async function phone(email: string) {
  const backend = harness.createBackend();
  const result = await backend.auth.signIn({ email, password: PASSWORD });
  if (!result.ok) throw new Error(`Couldn't sign in: ${result.error}`);
  const db = createNodeSqliteDatabase();
  await runMigrations(db);
  const recipes = createSqliteRecipeRepository(db);
  const mealPlans = createSqliteMealPlanRepository(db);
  const connectivity = createFakeConnectivity(true).service;
  const sync = createSyncService({
    auth: backend.auth,
    remote: createFirebaseRemoteContentStore({ client: backend.client, connectivity }),
    recipes,
    mealPlans,
    meta: createSqliteSyncMetaStore(db),
    connectivity,
    schedule: () => () => {},
  });
  return { recipes, mealPlans, sync };
}

describe("A3 seed script on the Firebase emulators", () => {
  it("seeds the typical account, a phone downloads every record, and a ramp adds only what is missing", async () => {
    const email = harness.uniqueEmail();
    const signedUp = await harness.createBackend().auth.signUp({ email, password: PASSWORD });
    if (!signedUp.ok) throw new Error(`Couldn't sign up: ${signedUp.error}`);

    const first = await runSeed(seedArgs(email, 50, ["--weeks", "1", "--fixtures"]));
    expect(first.stderr).toBe("");
    expect(first.status).toBe(0);
    expect(first.stdout).toContain("Wrote 53 recipes and 21 meal plan entries to the emulator.");
    expect(first.stdout).not.toContain(email);
    expect(first.stdout).not.toContain(signedUp.user.uid);

    const device = await phone(email);
    expect(await device.sync.syncNow()).toMatchObject({ state: "idle", problem: null });
    expect(device.sync.lastReport()).toMatchObject({ downloaded: 74, applied: 74, skipped: 0 });
    const recipes = await device.recipes.list();
    expect(recipes).toHaveLength(53);
    expect(new Set(recipes.map((recipe) => recipe.id)).size).toBe(53);
    const monday = startOfWeek(todayKey());
    expect(await device.mealPlans.listBetween(monday, addDays(monday, 6))).toHaveLength(21);
    expect(recipes.find((recipe) => recipe.id === "a3_fixture_mac_cheese")?.title).toBe("Grandma’s Jalapeño Mac & Cheese");

    // Ramp up to 60: only the 10 missing recipes are written; the plan is untouched.
    const ramp = await runSeed(seedArgs(email, 60, ["--weeks", "1", "--fixtures"]));
    expect(ramp.status).toBe(0);
    expect(ramp.stdout).toContain("Already there: 53 recipes and 21 meal plan entries.");
    expect(ramp.stdout).toContain("Wrote 10 recipes and 0 meal plan entries to the emulator.");
    expect(await device.sync.syncNow()).toMatchObject({ state: "idle", problem: null });
    expect(device.sync.lastReport()).toMatchObject({ skipped: 0 });
    expect(await device.recipes.list()).toHaveLength(63);
  });

  it("refuses a project it wasn't told to expect, and an unknown account, writing nothing", async () => {
    const email = harness.uniqueEmail();
    const signedUp = await harness.createBackend().auth.signUp({ email, password: PASSWORD });
    if (!signedUp.ok) throw new Error(`Couldn't sign up: ${signedUp.error}`);

    const wrongProject = await runSeed(["--email", email, "--recipes", "5", "--expect-project", "feast-demo-show", "--write"]);
    expect(wrongProject.status).toBe(1);
    expect(wrongProject.stderr).toContain("not feast-demo-show. Nothing was written.");

    const unknown = await runSeed(seedArgs("nobody-a3@example.com", 5));
    expect(unknown.status).toBe(1);
    expect(unknown.stderr).toContain("No account has that email address");
    expect(unknown.stderr).not.toContain("nobody-a3@example.com");

    const device = await phone(email);
    expect(await device.sync.syncNow()).toMatchObject({ state: "idle", problem: null });
    expect(await device.recipes.list()).toEqual([]);
  });
});
