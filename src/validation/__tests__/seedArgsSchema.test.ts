import { seedArgsSchema } from "../seedArgsSchema";

const VALID = {
  email: "tester@example.com",
  recipes: "50",
  weeks: "1",
  fixtures: true,
  catalog: "C:/Feast/Feast_A3/ingredients list v6.csv",
  expectProject: "feast-dev-123",
  mode: "write",
};

const parse = (patch: Record<string, unknown> = {}) => seedArgsSchema.safeParse({ ...VALID, ...patch });

describe("seedArgsSchema (A3 seed script options)", () => {
  it("accepts a full valid set and converts the numbers", () => {
    const result = parse();
    expect(result.success).toBe(true);
    if (result.success) expect(result.data).toMatchObject({ recipes: 50, weeks: 1, fixtures: true, mode: "write" });
  });

  it("defaults to a dry run with 0 weeks and no fixtures, and then needs no project", () => {
    const result = seedArgsSchema.safeParse({ email: VALID.email, recipes: "1" });
    expect(result.success).toBe(true);
    if (result.success) expect(result.data).toMatchObject({ mode: "dry-run", weeks: 0, fixtures: false });
  });

  it("lowercases and cleans the email like the sign-up form", () => {
    const result = parse({ email: "  Tester@Example.COM " });
    expect(result.success && result.data.email).toBe("tester@example.com");
  });

  it.each([
    ["recipes 1", { recipes: "1" }],
    ["recipes 2000", { recipes: "2000" }],
    ["weeks 0", { weeks: "0" }],
    ["weeks 52", { weeks: "52" }],
    ["a 6-character project ID", { expectProject: "abcdef" }],
    ["a 30-character project ID", { expectProject: `a${"b".repeat(28)}c` }],
    ["a relative .CSV path", { catalog: "data/ingredients.CSV" }],
  ])("accepts the boundary value %s", (_label, patch) => {
    expect(parse(patch).success).toBe(true);
  });

  it.each([
    ["recipes 0", { recipes: "0" }],
    ["recipes 2001", { recipes: "2001" }],
    ["recipes -1", { recipes: "-1" }],
    ["recipes 1.5", { recipes: "1.5" }],
    ["recipes 1e3", { recipes: "1e3" }],
    ["recipes ABC", { recipes: "ABC" }],
    ["recipes empty", { recipes: "" }],
    ["recipes as a number, not typed text", { recipes: 50 }],
    ["weeks 53", { weeks: "53" }],
    ["weeks -1", { weeks: "-1" }],
    ["an email without a domain dot", { email: "a@b" }],
    ["an empty email", { email: "" }],
    ["a project ID with capitals", { expectProject: "Feast-Dev" }],
    ["a project ID with a slash", { expectProject: "feast/../demo" }],
    ["a project ID ending in a hyphen", { expectProject: "feast-dev-" }],
    ["a 5-character project ID", { expectProject: "abcde" }],
    ["a catalog that isn't a .csv", { catalog: "C:/keys/service-account.json" }],
    ["a catalog path with a new line", { catalog: "a\nb.csv" }],
    ["a catalog path over 1,024 characters", { catalog: `${"a".repeat(1021)}.csv` }],
    ["an unknown mode", { mode: "delete" }],
    ["an unknown option", { force: true }],
    ["--write without --expect-project", { expectProject: undefined }],
  ])("rejects %s", (_label, patch) => {
    expect(parse(patch).success).toBe(false);
  });

  it.each([
    ["SQL injection", "'; DROP TABLE recipes;--"],
    ["a script tag", "<script>alert(1)</script>"],
    ["a very long string", "a".repeat(10_000)],
    ["emoji", "🌮🌮🌮"],
    ["invisible characters", "feast\u200B-dev"],
  ])("rejects %s in every text option", (_label, attack) => {
    expect(parse({ email: attack }).success).toBe(false);
    expect(parse({ recipes: attack }).success).toBe(false);
    expect(parse({ weeks: attack }).success).toBe(false);
    expect(parse({ expectProject: attack }).success).toBe(false);
  });
});
