/// <reference types="node" />
// Seeds A3 test data (recipes and meal plan entries) into one account, for the Assignment 3
// performance and fixture cases (TC026, TC029, TC032, TC073 to TC082). Run by a person,
// never by the app.
//
// Check first (no credentials, no network, nothing written):
//   npm run seed:test-data -- --email <account email> --recipes 50 --weeks 1 --fixtures --catalog <v6.csv>
//
// Then write. Keep the key outside the repo: this refuses one inside it, and it never opens
// the key itself (the Firebase admin library reads the variable). --expect-project must
// match the key's project, so a demo project key can't write here by mistake:
//   GOOGLE_APPLICATION_CREDENTIALS=/path/outside/repo/key.json
//   npm run seed:test-data -- --email <account email> --recipes 50 --weeks 1 --fixtures \
//     --catalog <v6.csv> --expect-project <project ID> --write
//
// --recipes is the target total of numbered recipes. Only missing documents are written
// (IDs are fixed: a3_recipe_0001, a3_entry_<date>_<meal>, a3_fixture_*), so ramping up
// from 250 to 1,000 writes 750. Prints counts only, never the email or the user ID.
// With FIRESTORE_EMULATOR_HOST set, the same code writes to the emulator instead.
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { todayKey } from "../src/features/meal-planner/dates";
import { buildSeedDocuments, type SeedDocument, type SeedIngredient } from "../src/testing/seed/buildSeedDocuments";
import { UID_PATTERN } from "../src/validation/patterns";
import type { SeedArgs } from "../src/validation/seedArgsSchema";
import { writeProblem } from "./ingredientImportCore";
import { parseSeedArgs, seedCatalogFromCsv, SEED_USAGE } from "./seedTestDataCore";

const BATCH_LIMIT = 500;
const REPO_ROOT = resolve(__dirname, "..");
const COLLECTIONS = ["recipes", "mealPlanEntries"] as const;

// A refusal is a plain Error tagged as one (no subclass), so its message is safe to print.
const refusal = (message: string) => Object.assign(new Error(message), { seedRefusal: true as const });
const isRefusal = (error: unknown): error is Error => error instanceof Error && "seedRefusal" in error;

// The admin app for the expected project. Refuses a credential for any other project.
async function openProject(expectProject: string) {
  const { applicationDefault, initializeApp } = await import("firebase-admin/app");
  const { getFirestore } = await import("firebase-admin/firestore");
  const { getAuth } = await import("firebase-admin/auth");

  if (process.env.FIRESTORE_EMULATOR_HOST) {
    const emulatorProject = process.env.GCLOUD_PROJECT ?? "demo-feast";
    if (emulatorProject !== expectProject) {
      throw refusal(`The emulator runs project ${emulatorProject}, not ${expectProject}. Nothing was written.`);
    }
    const app = initializeApp({ projectId: emulatorProject });
    return { db: getFirestore(app), auth: getAuth(app), target: "the emulator" };
  }

  const credential = applicationDefault();
  // The library reads the key; this only asks it which project the key belongs to.
  const keyProject = await (credential as { getProjectId?: () => Promise<string> }).getProjectId?.().catch(() => undefined);
  if (!keyProject) throw refusal("Couldn't tell which project the credential belongs to. Nothing was written.");
  if (keyProject !== expectProject) {
    throw refusal(`The credential is for project ${keyProject}, not ${expectProject}. Nothing was written.`);
  }
  const app = initializeApp({ credential, projectId: expectProject });
  return { db: getFirestore(app), auth: getAuth(app), target: `Firestore (${expectProject})` };
}

type Project = Awaited<ReturnType<typeof openProject>>;

async function uidFor(auth: Project["auth"], email: string): Promise<string> {
  try {
    const user = await auth.getUserByEmail(email);
    if (!UID_PATTERN.test(user.uid)) throw refusal("The account's user ID has an unexpected format.");
    return user.uid;
  } catch (error) {
    if (isRefusal(error)) throw error;
    if ((error as { code?: string }).code === "auth/user-not-found") {
      throw refusal("No account has that email address in this project. Nothing was written.");
    }
    throw refusal(`Couldn't look up the account (${(error as { code?: string }).code ?? "unknown error"}).`);
  }
}

// IDs of the a3_ documents already in the account (no fields are read).
async function existingA3Ids(db: Project["db"], uid: string): Promise<Set<string>> {
  const ids = new Set<string>();
  for (const name of COLLECTIONS) {
    const snapshot = await db.collection(`users/${uid}/${name}`).select().get();
    for (const document of snapshot.docs) if (document.id.startsWith("a3_")) ids.add(document.id);
  }
  return ids;
}

async function writeDocuments(db: Project["db"], uid: string, documents: SeedDocument[]): Promise<void> {
  for (let start = 0; start < documents.length; start += BATCH_LIMIT) {
    const batch = db.batch();
    for (const { collection, id, data } of documents.slice(start, start + BATCH_LIMIT)) {
      batch.set(db.collection(`users/${uid}/${collection}`).doc(id), data);
    }
    await batch.commit();
  }
}

function loadCatalog(args: SeedArgs): SeedIngredient[] {
  if (!args.catalog) {
    console.log("Catalog: none given, so every ingredient row will be unmatched.");
    return [];
  }
  const { catalog, skipped } = seedCatalogFromCsv(readFileSync(args.catalog, "utf8"));
  console.log(`Catalog: ${catalog.length} ingredient names from the CSV (${skipped} ${skipped === 1 ? "row" : "rows"} skipped).`);
  return catalog;
}

async function main() {
  const parsed = parseSeedArgs(process.argv.slice(2));
  if (!parsed.ok) {
    console.error(`${parsed.problem}\n${SEED_USAGE}`);
    process.exit(1);
  }
  const { args } = parsed;

  // Refuse a bad setup before doing anything else.
  if (args.mode === "write") {
    const problem = writeProblem(process.env, REPO_ROOT);
    if (problem) {
      console.error(problem);
      process.exit(1);
    }
  }

  const catalog = loadCatalog(args);
  const now = Date.now();
  const today = todayKey(() => now);

  if (args.mode === "dry-run") {
    const plan = buildSeedDocuments({ ...args, recipeCount: args.recipes, catalog, existingIds: new Set(), now, today });
    console.log(`Would add ${plan.recipes.length} recipes and ${plan.entries.length} meal plan entries.`);
    console.log("Dry run: nothing was written. Existing documents weren't checked, so a real run may add fewer.");
    return;
  }

  const project = await openProject(args.expectProject as string);
  const uid = await uidFor(project.auth, args.email);
  const existingIds = await existingA3Ids(project.db, uid);
  const plan = buildSeedDocuments({ ...args, recipeCount: args.recipes, catalog, existingIds, now, today });
  console.log(
    `Already there: ${plan.alreadyThere.recipes} recipes and ${plan.alreadyThere.entries} meal plan entries. ` +
      `Adding ${plan.recipes.length} recipes and ${plan.entries.length} meal plan entries.`,
  );
  await writeDocuments(project.db, uid, [...plan.recipes, ...plan.entries]);
  console.log(`Wrote ${plan.recipes.length} recipes and ${plan.entries.length} meal plan entries to ${project.target}.`);
}

main().catch((error: unknown) => {
  const message = isRefusal(error) ? error.message : (error as { code?: string }).code ?? "unexpected error";
  console.error(`Seed failed: ${message}`);
  process.exit(1);
});
