"use client"

import React, { useEffect, useActionState } from "react"

import Input from "@modules/common/components/input"

import AccountInfo from "../account-info"
import { HttpTypes } from "@medusajs/types"
import { updateSocialHandles } from "@lib/data/customer"

type Props = {
  customer: HttpTypes.StoreCustomer
}

const ProfileSocial: React.FC<Props> = ({ customer }) => {
  const [successState, setSuccessState] = React.useState(false)
  const md = (customer.metadata ?? {}) as Record<string, string | null>

  const submit = async (
    _currentState: Record<string, unknown>,
    formData: FormData,
  ) => {
    try {
      await updateSocialHandles({
        instagram: (formData.get("instagram") as string) || "",
        untappd_id: (formData.get("untappd_id") as string) || "",
      })
      return { success: true, error: null }
    } catch (error) {
      return { success: false, error: String(error) }
    }
  }

  const [state, formAction] = useActionState(submit, {
    error: null as string | null,
    success: false,
  })

  useEffect(() => {
    setSuccessState(state.success)
  }, [state])

  const current =
    [
      md.instagram ? `Instagram @${md.instagram}` : null,
      md.untappd_id ? `Untappd @${md.untappd_id}` : null,
    ]
      .filter(Boolean)
      .join(" · ") || "Not set"

  return (
    <form action={formAction} className="w-full">
      <AccountInfo
        label="Social"
        currentInfo={current}
        isSuccess={successState}
        isError={!!state.error}
        errorMessage={state.error || undefined}
        clearState={() => setSuccessState(false)}
        data-testid="account-social-editor"
      >
        <div className="grid grid-cols-1 gap-y-2">
          <Input
            label="Instagram handle"
            name="instagram"
            defaultValue={md.instagram ?? ""}
            data-testid="instagram-input"
          />
          <Input
            label="Untappd username"
            name="untappd_id"
            defaultValue={md.untappd_id ?? ""}
            data-testid="untappd-input"
          />
        </div>
      </AccountInfo>
    </form>
  )
}

export default ProfileSocial
