jest.mock("@lib/config", () => ({
  sdk: { client: { fetch: jest.fn() } },
}))
jest.mock("./cookies", () => ({
  getAuthHeaders: async () => ({}),
  getCacheOptions: async () => ({}),
}))
jest.mock("./regions", () => ({
  getRegion: async () => ({ id: "reg_1" }),
  retrieveRegion: async () => ({ id: "reg_1" }),
}))
jest.mock("./inventory", () => ({
  hydrateInventoryQuantity: async (p: unknown[]) => p,
}))
jest.mock("./breweries-hydrate", () => ({
  hydrateProductBreweries: async () => undefined,
}))
jest.mock("@lib/util/sort-products", () => ({
  sortProducts: (products: any[]) =>
    [...products].sort(
      (a, b) =>
        new Date(b.created_at).getTime() - new Date(a.created_at).getTime(),
    ),
}))

import { sdk } from "@lib/config"
import {
  listAllProducts,
  listProducts,
  listProductsByIds,
  listProductsWithSort,
} from "./products"

const mockFetch = sdk.client.fetch as jest.MockedFunction<
  typeof sdk.client.fetch
>

const mk = (id: string, extra: Record<string, unknown> = {}) =>
  ({ id, handle: id, created_at: "2026-11-01T00:00:00Z", ...extra }) as any

const queryOf = (callIndex: number) =>
  (mockFetch.mock.calls[callIndex][1] as any).query

describe("lib/data/products", () => {
  beforeEach(() => mockFetch.mockReset())

  describe("listProducts nextPage", () => {
    it("uses the raw count so hidden future-dated items do not hide page 2", async () => {
      const future = new Date(Date.now() + 86_400_000).toISOString()
      mockFetch.mockResolvedValueOnce({
        products: [
          mk("a"),
          mk("b", { metadata: { release_at: future } }),
          mk("c"),
        ],
        count: 4,
      } as any)
      const res = await listProducts({
        countryCode: "au",
        queryParams: { limit: 3 },
      })
      expect(res.response.products.map((p) => p.id)).toEqual(["a", "c"])
      expect(res.nextPage).toBe(2)
    })

    it("returns null nextPage when everything fits", async () => {
      mockFetch.mockResolvedValueOnce({
        products: [mk("a"), mk("b")],
        count: 2,
      } as any)
      const res = await listProducts({
        countryCode: "au",
        queryParams: { limit: 3 },
      })
      expect(res.nextPage).toBeNull()
    })
  })

  describe("listAllProducts", () => {
    it("fetches everything in one request, newest first", async () => {
      mockFetch.mockResolvedValueOnce({
        products: [mk("a"), mk("b"), mk("c")],
        count: 3,
      } as any)
      const res = await listAllProducts({ countryCode: "au" })
      expect(res.products.map((p) => p.id)).toEqual(["a", "b", "c"])
      expect(res.count).toBe(3)
      expect(mockFetch).toHaveBeenCalledTimes(1)
      expect(queryOf(0)).toMatchObject({ limit: 300, order: "-created_at" })
    })

    it("lets the caller override order but never the limit", async () => {
      mockFetch.mockResolvedValueOnce({ products: [mk("a")], count: 1 } as any)
      await listAllProducts({
        countryCode: "au",
        queryParams: { order: "title", limit: 5 },
      })
      expect(queryOf(0)).toMatchObject({ limit: 300, order: "title" })
    })

    it("follows pages when the catalogue exceeds one page and dedupes by id", async () => {
      const first = Array.from({ length: 300 }, (_, i) => mk(`p${i}`))
      const second = [mk("p299"), mk("p300"), mk("p301")]
      mockFetch
        .mockResolvedValueOnce({ products: first, count: 302 } as any)
        .mockResolvedValueOnce({ products: second, count: 302 } as any)
      const res = await listAllProducts({ countryCode: "au" })
      expect(res.products).toHaveLength(302)
      expect(new Set(res.products.map((p) => p.id)).size).toBe(302)
      expect(queryOf(1).offset).toBe(300)
    })

    it("still pages when hidden future items would shrink the count", async () => {
      const future = new Date(Date.now() + 86_400_000).toISOString()
      const first = Array.from({ length: 300 }, (_, i) =>
        mk(`p${i}`, i < 5 ? { metadata: { release_at: future } } : {}),
      )
      mockFetch
        .mockResolvedValueOnce({ products: first, count: 303 } as any)
        .mockResolvedValueOnce({
          products: [mk("x1"), mk("x2"), mk("x3")],
          count: 303,
        } as any)
      const res = await listAllProducts({ countryCode: "au" })
      expect(mockFetch).toHaveBeenCalledTimes(2)
      expect(res.products).toHaveLength(295 + 3)
    })

    it("returns partial results when a later page fails", async () => {
      const spy = jest.spyOn(console, "error").mockImplementation(() => {})
      mockFetch
        .mockResolvedValueOnce({
          products: Array.from({ length: 300 }, (_, i) => mk(`p${i}`)),
          count: 400,
        } as any)
        .mockRejectedValueOnce(new Error("boom"))
      const res = await listAllProducts({ countryCode: "au" })
      expect(res.products).toHaveLength(300)
      spy.mockRestore()
    })

    it("throws when the first page fails", async () => {
      mockFetch.mockRejectedValueOnce(new Error("down"))
      await expect(listAllProducts({ countryCode: "au" })).rejects.toThrow(
        "down",
      )
    })

    it("stops at the page cap", async () => {
      const spy = jest.spyOn(console, "error").mockImplementation(() => {})
      let n = 0
      mockFetch.mockImplementation(async () => ({
        products: Array.from({ length: 300 }, () => mk(`u${n++}`)),
        count: 100_000,
      })) as any
      await listAllProducts({ countryCode: "au" })
      expect(mockFetch).toHaveBeenCalledTimes(5)
      spy.mockRestore()
    })
  })

  describe("listProductsByIds", () => {
    it("returns [] for no ids without calling the API", async () => {
      expect(await listProductsByIds({ ids: [], countryCode: "au" })).toEqual(
        [],
      )
      expect(mockFetch).not.toHaveBeenCalled()
    })

    it("chunks ids by 100 and preserves requested order", async () => {
      const ids = Array.from({ length: 150 }, (_, i) => `p${i}`)
      mockFetch.mockImplementation(async (_url: any, opts: any) => {
        const chunk: string[] = opts.query.id
        return { products: [...chunk].reverse().map((id) => mk(id)), count: 0 }
      }) as any
      const res = await listProductsByIds({ ids, countryCode: "au" })
      expect(mockFetch).toHaveBeenCalledTimes(2)
      expect(res.map((p) => p.id)).toEqual(ids)
    })
  })

  describe("listProductsWithSort", () => {
    it("sorts across the whole catalogue, not just the first 100", async () => {
      const products = Array.from({ length: 150 }, (_, i) =>
        mk(`p${i}`, {
          created_at: new Date(Date.UTC(2026, 0, 1 + i)).toISOString(),
        }),
      )
      mockFetch.mockResolvedValueOnce({ products, count: 150 } as any)
      const res = await listProductsWithSort({
        page: 1,
        queryParams: { limit: 12 },
        sortBy: "created_at",
        countryCode: "au",
      })
      expect(res.response.count).toBe(150)
      expect(res.response.products).toHaveLength(12)
      expect(res.response.products[0].id).toBe("p149")
    })
  })
})
