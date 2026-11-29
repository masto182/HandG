import { AuthenticatedMedusaRequest, MedusaResponse } from "@medusajs/framework/http"
import { Modules } from "@medusajs/framework/utils"
import { VIP_SCORE_MODULE } from "../../../../../modules/vip-score"
import { withVipTierLock } from "../../../../../lib/vip-tier-lock"
import { VIP_TIERS_ORDERED, type VipTier } from "../../../../../workflows/constants/vip-tiers"
import { decideProgression } from "../../../../../workflows/steps/evaluate-vip-progression"

const FLOOR_TIERS: readonly string[] = VIP_TIERS_ORDERED.filter((t) => t !== "approved")

export async function POST(req: AuthenticatedMedusaRequest, res: MedusaResponse) {
  const { id } = req.params
  const body = (req.body ?? {}) as { min_tier?: unknown }

  if (!("min_tier" in body)) {
    return res.status(400).json({ message: "min_tier is required (vip1..vip5 or null)" })
  }
  const minTier = body.min_tier
  if (minTier !== null && !FLOOR_TIERS.includes(minTier as VipTier)) {
    return res.status(400).json({ message: "min_tier must be one of vip1..vip5 or null" })
  }

  const vipScoreService = req.scope.resolve(VIP_SCORE_MODULE) as any
  const customerModule = req.scope.resolve(Modules.CUSTOMER) as any

  const result = await withVipTierLock(req.scope, id, async () => {
    const [score] = await vipScoreService.listVipScores({ customer_id: id })
    if (!score) return null

    await vipScoreService.updateVipScores({ id: score.id, min_tier: minTier })

    const decision = decideProgression(
      score.current_tier as VipTier,
      Number(score.vip_score) || 0,
      minTier as string | null
    )
    if (decision.action === "noop") {
      return { current_tier: score.current_tier, min_tier: minTier, applied: false }
    }

    const groups = await customerModule.listCustomerGroups({})
    const oldGroup = groups.find((g: any) => g.name === decision.previousTier)
    const newGroup = groups.find((g: any) => g.name === decision.newTier)
    if (oldGroup) {
      await customerModule.removeCustomerFromGroup({
        customer_id: id,
        customer_group_id: oldGroup.id,
      })
    }
    if (newGroup) {
      await customerModule.addCustomerToGroup({
        customer_id: id,
        customer_group_id: newGroup.id,
      })
    }
    await vipScoreService.updateVipScores({
      id: score.id,
      current_tier: decision.newTier,
      tier_achieved_at: new Date(),
      pending_demotion: false,
      demotion_warning_at: null,
    })
    return { current_tier: decision.newTier, min_tier: minTier, applied: true }
  })

  if (!result) {
    return res.status(404).json({ message: "No VIP score record for this member" })
  }
  res.json(result)
}
