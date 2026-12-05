// A3 TC007 (N-01 title rule, UC-01): the recipe title accepts only allowed characters.
// Expected (CSV): the first two accepted; values with ; : " < > or emoji rejected with a
// field error. The CSV export lost the original emoji in "Taco ??", so 🌮 stands in.
import { checkForm, validForm } from "@/testing/a3FormCheck";

describe("TC007 recipe title accepts only allowed characters", () => {
  it.each([
    ["Grandma’s Jalapeño Mac & Cheese"],
    ["Crêpes (2) - 50% off!"],
  ])("accepts %p and stores it exactly", (title) => {
    const result = checkForm(validForm({ title }));
    expect(result.ok).toBe(true);
    if (result.ok) expect(result.data.title).toBe(title);
  });

  it.each([
    ["a semicolon", "Soup; Stew"],
    ["a colon", "Pie: Apple"],
    ["double quotes", '"Best"'],
    ["angle brackets", "<b>Hi</b>"],
    ["an emoji", "Taco 🌮"],
  ])("rejects a title with %s (%p) with a field error", (_label, title) => {
    const result = checkForm(validForm({ title }));
    expect(result.ok).toBe(false);
    if (!result.ok) expect(result.errors.title).toBeDefined();
  });
});
