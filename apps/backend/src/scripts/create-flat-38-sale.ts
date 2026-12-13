/**
 * Flat $38 sale on in-stock Tree House, Monkish and Baked beers.
 *
 * Creates one active sale price list with a $38 AUD price per in-stock variant.
 * Medusa applies the lowest active price, so beers already cheaper than $38 stay
 * cheaper. Starts when the script commits and ends at ENDS_AT.
 *
 * Usage:
 *   npx medusa exec ./src/scripts/create-flat-38-sale.ts                  # dry run
 *   DRY_RUN=false npx medusa exec ./src/scripts/create-flat-38-sale.ts    # commit
 * Env: ENDS_AT (ISO, default 2026-12-13T23:00:00Z = Mon 14 Dec 10:00 AEDT)
 */
import { ContainerRegistrationKeys, Modules } from "@medusajs/framework/utils"
import type { ExecArgs } from "@medusajs/framework/types"
import { createPriceListsWorkflow } from "@medusajs/medusa/core-flows"

const TITLE = "hg-sale-flat-38-tree-house-monkish-baked"
const PRICE = 38
const SLUGS = ["tree-house", "monkish", "bakes"]
const EXCLUDED_HANDLES = ["tree-house-14th-anniversary-stout"]

export default async function createFlat38Sale({ container }: ExecArgs) {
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
    `[Flat38] ${dryRun ? "DRY RUN" : "COMMIT"} start=${startsAt.toISOString()} end=${endsAt.toISOString()}`
  )

  const existing = await pricing.listPriceLists({}, { select: ["id", "title", "status"] })
  const dup = (existing as any[]).find((p) => p.title === TITLE)
  if (dup) {
    logger.info(`Price list ${TITLE} already exists (${dup.id}) — nothing to do`)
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
    if (!SLUGS.includes(p.metadata?.brewery_slug)) continue
    if (EXCLUDED_HANDLES.includes(p.handle)) continue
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
  logger.info(`${lines.length} in-stock variants get $${PRICE}`)
  if (!lines.length) throw new Error("No eligible in-stock variants found")

  if (dryRun) {
    logger.info("[DRY RUN] No changes written. Re-run with DRY_RUN=false to apply.")
    return
  }

  await createPriceListsWorkflow(container).run({
    input: {
      price_lists_data: [
        {
          title: TITLE,
          description: "Tree House, Monkish and Baked: $38 each",
          type: "sale",
          status: "active",
          starts_at: startsAt,
          ends_at: endsAt,
          prices: lines.map((l) => ({
            variant_id: l.variant_id,
            currency_code: "aud",
            amount: PRICE,
          })),
        },
      ],
    } as any,
  })

  const all = await pricing.listPriceLists(
    {},
    { select: ["id", "title", "starts_at", "ends_at", "status"] }
  )
  const pl = (all as any[]).find((x) => x.title === TITLE)
  if (!pl) throw new Error("Price list was not created")
  const prices = await pricing.listPrices({ price_list_id: [pl.id] }, { select: ["id", "amount"] })
  if (prices.length !== lines.length) {
    throw new Error(`Expected ${lines.length} prices, found ${prices.length}`)
  }
  logger.info(
    `Created ${pl.id}: ${prices.length} prices @ ${PRICE}, ${pl.starts_at} -> ${pl.ends_at}`
  )
}
