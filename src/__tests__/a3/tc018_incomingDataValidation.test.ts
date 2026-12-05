// A3 TC018 (N-12 incoming data validation, UC-08): incoming nutrition and price data is
// validated before it is stored.
// A3 revision: no nutrition or price API exists (N-12 isn't built), so this runs against
// the ingredient import validator (checkIngredientCsv) with a crafted CSV in the v6 layout
// (no allergens_reviewed column). A copy is in the A3 evidence folder (TC018_crafted.csv).
// Test data (CSV): calories_per_100g -5, 'abc', 120, a missing field, package_price 0.
// Revised expected: only the valid row (120) passes, the invalid rows are reported, and a
// missing optional value stays missing, never 0. The display clause ("no estimate") can't
// be observed because cost and nutrition aren't shown anywhere yet.
import { checkIngredientCsv, formatImportReport } from "../../../scripts/ingredientImportCore";

const HEADER =
  "id,name,aliases,category,grams_per_cup,grams_per_piece,piece_description,package_price,package_size,package_unit," +
  "price_source,price_collected_at,currency,region,calories_per_100g,protein_g,carbs_g,fat_g,saturated_fat_g,fiber_g," +
  "sugar_g,sodium_mg,nutrition_source,allergens,diet_tags,last_updated";

const rowWith = (id: string, name: string, price: string, calories: string) =>
  `${id},${name},,pantry,,,,${price},1,kg,Test Store,10/13/2026,CAD,Alberta,${calories},10,20,5,1,2,3,4,Test Nutrition,,,10/31/2026`;

const TC018_CSV = [
  HEADER,
  rowWith("a3_calories_negative", "Calories negative", "3.79", "-5"),
  rowWith("a3_calories_text", "Calories text", "3.79", "abc"),
  rowWith("a3_calories_valid", "Calories valid", "3.79", "120"),
  rowWith("a3_calories_missing", "Calories missing", "3.79", ""),
  rowWith("a3_price_zero", "Price zero", "0", "120"),
].join("\n");

describe("TC018 incoming nutrition and price data is validated before it is stored", () => {
  const check = checkIngredientCsv(TC018_CSV);

  it("reads all five rows", () => {
    expect(check.rowCount).toBe(5);
  });

  it("only the valid record (calories 120) is ready to store", () => {
    expect(check.ready.map((ingredient) => ingredient.id)).toEqual(["a3_calories_valid"]);
    expect(check.ready[0].caloriesPer100g).toBe(120);
  });

  it.each([
    ["a3_calories_negative", "caloriesPer100g"],
    ["a3_calories_text", "caloriesPer100g"],
    ["a3_calories_missing", "caloriesPer100g"],
    ["a3_price_zero", "packagePrice"],
  ])("rejects %s and reports the bad field (%s)", (id, field) => {
    const skipped = check.skipped.find((row) => row.id === id);
    expect(skipped).toBeDefined();
    expect(skipped?.reasons.some((reason) => reason.startsWith(field))).toBe(true);
    expect(formatImportReport(check)).toContain(id);
  });

  it("a missing optional value stays missing, never 0 (grams per cup and per piece left blank)", () => {
    const [valid] = check.ready;
    expect(valid.gramsPerCup).toBeUndefined();
    expect(valid.gramsPerPiece).toBeUndefined();
    expect("gramsPerCup" in valid).toBe(false);
  });

  it("a missing allergens_reviewed column means not reviewed (allergens unknown)", () => {
    expect(check.ready[0].allergensReviewed).toBe(false);
  });
});
