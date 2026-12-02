"use client"

import React, { useEffect, useActionState } from "react"

import Input from "@modules/common/components/input"

import AccountInfo from "../account-info"
import { HttpTypes } from "@medusajs/types"
import { updateSocialHandles } from "@lib/data/customer"

type Props = {
  customer: HttpTypes.StoreCustomer
  field: "instagram" | "untappd_id"
  label: string
  help: string
  testId: string
}

const ProfileHandle: React.FC<Props> = ({
  customer,
  field,
  label,
  help,
  testId,
}) => {
  const [successState, setSuccessState] = React.useState(false)
  const current = ((customer.metadata ?? {}) as Record<string, string | null>)[
    field
  ]

  const submit = async (
    _currentState: Record<string, unknown>,
    formData: FormData,
  ) => {
    try {
      await updateSocialHandles({
        [field]: (formData.get(field) as string) || "",
      } as { instagram: string } | { untappd_id: string })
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

  return (
    <form action={formAction} className="w-full">
      <AccountInfo
        label={label}
        currentInfo={current ? current : "Not set"}
        isSuccess={successState}
        isError={!!state.error}
        errorMessage={state.error || undefined}
        clearState={() => setSuccessState(false)}
        data-testid={testId}
      >
        <div className="grid grid-cols-1 gap-y-2">
          <Input
            label={label}
            name={field}
            defaultValue={current ?? ""}
            data-testid={`${testId}-input`}
          />
          <p className="text-xs text-on-surface-variant">{help}</p>
        </div>
      </AccountInfo>
    </form>
  )
}

export default ProfileHandle
