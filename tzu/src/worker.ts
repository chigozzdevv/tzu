import type { AsyncEvent } from '@forge/events'
import { type ForecastJob, runForecast } from '@/jobs/forecast'
import { calculate, type Job } from '@/jobs/replay'

export async function handler(event: AsyncEvent<Job | ForecastJob>) {
  if ('kind' in event.body) return runForecast(event.body)
  await calculate(event.body)
}
