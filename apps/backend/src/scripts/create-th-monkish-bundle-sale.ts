/**
 * Tree House + Monkish "4 or more for $38 each" sale.
 *
 * Creates one price list holding a $38 AUD price for every in-stock Tree House
 * and Monkish variant. The list only applies when a cart's pricing context
 * carries bundle_tier=th_monkish_4, which the setPricingContext hook in
 * workflows/hooks/th-monkish-bundle-pricing.ts sets once the cart holds 4+
 * eligible units combined.
 *
 * Usage:
 *   npx medusa exec ./src/scripts/create-th-monkish-bundle-sale.ts            # dry run
 *   DRY_RUN=false npx medusa exec ./src/scripts/create-th-monkish-bundle-sale.ts  # commit
 * Env: ENDS_AT (ISO, default 2026-12-13T23:00:00Z = Mon 14 Dec 10:00 AEDT)
 */
import { ContainerRegistrationKeys, Modules } from "@medusajs/framework/utils"
import type { ExecArgs } from "@medusajs/framework/types"
import { createPriceListsWorkflow } from "@medusajs/medusa/core-flows"
import {
  BUNDLE_BREWERY_SLUGS,
  BUNDLE_EXCLUDED_HANDLES,
  BUNDLE_PRICE_LIST_TITLE,
  BUNDLE_RULE_ATTRIBUTE,
  BUNDLE_RULE_VALUE,
  BUNDLE_UNIT_PRICE_AUD,
} from "../lib/th-monkish-bundle"

export default async function createBundleSale({ container }: ExecArgs) {
  const logger = container.resolve(ContainerRegistrationKeys.LOGGER)
  const query = container.resolve(ContainerRegistrationKeys.QUERY)
  const pricing = container.resolve(Modules.PRICING) as any

  const dryRun = process.env.DRY_RUN !== "false"
  const endsAt = new Date(process.env.ENDS_AT ?? "2026-12-13T23:00:00Z")
  const startsAt = new Date()
  if (isNaN(endsAt.getTime()) || endsAt <= startsAt) {
    throw new Error(`Invalid ENDS_AT (${endsAt.toISOString()})`)
  }
  logger.info(
    `[BundleSale] ${dryRun ? "DRY RUN" : "COMMIT"} start=${startsAt.toISOString()} end=${endsAt.toISOString()}`
  )

  const existingLists = await pricing.listPriceLists({}, { select: ["id", "title", "status"] })
  const dup = (existingLists as any[]).find((p) => p.title === BUNDLE_PRICE_LIST_TITLE)
  if (dup) {
    logger.info(`Price list ${BUNDLE_PRICE_LIST_TITLE} already exists (${dup.id}) — nothing to do`)
    return
  }

  const { data: products } = await query.graph({
    entity: "product",
    fields: [
      "id",
      "handle",
      "status",
      "metadata",
      "variants.id",
      "variants.inventory_items.inventory.location_levels.stocked_quantity",
      "variants.inventory_items.inventory.location_levels.reserved_quantity",
    ],
    filters: { status: "published" } as any,
  })

  const lines: { handle: string; variant_id: string; avail: number }[] = []
  for (const p of products as any[]) {
    const slug = p.metadata?.brewery_slug
    if (!BUNDLE_BREWERY_SLUGS.includes(slug)) continue
    if (BUNDLE_EXCLUDED_HANDLES.includes(p.handle)) continue
    for (const v of p.variants ?? []) {
      let avail = 0
      for (const ii of v.inventory_items ?? []) {
        for (const lvl of ii.inventory?.location_levels ?? []) {
          avail += Number(lvl.stocked_quantity || 0) - Number(lvl.reserved_quantity || 0)
        }
      }
      if (avail > 0) lines.push({ handle: p.handle, variant_id: v.id, avail })
    }
  }
  lines.sort((a, b) => a.handle.localeCompare(b.handle))
  for (const l of lines) logger.info(`  ${l.handle.padEnd(44)} avail=${l.avail}`)
  logger.info(`${lines.length} in-stock variants get $${BUNDLE_UNIT_PRICE_AUD}`)
  if (!lines.length) throw new Error("No eligible in-stock variants found")

  if (dryRun) {
    logger.info("[DRY RUN] No changes written. Re-run with DRY_RUN=false to apply.")
    return
  }

  const ruleTypes = await pricing.listRuleTypes({ rule_attribute: [BUNDLE_RULE_ATTRIBUTE] })
  if (!ruleTypes.length) {
    await pricing.createRuleTypes([
      { name: "Bundle tier", rule_attribute: BUNDLE_RULE_ATTRIBUTE, default_priority: 0 },
    ])
    logger.info(`Created rule type ${BUNDLE_RULE_ATTRIBUTE}`)
  }

  await createPriceListsWorkflow(container).run({
    input: {
      price_lists_data: [
        {
          title: BUNDLE_PRICE_LIST_TITLE,
          description: "Tree House + Monkish: 4 or more beers, $38 each",
          type: "sale",
          status: "active",
          starts_at: startsAt,
          ends_at: endsAt,
          rules: { [BUNDLE_RULE_ATTRIBUTE]: [BUNDLE_RULE_VALUE] },
          prices: lines.map((l) => ({
            variant_id: l.variant_id,
            currency_code: "aud",
            amount: BUNDLE_UNIT_PRICE_AUD,
          })),
        },
      ],
    } as any,
  })

  const all = await pricing.listPriceLists(
    {},
    { select: ["id", "title", "starts_at", "ends_at", "status"] }
  )
  const pl = (all as any[]).find((x) => x.title === BUNDLE_PRICE_LIST_TITLE)
  if (!pl) throw new Error("Price list was not created")
  const prices = await pricing.listPrices({ price_list_id: [pl.id] }, { select: ["id", "amount"] })
  if (prices.length !== lines.length) {
    throw new Error(`Expected ${lines.length} prices, found ${prices.length}`)
  }
  logger.info(
    `Created ${pl.id}: ${prices.length} prices @ ${BUNDLE_UNIT_PRICE_AUD}, ${pl.starts_at} -> ${pl.ends_at}`
  )
}
