import { countBundleUnits, isBundleEligible } from "../../lib/th-monkish-bundle"

const item = (slug: string, qty: number, handle = "x") => ({
  quantity: qty,
  variant: { product: { handle, metadata: { brewery_slug: slug } } },
})

describe("th-monkish bundle", () => {
  it("counts Tree House and Monkish units together", () => {
    expect(countBundleUnits([item("tree-house", 2), item("monkish", 2)])).toBe(4)
  })
  it("ignores other breweries", () => {
    expect(countBundleUnits([item("tree-house", 3), item("tall-trees", 5)])).toBe(3)
  })
  it("ignores the excluded anniversary stout", () => {
    expect(isBundleEligible(item("tree-house", 1, "tree-house-14th-anniversary-stout"))).toBe(false)
  })
  it("handles missing product data", () => {
    expect(countBundleUnits([{ quantity: 4 }, { quantity: 1, variant: null }])).toBe(0)
  })
})
