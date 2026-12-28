import { NextResponse } from 'next/server'
import { cached } from '@/lib/guard'
import { LambdaClient, InvokeCommand } from '@aws-sdk/client-lambda'
import {
  BedrockRuntimeClient,
  InvokeModelCommand,
} from '@aws-sdk/client-bedrock-runtime'

const REGION = 'us-east-1'

const lambdaClient = new LambdaClient({ region: REGION })
const bedrockClient = new BedrockRuntimeClient({ region: REGION })

// 'unknown' = the service cannot be observed from this host (e.g. the Vercel
// dashboard has no AWS credentials, so SDK probes return a credentials error).
// That is deliberately distinct from 'degraded'/'down', which assert a problem.
type ServiceStatus = 'up' | 'down' | 'degraded' | 'unknown'

// AWS SDK errors that mean "no/invalid credentials on this host" — i.e. we
// simply cannot see the service from here, not that it is unhealthy.
const CREDENTIAL_ERRORS = new Set([
  'CredentialsProviderError',
  'UnrecognizedClientException',
  'AccessDeniedException',
  'ExpiredTokenException',
  'InvalidSignatureException',
])

async function probeLambda(functionName: string): Promise<ServiceStatus> {
  try {
    await lambdaClient.send(
      new InvokeCommand({
        FunctionName: functionName,
        InvocationType: 'DryRun',
      })
    )
    return 'up'
  } catch (err: unknown) {
    const code = (err as { name?: string })?.name ?? ''
    // No credentials to probe with — unobservable from this host.
    if (CREDENTIAL_ERRORS.has(code)) return 'unknown'
    // Credentials present but the function is missing — genuinely a problem.
    if (code === 'ResourceNotFoundException') return 'degraded'
    return 'unknown'
  }
}

const VOICE_API_URL = process.env.NEXT_PUBLIC_VOICE_API_URL
  ?? 'https://96lch8ou19.execute-api.us-east-1.amazonaws.com/voice'
const LANGDETECT_API_URL = process.env.NEXT_PUBLIC_LANGDETECT_API_URL
  ?? 'https://dzl1p5fct7.execute-api.us-east-1.amazonaws.com/detect-language'

// The dashboard (Vercel) has no AWS credentials, so a Lambda DryRun can only
// ever report a credentials error. Probe the public API Gateway endpoint
// instead (what users actually hit), and fall back to the SDK probe otherwise.
async function probeHttp(url: string, functionName: string): Promise<ServiceStatus> {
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
    // fall through to the SDK probe
  }
  return probeLambda(functionName)
}

async function probeBedrock(modelId: string): Promise<ServiceStatus> {
  try {
    const body =
      modelId.includes('anthropic')
        ? JSON.stringify({
            anthropic_version: 'bedrock-2023-05-31',
            max_tokens: 1,
            messages: [{ role: 'user', content: 'hi' }],
          })
        : JSON.stringify({
            inputText: 'test',
            dimensions: 256,
            normalize: true,
          })

    await bedrockClient.send(
      new InvokeModelCommand({
        modelId,
        contentType: 'application/json',
        accept: 'application/json',
        body: new TextEncoder().encode(body),
      })
    )
    return 'up'
  } catch (err: unknown) {
    const name = (err as { name?: string })?.name ?? ''
    // Throttling means the service IS reachable and working.
    if (name === 'ThrottlingException') return 'up'
    // No credentials on this host — Bedrock is private and cannot be probed
    // from the dashboard. Report 'unknown' rather than a false 'degraded'.
    if (CREDENTIAL_ERRORS.has(name)) return 'unknown'
    // Credentials ARE present but the model id is wrong / retired / not ready.
    if (name === 'ValidationException' || name === 'ResourceNotFoundException' || name === 'ModelNotReadyException') return 'degraded'
    return 'unknown'
  }
}

// The probes invoke Bedrock and the voice API, so anonymous traffic must not
// trigger one per request.
const probeAll = cached(5 * 60_000, () =>
  Promise.allSettled([
    probeLambda('wave-submission-handler'),
    probeHttp(VOICE_API_URL, 'wave-voice-handler'),
    // Verified invocable (us.anthropic.claude-haiku-4-5-20251001-v1:0); the
    // bare id without the us. inference-profile prefix is rejected as invalid.
    probeBedrock('us.anthropic.claude-haiku-4-5-20251001-v1:0'),
    probeBedrock('amazon.titan-embed-text-v2:0'),
    probeHttp(LANGDETECT_API_URL, 'wave-langdetect'),
  ])
)

export async function GET() {
  const [submission, voice, bedrockClaude, bedrockTitan, langDetect] =
    await probeAll()

  const resolve = (r: PromiseSettledResult<ServiceStatus>): ServiceStatus =>
    r.status === 'fulfilled' ? r.value : 'unknown'

  // DynamoDB is a private resource with no public endpoint and no credentials
  // on this host, so it is not observable from the dashboard.
  const dynamodb: ServiceStatus = 'unknown'

  return NextResponse.json({
    status: 'healthy',
    timestamp: new Date().toISOString(),
    dashboard: 'up' as ServiceStatus,
    voice_api: resolve(voice),
    submission: resolve(submission),
    bedrock_claude: resolve(bedrockClaude),
    bedrock_titan: resolve(bedrockTitan),
    langdetect: resolve(langDetect),
    dynamodb,
    services: {
      dashboard: 'up' as ServiceStatus,
      voice_api: resolve(voice),
      submission: resolve(submission),
      bedrock_claude: resolve(bedrockClaude),
      bedrock_titan: resolve(bedrockTitan),
      langdetect: resolve(langDetect),
      dynamodb,
    },
  })
}
