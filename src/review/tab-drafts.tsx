import { createContext, type ReactNode, useContext, useState } from 'react'

type Field = 'work' | 'requests' | 'offer' | 'decision'
type Drafts = Partial<Record<Field, { scope: string; value: object }>>
type Update = (previous: Drafts) => Drafts
const Context = createContext<{ drafts: Drafts; update: (change: Update) => void } | null>(null)

export function TabDrafts({ children }: { children: ReactNode }) {
  const [drafts, update] = useState<Drafts>({})
  return <Context.Provider value={{ drafts, update }}>{children}</Context.Provider>
}

// Only the open review owns drafts. Approval and activation controls stay local to their panel.
export function useTabDraft<T extends object>(field: Field, scope: string, initial: T) {
  const shared = useContext(Context)
  const [local, updateLocal] = useState<Drafts>({})
  const read = (drafts: Drafts) => {
    const saved = drafts[field]
    return saved?.scope === scope ? (saved.value as T) : initial
  }
  const patch = (changes: Partial<T>) => {
    const update = shared?.update ?? updateLocal
    update((prev) => ({ ...prev, [field]: { scope, value: { ...read(prev), ...changes } } }))
  }
  return [read(shared?.drafts ?? local), patch] as const
}
