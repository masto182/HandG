import VipScoreModuleService, { SOCIAL_HANDLE_POINTS } from "../../modules/vip-score/service"

type Ev = { reference_id: string; points: number; type: string }

function makeCtx(initial: Ev[] = []) {
  const events: Ev[] = [...initial]
  const ctx: any = {
    events,
    lifetimeUpdates: 0,
    listVipEvents: async ({ type }: { type: string }) => events.filter((e) => e.type === type),
    createVipEvents: async (e: Ev) => {
      events.push(e)
    },
    updateLifetimePoints: async () => {
      ctx.lifetimeUpdates++
    },
  }
  return ctx
}

const sync = (ctx: any, platform: string, target: number) =>
  (VipScoreModuleService.prototype as any).syncSocialHandlePoints.call(
    ctx,
    "cus_1",
    platform,
    target
  ) as Promise<number>

describe("syncSocialHandlePoints", () => {
  it("awards points once and is idempotent", async () => {
    const ctx = makeCtx()
    expect(await sync(ctx, "instagram", SOCIAL_HANDLE_POINTS)).toBe(SOCIAL_HANDLE_POINTS)
    expect(await sync(ctx, "instagram", SOCIAL_HANDLE_POINTS)).toBe(0)
    expect(ctx.events).toHaveLength(1)
    expect(ctx.lifetimeUpdates).toBe(1)
  })

  it("tracks each platform separately", async () => {
    const ctx = makeCtx()
    await sync(ctx, "instagram", SOCIAL_HANDLE_POINTS)
    expect(await sync(ctx, "untappd", SOCIAL_HANDLE_POINTS)).toBe(SOCIAL_HANDLE_POINTS)
    expect(ctx.events.reduce((s: number, e: Ev) => s + e.points, 0)).toBe(2 * SOCIAL_HANDLE_POINTS)
  })

  it("reverses points when marked invalid and restores when valid again", async () => {
    const ctx = makeCtx()
    await sync(ctx, "instagram", SOCIAL_HANDLE_POINTS)
    expect(await sync(ctx, "instagram", 0)).toBe(-SOCIAL_HANDLE_POINTS)
    expect(await sync(ctx, "instagram", 0)).toBe(0)
    expect(await sync(ctx, "instagram", SOCIAL_HANDLE_POINTS)).toBe(SOCIAL_HANDLE_POINTS)
    expect(ctx.events.reduce((s: number, e: Ev) => s + e.points, 0)).toBe(SOCIAL_HANDLE_POINTS)
  })

  it("does not touch another platform's points when reversing", async () => {
    const ctx = makeCtx()
    await sync(ctx, "instagram", SOCIAL_HANDLE_POINTS)
    await sync(ctx, "untappd", SOCIAL_HANDLE_POINTS)
    await sync(ctx, "instagram", 0)
    expect(ctx.events.reduce((s: number, e: Ev) => s + e.points, 0)).toBe(SOCIAL_HANDLE_POINTS)
  })

  it("never goes negative when invalid before any award", async () => {
    const ctx = makeCtx()
    expect(await sync(ctx, "instagram", 0)).toBe(0)
    expect(ctx.events).toHaveLength(0)
  })
})
