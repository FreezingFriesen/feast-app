// src/validation/seedArgsSchema.ts
// The command-line options of the A3 seed script (scripts/seedTestData.ts), as an
// allowlist. A person types these, so they are checked like any other input: each value
// has a type, length, pattern or range, and anything not listed is refused.
import { z } from "zod";
import { emailSchema } from "./authSchema";

export const MIN_SEED_RECIPES = 1;
export const MAX_SEED_RECIPES = 2000;
export const MAX_SEED_WEEKS = 52;
export const MAX_CATALOG_PATH_LENGTH = 1024;

// Google Cloud project IDs: 6 to 30 characters, lowercase letters, digits and hyphens,
// starting with a letter and not ending with a hyphen.
export const PROJECT_ID_PATTERN = /^[a-z][a-z0-9-]{4,28}[a-z0-9]$/;

// A path to a CSV file: any printable characters (no control characters), ending in .csv.
export const CSV_PATH_PATTERN = /^[^\u0000-\u001F\u007F]+\.csv$/i;

// Whole numbers typed as text: ASCII digits only (no signs, decimals or exponents).
const wholeNumber = (min: number, max: number) =>
  z
    .string()
    .max(4)
    .regex(/^\d{1,4}$/)
    .transform(Number)
    .pipe(z.number().int().min(min).max(max));

export const seedArgsSchema = z
  .object({
    email: emailSchema,
    recipes: wholeNumber(MIN_SEED_RECIPES, MAX_SEED_RECIPES),
    weeks: wholeNumber(0, MAX_SEED_WEEKS).default(0),
    fixtures: z.boolean().default(false),
    catalog: z.string().max(MAX_CATALOG_PATH_LENGTH).regex(CSV_PATH_PATTERN).optional(),
    expectProject: z.string().max(30).regex(PROJECT_ID_PATTERN).optional(),
    mode: z.enum(["dry-run", "write"]).default("dry-run"),
  })
  .strict()
  // A real write must name the project it expects, so it can't land in the wrong one.
  .refine((args) => args.mode === "dry-run" || args.expectProject !== undefined, {
    path: ["expectProject"],
    message: "--write needs --expect-project <project ID>",
  });

export type SeedArgs = z.output<typeof seedArgsSchema>;
