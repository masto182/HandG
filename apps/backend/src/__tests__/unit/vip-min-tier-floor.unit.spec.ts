import { decideProgression } from "../../workflows/steps/evaluate-vip-progression"
import { decideDemotion } from "../../workflows/steps/apply-vip-demotion"
import { VIP_TIER_THRESHOLDS } from "../../workflows/constants/vip-tiers"

const NOW = new Date("2026-05-16T00:00:00Z")
const base = {
  thresholds: VIP_TIER_THRESHOLDS,
  graceDays: 30,
  now: NOW,
  vipScore: 0,
}
const longAgo = new Date(NOW.getTime() - 90 * 86400000)

describe("min_tier floor - progression", () => {
  it("lifts a member below the floor up to the floor", () => {
    expect(decideProgression("approved", 0, "vip3")).toEqual({
      action: "promote",
      newTier: "vip3",
      previousTier: "approved",
    })
  })

  it("higher earned tier wins over the floor", () => {
    expect(decideProgression("vip1", 700, "vip2")).toEqual({
      action: "promote",
      newTier: "vip4",
      previousTier: "vip1",
    })
  })

  it("noop when already at the floor", () => {
    expect(decideProgression("vip3", 0, "vip3")).toEqual({ action: "noop" })
  })

  it("null floor behaves as before", () => {
    expect(decideProgression("approved", 0, null)).toEqual({ action: "noop" })
    expect(decideProgression("approved", 100, null)).toEqual({
      action: "promote",
      newTier: "vip1",
      previousTier: "approved",
    })
  })
})

describe("min_tier floor - demotion", () => {
  it("floor held: expired grace at the floor does not demote", () => {
    expect(
      decideDemotion({
        ...base,
        currentTier: "vip3",
        pendingDemotion: false,
        demotionWarningAt: null,
        minTier: "vip3",
      })
    ).toEqual({ action: "noop" })
  })

  it("floor held: clears a pending demotion when at the floor", () => {
    expect(
      decideDemotion({
        ...base,
        currentTier: "vip3",
        pendingDemotion: true,
        demotionWarningAt: longAgo,
        minTier: "vip3",
      })
    ).toEqual({ action: "warning_cleared" })
  })

  it("demotes down to (not below) the floor", () => {
    expect(
      decideDemotion({
        ...base,
        currentTier: "vip4",
        pendingDemotion: true,
        demotionWarningAt: longAgo,
        minTier: "vip3",
      })
    ).toEqual({ action: "demoted", from: "vip4", to: "vip3" })
  })

  it("null floor unchanged", () => {
    expect(
      decideDemotion({
        ...base,
        currentTier: "vip2",
        pendingDemotion: true,
        demotionWarningAt: longAgo,
        minTier: null,
      })
    ).toEqual({ action: "demoted", from: "vip2", to: "vip1" })
  })
})
