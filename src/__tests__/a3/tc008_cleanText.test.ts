// A3 TC008 (input cleaning rules, UC-01): cleanText removes invisible and control
// characters before checks.
// Expected (CSV, with the A3 revision): 'Pasta'; 'Rice'; NFC 'Café'; newline and tab
// kept inside the text, but the trailing tab is trimmed, so 'Step 1\nStep 2'; the bell
// character removed.
import { cleanText } from "@/validation/clean";

describe("TC008 text cleaning removes invisible and control characters before checks", () => {
  it("removes a zero-width space: 'Pas\\u200Bta' -> 'Pasta'", () => {
    expect(cleanText("Pas​ta")).toBe("Pasta");
  });

  it("removes a right-to-left override: 'Rice\\u202E' -> 'Rice'", () => {
    expect(cleanText("Rice‮")).toBe("Rice");
  });

  it("normalises a decomposed accent to NFC: 'Cafe\\u0301' -> 'Café' (one code point)", () => {
    const cleaned = cleanText("Café");
    expect(cleaned).toBe("Café");
    expect([...cleaned]).toHaveLength(4);
  });

  it("keeps the newline inside the text and trims the trailing tab (A3 revision): 'Step 1\\nStep 2'", () => {
    expect(cleanText("Step 1\nStep 2\t")).toBe("Step 1\nStep 2");
  });

  it("keeps a tab inside the text", () => {
    expect(cleanText("Step 1\tStep 2")).toBe("Step 1\tStep 2");
  });

  it("removes the bell control character: '\\u0007Bell' -> 'Bell'", () => {
    expect(cleanText("\u0007Bell")).toBe("Bell");
  });
});
