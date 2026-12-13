import { useState } from 'react'
import { example, sandboxActions } from '@/samples/session'
import { Sandbox } from '@/ui/sandbox'
export function Sample({ back }: { back?: () => void }) {
  const [initial] = useState(() => example())
  return (
    <Sandbox
      initial={initial}
      actions={sandboxActions}
      back={back}
      title="Northwind renewal"
      sample
    />
  )
}
