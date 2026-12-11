import { medusaIntegrationTestRunner } from "@medusajs/test-utils"

jest.setTimeout(180_000)

medusaIntegrationTestRunner({
  disableAutoTeardown: true,
  testSuite: ({ api, getContainer }) => {
    describe("early-access guards are wired to the cart routes", () => {
      let storeHeaders: { headers: Record<string, string> }
      let lockedVariantId: string
      let releasedVariantId: string

      beforeAll(async () => {
        const container = getContainer()
        const productModule = container.resolve("product") as any
        const future = new Date(Date.now() + 5 * 24 * 60 * 60 * 1000).toISOString()

        const [locked, released] = await productModule.createProducts([
          {
            title: "EA Locked Beer",
            handle: `ea-locked-${Date.now()}`,
            status: "published",
            metadata: { release_at: future },
            options: [{ title: "Size", values: ["One"] }],
            variants: [{ title: "One", options: { Size: "One" }, manage_inventory: false }],
          },
          {
            title: "EA Released Beer",
            handle: `ea-released-${Date.now()}`,
            status: "published",
            metadata: { release_at: "2020-01-01T00:00:00Z" },
            options: [{ title: "Size", values: ["One"] }],
            variants: [{ title: "One", options: { Size: "One" }, manage_inventory: false }],
          },
        ])
        lockedVariantId = locked.variants[0].id
        releasedVariantId = released.variants[0].id

        const apiKeyModule = container.resolve("api_key") as any
        const salesChannelModule = container.resolve("sales_channel") as any
        let [channel] = await salesChannelModule.listSalesChannels({})
        if (!channel) {
          channel = await salesChannelModule.createSalesChannels({ name: "Default" })
        }
        const key = await apiKeyModule.createApiKeys({
          title: "early-access-routing-test-pk",
          type: "publishable",
          created_by: "test",
        } as any)
        const link = container.resolve("link") as any
        try {
          await link.create({
            api_key: { publishable_key_id: key.id },
            sales_channel: { sales_channel_id: channel.id },
          })
        } catch {}
        storeHeaders = { headers: { "x-publishable-api-key": key.token } }
      })

      it("POST /store/carts/:id/line-items rejects an unreleased product with 409", async () => {
        const res = await api
          .post(
            `/store/carts/cart_does_not_exist/line-items`,
            { variant_id: lockedVariantId, quantity: 1 },
            storeHeaders
          )
          .catch((e: any) => e.response)
        expect(res.status).toBe(409)
        expect(res.data.code).toBe("access_not_yet_available")
      })

      it("POST /store/carts/:id/line-items lets a released product through to the route", async () => {
        const res = await api
          .post(
            `/store/carts/cart_does_not_exist/line-items`,
            { variant_id: releasedVariantId, quantity: 1 },
            storeHeaders
          )
          .catch((e: any) => e.response)
        expect(res.status).not.toBe(409)
      })

      it("POST /store/carts/:id/complete rejects a cart holding an unreleased product with 409", async () => {
        const cartModule = getContainer().resolve("cart") as any
        const cart = await cartModule.createCarts({
          currency_code: "aud",
          items: [
            { variant_id: lockedVariantId, title: "EA Locked Beer", quantity: 1, unit_price: 10 },
          ],
        })
        const res = await api
          .post(`/store/carts/${cart.id}/complete`, {}, storeHeaders)
          .catch((e: any) => e.response)
        expect(res.status).toBe(409)
        expect(res.data.code).toBe("access_not_yet_available")
      })
    })
  },
})
