import { render, screen, waitFor } from "@testing-library/react"
import AutoFixUnavailable from "@modules/cart/components/auto-fix-unavailable"

const deleteLineItem = jest.fn()
const updateLineItem = jest.fn()
const refresh = jest.fn()
const track = jest.fn()

jest.mock("@lib/data/cart", () => ({
  deleteLineItem: (...a: unknown[]) => deleteLineItem(...a),
  updateLineItem: (...a: unknown[]) => updateLineItem(...a),
}))
jest.mock("next/navigation", () => ({
  useRouter: () => ({ refresh }),
}))
jest.mock("@lib/hooks/use-track", () => ({
  useTrack: () => track,
}))

const inStock = {
  available: 10,
  manage_inventory: true,
  allow_backorder: false,
}
const soldOut = { available: 0, manage_inventory: true, allow_backorder: false }
const low = { available: 2, manage_inventory: true, allow_backorder: false }

beforeEach(() => jest.clearAllMocks())

describe("AutoFixUnavailable", () => {
  it("does nothing when every line is in stock", () => {
    render(
      <AutoFixUnavailable
        cartId="cart_1"
        items={[{ id: "l1", variant_id: "v1", quantity: 1 }]}
        availability={{ v1: inStock }}
      />,
    )
    expect(deleteLineItem).not.toHaveBeenCalled()
    expect(track).not.toHaveBeenCalled()
  })

  it("removes sold-out lines, lowers short lines, tracks, and shows a notice", async () => {
    deleteLineItem.mockResolvedValue(undefined)
    updateLineItem.mockResolvedValue(undefined)
    render(
      <AutoFixUnavailable
        cartId="cart_1"
        items={[
          {
            id: "l1",
            variant_id: "v1",
            quantity: 1,
            product_title: "Gone IPA",
          },
          {
            id: "l2",
            variant_id: "v2",
            quantity: 5,
            product_title: "Few Stout",
          },
          {
            id: "l3",
            variant_id: "v3",
            quantity: 1,
            product_title: "Fine Lager",
          },
        ]}
        availability={{ v1: soldOut, v2: low, v3: inStock }}
      />,
    )
    await waitFor(() => expect(refresh).toHaveBeenCalledTimes(1))
    expect(deleteLineItem).toHaveBeenCalledWith("l1")
    expect(updateLineItem).toHaveBeenCalledWith({ lineId: "l2", quantity: 2 })
    expect(track).toHaveBeenCalledWith("cart.items_auto_fixed", {
      cart_id: "cart_1",
      removed: 1,
      reduced: 1,
    })
    expect(screen.getByTestId("auto-fixed-notice").textContent).toMatch(
      /Gone IPA/,
    )
  })

  it("tracks a blocked checkout when the stock check is unavailable", () => {
    render(
      <AutoFixUnavailable
        cartId="cart_1"
        items={[{ id: "l1", variant_id: "v1", quantity: 1 }]}
        availability={null}
      />,
    )
    expect(track).toHaveBeenCalledWith("cart.checkout_blocked", {
      cart_id: "cart_1",
      reason: "stock_unknown",
    })
    expect(deleteLineItem).not.toHaveBeenCalled()
  })

  it("falls back quietly and tracks the block if removal fails", async () => {
    deleteLineItem.mockRejectedValue(new Error("boom"))
    render(
      <AutoFixUnavailable
        cartId="cart_1"
        items={[{ id: "l1", variant_id: "v1", quantity: 1 }]}
        availability={{ v1: soldOut }}
      />,
    )
    await waitFor(() =>
      expect(track).toHaveBeenCalledWith("cart.checkout_blocked", {
        cart_id: "cart_1",
        reason: "sold_out",
      }),
    )
    expect(refresh).not.toHaveBeenCalled()
    expect(screen.queryByTestId("auto-fixed-notice")).toBeNull()
  })
})
