// A3 TC011 (#8 scaling, UC-03): the scaling function gives exact proportional amounts.
// Test data (CSV): a recipe at 4 servings with 2 cup flour, 3 egg (piece), 0.5 tsp salt.
// Expected (CSV): 8 -> 4 cup, 6 egg, 1 tsp. 1 -> 0.5 cup, 0.75 egg, 0.125 tsp.
// 100 -> 50 cup, 75 egg, 12.5 tsp. 4 -> 8 -> 4 equals the original exactly.
import { scaleQuantity } from "@/features/recipes/scaleQuantity";

const RECIPE_SERVINGS = 4;
const ROWS = [
  { name: "flour", quantity: 2 },
  { name: "egg", quantity: 3 },
  { name: "salt", quantity: 0.5 },
];

const scaledTo = (servings: number) => ROWS.map((row) => scaleQuantity(row.quantity, RECIPE_SERVINGS, servings));

describe("TC011 the scaling function gives exact proportional amounts", () => {
  it("scales 4 -> 8: 4 cup flour, 6 egg, 1 tsp salt", () => {
    expect(scaledTo(8)).toEqual([4, 6, 1]);
  });

  it("scales 4 -> 1: 0.5 cup flour, 0.75 egg, 0.125 tsp salt", () => {
    expect(scaledTo(1)).toEqual([0.5, 0.75, 0.125]);
  });

  it("scales 4 -> 100: 50 cup flour, 75 egg, 12.5 tsp salt", () => {
    expect(scaledTo(100)).toEqual([50, 75, 12.5]);
  });

  it("scales 4 -> 8 -> 4 back to exactly the original amounts (no rounding drift)", () => {
    // The detail screen always scales from the saved amount, so going back to 4 is a
    // fresh scale from the original...
    expect(scaledTo(8)).toEqual([4, 6, 1]);
    expect(scaledTo(4)).toEqual([2, 3, 0.5]);
    // ...and scaling the scaled amounts back down also lands exactly on the original.
    const chained = scaledTo(8).map((quantity) => scaleQuantity(quantity, 8, RECIPE_SERVINGS));
    expect(chained).toEqual([2, 3, 0.5]);
  });
});
