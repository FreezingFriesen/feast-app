import { z } from "zod";
import { friendlyMessage, issuesToFieldErrors } from "../fieldErrors";
import { ingredientRowSchema, recipeServingsSchema } from "@/validation/recipeSchema";

function messagesFor(schema: z.ZodType, value: unknown) {
  const result = schema.safeParse(value);
  if (result.success) throw new Error("expected the value to be rejected");
  return result.error.issues.map(friendlyMessage);
}

describe("friendlyMessage", () => {
  // D-006: a quantity of 0 used to show "Must be at least 0", as if 0 were allowed.
  it("says 'more than' for an exclusive minimum, so 0 doesn't look allowed", () => {
    const row = { name: "Flour", quantity: 0, unit: "g" };
    const errors = issuesToFieldErrors(ingredientRowSchema.safeParse(row).error!);
    expect(errors.quantity).toBe("Must be more than 0");
    expect(messagesFor(z.number().positive(), -1)).toEqual(["Must be more than 0"]);
  });

  it("still says 'at least' for an inclusive minimum", () => {
    expect(messagesFor(recipeServingsSchema, 0)).toEqual(["Must be at least 1"]);
    expect(messagesFor(z.number().min(5), 4)).toEqual(["Must be at least 5"]);
  });

  it("keeps the other wordings", () => {
    expect(messagesFor(z.number().max(100), 101)).toEqual(["Must be 100 or less"]);
    expect(messagesFor(z.string().min(1), "")).toEqual(["Required"]);
    expect(messagesFor(z.number().int(), 2.5)).toEqual(["Enter a whole number"]);
  });
});
