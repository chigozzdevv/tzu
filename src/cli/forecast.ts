import { createHash } from 'node:crypto'
import { readFile } from 'node:fs/promises'
import { dailyFile, evaluate, helpDesk } from '@/forecast/evaluation'

export async function main(args: string[]) {
  const [path, detail] = args
  if (!path || (detail && detail !== '--detail'))
    throw new Error('Run npm run forecast:check -- file.csv [--detail]')
  const file = await readFile(path)
  const published =
    createHash('sha256').update(file).digest('hex') ===
    '31024fa6da0a35578643d50f2bea6e90d5ce97628b64851e271b521f005eef1c'
  const lines = file
    .toString('utf8')
    .replace(/^\uFEFF/, '')
    .trimEnd()
    .split(/\r?\n/)
  const { folds, ...metrics } = evaluate(published ? helpDesk(lines) : dailyFile(lines))
  console.log(JSON.stringify({ ...metrics, ...(detail && { folds }) }, null, 2))
}
