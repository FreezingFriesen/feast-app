// src/validation/verifyArgsSchema.ts
// The command-line options of the A3 verify script (scripts/verifyTestData.ts), as an
// allowlist. A person types these, so they are checked like any other input: each value
// has a type, length, pattern or range, and anything not listed is refused. The script
// only reads Firestore, so there is no write mode.
import { z } from "zod";
import { emailSchema, uidSchema, usernameSchema } from "./authSchema";
import { dateKeySchema, PLANNER_MEAL_TYPES } from "./mealPlanSchema";
import { safeName, safeText } from "./recipeSchema";
import { PROJECT_ID_PATTERN } from "./seedArgsSchema";

export const MAX_UID_FILE_PATH_LENGTH = 1024;
export const MAX_NOTES_PREFIX_LENGTH = 100;

// A path to a JSON file: any printable characters (no control characters), ending in .json.
export const JSON_PATH_PATTERN = /^[^\u0000-\u001F\u007F]+\.json$/i;

// One meal plan slot, "YYYY-MM-DD:meal", e.g. "2026-12-07:dinner". The date must be a real
// date in the planner's range, and the meal one of the planner's three.
export const slotArgSchema = z
  .string()
  .max(20)
  .regex(/^\d{4}-\d{2}-\d{2}:(breakfast|lunch|dinner)$/)
  .transform((value) => {
    const [date, mealType] = value.split(":");
    return { date, mealType };
  })
  .pipe(z.object({ date: dateKeySchema, mealType: z.enum(PLANNER_MEAL_TYPES) }));

export const verifyArgsSchema = z
  .object({
    email: emailSchema,
    expectProject: z.string().max(30).regex(PROJECT_ID_PATTERN),
    // The same rules as a recipe title, so any title the app can save can be looked up.
    recipeTitle: safeName(100).optional(),
    titlePrefix: safeName(100).optional(),
    // Free text, like the notes it's compared with. Only ever compared, never executed.
    notesPrefix: safeText(1, MAX_NOTES_PREFIX_LENGTH).optional(),
    entry: slotArgSchema.optional(),
    username: usernameSchema.optional(),
    uidFile: z.string().max(MAX_UID_FILE_PATH_LENGTH).regex(JSON_PATH_PATTERN).optional(),
    ingredientsCount: z.boolean().default(false),
  })
  .strict();

export type VerifyArgs = z.output<typeof verifyArgsSchema>;

// The --uid-file contents: user IDs keyed by the SHA-256 of the account's email, so the
// file never holds an email. Read back before use like any stored data, and size-capped
// before parsing.
export const MAX_UID_FILE_BYTES = 64 * 1024;
export const MAX_UID_FILE_ACCOUNTS = 50;
export const EMAIL_KEY_PATTERN = /^[a-f0-9]{64}$/;

export const verifyUidFileSchema = z
  .object({
    version: z.literal(1),
    accounts: z
      .record(z.string().regex(EMAIL_KEY_PATTERN), uidSchema)
      .refine((accounts) => Object.keys(accounts).length <= MAX_UID_FILE_ACCOUNTS, "Too many accounts"),
  })
  .strict();

export type VerifyUidFile = z.output<typeof verifyUidFileSchema>;
