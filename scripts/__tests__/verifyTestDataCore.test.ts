import { entryDocument, recipeDocument } from "../../src/testing/syncFixtures";
import { makeIngredient } from "../../src/testing/ingredientFixtures";
import type { VerifyArgs } from "../../src/validation/verifyArgsSchema";
import {
  emailKey,
  MAX_LISTED,
  parseVerifyArgs,
  readUidFile,
  recallUid,
  rememberUid,
  setupProblem,
  summariseAccount,
  summariseIngredients,
  summariseUsername,
} from "../verifyTestDataCore";

const T = Date.UTC(2026, 11, 5, 18, 0, 0);
const BASE: VerifyArgs = { email: "tester@example.com", expectProject: "feast-dev-123", ingredientsCount: false };
const REQUIRED = ["--email", "tester@example.com", "--expect-project", "feast-dev-123"];

describe("parseVerifyArgs", () => {
  it("reads every option", () => {
    const result = parseVerifyArgs([
      ...REQUIRED,
      "--recipe-title",
      "Chicken Stir Fry",
      "--title-prefix",
      "TC071",
      "--notes-prefix",
      "edit",
      "--entry",
      "2026-12-07:dinner",
      "--username",
      "a3main",
      "--uid-file",
      "C:/Feast/Feast_A3/secrets/uids.json",
      "--ingredients-count",
    ]);
    expect(result).toEqual({
      ok: true,
      args: {
        ...BASE,
        recipeTitle: "Chicken Stir Fry",
        titlePrefix: "TC071",
        notesPrefix: "edit",
        entry: { date: "2026-12-07", mealType: "dinner" },
        username: "a3main",
        uidFile: "C:/Feast/Feast_A3/secrets/uids.json",
        ingredientsCount: true,
      },
    });
  });

  it.each([
    ["no options", [], "--email and --expect-project are required."],
    ["no project", ["--email", "tester@example.com"], "--email and --expect-project are required."],
    ["an option twice", [...REQUIRED, "--email", "b@example.com"], "--email is given more than once."],
    ["a flag with no value", [...REQUIRED, "--entry"], "--entry needs a value."],
    ["a flag followed by a flag", [...REQUIRED, "--entry", "--ingredients-count"], "--entry needs a value."],
    ["a write switch", [...REQUIRED, "--write"], "Unknown option or stray value."],
    ["a stray word", [...REQUIRED, "extra"], "Unknown option or stray value."],
  ])("refuses %s", (_label, argv, problem) => {
    expect(parseVerifyArgs(argv)).toEqual({ ok: false, problem });
  });

  it("names a bad option without echoing its value", () => {
    const result = parseVerifyArgs(["--email", "not-an-email", "--expect-project", "feast-dev-123"]);
    expect(result).toEqual({ ok: false, problem: "Invalid value for: email." });
  });
});

describe("setupProblem", () => {
  const repo = "C:/Feast/feastapp";

  it("accepts a key outside the repo, or the emulator", () => {
    expect(setupProblem({ GOOGLE_APPLICATION_CREDENTIALS: "C:/Feast/Feast_A3/secrets/key.json" }, repo, BASE)).toBeNull();
    expect(setupProblem({ FIRESTORE_EMULATOR_HOST: "127.0.0.1:8080" }, repo, BASE)).toBeNull();
  });

  it("refuses a key inside the repo, no credentials at all, and a uid file inside the repo", () => {
    expect(setupProblem({ GOOGLE_APPLICATION_CREDENTIALS: "C:/Feast/feastapp/key.json" }, repo, BASE)).toContain("inside the repo");
    expect(setupProblem({}, repo, BASE)).toContain("Nothing to read from");
    const inside = { ...BASE, uidFile: "C:/Feast/feastapp/state/uids.json" };
    expect(setupProblem({ FIRESTORE_EMULATOR_HOST: "127.0.0.1:8080" }, repo, inside)).toContain("--uid-file points inside the repo");
  });
});

describe("summariseAccount", () => {
  const recipes = [
    { id: "r1", data: recipeDocument(T, { title: "Chicken Stir Fry" }) },
    { id: "r2", data: recipeDocument(T + 1, { title: "Chicken Stir Fry" }) },
    { id: "r3", data: recipeDocument(T + 2, { title: "Old Soup", deletedAt: T + 3, updatedAt: T + 3 }) },
    // A phone would skip r4 (servings 0). r5 has a key the Rules don't allow (a phone's
    // schema would drop it, so it still counts as valid).
    { id: "r4", data: recipeDocument(T, { title: "Broken", servings: 0 }) },
    { id: "r5", data: recipeDocument(T, { title: "Extra key", dirty: 1 }) },
  ];
  const entries = [
    { id: "e1", data: entryDocument(T, { date: "2026-12-07", mealType: "dinner", recipeId: "r1" }) },
    { id: "e2", data: entryDocument(T, { date: "2026-12-07", mealType: "dinner", recipeId: "r1" }) },
    { id: "e3", data: entryDocument(T, { date: "2026-12-07", mealType: "dinner", recipeId: "r2", deletedAt: T + 5, updatedAt: T + 5 }) },
    { id: "e4", data: entryDocument(T, { date: "2026-12-08", mealType: "lunch", recipeId: "gone" }) },
  ];

  it("counts live, deleted, invalid and disallowed keys, and finds duplicates", () => {
    const summary = summariseAccount({ recipes, mealPlanEntries: entries }, BASE);
    expect(summary.recipes).toEqual({
      total: 5,
      live: 4,
      deleted: 1,
      invalid: 1,
      keysNotAllowed: 1,
      duplicateLiveTitles: [{ title: "Chicken Stir Fry", count: 2 }],
    });
    expect(summary.mealPlanEntries).toEqual({
      total: 4,
      live: 3,
      deleted: 1,
      invalid: 0,
      keysNotAllowed: 0,
      duplicateLiveSlots: [{ date: "2026-12-07", mealType: "dinner", recipeId: "r1", count: 2 }],
    });
  });

  it("an empty account has zero of everything", () => {
    const summary = summariseAccount({ recipes: [], mealPlanEntries: [] }, BASE);
    expect(summary.recipes).toMatchObject({ total: 0, live: 0, deleted: 0, duplicateLiveTitles: [] });
    expect(summary.mealPlanEntries).toMatchObject({ total: 0, live: 0, deleted: 0, duplicateLiveSlots: [] });
  });

  it("shows each document with a title, including deleted ones, with ISO times", () => {
    const summary = summariseAccount({ recipes, mealPlanEntries: entries }, { ...BASE, recipeTitle: "Old Soup" });
    expect(summary.recipeTitle).toEqual({
      title: "Old Soup",
      matches: 1,
      live: 0,
      documents: [
        {
          id: "r3",
          state: "deleted",
          valid: true,
          servings: 4,
          ingredients: 1,
          steps: 2,
          createdAt: new Date(T + 2).toISOString(),
          updatedAt: new Date(T + 3).toISOString(),
          updatedAtMs: T + 3,
          deletedAt: new Date(T + 3).toISOString(),
        },
      ],
    });
  });

  it("finds no match for a title that isn't there", () => {
    const summary = summariseAccount({ recipes, mealPlanEntries: entries }, { ...BASE, recipeTitle: "Nothing" });
    expect(summary.recipeTitle).toMatchObject({ matches: 0, live: 0, documents: [] });
  });

  it("shows one slot's entries with the recipe title, servings and keys", () => {
    const summary = summariseAccount(
      { recipes, mealPlanEntries: entries },
      { ...BASE, entry: { date: "2026-12-08", mealType: "lunch" } },
    );
    expect(summary.entry).toEqual({
      date: "2026-12-08",
      mealType: "lunch",
      live: 1,
      deleted: 0,
      documents: [
        {
          id: "e4",
          state: "live",
          valid: true,
          keysAllowed: true,
          keys: ["createdAt", "date", "mealType", "recipeId", "schemaVersion", "servings", "updatedAt"],
          recipeId: "gone",
          recipeTitle: null,
          servings: 2,
          updatedAt: new Date(T).toISOString(),
          deletedAt: null,
        },
      ],
    });
  });

  it("counts recipes by title prefix and notes prefix", () => {
    const edited = Array.from({ length: 20 }, (_, i) => ({
      id: `t${i}`,
      data: recipeDocument(T, { title: `TC071 Recipe ${String(i + 1).padStart(2, "0")}`, notes: `TC071 edit ${i + 1}` }),
    }));
    const docs = { recipes: [...edited, ...recipes], mealPlanEntries: [] };
    const summary = summariseAccount(docs, { ...BASE, titlePrefix: "TC071", notesPrefix: "TC071 edit" });
    expect(summary.titlePrefix).toEqual({ prefix: "TC071", live: 20, deleted: 0, distinctLiveTitles: 20, duplicateLiveTitles: [] });
    expect(summary.notesPrefix).toMatchObject({ prefix: "TC071 edit", live: 20, deleted: 0, distinctLiveTitles: 20 });
  });

  it("lists at most MAX_LISTED documents for a title", () => {
    const many = Array.from({ length: MAX_LISTED + 5 }, (_, i) => ({ id: `m${i}`, data: recipeDocument(T, { title: "Same" }) }));
    const summary = summariseAccount({ recipes: many, mealPlanEntries: [] }, { ...BASE, recipeTitle: "Same" });
    expect(summary.recipeTitle).toMatchObject({ matches: MAX_LISTED + 5 });
    expect((summary.recipeTitle as { documents: unknown[] }).documents).toHaveLength(MAX_LISTED);
  });

  it("treats attack text in titles and notes as plain text", () => {
    const docs = {
      recipes: [{ id: "x1", data: recipeDocument(T, { title: "Plain", notes: "'; DROP TABLE recipes;-- <script>alert(1)</script>" }) }],
      mealPlanEntries: [],
    };
    const summary = summariseAccount(docs, { ...BASE, notesPrefix: "'; DROP TABLE recipes;--" });
    expect(summary.notesPrefix).toMatchObject({ live: 1 });
  });

  it("never holds the email", () => {
    const summary = summariseAccount({ recipes, mealPlanEntries: entries }, { ...BASE, recipeTitle: "Old Soup" });
    expect(JSON.stringify(summary)).not.toContain(BASE.email);
  });
});

describe("summariseIngredients", () => {
  it("counts the documents a phone would accept, with the ID set last", () => {
    const { id: _id, ...flour } = makeIngredient("flour", "All-purpose flour");
    const summary = summariseIngredients([
      { id: "flour", data: flour },
      { id: "Bad/ID", data: flour },
      { id: "broken", data: { ...flour, name: "" } },
    ]);
    expect(summary).toEqual({ total: 3, valid: 1, invalid: 2 });
  });
});

describe("summariseUsername", () => {
  it("says whether the name is claimed and by this account, without the user ID", () => {
    expect(summariseUsername("a3main", "uidA", "uidA")).toEqual({ name: "a3main", claimed: true, byThisAccount: true });
    expect(summariseUsername("a3main", "uidB", "uidA")).toEqual({ name: "a3main", claimed: true, byThisAccount: false });
    expect(summariseUsername("a3delete", null, null)).toEqual({ name: "a3delete", claimed: false, byThisAccount: false });
  });
});

describe("uid file", () => {
  it("remembers and recalls a user ID keyed by an email hash, never the email", () => {
    const empty = readUidFile(null);
    expect(empty).toEqual({ ok: true, file: { version: 1, accounts: {} } });
    if (!empty.ok) return;
    const text = rememberUid(empty.file, "tester@example.com", "AbC123");
    expect(text).not.toBeNull();
    expect(text).not.toContain("tester@example.com");
    expect(text).toContain(emailKey("tester@example.com"));
    const again = readUidFile(text);
    expect(again.ok && recallUid(again.file, "tester@example.com")).toBe("AbC123");
    expect(again.ok && recallUid(again.file, "other@example.com")).toBeNull();
  });

  it("refuses a file that isn't JSON, fails the schema or is too big", () => {
    expect(readUidFile("not json")).toEqual({ ok: false });
    expect(readUidFile(JSON.stringify({ version: 1, accounts: { "tester@example.com": "AbC123" } }))).toEqual({ ok: false });
    expect(readUidFile(" ".repeat(64 * 1024 + 1))).toEqual({ ok: false });
  });

  it("won't remember a user ID that fails the pattern", () => {
    expect(rememberUid({ version: 1, accounts: {} }, "tester@example.com", "abc/def")).toBeNull();
  });
});
