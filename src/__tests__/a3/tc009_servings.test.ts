// A3 TC009 (N-01 servings rule, UC-01 and UC-03): servings accepts only whole numbers
// from 1 to 100. The values are typed text, so the form's text-to-number step is tested.
// Expected (CSV): 1 and 100 accepted; 0, 101, -1, 2.5, 'ABC' and empty rejected.
import { checkForm, validForm } from "@/testing/a3FormCheck";
import { recipeServingsSchema } from "@/validation/recipeSchema";

describe("TC009 servings accepts only whole numbers from 1 to 100", () => {
  it.each([
    ["1", 1],
    ["100", 100],
  ])("accepts %p", (servings, expected) => {
    const result = checkForm(validForm({ servings }));
    expect(result.ok).toBe(true);
    if (result.ok) expect(result.data.servings).toBe(expected);
    expect(recipeServingsSchema.safeParse(expected).success).toBe(true);
  });

  it.each([["0"], ["101"], ["-1"], ["2.5"], ["ABC"], [""]])("rejects %p with a servings error", (servings) => {
    const result = checkForm(validForm({ servings }));
    expect(result.ok).toBe(false);
    if (!result.ok) expect(result.errors.servings).toBeDefined();
  });

  it.each([[0], [101], [-1], [2.5], [Number.NaN]])("recipeServingsSchema (the scaler's check) rejects %p", (value) => {
    expect(recipeServingsSchema.safeParse(value).success).toBe(false);
  });
});
