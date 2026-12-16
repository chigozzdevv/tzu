import {
  createPrivateKey,
  createPublicKey,
  generateKeyPairSync,
  type KeyObject,
  sign,
} from 'node:crypto'
import { mkdir, readFile, stat, writeFile } from 'node:fs/promises'
import { dirname } from 'node:path'
import { bitbucket } from '@/cli/bitbucket'
import { deputy } from '@/cli/deputy'
import { gusto } from '@/cli/gusto'
import { assert, type Call, credential, InputError } from '@/cli/provider'
import {
  delivery,
  type Pairing,
  pairing,
  type RepositoryData,
  type SourceData,
} from '@/shared/operations'

const publicKey = (key: KeyObject) => createPublicKey(key).export({ format: 'jwk' }).x
export function signed(
  data: SourceData | RepositoryData,
  config: Pairing,
  key: KeyObject,
  issued = Date.now(),
) {
  const { connection, review } = pairing.parse(config)
  assert(
    key.asymmetricKeyType === 'ed25519' && publicKey(key) === config.publicKey,
    'The signing key does not match this review.',
  )
  const payload = JSON.stringify(delivery.parse({ review, connection, issued, data }))
  const signature = sign(null, Buffer.from(payload), key).toString('base64url')
  return JSON.stringify({ payload, signature })
}
export async function send(
  data: SourceData | RepositoryData,
  config: Pairing,
  key: KeyObject,
  call: Call = fetch,
) {
  const body = signed(data, config, key)
  for (const delay of [0, 500, 1500]) {
    if (delay) await new Promise((resolve) => setTimeout(resolve, delay))
    const response = await call(config.endpoint, {
      method: 'POST',
      redirect: 'error',
      signal: AbortSignal.timeout(30000),
      headers: { 'Content-Type': 'application/json' },
      body,
    }).catch(() => undefined)
    if (!response || response.status === 429 || response.status >= 500) continue
    assert(
      response.status === 200 && (await response.json()).accepted === true,
      'Tzu did not accept these totals. Check the connection and clock.',
    )
    return
  }
  throw new InputError('Delivery could not be confirmed. Refresh totals before trying again.')
}
async function run(args: string[], env: NodeJS.ProcessEnv) {
  const [source, month, flag] = args
  const path = env.TZU_SIGNING_KEY ?? '.tzu/operations.pem'
  if (source === 'keygen' && args.length === 1) {
    await mkdir(dirname(path), { recursive: true, mode: 0o700 })
    const { privateKey } = generateKeyPairSync('ed25519')
    await writeFile(path, privateKey.export({ type: 'pkcs8', format: 'pem' }), {
      flag: 'wx',
      mode: 0o600,
    })
    console.log('Public key for Tzu', publicKey(privateKey))
    return
  }
  assert(
    source === 'bitbucket' || source === 'gusto' || source === 'roster' || source === 'timesheet',
    'Use keygen, bitbucket PROJECT [--send] or gusto|roster|timesheet YYYY-MM [--send].',
  )
  assert(
    month &&
      (source === 'bitbucket'
        ? /^[A-Z][A-Z0-9_]{0,30}$/.test(month)
        : /^20\d\d-(0[1-9]|1[0-2])$/.test(month)) &&
      (args.length === 2 || (args.length === 3 && flag === '--send')),
    'Use keygen, bitbucket PROJECT [--send] or gusto|roster|timesheet YYYY-MM [--send].',
  )
  let target: { config: Pairing; key: KeyObject } | undefined
  if (flag) {
    const code = credential(env.TZU_PAIRING, 'TZU_PAIRING')
    const config = pairing.parse(JSON.parse(Buffer.from(code, 'base64url').toString()))
    const permissions = await stat(path)
    assert(
      permissions.isFile() && (permissions.mode & 0o077) === 0,
      'Use a private signing key file (mode 600).',
    )
    const key = createPrivateKey(await readFile(path))
    assert(
      key.asymmetricKeyType === 'ed25519' && publicKey(key) === config.publicKey,
      'Check the key and connection code.',
    )
    target = { config, key }
  }
  const data =
    source === 'bitbucket'
      ? await bitbucket(month, env)
      : source === 'gusto'
        ? await gusto(month, env)
        : await deputy(source, month, env)
  if (!target) {
    console.log('Preview only', JSON.stringify(data))
    return
  }
  await send(data, target.config, target.key)
  console.log('Totals delivered for owner review.')
}
export async function main(args: string[]) {
  try {
    await run(args, process.env)
  } catch (error) {
    if (error instanceof InputError) throw error
    if (error instanceof Error && 'code' in error && error.code === 'EEXIST')
      throw Error('The key file already exists. Use a new path to rotate keys.')
    throw Error(
      'Sync failed. Check the runner configuration, provider permissions and network. Refresh Tzu before retrying.',
    )
  }
}
