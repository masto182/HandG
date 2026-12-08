import { Heading } from "@modules/common/components/ui"
import { cookies as nextCookies } from "next/headers"

import CartTotals from "@modules/common/components/cart-totals"
import Help from "@modules/order/components/help"
import Items from "@modules/order/components/items"
import OnboardingCta from "@modules/order/components/onboarding-cta"
import OrderDetails from "@modules/order/components/order-details"
import OrderPlacedTracker from "@modules/order/components/order-placed-tracker"
import ShippingDetails from "@modules/order/components/shipping-details"
import PaymentDetails from "@modules/order/components/payment-details"
import { HttpTypes } from "@medusajs/types"
import {
  getPayidHoldHours,
  getContactEmail,
  getPayidAlias,
} from "@lib/data/site-config"

type OrderCompletedTemplateProps = {
  order: HttpTypes.StoreOrder
}

export default async function OrderCompletedTemplate({
  order,
}: OrderCompletedTemplateProps) {
  const cookies = await nextCookies()
  const [holdHours, ordersEmail, payidAlias] = await Promise.all([
    getPayidHoldHours(),
    getContactEmail(),
    getPayidAlias(),
  ])

  const isOnboarding = cookies.get("_medusa_onboarding")?.value === "true"
  return (
    <div className="py-6 min-h-[calc(100vh-64px)]">
      <OrderPlacedTracker
        orderId={order.id}
        cartId={(order as any).cart_id ?? null}
        total={order.total}
        currencyCode={order.currency_code}
      />
      <div className="content-container flex flex-col justify-center items-center gap-y-10 max-w-4xl h-full w-full">
        {isOnboarding && <OnboardingCta orderId={order.id} />}
        <div
          className="flex flex-col gap-4 max-w-4xl h-full bg-hg-surface border border-hg-border rounded-xl w-full py-8 px-4 sm:px-8"
          data-testid="order-complete-container"
        >
          <Heading
            level="h1"
            className="flex flex-col gap-y-3 text-hg-text text-xl sm:text-3xl mb-4"
          >
            <span>Thank you!</span>
            <span>Your order was placed successfully.</span>
          </Heading>

          <OrderDetails order={order} />
          <Heading level="h2" className="flex flex-row text-3xl-regular">
            Summary
          </Heading>
          <Items order={order} />
          <CartTotals totals={order} />
          <ShippingDetails order={order} />
          <PaymentDetails
            order={order}
            holdHours={holdHours}
            ordersEmail={ordersEmail}
            payidAlias={payidAlias}
          />
          <Help email={ordersEmail} />
        </div>
      </div>
    </div>
  )
}
