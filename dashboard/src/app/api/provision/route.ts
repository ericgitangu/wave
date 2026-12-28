import { NextRequest, NextResponse } from 'next/server'
import { cached } from '@/lib/guard'
import { LambdaClient, GetFunctionCommand } from '@aws-sdk/client-lambda'
import {
  BedrockRuntimeClient,
  InvokeModelCommand,
} from '@aws-sdk/client-bedrock-runtime'

const REGION = 'us-east-1'
const lambdaClient = new LambdaClient({ region: REGION })
const bedrockClient = new BedrockRuntimeClient({ region: REGION })

type ServiceState = 'up' | 'starting' | 'stopping' | 'down' | 'not_deployed'

interface ProvisionStatus {
  overall: 'ready' | 'provisioning' | 'partial' | 'down'
  services: {
    name: string
    state: ServiceState
    detail?: string
  }[]
  started_at?: string
}

async function checkLambda(name: string): Promise<ServiceState> {
  try {
    await lambdaClient.send(new GetFunctionCommand({ FunctionName: name }))
    return 'up'
  } catch (err: unknown) {
    const code = (err as { name?: string })?.name
    if (code === 'ResourceNotFoundException') return 'not_deployed'
    return 'down'
  }
}

const VOICE_API_URL = process.env.NEXT_PUBLIC_VOICE_API_URL
  ?? 'https://96lch8ou19.execute-api.us-east-1.amazonaws.com/voice'
const LANGDETECT_API_URL = process.env.NEXT_PUBLIC_LANGDETECT_API_URL
  ?? 'https://dzl1p5fct7.execute-api.us-east-1.amazonaws.com/detect-language'

// The dashboard host has no AWS credentials, so GetFunction reports "down" or
// "not deployed" even when the API is live. A 2xx from the public API Gateway
// endpoint is the ground truth; fall back to the Lambda lookup otherwise.
async function checkHttp(url: string, lambdaName: string): Promise<ServiceState> {
  try {
    const res = await fetch(url, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ text: 'hello' }),
      signal: AbortSignal.timeout(8_000),
      cache: 'no-store',
    })
    if (res.ok) return 'up'
  } catch {
    // fall through to the SDK lookup
  }
  return checkLambda(lambdaName)
}

async function checkBedrock(modelId: string): Promise<ServiceState> {
  try {
    const body = modelId.includes('anthropic')
      ? JSON.stringify({
          anthropic_version: 'bedrock-2023-05-31',
          max_tokens: 1,
          messages: [{ role: 'user', content: 'hi' }],
        })
      : JSON.stringify({ inputText: 'test', dimensions: 256, normalize: true })

    await bedrockClient.send(
      new InvokeModelCommand({
        modelId,
        contentType: 'application/json',
        accept: 'application/json',
        body: new TextEncoder().encode(body),
      })
    )
    return 'up'
  } catch {
    return 'down'
  }
}

async function probeStatus(): Promise<ProvisionStatus> {
  const results = await Promise.allSettled([
    checkLambda('wave-submission-handler'),
    checkHttp(VOICE_API_URL, 'wave-voice-handler'),
    checkBedrock('us.anthropic.claude-haiku-4-5-20251001-v1:0'),
    checkBedrock('amazon.titan-embed-text-v2:0'),
    checkHttp(LANGDETECT_API_URL, 'wave-langdetect'),
  ])

  const resolve = (r: PromiseSettledResult<ServiceState>): ServiceState =>
    r.status === 'fulfilled' ? r.value : 'down'

  const services = [
    { name: 'Submission Lambda', state: resolve(results[0]) },
    { name: 'Voice Lambda', state: resolve(results[1]) },
    { name: 'Bedrock Claude', state: resolve(results[2]) },
    { name: 'Bedrock Titan', state: resolve(results[3]) },
    { name: 'Lang Detect', state: resolve(results[4]) },
  ]

  const upCount = services.filter((s) => s.state === 'up').length
  const startingCount = services.filter((s) => s.state === 'starting').length

  let overall: ProvisionStatus['overall'] = 'down'
  if (upCount === services.length) overall = 'ready'
  else if (upCount > 0 || startingCount > 0) overall = 'partial'
  else if (startingCount > 0) overall = 'provisioning'

  return { overall, services }
}

// The probes invoke Bedrock and the voice API, so anonymous traffic must not
// trigger one per request.
const getStatus = cached(5 * 60_000, probeStatus)

export async function GET() {
  const status = await getStatus()
  return NextResponse.json(status)
}

export async function POST(request: NextRequest) {
  const { action } = await request.json()

  if (action === 'status') {
    const status = await getStatus()
    return NextResponse.json(status)
  }

  return NextResponse.json({ error: 'Invalid action. Language detection is now serverless (no start/stop needed).' }, { status: 400 })
}
