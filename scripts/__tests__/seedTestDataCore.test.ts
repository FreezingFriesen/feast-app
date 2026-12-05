import { readFileSync } from "node:fs";
import { join } from "node:path";
import { parseSeedArgs, seedCatalogFromCsv } from "../seedTestDataCore";

const BASE = ["--email", "tester@example.com", "--recipes", "50"];

describe("parseSeedArgs (A3 seed script command line)", () => {
  it("reads a full write command", () => {
    const result = parseSeedArgs([
      ...BASE,
      "--weeks",
      "52",
      "--fixtures",
      "--catalog",
      "v6.csv",
      "--expect-project",
      "feast-dev-123",
      "--write",
    ]);
    expect(result).toEqual({
      ok: true,
      args: {
        email: "tester@example.com",
        recipes: 50,
        weeks: 52,
        fixtures: true,
        catalog: "v6.csv",
        expectProject: "feast-dev-123",
        mode: "write",
      },
    });
  });

  it("defaults to a dry run", () => {
    const result = parseSeedArgs(BASE);
    expect(result.ok && result.args.mode).toBe("dry-run");
  });

  it.each([
    ["no options", []],
    ["no --recipes", ["--email", "tester@example.com"]],
    ["no --email", ["--recipes", "50"]],
    ["a repeated option", [...BASE, "--recipes", "60"]],
    ["a value flag with no value", [...BASE, "--weeks"]],
    ["a value flag followed by a flag", [...BASE, "--weeks", "--fixtures"]],
    ["a stray word", [...BASE, "extra"]],
    ["an unknown option", [...BASE, "--force"]],
    ["both --dry-run and --write", [...BASE, "--expect-project", "feast-dev-123", "--dry-run", "--write"]],
    ["--write without --expect-project", [...BASE, "--write"]],
    ["an out-of-range number", ["--email", "tester@example.com", "--recipes", "5000"]],
  ])("refuses %s", (_label, argv) => {
    expect(parseSeedArgs(argv).ok).toBe(false);
  });

  it("never echoes a rejected value (it may be an email address)", () => {
    const result = parseSeedArgs(["--email", "Not An Email <x@y>", "--recipes", "50"]);
    expect(result.ok).toBe(false);
    if (!result.ok) {
      expect(result.problem).toBe("Invalid value for: email.");
      expect(result.problem).not.toContain("x@y");
    }
  });
});

describe("seedCatalogFromCsv", () => {
  it("takes names, densities and allergens from the valid rows of the sample catalog", () => {
    const csv = readFileSync(join(__dirname, "../__fixtures__/ingredients-catalog.csv"), "utf8");
    const { catalog, skipped } = seedCatalogFromCsv(csv);
    expect(skipped).toBe(0);
    expect(catalog).toHaveLength(10);
    expect(catalog[0]).toEqual({ name: "All-purpose flour", gramsPerCup: 125, gramsPerPiece: undefined, allergens: ["wheat"] });
  });
});
