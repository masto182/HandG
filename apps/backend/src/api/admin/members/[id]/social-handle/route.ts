import { AuthenticatedMedusaRequest, MedusaResponse } from "@medusajs/framework/http"
import { Modules } from "@medusajs/framework/utils"
import { VIP_SCORE_MODULE } from "../../../../../modules/vip-score"
import { SOCIAL_HANDLE_POINTS } from "../../../../../modules/vip-score/service"
import evaluateVipProgressionWorkflow from "../../../../../workflows/evaluate-vip-progression"

const PLATFORMS = ["instagram", "untappd"] as const

export async function POST(req: AuthenticatedMedusaRequest, res: MedusaResponse) {
  const { id } = req.params
  const { platform, valid } = (req.body ?? {}) as { platform?: unknown; valid?: unknown }

  if (!PLATFORMS.includes(platform as (typeof PLATFORMS)[number])) {
    return res.status(400).json({ message: "platform must be instagram or untappd" })
  }
  if (typeof valid !== "boolean") {
    return res.status(400).json({ message: "valid must be true or false" })
  }

  const customerService = req.scope.resolve(Modules.CUSTOMER) as any
  const vipScoreService = req.scope.resolve(VIP_SCORE_MODULE) as any

  const customer = await customerService.retrieveCustomer(id, { select: ["id", "metadata"] })
  const metadata: Record<string, any> = { ...(customer.metadata ?? {}) }
  const flags: Record<string, string> = { ...(metadata.social_flags ?? {}) }
  const handle = platform === "instagram" ? metadata.instagram : metadata.untappd_id

  if (valid) {
    delete flags[platform as string]
  } else {
    flags[platform as string] = "invalid"
  }
  metadata.social_flags = flags
  await customerService.updateCustomers(id, { metadata })

  const target = valid && handle ? SOCIAL_HANDLE_POINTS : 0
  const delta = await vipScoreService.syncSocialHandlePoints(id, platform, target)
  if (delta !== 0) {
    await evaluateVipProgressionWorkflow(req.scope).run({ input: { customer_id: id } })
  }

  res.json({ platform, valid, points_delta: delta, social_flags: flags })
}
