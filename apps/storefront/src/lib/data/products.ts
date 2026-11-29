"use server"

import { sdk } from "@lib/config"
import { sortProducts } from "@lib/util/sort-products"
import { HttpTypes } from "@medusajs/types"
import { SortOptions } from "@modules/store/components/refinement-list/sort-products"
import { getAuthHeaders, getCacheOptions } from "./cookies"
import { getRegion, retrieveRegion } from "./regions"
import { hydrateInventoryQuantity } from "./inventory"
import { hydrateProductBreweries } from "./breweries-hydrate"

export const listProducts = async ({
  pageParam = 1,
  queryParams,
  countryCode,
  regionId,
}: {
  pageParam?: number
  queryParams?: HttpTypes.FindParams & HttpTypes.StoreProductListParams
  countryCode?: string
  regionId?: string
}): Promise<{
  response: { products: HttpTypes.StoreProduct[]; count: number }
  nextPage: number | null
  queryParams?: HttpTypes.FindParams & HttpTypes.StoreProductListParams
}> => {
  if (!countryCode && !regionId) {
    throw new Error("Country code or region ID is required")
  }

  const limit = queryParams?.limit || 12
  const _pageParam = Math.max(pageParam, 1)
  const offset = _pageParam === 1 ? 0 : (_pageParam - 1) * limit

  let region: HttpTypes.StoreRegion | undefined | null

  if (countryCode) {
    region = await getRegion(countryCode)
  } else {
    region = await retrieveRegion(regionId!)
  }

  if (!region) {
    return {
      response: { products: [], count: 0 },
      nextPage: null,
    }
  }

  const headers = {
    ...(await getAuthHeaders()),
  }

  const next = {
    ...(await getCacheOptions("products")),
  }

  return sdk.client
    .fetch<{ products: HttpTypes.StoreProduct[]; count: number }>(
      `/store/products`,
      {
        method: "GET",
        query: {
          limit,
          offset,
          region_id: region?.id,
          // NOTE: `+variants.inventory_quantity` removed because Medusa
          // 2.15.2 throws "Entity 'Product' does not have property ''" on the
          // /store/products list endpoint when that virtual field is requested.
          // We hydrate inventory_quantity below via /store/inventory/by-variant-ids.
          fields: "*variants.calculated_price,*variants.images,+metadata,+tags",
          ...queryParams,
        },
        headers,
        next,
      },
    )
    .then(async ({ products, count }) => {
      // Hide future-dated drops from every storefront surface (list + PDP).
      // A product whose metadata.release_at is in the future has not yet
      // become part of the catalog — anonymous, member, and VIP all see
      // nothing. Per-tier countdowns kick in only AFTER release_at.
      const now = Date.now()
      const visible = products.filter((p) => {
        const r = (p as any).metadata?.release_at
        if (!r) return true
        const t = new Date(r).getTime()
        return Number.isFinite(t) ? t <= now : true
      })
      const hiddenCount = products.length - visible.length
      const visibleCount = Math.max(visible.length, count - hiddenCount)
      const hasMore = count > offset + limit

      const hydrated = (await hydrateInventoryQuantity(
        visible as unknown as Parameters<typeof hydrateInventoryQuantity>[0],
      )) as unknown as HttpTypes.StoreProduct[]
      await hydrateProductBreweries(hydrated as any)
      const nextPage = hasMore ? _pageParam + 1 : null

      return {
        response: {
          products: hydrated,
          count: visibleCount,
        },
        nextPage: nextPage,
        queryParams,
      }
    })
}

const ALL_PRODUCTS_PAGE_SIZE = 300
const ALL_PRODUCTS_MAX_PAGES = 5
const IDS_CHUNK_SIZE = 100

/**
 * Fetches every visible product (newest first by default), not just one page.
 * Requests a single page of 300 and only follows `nextPage` if the catalogue
 * is larger. Dedupes by id because offset paging over equal `created_at`
 * values is not guaranteed stable across pages.
 */
export const listAllProducts = async ({
  queryParams,
  countryCode,
  regionId,
}: {
  queryParams?: HttpTypes.FindParams & HttpTypes.StoreProductListParams
  countryCode?: string
  regionId?: string
}): Promise<{ products: HttpTypes.StoreProduct[]; count: number }> => {
  const params = {
    order: "-created_at",
    ...queryParams,
    limit: ALL_PRODUCTS_PAGE_SIZE,
  }

  const seen = new Set<string>()
  const all: HttpTypes.StoreProduct[] = []
  let count = 0
  let page: number | null = 1

  for (let i = 0; page !== null && i < ALL_PRODUCTS_MAX_PAGES; i++) {
    let res: Awaited<ReturnType<typeof listProducts>>
    try {
      res = await listProducts({
        pageParam: page,
        queryParams: params,
        countryCode,
        regionId,
      })
    } catch (err) {
      if (i === 0) throw err
      console.error("listAllProducts: page", page, "failed", err)
      break
    }
    count = res.response.count
    for (const p of res.response.products) {
      if (seen.has(p.id)) continue
      seen.add(p.id)
      all.push(p)
    }
    page = res.nextPage
  }

  if (page !== null) {
    console.error(
      `listAllProducts: stopped at ${all.length} products; more remain (page cap ${ALL_PRODUCTS_MAX_PAGES})`,
    )
  }

  return { products: all, count: Math.max(count, all.length) }
}

/**
 * Fetches products for an explicit id list in chunks (keeps the query string
 * and `limit` bounded) and returns them in the requested id order.
 */
export const listProductsByIds = async ({
  ids,
  countryCode,
  queryParams,
}: {
  ids: string[]
  countryCode: string
  queryParams?: HttpTypes.FindParams & HttpTypes.StoreProductListParams
}): Promise<HttpTypes.StoreProduct[]> => {
  if (!ids.length) return []

  const chunks: string[][] = []
  for (let i = 0; i < ids.length; i += IDS_CHUNK_SIZE) {
    chunks.push(ids.slice(i, i + IDS_CHUNK_SIZE))
  }

  const results = await Promise.all(
    chunks.map((chunk) =>
      listProducts({
        pageParam: 1,
        queryParams: { ...queryParams, id: chunk, limit: chunk.length },
        countryCode,
      }).then(({ response }) => response.products),
    ),
  )

  const byId = new Map<string, HttpTypes.StoreProduct>()
  for (const p of results.flat()) byId.set(p.id, p)
  return ids
    .map((id) => byId.get(id))
    .filter(Boolean) as HttpTypes.StoreProduct[]
}

/**
 * Loads every matching product, sorts them by the sortBy parameter, then
 * returns the requested page. Sorting happens in memory, so it covers the
 * whole result set rather than the first N rows.
 */
export const listProductsWithSort = async ({
  page = 0,
  queryParams,
  sortBy = "created_at",
  countryCode,
}: {
  page?: number
  queryParams?: HttpTypes.FindParams & HttpTypes.StoreProductParams
  sortBy?: SortOptions
  countryCode: string
}): Promise<{
  response: { products: HttpTypes.StoreProduct[]; count: number }
  nextPage: number | null
  queryParams?: HttpTypes.FindParams & HttpTypes.StoreProductParams
}> => {
  const limit = queryParams?.limit || 12

  const { products, count } = await listAllProducts({
    queryParams,
    countryCode,
  })

  const sortedProducts = sortProducts(products, sortBy)

  const pageParam = (page - 1) * limit

  const nextPage = count > pageParam + limit ? pageParam + limit : null

  const paginatedProducts = sortedProducts.slice(pageParam, pageParam + limit)

  return {
    response: {
      products: paginatedProducts,
      count,
    },
    nextPage,
    queryParams,
  }
}
