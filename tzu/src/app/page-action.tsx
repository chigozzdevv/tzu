import { makeInvoke, router, view } from '@forge/bridge'
import ForgeReconciler, {
  Button,
  Heading,
  Spinner,
  Stack,
  Text,
  useProductContext,
} from '@forge/react'
import { useEffect, useState } from 'react'
import type { Bridge } from '@/shared/invoke'
import type { Source } from '@/shared/review'

const invoke = makeInvoke<Bridge>()
function PageAction() {
  const context = useProductContext()
  const page = context?.extension.content?.id
  const [source, setSource] = useState<Source>()
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)
  useEffect(() => {
    if (!page) return
    let active = true
    invoke('preview', { page })
      .then((response) => {
        if (active) {
          if (response.ok) setSource(response.data)
          else setError(response.message)
        }
      })
      .catch(() => setError('Unable to verify this published page.'))
    return () => {
      active = false
    }
  }, [page])
  async function open() {
    if (!source) return
    setBusy(true)
    try {
      const result = await invoke('create', { page: source.id, version: source.version })
      if (!result.ok) {
        setError(result.message)
        return
      }
      const { installation, review } = result.data
      await router.navigate(`/apps/${installation}/reviews/${review}`)
      await view.close()
    } catch {
      setError('Open Tzu Contracts from the app switcher and check For you.')
    } finally {
      setBusy(false)
    }
  }
  return (
    <Stack space="space.200">
      <Heading as="h2">Simulate with Tzu</Heading>
      {error ? (
        <Text>{error}</Text>
      ) : source ? (
        <>
          <Text>
            {source.title} · Confluence version {source.version}
          </Text>
          <Text>
            Start a private review of the published page. Your agreement and Jira settings stay
            unchanged.
          </Text>
          <Button appearance="primary" onClick={open} isDisabled={busy}>
            Start review
          </Button>
        </>
      ) : (
        <Spinner />
      )}
      <Button onClick={() => view.close()}>Cancel</Button>
    </Stack>
  )
}
ForgeReconciler.render(<PageAction />)
