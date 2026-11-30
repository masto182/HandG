import { defineWidgetConfig } from "@medusajs/admin-sdk"
import { Container, Text } from "@medusajs/ui"
import { useEffect, useState } from "react"
import { sdk } from "../lib/sdk"

type Order = { id: string }

const OrderCustomerSocialWidget = ({ data }: { data: Order }) => {
  const orderId = data?.id
  const [instagram, setInstagram] = useState<string | null>(null)
  const [untappd, setUntappd] = useState<string | null>(null)

  useEffect(() => {
    if (!orderId) return
    sdk.client
      .fetch<{ order: any }>(`/admin/orders/${orderId}?fields=customer.id,customer.metadata`, {
        method: "GET",
      })
      .then((res) => {
        const md = res.order?.customer?.metadata ?? {}
        setInstagram(typeof md.instagram === "string" && md.instagram ? md.instagram : null)
        setUntappd(typeof md.untappd_id === "string" && md.untappd_id ? md.untappd_id : null)
      })
      .catch(() => {})
  }, [orderId])

  if (!instagram && !untappd) return null

  return (
    <Container className="divide-y p-0">
      <div className="px-6 py-4 flex flex-col gap-1">
        <Text size="small" weight="plus" className="text-ui-fg-subtle">
          Customer social
        </Text>
        {instagram && (
          <a
            className="text-ui-fg-interactive hover:underline text-sm"
            href={`https://instagram.com/${instagram}`}
            target="_blank"
            rel="noreferrer"
          >
            Instagram @{instagram}
          </a>
        )}
        {untappd && (
          <a
            className="text-ui-fg-interactive hover:underline text-sm"
            href={`https://untappd.com/user/${untappd}`}
            target="_blank"
            rel="noreferrer"
          >
            Untappd @{untappd}
          </a>
        )}
      </div>
    </Container>
  )
}

export const config = defineWidgetConfig({
  zone: "order.details.side.after",
})

export default OrderCustomerSocialWidget
