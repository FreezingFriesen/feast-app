import { slotArgSchema, verifyArgsSchema, verifyUidFileSchema } from "../verifyArgsSchema";

const VALID = {
  email: "tester@example.com",
  expectProject: "feast-dev-123",
  recipeTitle: "Grandma’s Jalapeño Mac & Cheese",
  titlePrefix: "TC071",
  notesPrefix: "TC071 edit",
  entry: "2026-12-07:dinner",
  username: "a3main",
  uidFile: "C:/Feast/Feast_A3/secrets/verify-uids.json",
  ingredientsCount: true,
};

const parse = (patch: Record<string, unknown> = {}) => verifyArgsSchema.safeParse({ ...VALID, ...patch });

describe("verifyArgsSchema (A3 verify script options)", () => {
  it("accepts a full valid set and splits the slot", () => {
    const result = parse();
    expect(result.success).toBe(true);
    if (result.success) {
      expect(result.data.entry).toEqual({ date: "2026-12-07", mealType: "dinner" });
      expect(result.data.ingredientsCount).toBe(true);
    }
  });

  it("needs only the email and the project, and defaults to no ingredient count", () => {
    const result = verifyArgsSchema.safeParse({ email: VALID.email, expectProject: VALID.expectProject });
    expect(result.success).toBe(true);
    if (result.success) expect(result.data.ingredientsCount).toBe(false);
  });

  it("cleans the email, username and title like the app's own forms", () => {
    const result = parse({ email: "  Tester@Example.COM ", username: " A3Main ", recipeTitle: "  Chicken Stir Fry\u200B " });
    expect(result.success).toBe(true);
    if (result.success) {
      expect(result.data.email).toBe("tester@example.com");
      expect(result.data.username).toBe("a3main");
      expect(result.data.recipeTitle).toBe("Chicken Stir Fry");
    }
  });

  it.each([
    ["a 100-character title", { recipeTitle: "a".repeat(100) }],
    ["a 1-character title", { recipeTitle: "a" }],
    ["a 100-character notes prefix", { notesPrefix: "n".repeat(100) }],
    ["the first planner date", { entry: "2000-01-01:breakfast" }],
    ["the last planner date", { entry: "2100-12-31:lunch" }],
    ["a 3-character username", { username: "abc" }],
    ["a 20-character username", { username: "a3_twenty_chars_user" }],
    ["a relative .JSON path", { uidFile: "state/uids.JSON" }],
  ])("accepts the boundary value %s", (_label, patch) => {
    expect(parse(patch).success).toBe(true);
  });

  it.each([
    ["a 101-character title", { recipeTitle: "a".repeat(101) }],
    ["an empty title", { recipeTitle: "" }],
    ["a title of spaces only", { recipeTitle: "   " }],
    ["a 101-character notes prefix", { notesPrefix: "n".repeat(101) }],
    ["an empty notes prefix", { notesPrefix: "" }],
    ["a slot with a snack", { entry: "2026-12-07:snack" }],
    ["a slot with a capital meal", { entry: "2026-12-07:Dinner" }],
    ["a slot with no meal", { entry: "2026-12-07" }],
    ["a date that isn't real", { entry: "2026-02-30:lunch" }],
    ["a date before the planner's range", { entry: "1999-12-31:lunch" }],
    ["a date after the planner's range", { entry: "2101-01-01:lunch" }],
    ["a username with capitals inside", { username: "A3 Main" }],
    ["a username with a space", { username: "a3 main" }],
    ["a 2-character username", { username: "ab" }],
    ["a 21-character username", { username: "a".repeat(21) }],
    ["a uid file that isn't .json", { uidFile: "C:/keys/key.pem" }],
    ["a uid file path with a new line", { uidFile: "a\nb.json" }],
    ["a uid file path over 1,024 characters", { uidFile: `${"a".repeat(1020)}.json` }],
    ["a project ID with capitals", { expectProject: "Feast-Dev" }],
    ["a missing project", { expectProject: undefined }],
    ["a missing email", { email: undefined }],
    ["the ingredient switch as text", { ingredientsCount: "yes" }],
    ["an unknown option", { write: true }],
  ])("rejects %s", (_label, patch) => {
    expect(parse(patch).success).toBe(false);
  });

  it.each([
    ["SQL injection", "'; DROP TABLE recipes;--"],
    ["a script tag", "<script>alert(1)</script>"],
    ["a very long string", "a".repeat(10_000)],
    ["emoji", "🌮🌮🌮"],
    ["invisible characters only", "\u200B\u200B"],
  ])("rejects %s in the email, project, title, title prefix, slot and username", (_label, attack) => {
    for (const field of ["email", "expectProject", "recipeTitle", "titlePrefix", "entry", "username"]) {
      expect(parse({ [field]: attack }).success).toBe(false);
    }
  });

  it("keeps attack text in the notes prefix as plain text, because it is only compared", () => {
    // Free text, like the notes themselves: cleaned and length-limited, never executed.
    const sql = parse({ notesPrefix: "'; DROP TABLE recipes;--" });
    expect(sql.success && sql.data.notesPrefix).toBe("'; DROP TABLE recipes;--");
    const script = parse({ notesPrefix: "<script>alert(1)</script>" });
    expect(script.success && script.data.notesPrefix).toBe("<script>alert(1)</script>");
    expect(parse({ notesPrefix: "a".repeat(10_000) }).success).toBe(false);
    expect(parse({ notesPrefix: "\u200B\u200B" }).success).toBe(false);
  });
});

describe("slotArgSchema", () => {
  it("returns the date and the meal", () => {
    expect(slotArgSchema.parse("2026-12-28:breakfast")).toEqual({ date: "2026-12-28", mealType: "breakfast" });
  });
});

describe("verifyUidFileSchema", () => {
  const key = "a".repeat(64);

  it("accepts user IDs keyed by an email hash", () => {
    expect(verifyUidFileSchema.safeParse({ version: 1, accounts: { [key]: "AbC123" } }).success).toBe(true);
  });

  it.each([
    ["an email as the key", { version: 1, accounts: { "tester@example.com": "AbC123" } }],
    ["a user ID with a slash", { version: 1, accounts: { [key]: "abc/def" } }],
    ["another version", { version: 2, accounts: {} }],
    ["an extra field", { version: 1, accounts: {}, email: "tester@example.com" }],
    [
      "51 accounts",
      { version: 1, accounts: Object.fromEntries(Array.from({ length: 51 }, (_, i) => [i.toString(16).padStart(64, "0"), "AbC123"])) },
    ],
  ])("rejects %s", (_label, value) => {
    expect(verifyUidFileSchema.safeParse(value).success).toBe(false);
  });
});
