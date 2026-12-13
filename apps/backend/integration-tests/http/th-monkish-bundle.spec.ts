import { medusaIntegrationTestRunner } from "@medusajs/test-utils"
import { Modules } from "@medusajs/framework/utils"
import {
  addToCartWorkflow,
  createCartWorkflow,
  createPriceListsWorkflow,
  createProductsWorkflow,
  deleteLineItemsWorkflow,
  updateLineItemInCartWorkflow,
} from "@medusajs/medusa/core-flows"
import {
  BUNDLE_PRICE_LIST_TITLE,
  BUNDLE_RULE_ATTRIBUTE,
  BUNDLE_RULE_VALUE,
  BUNDLE_UNIT_PRICE_AUD,
} from "../../src/lib/th-monkish-bundle"

jest.setTimeout(180_000)

medusaIntegrationTestRunner({
  disableAutoTeardown: true,
  testSuite: ({ getContainer }) => {
    describe("tree house + monkish 4 for 38 bundle pricing", () => {
      const variants: Record<string, string> = {}
      let regionId: string

      const makeProduct = async (handle: string, slug: string, price: number) => {
        const { result } = await createProductsWorkflow(getContainer()).run({
          input: {
            products: [
              {
                title: handle,
                handle,
                status: "published",
                metadata: { brewery_slug: slug },
                options: [{ title: "Size", values: ["can"] }],
                variants: [
                  {
                    title: "can",
                    sku: handle,
                    manage_inventory: false,
                    options: { Size: "can" },
                    prices: [{ currency_code: "aud", amount: price }],
                  },
                ],
              },
            ],
          } as any,
        })
        variants[handle] = (result as any)[0].variants[0].id
      }

      beforeAll(async () => {
        const container = getContainer()
        const regionModule = container.resolve(Modules.REGION) as any
        const region = await regionModule.createRegions({
          name: "AU",
          currency_code: "aud",
          countries: ["au"],
        })
        regionId = region.id

        await makeProduct("th-a", "tree-house", 45)
        await makeProduct("th-b", "tree-house", 42)
        await makeProduct("mk-a", "monkish", 45)
        await makeProduct("mk-b", "monkish", 40)
        await makeProduct("tt-a", "tall-trees", 30)
        await makeProduct("th-stout", "tree-house", 100)

        await createPriceListsWorkflow(container).run({
          input: {
            price_lists_data: [
              {
                title: BUNDLE_PRICE_LIST_TITLE,
                description: "test",
                type: "sale",
                status: "active",
                starts_at: new Date(Date.now() - 60_000),
                ends_at: new Date(Date.now() + 3_600_000),
                rules: { [BUNDLE_RULE_ATTRIBUTE]: [BUNDLE_RULE_VALUE] },
                prices: ["th-a", "th-b", "mk-a", "mk-b"].map((h) => ({
                  variant_id: variants[h],
                  currency_code: "aud",
                  amount: BUNDLE_UNIT_PRICE_AUD,
                })),
              },
            ],
          } as any,
        })
      })

      const sortKeys = (o: Record<string, number>) => Object.fromEntries(Object.entries(o).sort())

      const readPrices = async (cartId: string) => {
        const query = getContainer().resolve("query") as any
        const { data } = await query.graph({
          entity: "cart",
          fields: ["id", "items.id", "items.quantity", "items.unit_price", "items.variant.sku"],
          filters: { id: cartId },
        })
        const prices: Record<string, number> = {}
        for (const it of data[0].items) prices[it.variant.sku] = Number(it.unit_price)
        return { prices, items: data[0].items as any[] }
      }

      const settle = async (cartId: string, expected: Record<string, number>) => {
        let r = await readPrices(cartId)
        for (let i = 0; i < 40; i++) {
          if (JSON.stringify(sortKeys(r.prices)) === JSON.stringify(sortKeys(expected))) break
          await new Promise((res) => setTimeout(res, 250))
          r = await readPrices(cartId)
        }
        return r
      }

      const emptyCart = async () => {
        const { result } = await createCartWorkflow(getContainer()).run({
          input: { region_id: regionId, currency_code: "aud" } as any,
        })
        return (result as any).id as string
      }

      const add = (cartId: string, handle: string, quantity: number) =>
        addToCartWorkflow(getContainer()).run({
          input: { cart_id: cartId, items: [{ variant_id: variants[handle], quantity }] } as any,
        })

      it("keeps normal prices below 4 combined units", async () => {
        const id = await emptyCart()
        await add(id, "th-a", 2)
        await add(id, "mk-a", 1)
        const { prices } = await settle(id, { "th-a": 45, "mk-a": 45 })
        expect(sortKeys(prices)).toEqual({ "mk-a": 45, "th-a": 45 })
      })

      it("reprices every eligible line to 38 when the 4th unit is added (mixed)", async () => {
        const id = await emptyCart()
        await add(id, "th-a", 2)
        await add(id, "mk-b", 1)
        await add(id, "mk-b", 1)
        const { prices } = await settle(id, { "th-a": 38, "mk-b": 38 })
        expect(sortKeys(prices)).toEqual({ "mk-b": 38, "th-a": 38 })
      })

      it("does not discount other breweries or the excluded stout", async () => {
        const id = await emptyCart()
        await add(id, "tt-a", 2)
        await add(id, "th-stout", 1)
        await add(id, "th-a", 2)
        await add(id, "mk-a", 2)
        const { prices } = await settle(id, {
          "tt-a": 30,
          "th-stout": 100,
          "th-a": 38,
          "mk-a": 38,
        })
        expect(sortKeys(prices)).toEqual({ "mk-a": 38, "th-a": 38, "th-stout": 100, "tt-a": 30 })
      })

      it("reverts to normal prices when quantity drops below 4", async () => {
        const id = await emptyCart()
        await add(id, "th-a", 2)
        await add(id, "th-b", 2)
        const full = await settle(id, { "th-a": 38, "th-b": 38 })
        expect(sortKeys(full.prices)).toEqual({ "th-a": 38, "th-b": 38 })

        const th = full.items.find((i) => i.variant.sku === "th-b")
        await updateLineItemInCartWorkflow(getContainer()).run({
          input: { cart_id: id, item_id: th.id, update: { quantity: 1 } } as any,
        })
        const after = await settle(id, { "th-a": 45, "th-b": 42 })
        expect(sortKeys(after.prices)).toEqual({ "th-a": 45, "th-b": 42 })
      })

      it("reverts to normal prices when a line is removed", async () => {
        const id = await emptyCart()
        await add(id, "th-a", 2)
        await add(id, "mk-a", 2)
        const full = await settle(id, { "th-a": 38, "mk-a": 38 })
        const mk = full.items.find((i) => i.variant.sku === "mk-a")
        await deleteLineItemsWorkflow(getContainer()).run({
          input: { cart_id: id, ids: [mk.id] } as any,
        })
        const after = await settle(id, { "th-a": 45 })
        expect(sortKeys(after.prices)).toEqual({ "th-a": 45 })
      })
    })
  },
})
