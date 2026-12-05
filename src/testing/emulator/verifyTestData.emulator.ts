/// <reference types="node" />
// The A3 verify script (scripts/verifyTestData.ts) on the Firebase emulators, run as the
// real command in a child process (so this test never imports firebase-admin, which lint
// allows only in scripts/). The seed script writes an account's data; the verify script
// must count it exactly, find each lookup, never print the email or the user ID, and, after
// the account is deleted in the app's own order (content, username, profile, auth user),
// report nothing left by using the user ID it remembered.
import { addDays, startOfWeek, todayKey } from "@/features/meal-planner/dates";
import { execFile } from "node:child_process";
import { mkdtempSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { createFirebaseRemoteContentStore } from "@/services/userData/firebaseRemoteContentStore";
import { createFirebaseHarness, EMULATOR_PROJECT_ID } from "../contracts/firebaseHarness";
import { createFakeConnectivity } from "../fakes/fakeConnectivity";
import { recipeDocument } from "../syncFixtures";
import { REPO_ROOT } from "./runIngredientImport";

const PASSWORD = "correct horse battery";
const CATALOG = "scripts/__fixtures__/ingredients-catalog.csv";
const harness = createFirebaseHarness();
const folders: string[] = [];

afterAll(async () => {
  for (const folder of folders) rmSync(folder, { recursive: true, force: true });
  await harness.dispose();
});

// Runs one of the A3 scripts. emulators:exec has set FIRESTORE_EMULATOR_HOST and
// FIREBASE_AUTH_EMULATOR_HOST; no credentials from the person's machine are used.
// Asynchronous, like seedTestData.emulator.ts, so the Firebase client's sockets stay alive.
function runScript(script: string, args: string[]): Promise<{ status: number; stdout: string; stderr: string }> {
  const env: NodeJS.ProcessEnv = { ...process.env };
  delete env.GOOGLE_APPLICATION_CREDENTIALS;
  return new Promise((resolve) => {
    execFile(
      process.execPath,
      [join(REPO_ROOT, "node_modules/tsx/dist/cli.mjs"), script, ...args],
      { cwd: REPO_ROOT, env, encoding: "utf8" },
      (error, stdout, stderr) => resolve({ status: error ? Number(error.code ?? 1) : 0, stdout, stderr }),
    );
  });
}

const verify = (args: string[]) => runScript("scripts/verifyTestData.ts", args);

async function signedUpUser() {
  const backend = harness.createBackend();
  const email = harness.uniqueEmail();
  const signedUp = await backend.auth.signUp({ email, password: PASSWORD });
  if (!signedUp.ok) throw new Error(`Couldn't sign up: ${signedUp.error}`);
  const username = harness.uniqueUsername();
  const claim = await backend.usernames.claim(signedUp.user.uid, username);
  if (!claim.ok) throw new Error(`Couldn't claim a username: ${claim.reason}`);
  return { backend, email, uid: signedUp.user.uid, username };
}

describe("A3 verify script on the Firebase emulators", () => {
  it("counts a seeded account exactly, then shows nothing left once the account is deleted", async () => {
    const user = await signedUpUser();
    const seeded = await runScript("scripts/seedTestData.ts", [
      "--email",
      user.email,
      "--recipes",
      "3",
      "--weeks",
      "1",
      "--fixtures",
      "--catalog",
      CATALOG,
      "--expect-project",
      EMULATOR_PROJECT_ID,
      "--write",
    ]);
    expect(seeded.status).toBe(0);
    expect(seeded.stdout).toContain("Wrote 6 recipes and 21 meal plan entries to the emulator.");

    const folder = mkdtempSync(join(tmpdir(), "feast-verify-"));
    folders.push(folder);
    const uidFile = join(folder, "uids.json");
    const monday = startOfWeek(todayKey());
    const base = ["--email", user.email, "--expect-project", EMULATOR_PROJECT_ID, "--uid-file", uidFile, "--username", user.username];

    const before = await verify([...base, "--recipe-title", "Test Lasagna (A3 fixture)", "--entry", `${monday}:dinner`]);
    expect(before.stderr).toBe("");
    expect(before.status).toBe(0);
    for (const secret of [user.email, user.uid, EMULATOR_PROJECT_ID]) {
      expect(before.stdout).not.toContain(secret);
    }
    const summary = JSON.parse(before.stdout);
    expect(summary).toMatchObject({
      target: "the emulator",
      account: "found",
      uidFile: "remembered this account",
      profile: "present",
      recipes: { total: 6, live: 6, deleted: 0, invalid: 0, keysNotAllowed: 0, duplicateLiveTitles: [] },
      mealPlanEntries: { total: 21, live: 21, deleted: 0, invalid: 0, keysNotAllowed: 0, duplicateLiveSlots: [] },
      recipeTitle: { title: "Test Lasagna (A3 fixture)", matches: 1, live: 1 },
      entry: { date: monday, mealType: "dinner", live: 1, deleted: 0 },
      username: { name: user.username, claimed: true, byThisAccount: true },
    });
    expect(summary.recipeTitle.documents[0]).toMatchObject({ state: "live", valid: true, deletedAt: null });
    expect(summary.entry.documents[0]).toMatchObject({ state: "live", valid: true, keysAllowed: true });
    // The uid file holds the user ID under an email hash, never the email.
    const fileText = readFileSync(uidFile, "utf8");
    expect(fileText).toContain(user.uid);
    expect(fileText).not.toContain(user.email);

    // Delete the account the way AccountDeleter does.
    expect(await user.backend.remoteContent.deleteAll(user.uid)).toEqual({ ok: true });
    expect((await user.backend.usernames.release(user.uid, user.username)).ok).toBe(true);
    expect((await user.backend.remoteProfiles.delete(user.uid)).ok).toBe(true);
    expect((await user.backend.auth.deleteAuthUser()).ok).toBe(true);

    const after = await verify(base);
    expect(after.status).toBe(0);
    expect(JSON.parse(after.stdout)).toMatchObject({
      account: "not found",
      uidFile: "checked the remembered account",
      profile: "absent",
      recipes: { total: 0, live: 0, deleted: 0 },
      mealPlanEntries: { total: 0, live: 0, deleted: 0 },
      username: { name: user.username, claimed: false, byThisAccount: false },
    });
  });

  it("reports a soft delete and another account's username, and counts the ingredient data", async () => {
    const user = await signedUpUser();
    const other = await signedUpUser();
    const seeded = await runScript("scripts/seedTestData.ts", [
      "--email",
      user.email,
      "--recipes",
      "1",
      "--weeks",
      "1",
      "--expect-project",
      EMULATOR_PROJECT_ID,
      "--write",
    ]);
    expect(seeded.status).toBe(0);

    // "Old Soup" uploaded live, then deleted (a soft delete), the way a phone's sync does.
    const remote = createFirebaseRemoteContentStore({ client: user.backend.client, connectivity: createFakeConnectivity(true).service });
    const now = Date.now();
    expect(await remote.upsert(user.uid, "recipes", "old_soup", recipeDocument(now, { title: "Old Soup" }))).toEqual({ ok: true });
    const deleted = recipeDocument(now, { title: "Old Soup", updatedAt: now + 1, deletedAt: now + 1 });
    expect(await remote.upsert(user.uid, "recipes", "old_soup", deleted)).toEqual({ ok: true });

    const sunday = addDays(startOfWeek(todayKey()), 6);
    const result = await verify([
      "--email",
      user.email,
      "--expect-project",
      EMULATOR_PROJECT_ID,
      "--recipe-title",
      "Old Soup",
      "--entry",
      `${sunday}:breakfast`,
      "--username",
      other.username,
      "--ingredients-count",
    ]);
    expect(result.status).toBe(0);
    const summary = JSON.parse(result.stdout);
    expect(summary).toMatchObject({
      account: "found",
      recipes: { total: 2, live: 1, deleted: 1, invalid: 0 },
      mealPlanEntries: { total: 21, live: 21 },
      recipeTitle: { title: "Old Soup", matches: 1, live: 0 },
      entry: { date: sunday, mealType: "breakfast", live: 1 },
      username: { name: other.username, claimed: true, byThisAccount: false },
    });
    expect(summary.recipeTitle.documents[0]).toMatchObject({
      id: "old_soup",
      state: "deleted",
      updatedAtMs: now + 1,
      deletedAt: new Date(now + 1).toISOString(),
    });
    expect(summary.uidFile).toBeUndefined();
    expect(summary.ingredients.total).toBe(summary.ingredients.valid + summary.ingredients.invalid);
  });

  it("refuses another project, and says an unknown account isn't found without echoing it", async () => {
    const wrongProject = await verify(["--email", "nobody-a3@example.com", "--expect-project", "feast-demo-show"]);
    expect(wrongProject.status).toBe(1);
    expect(wrongProject.stderr).toContain("different project than --expect-project. Nothing was read.");
    expect(wrongProject.stderr).not.toContain("demo-feast");

    const unknown = await verify(["--email", "nobody-a3@example.com", "--expect-project", EMULATOR_PROJECT_ID]);
    expect(unknown.status).toBe(0);
    expect(JSON.parse(unknown.stdout)).toEqual({ target: "the emulator", readAt: expect.any(String), account: "not found" });
    expect(unknown.stdout).not.toContain("nobody-a3@example.com");

    const badOption = await verify(["--email", "nobody-a3@example.com", "--expect-project", EMULATOR_PROJECT_ID, "--write"]);
    expect(badOption.status).toBe(1);
    expect(badOption.stderr).toContain("Unknown option or stray value.");
  });
});
