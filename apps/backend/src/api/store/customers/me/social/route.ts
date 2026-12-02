import { AuthenticatedMedusaRequest, MedusaResponse } from "@medusajs/framework/http"
import { Modules } from "@medusajs/framework/utils"
import { awardSocialHandlePoints } from "../../../../../lib/social-handle-points"
import {
  isBlank,
  normalizeInstagram,
  normalizeUntappd,
} from "../../../../../lib/util/social-handles"

export async function POST(req: AuthenticatedMedusaRequest, res: MedusaResponse) {
  const customerId = req.auth_context.actor_id
  const body = (req.body ?? {}) as { instagram?: string; untappd_id?: string }

  const customerService = req.scope.resolve(Modules.CUSTOMER) as any
  const existing = await customerService.retrieveCustomer(customerId)
  const metadata: Record<string, any> = { ...(existing.metadata ?? {}) }

  if ("instagram" in body) {
    if (isBlank(body.instagram)) {
      metadata.instagram = null
    } else {
      const instagram = normalizeInstagram(body.instagram)
      if (!instagram) {
        return res.status(400).json({ message: "Invalid Instagram handle" })
      }
      metadata.instagram = instagram
    }
  }

  if ("untappd_id" in body) {
    if (isBlank(body.untappd_id)) {
      metadata.untappd_id = null
    } else {
      const untappd = normalizeUntappd(body.untappd_id)
      if (!untappd) {
        return res.status(400).json({ message: "Invalid Untappd username" })
      }
      metadata.untappd_id = untappd
    }
  }

  await customerService.updateCustomers(customerId, { metadata })
  await awardSocialHandlePoints(req.scope, customerId, metadata)

  res.json({
    instagram: metadata.instagram ?? null,
    untappd_id: metadata.untappd_id ?? null,
  })
}
