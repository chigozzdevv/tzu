import type { AsyncEvent } from '@forge/events'
import { calculate, type Job } from '@/jobs/replay'

export async function handler(event: AsyncEvent<Job>) {
  await calculate(event.body)
}
