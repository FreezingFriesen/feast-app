// A3 TC012 (N-08 unit conversion, UC-07): same-dimension unit conversions match a hand
// table, both directions, within 0.1%.
// A3 revision: the hand table uses the app's documented metric units (docs/PROJECT_PLAN.md,
// "Grocery list"): cup 250 ml, tbsp 15 ml, tsp 5 ml, lb 453.59237 g, oz 28.349523125 g.
// So 1 cup = 16.67 tbsp, not 16. The values below were worked out by hand and typed as
// literals, not computed with the app's constants. Incompatible pairs (g to ml without
// density) return undefined, which means "cannot convert".
import { convertWithinFamily, fromBase, toBase, type Unit } from "@/features/grocery/units";

// [quantity, from, to, hand value]
const HAND_TABLE: [number, Unit, Unit, number][] = [
  [1, "tbsp", "tsp", 3],
  [1, "tsp", "tbsp", 0.333333],
  [1, "cup", "tbsp", 16.6667],
  [1, "tbsp", "cup", 0.06],
  [1, "cup", "ml", 250],
  [1, "ml", "cup", 0.004],
  [1, "tsp", "ml", 5],
  [1, "l", "ml", 1000],
  [1, "ml", "l", 0.001],
  [1, "kg", "g", 1000],
  [1, "g", "kg", 0.001],
  [1, "lb", "g", 453.592],
  [1, "g", "lb", 0.00220462],
  [1, "oz", "g", 28.3495],
  [1, "g", "oz", 0.035274],
  [1, "lb", "oz", 16],
  [1, "oz", "lb", 0.0625],
];

const withinTolerance = (actual: number, hand: number) => Math.abs(actual - hand) / Math.abs(hand) <= 0.001;

describe("TC012 same-dimension unit conversions match hand calculations", () => {
  it.each(HAND_TABLE)("%p %s = %s within 0.1%% of the hand value %p", (quantity, from, to, hand) => {
    const converted = convertWithinFamily(quantity, from, to);
    expect(converted).toBeDefined();
    expect(withinTolerance(converted as number, hand)).toBe(true);
  });

  it.each(HAND_TABLE)("toBase/fromBase agree with the table for %p %s -> %s", (quantity, from, to, hand) => {
    expect(withinTolerance(fromBase(toBase(quantity, from), to), hand)).toBe(true);
  });

  it.each([
    ["g", "ml"],
    ["ml", "g"],
    ["cup", "g"],
    ["piece", "g"],
    ["pinch", "tsp"],
    ["tbsp", "oz"],
  ] as [Unit, Unit][])("returns 'cannot convert' (undefined) for %s -> %s", (from, to) => {
    expect(convertWithinFamily(1, from, to)).toBeUndefined();
  });
});
