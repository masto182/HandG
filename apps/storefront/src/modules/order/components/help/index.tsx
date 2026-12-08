import { Heading } from "@modules/common/components/ui"
import React from "react"

type HelpProps = {
  email?: string
}

const Help = ({ email = "hello@hopsandglory.au" }: HelpProps) => {
  return (
    <div className="mt-6">
      <Heading className="text-base-semi">Need help?</Heading>
      <div className="text-base-regular my-2">
        <ul className="gap-y-2 flex flex-col">
          <li>
            <a href={`mailto:${email}`}>Contact us</a>
          </li>
        </ul>
      </div>
    </div>
  )
}

export default Help
