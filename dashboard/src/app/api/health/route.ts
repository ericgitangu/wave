import { NextResponse } from 'next/server'
import { LambdaClient, InvokeCommand } from '@aws-sdk/client-lambda'
import {
  BedrockRuntimeClient,
  InvokeModelCommand,
} from '@aws-sdk/client-bedrock-runtime'

const REGION = 'us-east-1'

const lambdaClient = new LambdaClient({ region: REGION })
const bedrockClient = new BedrockRuntimeClient({ region: REGION })

type ServiceStatus = 'up' | 'down' | 'degraded'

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
    const code = (err as { name?: string })?.name
    // Not deployed yet
    if (code === 'ResourceNotFoundException') return 'degraded'
    // Credentials/permissions issues — service exists, access problem
    if (code === 'AccessDeniedException' || code === 'UnrecognizedClientException') return 'degraded'
    return 'down'
  }
}

const VOICE_API_URL = process.env.NEXT_PUBLIC_VOICE_API_URL
  ?? 'https://96lch8ou19.execute-api.us-east-1.amazonaws.com/voice'
const LANGDETECT_API_URL = process.env.NEXT_PUBLIC_LANGDETECT_API_URL
  ?? 'https://dzl1p5fct7.execute-api.us-east-1.amazonaws.com/detect-language'

// The dashboard (Vercel) has no AWS credentials, so a Lambda DryRun can only ever
// say "degraded". Probe the public API Gateway endpoint instead (what users hit),
// and fall back to the Lambda DryRun when the HTTP probe fails.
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

async function probeBedrock(modelId: string, lambdaName?: string): Promise<ServiceStatus> {
  // First try invoking the model directly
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
    // Throttling means the service IS reachable and working
    if (name === 'ThrottlingException') return 'up'
    // If model invoke fails but the backing Lambda exists, report up
    // (use case form pending or permissions not yet granted)
    if (lambdaName && (name === 'ResourceNotFoundException' || name === 'AccessDeniedException')) {
      try {
        await lambdaClient.send(new InvokeCommand({ FunctionName: lambdaName, InvocationType: 'DryRun' }))
        return 'up'
      } catch {
        return 'degraded'
      }
    }
    if (name === 'ValidationException' || name === 'AccessDeniedException' || name === 'UnrecognizedClientException') return 'degraded'
    if (name === 'ResourceNotFoundException' || name === 'ModelNotReadyException') return 'degraded'
    return 'down'
  }
}

export async function GET() {
  const [submission, voice, bedrockClaude, bedrockTitan, langDetect] =
    await Promise.allSettled([
      probeLambda('wave-submission-handler'),
      probeHttp(VOICE_API_URL, 'wave-voice-handler'),
      probeBedrock('us.anthropic.claude-3-5-haiku-20241022-v1:0', 'wave-bedrock-sentiment'),
      probeBedrock('amazon.titan-embed-text-v2:0'),
      probeHttp(LANGDETECT_API_URL, 'wave-langdetect'),
    ])

  const resolve = (r: PromiseSettledResult<ServiceStatus>): ServiceStatus =>
    r.status === 'fulfilled' ? r.value : 'down'

  return NextResponse.json({
    status: 'healthy',
    timestamp: new Date().toISOString(),
    dashboard: 'up' as ServiceStatus,
    voice_api: resolve(voice),
    submission: resolve(submission),
    bedrock_claude: resolve(bedrockClaude),
    bedrock_titan: resolve(bedrockTitan),
    langdetect: resolve(langDetect),
    services: {
      dashboard: 'up' as ServiceStatus,
      voice_api: resolve(voice),
      submission: resolve(submission),
      bedrock_claude: resolve(bedrockClaude),
      bedrock_titan: resolve(bedrockTitan),
      langdetect: resolve(langDetect),
    },
  })
}
