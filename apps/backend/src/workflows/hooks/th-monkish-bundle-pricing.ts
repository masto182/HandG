import { refreshCartItemsWorkflow } from "@medusajs/medusa/core-flows"
import { StepResponse } from "@medusajs/framework/workflows-sdk"
import { ContainerRegistrationKeys } from "@medusajs/framework/utils"
import {
  BUNDLE_MIN_UNITS,
  BUNDLE_RULE_ATTRIBUTE,
  BUNDLE_RULE_VALUE,
  countBundleUnits,
} from "../../lib/th-monkish-bundle"

refreshCartItemsWorkflow.hooks.setPricingContext(async ({ cart_id }, { container }) => {
  try {
    const query = container.resolve(ContainerRegistrationKeys.QUERY)
    const { data } = await query.graph({
      entity: "cart",
      fields: [
        "id",
        "items.quantity",
        "items.variant.product.handle",
        "items.variant.product.metadata",
      ],
      filters: { id: cart_id },
    })
    const items = ((data as any[])[0]?.items ?? []) as any[]
    if (countBundleUnits(items) >= BUNDLE_MIN_UNITS) {
      return new StepResponse({ [BUNDLE_RULE_ATTRIBUTE]: BUNDLE_RULE_VALUE })
    }
  } catch (e) {
    console.warn("[th-monkish-bundle] pricing context failed, using normal prices:", e)
  }
  return new StepResponse({})
})
