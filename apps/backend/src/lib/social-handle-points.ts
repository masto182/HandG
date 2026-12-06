import type { MedusaContainer } from "@medusajs/framework/types"
import { VIP_SCORE_MODULE } from "../modules/vip-score"
import { SOCIAL_HANDLE_POINTS } from "../modules/vip-score/service"
import evaluateVipProgressionWorkflow from "../workflows/evaluate-vip-progression"

export const SOCIAL_STEP_IDS = ["instagram_handle", "untappd_handle"]

export function socialStepsCompleted(metadata: Record<string, any> | null): string[] {
  const flags = (metadata?.social_flags ?? {}) as Record<string, string>
  const steps: string[] = []
  if (metadata?.instagram && flags.instagram !== "invalid") steps.push("instagram_handle")
  if (metadata?.untappd_id && flags.untappd !== "invalid") steps.push("untappd_handle")
  return steps
}

export async function awardSocialHandlePoints(
  scope: MedusaContainer,
  customerId: string,
  metadata: Record<string, any> | null
): Promise<boolean> {
  const flags = (metadata?.social_flags ?? {}) as Record<string, string>
  const handles: [string, unknown][] = [
    ["instagram", metadata?.instagram],
    ["untappd", metadata?.untappd_id],
  ]
  const vipScoreService = scope.resolve(VIP_SCORE_MODULE) as any

  let changed = false
  for (const [platform, handle] of handles) {
    if (!handle || flags[platform] === "invalid") continue
    const delta = await vipScoreService.syncSocialHandlePoints(
      customerId,
      platform,
      SOCIAL_HANDLE_POINTS
    )
    if (delta !== 0) changed = true
  }

  if (changed) {
    await evaluateVipProgressionWorkflow(scope).run({
      input: { customer_id: customerId },
    })
  }
  return changed
}
