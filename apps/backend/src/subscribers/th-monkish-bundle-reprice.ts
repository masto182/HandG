import { SubscriberArgs, type SubscriberConfig } from "@medusajs/framework"
import { ContainerRegistrationKeys } from "@medusajs/framework/utils"
import { refreshCartItemsWorkflow } from "@medusajs/medusa/core-flows"
import { isBundleEligible } from "../lib/th-monkish-bundle"

/**
 * Medusa only reprices the line that was just added or changed, so crossing the
 * 4-unit threshold would leave the other lines at their old price. Force a full
 * reprice (the setPricingContext hook supplies the bundle flag) for any cart
 * that holds Tree House or Monkish beers. refreshCartItemsWorkflow does not emit
 * cart.updated, so this cannot loop.
 */
export default async function th_monkishBundleReprice({
  event,
  container,
}: SubscriberArgs<{ id: string }>) {
  const logger = container.resolve(ContainerRegistrationKeys.LOGGER) as any
  try {
    const query = container.resolve(ContainerRegistrationKeys.QUERY)
    const { data } = await query.graph({
      entity: "cart",
      fields: [
        "id",
        "completed_at",
        "items.quantity",
        "items.variant.product.handle",
        "items.variant.product.metadata",
      ],
      filters: { id: event.data.id },
    })
    const cart = (data as any[])[0]
    if (!cart || cart.completed_at) return
    const items = (cart.items ?? []) as any[]
    if (!items.some(isBundleEligible)) return

    await refreshCartItemsWorkflow(container).run({
      input: { cart_id: cart.id, force_refresh: true },
    })
  } catch (e: any) {
    logger.warn(`[th-monkish-bundle] reprice failed for ${event.data.id}: ${e?.message}`)
  }
}

export const config: SubscriberConfig = {
  event: "cart.updated",
}
