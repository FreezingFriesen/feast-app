// The parts of the A3 verify script that need no network: reading the command line and
// summarising one account's documents. Tested in scripts/__tests__/verifyTestDataCore.test.ts.
// The summary never holds the email, the user ID or the project ID: none of them is passed
// in.
import { createHash } from "node:crypto";
import { hasAllowedKeys } from "../src/services/userData/remoteDocuments";
import { cleanText } from "../src/validation/clean";
import { storedIngredientSchema } from "../src/validation/ingredientSchema";
import { storedMealPlanEntrySchema } from "../src/validation/mealPlanSchema";
import { ID_PATTERN } from "../src/validation/patterns";
import { storedRecipeSchema } from "../src/validation/recipeSchema";
import {
  MAX_UID_FILE_BYTES,
  verifyArgsSchema,
  verifyUidFileSchema,
  type VerifyArgs,
  type VerifyUidFile,
} from "../src/validation/verifyArgsSchema";
import { isInsideFolder } from "./ingredientImportCore";

export const VERIFY_USAGE = [
  "Usage: npm run verify:test-data -- --email <account email> --expect-project <project ID>",
  "       [--recipe-title <title>] [--title-prefix <text>] [--notes-prefix <text>]",
  "       [--entry <YYYY-MM-DD:breakfast|lunch|dinner>] [--username <name>]",
  "       [--uid-file <state.json outside the repo>] [--ingredients-count]",
  "Read only: it never writes to Firestore.",
].join("\n");

// At most this many items in any list the summary prints.
export const MAX_LISTED = 20;

const VALUE_FLAGS: Record<string, keyof VerifyArgs> = {
  "--email": "email",
  "--expect-project": "expectProject",
  "--recipe-title": "recipeTitle",
  "--title-prefix": "titlePrefix",
  "--notes-prefix": "notesPrefix",
  "--entry": "entry",
  "--username": "username",
  "--uid-file": "uidFile",
};
const SWITCHES = new Set(["--ingredients-count"]);

export type VerifyArgsResult = { ok: true; args: VerifyArgs } | { ok: false; problem: string };

// Each option at most once, every value flag followed by a value, no stray words. Then
// the values go through verifyArgsSchema.
export function parseVerifyArgs(argv: readonly string[]): VerifyArgsResult {
  const raw: Record<string, unknown> = {};
  const seen = new Set<string>();
  for (let i = 0; i < argv.length; i += 1) {
    const arg = argv[i];
    if (seen.has(arg)) return { ok: false, problem: `${arg} is given more than once.` };
    seen.add(arg);
    if (arg in VALUE_FLAGS) {
      const value = argv[i + 1];
      if (value === undefined || value.startsWith("--")) return { ok: false, problem: `${arg} needs a value.` };
      raw[VALUE_FLAGS[arg]] = value;
      i += 1;
    } else if (SWITCHES.has(arg)) {
      raw.ingredientsCount = true;
    } else {
      return { ok: false, problem: "Unknown option or stray value." };
    }
  }
  if (!("email" in raw) || !("expectProject" in raw)) {
    return { ok: false, problem: "--email and --expect-project are required." };
  }
  const parsed = verifyArgsSchema.safeParse(raw);
  if (!parsed.success) {
    // Name the option, never echo the value (it may be an email address).
    const fields = [...new Set(parsed.error.issues.map((issue) => String(issue.path[0] ?? "options")))];
    return { ok: false, problem: `Invalid value for: ${fields.join(", ")}.` };
  }
  return { ok: true, args: parsed.data };
}

// Refuses a setup that could read the wrong thing or leave a file in the repo. The script
// never opens the key: the Firebase admin library reads the variable.
export function setupProblem(env: Record<string, string | undefined>, repoRoot: string, args: VerifyArgs): string | null {
  const credentials = env.GOOGLE_APPLICATION_CREDENTIALS;
  if (credentials && isInsideFolder(credentials, repoRoot)) {
    return "GOOGLE_APPLICATION_CREDENTIALS points inside the repo folder. Move the key outside the repo, then run this again.";
  }
  if (!credentials && !env.FIRESTORE_EMULATOR_HOST) {
    return "Nothing to read from. Set GOOGLE_APPLICATION_CREDENTIALS to a key outside the repo, or FIRESTORE_EMULATOR_HOST to use the emulator.";
  }
  if (args.uidFile && isInsideFolder(args.uidFile, repoRoot)) {
    return "--uid-file points inside the repo folder. Keep it outside the repo (it holds a user ID).";
  }
  return null;
}

export type RawDocument = { id: string; data: Record<string, unknown> };
export type AccountDocuments = { recipes: RawDocument[]; mealPlanEntries: RawDocument[] };

type State = "live" | "deleted";

const isDeleted = (data: Record<string, unknown>) => data.deletedAt !== undefined && data.deletedAt !== null;
const stateOf = (data: Record<string, unknown>): State => (isDeleted(data) ? "deleted" : "live");

// A timestamp as ISO text, or null if it isn't a usable number.
function isoTime(value: unknown): string | null {
  return typeof value === "number" && Number.isFinite(value) ? new Date(value).toISOString() : null;
}

// The ID and fields must pass the same checks a phone applies to a download.
const validRecipe = (doc: RawDocument) => ID_PATTERN.test(doc.id) && storedRecipeSchema.safeParse(doc.data).success;
const validEntry = (doc: RawDocument) => ID_PATTERN.test(doc.id) && storedMealPlanEntrySchema.safeParse(doc.data).success;

const text = (value: unknown) => (typeof value === "string" ? cleanText(value) : "");

type CollectionCounts = { total: number; live: number; deleted: number; invalid: number; keysNotAllowed: number };

function collectionCounts(
  collection: "recipes" | "mealPlanEntries",
  docs: readonly RawDocument[],
  isValid: (doc: RawDocument) => boolean,
): CollectionCounts {
  const deleted = docs.filter((doc) => isDeleted(doc.data)).length;
  return {
    total: docs.length,
    live: docs.length - deleted,
    deleted,
    invalid: docs.filter((doc) => !isValid(doc)).length,
    keysNotAllowed: docs.filter((doc) => !hasAllowedKeys(collection, doc.data)).length,
  };
}

// Values that appear more than once, most frequent first, at most MAX_LISTED.
function repeated(keys: readonly string[]): { key: string; count: number }[] {
  const counts = new Map<string, number>();
  for (const key of keys) counts.set(key, (counts.get(key) ?? 0) + 1);
  return [...counts.entries()]
    .filter(([, count]) => count > 1)
    .sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]))
    .slice(0, MAX_LISTED)
    .map(([key, count]) => ({ key, count }));
}

function recipeDetail(doc: RawDocument) {
  const { data } = doc;
  return {
    id: doc.id,
    state: stateOf(data),
    valid: validRecipe(doc),
    servings: typeof data.servings === "number" ? data.servings : null,
    ingredients: Array.isArray(data.ingredients) ? data.ingredients.length : null,
    steps: Array.isArray(data.steps) ? data.steps.length : null,
    createdAt: isoTime(data.createdAt),
    updatedAt: isoTime(data.updatedAt),
    updatedAtMs: typeof data.updatedAt === "number" ? data.updatedAt : null,
    deletedAt: isoTime(data.deletedAt),
  };
}

function entryDetail(doc: RawDocument, titles: ReadonlyMap<string, string>) {
  const { data } = doc;
  const recipeId = typeof data.recipeId === "string" ? data.recipeId : null;
  return {
    id: doc.id,
    state: stateOf(data),
    valid: validEntry(doc),
    keysAllowed: hasAllowedKeys("mealPlanEntries", data),
    keys: Object.keys(data).sort(),
    recipeId,
    recipeTitle: recipeId === null ? null : (titles.get(recipeId) ?? null),
    servings: typeof data.servings === "number" ? data.servings : null,
    updatedAt: isoTime(data.updatedAt),
    deletedAt: isoTime(data.deletedAt),
  };
}

function prefixCounts(docs: readonly RawDocument[], field: "title" | "notes", prefix: string) {
  const matching = docs.filter((doc) => text(doc.data[field]).startsWith(prefix));
  const live = matching.filter((doc) => !isDeleted(doc.data));
  return {
    prefix,
    live: live.length,
    deleted: matching.length - live.length,
    distinctLiveTitles: new Set(live.map((doc) => text(doc.data.title))).size,
    duplicateLiveTitles: repeated(live.map((doc) => text(doc.data.title))).map(({ key, count }) => ({ title: key, count })),
  };
}

// The account's summary: counts per collection, duplicates, and the lookups asked for.
export function summariseAccount(docs: AccountDocuments, args: VerifyArgs) {
  const liveRecipes = docs.recipes.filter((doc) => !isDeleted(doc.data));
  const liveEntries = docs.mealPlanEntries.filter((doc) => !isDeleted(doc.data));
  const titles = new Map(docs.recipes.map((doc) => [doc.id, text(doc.data.title)]));

  const summary: Record<string, unknown> = {
    recipes: {
      ...collectionCounts("recipes", docs.recipes, validRecipe),
      duplicateLiveTitles: repeated(liveRecipes.map((doc) => text(doc.data.title))).map(({ key, count }) => ({
        title: key,
        count,
      })),
    },
    mealPlanEntries: {
      ...collectionCounts("mealPlanEntries", docs.mealPlanEntries, validEntry),
      // The same recipe twice in one slot, which a sync bug could cause.
      duplicateLiveSlots: repeated(
        liveEntries.map((doc) => `${text(doc.data.date)} ${text(doc.data.mealType)} ${text(doc.data.recipeId)}`),
      ).map(({ key, count }) => {
        const [date, mealType, recipeId] = key.split(" ");
        return { date, mealType, recipeId, count };
      }),
    },
  };

  if (args.recipeTitle !== undefined) {
    const matches = docs.recipes.filter((doc) => text(doc.data.title) === args.recipeTitle);
    summary.recipeTitle = {
      title: args.recipeTitle,
      matches: matches.length,
      live: matches.filter((doc) => !isDeleted(doc.data)).length,
      documents: matches.slice(0, MAX_LISTED).map(recipeDetail),
    };
  }
  if (args.titlePrefix !== undefined) summary.titlePrefix = prefixCounts(docs.recipes, "title", args.titlePrefix);
  if (args.notesPrefix !== undefined) summary.notesPrefix = prefixCounts(docs.recipes, "notes", args.notesPrefix);
  if (args.entry !== undefined) {
    const { date, mealType } = args.entry;
    const inSlot = docs.mealPlanEntries.filter((doc) => doc.data.date === date && doc.data.mealType === mealType);
    summary.entry = {
      date,
      mealType,
      live: inSlot.filter((doc) => !isDeleted(doc.data)).length,
      deleted: inSlot.filter((doc) => isDeleted(doc.data)).length,
      documents: inSlot.slice(0, MAX_LISTED).map((doc) => entryDetail(doc, titles)),
    };
  }
  return summary;
}

// The shared ingredient data: how many documents, and how many a phone would skip.
export function summariseIngredients(docs: readonly RawDocument[]) {
  const valid = docs.filter(
    (doc) => ID_PATTERN.test(doc.id) && storedIngredientSchema.safeParse({ ...doc.data, id: doc.id }).success,
  ).length;
  return { total: docs.length, valid, invalid: docs.length - valid };
}

// What a username document says about this account, without the user ID itself.
export function summariseUsername(name: string, holder: string | null, uid: string | null) {
  return { name, claimed: holder !== null, byThisAccount: holder !== null && uid !== null && holder === uid };
}

// --uid-file: remembers an account's user ID so a later run can still check its documents
// after the account is deleted (TC065). Keyed by the SHA-256 of the email, never the email.
export const emailKey = (email: string) => createHash("sha256").update(email, "utf8").digest("hex");

// The file's contents, or an empty file if there is none. A file that is too big or fails
// the schema is refused rather than overwritten.
export function readUidFile(fileText: string | null): { ok: true; file: VerifyUidFile } | { ok: false } {
  if (fileText === null) return { ok: true, file: { version: 1, accounts: {} } };
  if (Buffer.byteLength(fileText, "utf8") > MAX_UID_FILE_BYTES) return { ok: false };
  let json: unknown;
  try {
    json = JSON.parse(fileText);
  } catch {
    return { ok: false };
  }
  const parsed = verifyUidFileSchema.safeParse(json);
  return parsed.success ? { ok: true, file: parsed.data } : { ok: false };
}

// The new file text with this account's user ID added or replaced, or null if the result
// would fail the schema (an invalid ID, or too many accounts).
export function rememberUid(file: VerifyUidFile, email: string, uid: string): string | null {
  const next = { version: 1 as const, accounts: { ...file.accounts, [emailKey(email)]: uid } };
  return verifyUidFileSchema.safeParse(next).success ? `${JSON.stringify(next, null, 2)}\n` : null;
}

export function recallUid(file: VerifyUidFile, email: string): string | null {
  return file.accounts[emailKey(email)] ?? null;
}
