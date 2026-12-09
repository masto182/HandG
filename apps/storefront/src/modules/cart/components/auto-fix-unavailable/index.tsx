"use client"

import { useEffect, useRef, useState } from "react"
import { useRouter } from "next/navigation"
import { deleteLineItem, updateLineItem } from "@lib/data/cart"
import { useTrack } from "@lib/hooks/use-track"
import {
  getUnavailableLineActions,
  type VariantAvailabilityMap,
} from "@lib/util/stock"

type Item = {
  id: string
  title?: string | null
  product_title?: string | null
  variant_id?: string | null
  quantity: number
}

type Props = {
  cartId: string | null
  items: Item[]
  availability: VariantAvailabilityMap | null
}

type Notice = { removed: string[]; reduced: string[] }

const nameOf = (i: Item) => i.product_title ?? i.title ?? "An item"

export default function AutoFixUnavailable({
  cartId,
  items,
  availability,
}: Props) {
  const router = useRouter()
  const track = useTrack()
  const [notice, setNotice] = useState<Notice | null>(null)
  const [failed, setFailed] = useState(false)
  const attempted = useRef(false)
  const reportedBlock = useRef(false)

  useEffect(() => {
    if (!cartId) return

    if (availability === null) {
      if (!reportedBlock.current) {
        reportedBlock.current = true
        track("cart.checkout_blocked", {
          cart_id: cartId,
          reason: "stock_unknown",
        })
      }
      return
    }

    const actions = getUnavailableLineActions(items, availability)
    if (actions.length === 0 || attempted.current) return
    attempted.current = true

    const byId = new Map(items.map((i) => [i.id, i]))
    const run = async () => {
      const removed: string[] = []
      const reduced: string[] = []
      try {
        for (const action of actions) {
          const item = byId.get(action.id)
          if (action.kind === "remove") {
            await deleteLineItem(action.id)
            if (item) removed.push(nameOf(item))
          } else {
            await updateLineItem({
              lineId: action.id,
              quantity: action.quantity,
            })
            if (item) reduced.push(nameOf(item))
          }
        }
        track("cart.items_auto_fixed", {
          cart_id: cartId,
          removed: removed.length,
          reduced: reduced.length,
        })
        setNotice({ removed, reduced })
        router.refresh()
      } catch {
        setFailed(true)
        track("cart.checkout_blocked", { cart_id: cartId, reason: "sold_out" })
      }
    }
    void run()
  }, [cartId, items, availability, router, track])

  if (failed) return null
  if (!notice || (notice.removed.length === 0 && notice.reduced.length === 0)) {
    return null
  }

  return (
    <div
      role="status"
      data-testid="auto-fixed-notice"
      className="mb-6 rounded-xl border border-hg-gold p-4 text-sm text-on-surface"
    >
      <p className="font-semibold">We updated your cart</p>
      {notice.removed.length > 0 && (
        <p className="mt-1 text-on-surface-variant">
          Sold out and removed: {notice.removed.join(", ")}.
        </p>
      )}
      {notice.reduced.length > 0 && (
        <p className="mt-1 text-on-surface-variant">
          Quantity lowered to what is left: {notice.reduced.join(", ")}.
        </p>
      )}
    </div>
  )
}
