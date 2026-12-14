import { createHash } from 'node:crypto'
import { readFile } from 'node:fs/promises'
import { archives, arrivals } from '@/cli/event-log'
import { dailyFile, evaluate, helpDesk } from '@/forecast/evaluation'

export async function main(args: string[]) {
  const [path, detail] = args
  if (!path || (detail && detail !== '--detail'))
    throw new Error('Run npm run forecast:check -- file.csv [--detail]')
  const file = await readFile(path)
  const hash = createHash('sha256').update(file).digest('hex')
  const archive = archives[hash]
  function csv() {
    if (file.includes(0))
      throw Error('Use normalized daily counts or an unmodified public benchmark file.')
    const lines = file
      .toString('utf8')
      .replace(/^\uFEFF/, '')
      .trimEnd()
      .split(/\r?\n/)
    return hash === '31024fa6da0a35578643d50f2bea6e90d5ce97628b64851e271b521f005eef1c'
      ? helpDesk(lines)
      : dailyFile(lines)
  }
  const { folds, ...metrics } = evaluate(archive ? await arrivals(file, archive) : csv())
  console.log(JSON.stringify({ ...metrics, ...(detail && { folds }) }, null, 2))
}
