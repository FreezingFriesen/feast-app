// The parts of the A3 seed script that need no network: reading the command line and
// turning the ingredient CSV into names for the seed builder. Tested in
// scripts/__tests__/seedTestDataCore.test.ts.
import type { SeedIngredient } from "../src/testing/seed/buildSeedDocuments";
import { seedArgsSchema, type SeedArgs } from "../src/validation/seedArgsSchema";
import { checkIngredientCsv } from "./ingredientImportCore";

export const SEED_USAGE = [
  "Usage: npm run seed:test-data -- --email <account email> --recipes <1-2000> [--weeks <0-52>] [--fixtures]",
  "       [--catalog <ingredients.csv>] [--expect-project <project ID>] [--dry-run | --write]",
  "--dry-run is the default and writes nothing. --write needs --expect-project.",
].join("\n");

const VALUE_FLAGS: Record<string, keyof SeedArgs> = {
  "--email": "email",
  "--recipes": "recipes",
  "--weeks": "weeks",
  "--catalog": "catalog",
  "--expect-project": "expectProject",
};
const SWITCHES = new Set(["--fixtures", "--dry-run", "--write"]);

export type SeedArgsResult = { ok: true; args: SeedArgs } | { ok: false; problem: string };

// Each option at most once, every value flag followed by a value, no stray words, and
// never both --dry-run and --write. Then the values go through seedArgsSchema.
export function parseSeedArgs(argv: readonly string[]): SeedArgsResult {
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
      if (arg === "--fixtures") raw.fixtures = true;
      else raw.mode = arg === "--write" ? "write" : "dry-run";
    } else {
      return { ok: false, problem: "Unknown option or stray value." };
    }
  }
  if (seen.has("--dry-run") && seen.has("--write")) return { ok: false, problem: "Choose --dry-run or --write, not both." };
  if (!("email" in raw) || !("recipes" in raw)) return { ok: false, problem: "--email and --recipes are required." };

  const parsed = seedArgsSchema.safeParse(raw);
  if (!parsed.success) {
    // Name the option, never echo the value (it may be an email address).
    const fields = [...new Set(parsed.error.issues.map((issue) => String(issue.path[0] ?? "options")))];
    return { ok: false, problem: `Invalid value for: ${fields.join(", ")}.` };
  }
  return { ok: true, args: parsed.data };
}

// The names, densities and allergens the seed builder needs, from the import's own check
// (only valid rows; skipped rows are counted).
export function seedCatalogFromCsv(csvText: string): { catalog: SeedIngredient[]; skipped: number } {
  const check = checkIngredientCsv(csvText);
  return {
    catalog: check.ready.map(({ name, gramsPerCup, gramsPerPiece, allergens }) => ({ name, gramsPerCup, gramsPerPiece, allergens })),
    skipped: check.skipped.length,
  };
}
