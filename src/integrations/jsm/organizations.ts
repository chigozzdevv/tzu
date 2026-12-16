import { route } from '@forge/api'
import { z } from 'zod'
import { caller } from '@/integrations/identity'
import { verifyProject } from '@/integrations/jira/projects'
import { pages, read } from '@/integrations/request'
import { ReviewError } from '@/server/errors'
import type { Output } from '@/shared/invoke'
import type { Scope } from '@/shared/review'

const id = z.string().regex(/^\d{1,32}$/)
const desk = z.object({ id, projectKey: z.string() })
const org = z.object({ id, name: z.string().trim().min(1).max(100) })
const fields = z.array(
  z.object({
    id: z.string(),
    schema: z.object({ custom: z.string().optional() }).nullish(),
  }),
)
async function directory<T extends z.ZodType>(item: T, get: (start: number) => Promise<unknown>) {
  const schema = z.object({ start: z.int(), isLastPage: z.boolean(), values: z.array(item) })
  return pages<z.output<T>>(async (start) => {
    const page = schema.parse(await get(start))
    if (page.start !== start) throw new ReviewError('The Jira directory changed. Try again.')
    return { items: page.values, last: page.isLastPage }
  })
}

// Project keys and service desk IDs are different. Bind the directory to the
// caller's visible Jira project and identify the field by type, never by label.
export async function projectOrganizations(project: string): Promise<Output<'organizations'>> {
  try {
    await verifyProject(project)
    const [desks, catalog] = await Promise.all([
      directory(desk, (start) =>
        read(() =>
          caller().requestJira(route`/rest/servicedeskapi/servicedesk?start=${start}&limit=100`),
        ),
      ),
      read(() => caller().requestJira(route`/rest/api/3/field`)),
    ])
    const matches = desks.filter((d) => d.projectKey === project)
    const candidates = fields
      .parse(catalog)
      .filter(
        (f) =>
          /^customfield_\d+$/.test(f.id) &&
          f.schema?.custom === 'com.atlassian.servicedesk:sd-customer-organizations',
      )
    const field = candidates[0]?.id
    const serviceDesk = matches[0]?.id
    if (!serviceDesk || matches.length !== 1 || !field || candidates.length !== 1) return null
    const organizations = await directory(org, (start) =>
      read(() =>
        caller().requestJira(
          route`/rest/servicedeskapi/servicedesk/${serviceDesk}/organization?start=${start}&limit=100`,
        ),
      ),
    )
    if (new Set(organizations.map((o) => o.id)).size !== organizations.length) return null
    return { field, organizations: organizations.sort((a, b) => a.name.localeCompare(b.name)) }
  } catch (error) {
    // Non-agents can still use an explicitly chosen project or custom field.
    if (error instanceof ReviewError && error.code === 'forbidden') return null
    throw error
  }
}

export async function verifyOrganization(scope: Scope) {
  if (!scope.organization) return
  const directory = await projectOrganizations(scope.project)
  if (
    directory?.field !== scope.customerField ||
    !directory.organizations.some((o) => o.id === scope.organization && o.name === scope.customer)
  )
    throw new ReviewError(
      'Recheck the customer organization and your Jira access before continuing.',
    )
}
