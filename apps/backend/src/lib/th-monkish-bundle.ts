export const BUNDLE_RULE_ATTRIBUTE = "bundle_tier"
export const BUNDLE_RULE_VALUE = "th_monkish_4"
export const BUNDLE_MIN_UNITS = 4
export const BUNDLE_UNIT_PRICE_AUD = 38
export const BUNDLE_BREWERY_SLUGS = ["tree-house", "monkish"]
export const BUNDLE_EXCLUDED_HANDLES = ["tree-house-14th-anniversary-stout"]
export const BUNDLE_PRICE_LIST_TITLE = "hg-bundle-th-monkish-4-for-38"

export type BundleCartItem = {
  quantity?: number | null
  variant?: {
    product?: { handle?: string | null; metadata?: Record<string, any> | null } | null
  } | null
}

export function isBundleEligible(item: BundleCartItem): boolean {
  const product = item.variant?.product
  if (!product) return false
  if (product.handle && BUNDLE_EXCLUDED_HANDLES.includes(product.handle)) return false
  const slug = product.metadata?.brewery_slug
  return typeof slug === "string" && BUNDLE_BREWERY_SLUGS.includes(slug)
}

export function countBundleUnits(items: BundleCartItem[]): number {
  return items.reduce((sum, it) => sum + (isBundleEligible(it) ? Number(it.quantity || 0) : 0), 0)
}
