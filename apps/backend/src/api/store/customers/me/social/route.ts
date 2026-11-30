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

  const instagram = isBlank(body.instagram) ? null : normalizeInstagram(body.instagram)
  const untappd = isBlank(body.untappd_id) ? null : normalizeUntappd(body.untappd_id)

  if (!isBlank(body.instagram) && !instagram) {
    return res.status(400).json({ message: "Invalid Instagram handle" })
  }
  if (!isBlank(body.untappd_id) && !untappd) {
    return res.status(400).json({ message: "Invalid Untappd username" })
  }

  const customerService = req.scope.resolve(Modules.CUSTOMER) as any
  const existing = await customerService.retrieveCustomer(customerId)

  const metadata = {
    ...(existing.metadata ?? {}),
    instagram,
    untappd_id: untappd,
  }
  await customerService.updateCustomers(customerId, { metadata })
  await awardSocialHandlePoints(req.scope, customerId, metadata)

  res.json({ instagram, untappd_id: untappd })
}
