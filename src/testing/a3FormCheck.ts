// Test-only helpers for the Assignment 3 unit cases (src/__tests__/a3/). They run typed
// form text through the same path as the recipe form: toRecipeInput (text -> numbers),
// recipeSchema.safeParse, then issuesToFieldErrors for the messages under each field.
import { issuesToFieldErrors, type FieldErrors } from "@/components/form/fieldErrors";
import {
  emptyIngredientRow,
  emptyRecipeForm,
  emptyStepRow,
  toRecipeInput,
  type IngredientFormRow,
  type RecipeFormValues,
} from "@/features/recipes/recipeForm";
import { recipeSchema } from "@/validation/recipeSchema";
import type { z } from "zod";

type RecipeData = z.output<typeof recipeSchema>;

export type FormCheck = { ok: true; data: RecipeData } | { ok: false; errors: FieldErrors };

// An ingredient row as typed into the form.
export function typedRow(name: string, quantity: string, unit: IngredientFormRow["unit"]): IngredientFormRow {
  return { ...emptyIngredientRow(), name, quantity, unit };
}

// A step row as typed into the form.
export function typedStep(text: string): { key: string; text: string } {
  return { ...emptyStepRow(), text };
}

// A valid form ("Soup", 4 servings, 1 cup water, one step). Override any field.
export function validForm(patch: Partial<RecipeFormValues> = {}): RecipeFormValues {
  return {
    ...emptyRecipeForm(),
    title: "Soup",
    servings: "4",
    ingredients: [typedRow("Water", "1", "cup")],
    steps: [typedStep("Boil the water.")],
    ...patch,
  };
}

// What the form does on Save: convert, validate, and either the cleaned data or the
// message for each field.
export function checkForm(values: RecipeFormValues): FormCheck {
  const parsed = recipeSchema.safeParse(toRecipeInput(values));
  return parsed.success ? { ok: true, data: parsed.data } : { ok: false, errors: issuesToFieldErrors(parsed.error) };
}
