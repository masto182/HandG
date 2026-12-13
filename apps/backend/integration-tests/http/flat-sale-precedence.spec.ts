import { medusaIntegrationTestRunner } from "@medusajs/test-utils"
import { Modules } from "@medusajs/framework/utils"
import { createPriceListsWorkflow, createProductsWorkflow } from "@medusajs/medusa/core-flows"

jest.setTimeout(120_000)

medusaIntegrationTestRunner({
  disableAutoTeardown: true,
  testSuite: ({ getContainer }) => {
    describe("flat 38 sale price list precedence", () => {
      const v: Record<string, string> = {}
      const mk = async (handle: string, price: number) => {
        const { result } = await createProductsWorkflow(getContainer()).run({
          input: {
            products: [
              {
                title: handle,
                handle,
                status: "published",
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
        v[handle] = (result as any)[0].variants[0].id
      }
      const list = (title: string, variant: string, amount: number, extra: any = {}) =>
        createPriceListsWorkflow(getContainer()).run({
          input: {
            price_lists_data: [
              {
                title,
                description: title,
                type: "sale",
                status: "active",
                prices: [{ variant_id: variants(variant), currency_code: "aud", amount }],
                ...extra,
              },
            ],
          } as any,
        })
      const variants = (h: string) => v[h]

      const priceFor = async (handle: string) => {
        const container = getContainer()
        const query = container.resolve("query") as any
        const { data } = await query.graph({
          entity: "product_variant_price_set",
          fields: ["price_set_id"],
          filters: { variant_id: v[handle] },
        })
        const pricing = container.resolve(Modules.PRICING) as any
        const [r] = await pricing.calculatePrices(
          { id: [data[0].price_set_id] },
          { context: { currency_code: "aud", quantity: 1 } }
        )
        return Number(r.calculated_amount)
      }

      beforeAll(async () => {
        await mk("base-only", 45)
        await mk("has-sale-40", 45)
        await mk("has-sale-35", 45)
        await list("existing-40", "has-sale-40", 40)
        await list("existing-35", "has-sale-35", 35)
        await list("flat-38-a", "base-only", 38)
        await list("flat-38-b", "has-sale-40", 38)
        await list("flat-38-c", "has-sale-35", 38)
      })

      it("base 45 -> 38", async () => expect(await priceFor("base-only")).toBe(38))
      it("existing sale 40 + new 38 -> 38", async () =>
        expect(await priceFor("has-sale-40")).toBe(38))
      it("existing sale 35 + new 38 -> report", async () => {
        console.log("[PREC35]", await priceFor("has-sale-35"))
      })
    })
  },
})
