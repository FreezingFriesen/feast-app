// A3 TC006 (N-01 title rule, UC-01): recipe title length limits after cleaning.
// Expected (CSV): empty and spaces-only rejected; 1 and 100 characters accepted;
// 101 rejected; ' Soup ' stored as 'Soup'.
import { checkForm, validForm } from "@/testing/a3FormCheck";

describe("TC006 recipe title length limits (0, 1, 100, 101 characters) after cleaning", () => {
  it.each([
    ["empty ''", ""],
    ["spaces only ' '", " "],
    ["101 x 'a'", "a".repeat(101)],
  ])("rejects %s with a title error", (_label, title) => {
    const result = checkForm(validForm({ title }));
    expect(result.ok).toBe(false);
    if (!result.ok) expect(result.errors.title).toBeDefined();
  });

  it.each([
    ["1 character 'A'", "A"],
    ["100 x 'a'", "a".repeat(100)],
  ])("accepts %s and stores it unchanged", (_label, title) => {
    const result = checkForm(validForm({ title }));
    expect(result.ok).toBe(true);
    if (result.ok) expect(result.data.title).toBe(title);
  });

  it("stores ' Soup ' as 'Soup' (the cleaned value is what gets saved)", () => {
    const result = checkForm(validForm({ title: " Soup " }));
    expect(result.ok).toBe(true);
    if (result.ok) expect(result.data.title).toBe("Soup");
  });
});
