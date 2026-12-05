// A3 TC010 (N-01 quantity and time rules, UC-01): ingredient quantity and prep/cook time
// limits, typed as text into the form.
// Expected (CSV): quantity 0.01 and 100000 accepted; 0, negative, 100000.01 and 1000000
// rejected. Time 0, 1440 and empty accepted; -1 and 1441 rejected.
import { checkForm, typedRow, validForm } from "@/testing/a3FormCheck";

const withQuantity = (quantity: string) => validForm({ ingredients: [typedRow("Flour", quantity, "g")] });

describe("TC010 ingredient quantity and prep/cook time limits", () => {
  describe("quantity", () => {
    it.each([
      ["0.01", 0.01],
      ["100000", 100000],
    ])("accepts %p", (quantity, expected) => {
      const result = checkForm(withQuantity(quantity));
      expect(result.ok).toBe(true);
      if (result.ok) expect(result.data.ingredients[0].quantity).toBe(expected);
    });

    it.each([["0"], ["-1"], ["100000.01"], ["1000000"]])("rejects %p with an error on that row's quantity", (quantity) => {
      const result = checkForm(withQuantity(quantity));
      expect(result.ok).toBe(false);
      if (!result.ok) expect(result.errors["ingredients.0.quantity"]).toBeDefined();
    });
  });

  describe("prep and cook time (minutes)", () => {
    it.each([
      ["0", 0],
      ["1440", 1440],
      ["empty", undefined],
    ])("accepts %p", (label, expected) => {
      const text = label === "empty" ? "" : label;
      const result = checkForm(validForm({ prepTimeMinutes: text, cookTimeMinutes: text }));
      expect(result.ok).toBe(true);
      if (result.ok) {
        expect(result.data.prepTimeMinutes).toBe(expected);
        expect(result.data.cookTimeMinutes).toBe(expected);
      }
    });

    it.each([["-1"], ["1441"]])("rejects %p for prep and for cook time", (text) => {
      const prep = checkForm(validForm({ prepTimeMinutes: text }));
      const cook = checkForm(validForm({ cookTimeMinutes: text }));
      expect(prep.ok).toBe(false);
      expect(cook.ok).toBe(false);
      if (!prep.ok) expect(prep.errors.prepTimeMinutes).toBeDefined();
      if (!cook.ok) expect(cook.errors.cookTimeMinutes).toBeDefined();
    });
  });
});
