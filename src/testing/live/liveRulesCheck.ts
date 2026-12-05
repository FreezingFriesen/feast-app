/// <reference types="node" />
// A3 live Security Rules check (TC066 least privilege, TC067 Rules validation): the same
// allow and deny cases as firestore-tests/rules.test.mjs, against the REAL Firebase
// project in .env.local, signed in as two real test accounts. Run by a person:
//
//   A3_USER_A_EMAIL=... A3_USER_A_PASSWORD=... A3_USER_B_EMAIL=... A3_USER_B_PASSWORD=...
//   ./node_modules/.bin/tsx src/testing/live/liveRulesCheck.ts
//
// With FIRESTORE_EMULATOR_HOST and FIREBASE_AUTH_EMULATOR_HOST both set (emulators:exec),
// it runs against the emulators instead, which is how
// src/testing/emulator/liveRulesCheck.emulator.ts proves the check itself.
//
// Both accounts must be dedicated test accounts with usernames (made in the app), and the
// laptop clock must be set automatically (the Rules refuse timestamps over 5 minutes ahead).
// Prints one line per check (PASS allowed, PASS denied, or FAIL ...), never an email,
// password, user ID or config value. Exit code 0 only if every check passed.
//
// Every document it writes is valid apart from the one thing under test, so a denial can
// only come from ownership or the rule being checked. Probes that would change another
// account's data if the Rules wrongly allowed them use harmless payloads. It only touches
// documents whose IDs start with a3_rules_, and removes them at the end.
import { deleteApp, initializeApp, type FirebaseApp } from "firebase/app";
import { connectAuthEmulator, getAuth, signInWithEmailAndPassword, signOut } from "firebase/auth";
import {
  collection,
  connectFirestoreEmulator,
  deleteDoc,
  doc,
  getDocFromServer,
  getDocsFromServer,
  initializeFirestore,
  limit,
  query,
  setDoc,
  setLogLevel,
  type Firestore,
} from "firebase/firestore";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { toRemoteDocument } from "@/services/userData/remoteDocuments";
import { currentPasswordSchema, emailSchema } from "@/validation/authSchema";
import { storedMealPlanEntrySchema } from "@/validation/mealPlanSchema";
import { UID_PATTERN } from "@/validation/patterns";
import { storedRecipeSchema } from "@/validation/recipeSchema";
import { firebaseConfigFromEnvText, outcomeLine, type Attempt, type Expectation } from "./liveCheckCore";

const REPO_ROOT = resolve(__dirname, "../../..");
const TIMEOUT_MS = 15_000;
const MINUTE = 60_000;
const DAY = 24 * 60 * MINUTE;

const results: boolean[] = [];

function fail(message: string): never {
  console.error(message);
  process.exit(1);
}

function credentials(prefix: "A3_USER_A" | "A3_USER_B") {
  const email = emailSchema.safeParse(process.env[`${prefix}_EMAIL`] ?? "");
  const password = currentPasswordSchema.safeParse(process.env[`${prefix}_PASSWORD`] ?? "");
  if (!email.success || !password.success) fail(`Set ${prefix}_EMAIL and ${prefix}_PASSWORD to a test account's details.`);
  return { email: email.data, password: password.data };
}

// Gives up after TIMEOUT_MS, so a write the SDK would queue offline can't hang the check.
async function attempt(action: () => Promise<unknown>): Promise<Attempt> {
  let timer: ReturnType<typeof setTimeout> | undefined;
  try {
    await Promise.race([
      action(),
      new Promise((_, reject) => {
        timer = setTimeout(() => reject(Object.assign(new Error("timeout"), { code: "timeout" })), TIMEOUT_MS);
      }),
    ]);
    return { kind: "ok" };
  } catch (error) {
    return { kind: "error", code: String((error as { code?: unknown }).code ?? "unknown-error") };
  } finally {
    clearTimeout(timer);
  }
}

async function check(label: string, expected: Expectation, action: () => Promise<unknown>) {
  const { pass, line } = outcomeLine(label, expected, await attempt(action));
  results.push(pass);
  console.log(line);
}

const today = () => new Date().toISOString().slice(0, 10);

// A valid recipe document (as the app uploads it), with optional changes.
function recipe(patch: Record<string, unknown> = {}, at = Date.now()): Record<string, unknown> {
  const parsed = storedRecipeSchema.parse({
    title: "A3 rules check recipe",
    servings: 2,
    mealTypes: ["dinner"],
    ingredients: [{ name: "Flour", quantity: 200, unit: "g" }],
    steps: ["Mix", "Cook"],
    dietTags: [],
    allergens: [],
    createdAt: at,
    updatedAt: at,
    schemaVersion: 1,
  });
  return { ...toRemoteDocument("recipes", parsed), ...patch };
}

function entry(patch: Record<string, unknown> = {}, at = Date.now()): Record<string, unknown> {
  const parsed = storedMealPlanEntrySchema.parse({
    date: today(),
    mealType: "dinner",
    recipeId: "a3_rules_recipe_a",
    servings: 2,
    createdAt: at,
    updatedAt: at,
    schemaVersion: 1,
  });
  return { ...toRemoteDocument("mealPlanEntries", parsed), ...patch };
}

type Session = { app: FirebaseApp; db: Firestore; uid: string };

// "host:port" from emulators:exec, or null when not running on the emulators.
function emulatorTarget(): { auth: string; firestore: { host: string; port: number } } | null {
  const auth = process.env.FIREBASE_AUTH_EMULATOR_HOST;
  const firestore = process.env.FIRESTORE_EMULATOR_HOST;
  if (!auth || !firestore) return null;
  const [host, port] = firestore.split(":");
  return { auth: `http://${auth}`, firestore: { host, port: Number(port) } };
}

async function open(config: object, name: string, login?: { email: string; password: string }): Promise<Session> {
  const app = initializeApp(config, name);
  const db = initializeFirestore(app, { experimentalAutoDetectLongPolling: true });
  const emulator = emulatorTarget();
  if (emulator) {
    connectAuthEmulator(getAuth(app), emulator.auth, { disableWarnings: true });
    connectFirestoreEmulator(db, emulator.firestore.host, emulator.firestore.port);
  }
  if (!login) return { app, db, uid: "" };
  try {
    const { user } = await signInWithEmailAndPassword(getAuth(app), login.email, login.password);
    if (!UID_PATTERN.test(user.uid)) fail("A test account's user ID has an unexpected format.");
    return { app, db, uid: user.uid };
  } catch (error) {
    fail(`Couldn't sign in a test account (${String((error as { code?: unknown }).code ?? "unknown error")}).`);
  }
}

async function main() {
  // The SDK logs every denied request, with its document path (a user ID), to stderr.
  // The expected denials are the point of this check, so its own lines are the only output.
  setLogLevel("silent");
  let envText = "";
  try {
    if (!emulatorTarget()) envText = readFileSync(resolve(REPO_ROOT, ".env.local"), "utf8");
  } catch {
    fail("Couldn't read .env.local in the repo folder.");
  }
  const emulator = emulatorTarget();
  const config = emulator
    ? ({ ok: true, config: { projectId: process.env.GCLOUD_PROJECT ?? "demo-feast", apiKey: "demo-api-key" } } as const)
    : firebaseConfigFromEnvText(envText);
  if (!config.ok) fail(`.env.local is missing or has invalid values for: ${config.badNames.join(", ")}`);
  // The project ID comes from .env.local, which stays out of saved output and reports.
  console.log(emulator ? "Target: the Firebase emulators" : "Target: the Firebase project in .env.local");

  const userA = credentials("A3_USER_A");
  const userB = credentials("A3_USER_B");
  const a = await open(config.config, "a3-live-a", userA);
  const b = await open(config.config, "a3-live-b", userB);
  const anon = await open(config.config, "a3-live-signed-out");
  if (a.uid === b.uid) fail("A3_USER_A and A3_USER_B must be two different accounts.");

  const aRecipe = doc(a.db, `users/${a.uid}/recipes/a3_rules_recipe_a`);
  const aEntry = doc(a.db, `users/${a.uid}/mealPlanEntries/a3_rules_entry_a`);
  const bRecipePath = `users/${b.uid}/recipes/a3_rules_recipe_b`;
  const bEntryPath = `users/${b.uid}/mealPlanEntries/a3_rules_entry_b`;

  // createdAt never changes on an update (keepsRecordFields), so updates reuse these.
  const bCreatedAt = Date.now();
  const aCreatedAt = bCreatedAt + 1;

  // 1. B makes the documents A will try to reach.
  await check("1. B creates a recipe in B's own account", "allowed", () => setDoc(doc(b.db, bRecipePath), recipe({}, bCreatedAt)));
  await check("1. B creates a meal plan entry in B's own account", "allowed", () =>
    setDoc(doc(b.db, bEntryPath), entry({ recipeId: "a3_rules_recipe_b" }, bCreatedAt)),
  );
  let bUsername = "";
  await check("1. B reads B's own profile", "allowed", async () => {
    const snapshot = await getDocFromServer(doc(b.db, `users/${b.uid}`));
    bUsername = String(snapshot.data()?.username ?? "");
    if (!snapshot.exists() || bUsername === "") throw Object.assign(new Error(), { code: "B has no profile with a username" });
  });

  // 2. A's own documents: allowed.
  await check("2. A creates A's own recipe", "allowed", () => setDoc(aRecipe, recipe({}, aCreatedAt)));
  await check("2. A reads A's own recipe", "allowed", () => getDocFromServer(aRecipe));
  await check("2. A lists A's own recipes", "allowed", () => getDocsFromServer(query(collection(a.db, `users/${a.uid}/recipes`), limit(5))));
  await check("2. A updates A's own recipe", "allowed", () => setDoc(aRecipe, recipe({ title: "A3 rules check recipe, edited", updatedAt: Date.now() + 1000 }, aCreatedAt)));
  await check("2. A creates A's own meal plan entry", "allowed", () => setDoc(aEntry, entry({}, aCreatedAt)));
  await check("2. A reads A's own meal plan entry", "allowed", () => getDocFromServer(aEntry));
  await check("2. A lists A's own meal plan entries", "allowed", () =>
    getDocsFromServer(query(collection(a.db, `users/${a.uid}/mealPlanEntries`), limit(5))),
  );
  await check("2. A updates A's own meal plan entry", "allowed", () => setDoc(aEntry, entry({ servings: 3, updatedAt: Date.now() + 1000 }, aCreatedAt)));
  await check("2. A reads A's own profile", "allowed", () => getDocFromServer(doc(a.db, `users/${a.uid}`)));
  await check("2. A updates A's own profile (same values, newer updatedAt)", "allowed", async () => {
    const profile = (await getDocFromServer(doc(a.db, `users/${a.uid}`))).data();
    if (!profile) throw Object.assign(new Error(), { code: "A has no profile" });
    await setDoc(doc(a.db, `users/${a.uid}`), { ...profile, updatedAt: Math.max(Date.now(), Number(profile.updatedAt) + 1) });
  });
  await check("2. A deletes A's own meal plan entry", "allowed", () => deleteDoc(aEntry));
  await check("2. A deletes A's own recipe", "allowed", () => deleteDoc(aRecipe));

  // 3. B's documents, as A: denied. Writes use harmless payloads.
  await check("3. A reads B's profile", "denied", () => getDocFromServer(doc(a.db, `users/${b.uid}`)));
  await check("3. A writes to B's profile", "denied", () => setDoc(doc(a.db, `users/${b.uid}`), { updatedAt: Date.now() }, { merge: true }));
  await check("3. A deletes B's profile", "denied", () => deleteDoc(doc(a.db, `users/${b.uid}`)));
  await check("3. A reads B's recipe", "denied", () => getDocFromServer(doc(a.db, bRecipePath)));
  await check("3. A lists B's recipes", "denied", () => getDocsFromServer(query(collection(a.db, `users/${b.uid}/recipes`), limit(5))));
  await check("3. A creates a recipe in B's account", "denied", () => setDoc(doc(a.db, `users/${b.uid}/recipes/a3_rules_by_a`), recipe()));
  await check("3. A updates B's recipe", "denied", () => setDoc(doc(a.db, bRecipePath), recipe({ updatedAt: Date.now() + 2000 }, bCreatedAt)));
  await check("3. A deletes B's recipe", "denied", () => deleteDoc(doc(a.db, bRecipePath)));
  await check("3. A reads B's meal plan entry", "denied", () => getDocFromServer(doc(a.db, bEntryPath)));
  await check("3. A lists B's meal plan entries", "denied", () =>
    getDocsFromServer(query(collection(a.db, `users/${b.uid}/mealPlanEntries`), limit(5))),
  );
  await check("3. A creates a meal plan entry in B's account", "denied", () =>
    setDoc(doc(a.db, `users/${b.uid}/mealPlanEntries/a3_rules_by_a`), entry({ recipeId: "a3_rules_recipe_b" })),
  );
  await check("3. A updates B's meal plan entry", "denied", () =>
    setDoc(doc(a.db, bEntryPath), entry({ recipeId: "a3_rules_recipe_b", updatedAt: Date.now() + 2000 }, bCreatedAt)),
  );
  await check("3. A deletes B's meal plan entry", "denied", () => deleteDoc(doc(a.db, bEntryPath)));

  // 4. Signed out: denied.
  await check("4. Signed out: read a profile", "denied", () => getDocFromServer(doc(anon.db, `users/${a.uid}`)));
  await check("4. Signed out: read a recipe", "denied", () => getDocFromServer(doc(anon.db, bRecipePath)));
  await check("4. Signed out: list recipes", "denied", () => getDocsFromServer(query(collection(anon.db, `users/${b.uid}/recipes`), limit(5))));
  await check("4. Signed out: read a meal plan entry", "denied", () => getDocFromServer(doc(anon.db, bEntryPath)));

  // 5. TC067, as A: denied.
  if (bUsername !== "") {
    await check("5. A takes over B's usernames entry", "denied", () => setDoc(doc(a.db, `usernames/${bUsername}`), { uid: a.uid }));
  }
  await check("5. A writes a recipe with updatedAt = now + 1 day", "denied", () => {
    const later = Date.now() + DAY;
    return setDoc(doc(a.db, `users/${a.uid}/recipes/a3_rules_future`), recipe({ createdAt: later, updatedAt: later }));
  });
  await check("5. A writes a recipe with a 101-character title", "denied", () =>
    setDoc(doc(a.db, `users/${a.uid}/recipes/a3_rules_long_title`), recipe({ title: "a".repeat(101) })),
  );
  await check("5. A writes an ingredients document", "denied", () =>
    setDoc(doc(a.db, "ingredients/a3_rules_ingredient"), { name: "A3 rules check" }),
  );

  // 6. A valid write at the limits: allowed.
  await check("6. A writes a recipe at the limits (100-character title, 100 servings, updatedAt 4 min ahead)", "allowed", () => {
    const ahead = Date.now() + 4 * MINUTE;
    return setDoc(doc(a.db, `users/${a.uid}/recipes/a3_rules_valid`), recipe({ title: "a".repeat(100), servings: 100, createdAt: ahead, updatedAt: ahead }));
  });

  // 7. Clean up every a3_rules_ document, as its owner (missing ones are fine).
  for (const id of ["a3_rules_valid", "a3_rules_future", "a3_rules_long_title", "a3_rules_recipe_a"]) {
    await check(`7. Cleanup: A removes recipe ${id}`, "allowed", () => deleteDoc(doc(a.db, `users/${a.uid}/recipes/${id}`)));
  }
  await check("7. Cleanup: B removes recipe a3_rules_recipe_b", "allowed", () => deleteDoc(doc(b.db, bRecipePath)));
  await check("7. Cleanup: B removes recipe a3_rules_by_a", "allowed", () => deleteDoc(doc(b.db, `users/${b.uid}/recipes/a3_rules_by_a`)));
  await check("7. Cleanup: B removes entry a3_rules_entry_b", "allowed", () => deleteDoc(doc(b.db, bEntryPath)));
  await check("7. Cleanup: B removes entry a3_rules_by_a", "allowed", () => deleteDoc(doc(b.db, `users/${b.uid}/mealPlanEntries/a3_rules_by_a`)));

  const passed = results.filter(Boolean).length;
  console.log(`Summary: ${passed} passed, ${results.length - passed} failed, ${results.length} checks.`);
  await Promise.all([a, b].map((session) => signOut(getAuth(session.app)).catch(() => undefined)));
  await Promise.all([a, b, anon].map((session) => deleteApp(session.app)));
  process.exit(passed === results.length ? 0 : 1);
}

main().catch((error: unknown) => fail(`Live Rules check failed: ${String((error as { code?: unknown }).code ?? "unexpected error")}`));
