import assert from 'node:assert/strict'
import { test } from 'node:test'
import { guardPost } from './guard.ts'

const opts = { scope: 'test', maxBytes: 100, perIp: 2, global: 100 }

function post(body: string, origin?: string, ip = '1.1.1.1'): Request {
  const headers: Record<string, string> = { host: 'wave.test', 'x-real-ip': ip }
  if (origin) headers.origin = origin
  return new Request('https://wave.test/api/chat', { method: 'POST', body, headers })
}

async function status(req: Request): Promise<number> {
  const result = await guardPost(req, opts)
  return 'response' in result ? result.response.status : 200
}

test('rejects a missing or foreign origin', async () => {
  assert.equal(await status(post('{}')), 403)
  assert.equal(await status(post('{}', 'https://evil.example')), 403)
})

test('caps the body size', async () => {
  const big = JSON.stringify({ text: 'x'.repeat(200) })
  assert.equal(await status(post(big, 'https://wave.test')), 413)
})

test('limits each address per hour', async () => {
  const hit = () => status(post('{}', 'https://wave.test', '2.2.2.2'))
  assert.deepEqual([await hit(), await hit(), await hit()], [200, 200, 429])
})
