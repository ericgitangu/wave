import { guardPost } from '@/lib/guard'
import { NextRequest, NextResponse } from 'next/server'
import { classify } from '@/lib/voice-classifier'

const VOICE_API_URL = process.env.NEXT_PUBLIC_VOICE_API_URL
  ?? 'https://96lch8ou19.execute-api.us-east-1.amazonaws.com/voice'

// Canned demo responses per language + intent. The classifier decides which
// one to show; this map is only presentation copy.
const RESPONSES: Record<string, Record<string, string>> = {
  en: {
    check_balance: 'Your current balance is KES 24,500. Last transaction: -KES 3,200 (transfer to John).',
    send_money: 'Ready to send money. Please specify the recipient and amount.',
    account_info: 'Account: Wave Mobile Money. Status: Active. KYC: Verified. Tier: Standard.',
    help: 'I can help you check your balance, send money, or view account info.',
    greeting: 'Welcome to Wave! How can I help you today?',
    unknown: 'I did not understand that. Try: "check balance", "send money", or "account info".',
  },
  sw: {
    check_balance: 'Salio lako ni KES 24,500. Muamala wa mwisho: -KES 3,200 (kutuma kwa John).',
    send_money: 'Tayari kutuma pesa. Tafadhali taja mpokeaji na kiasi.',
    account_info: 'Akaunti: Wave Mobile Money. Hali: Hai. KYC: Imethibitishwa.',
    help: 'Naweza kukusaidia kuangalia salio, kutuma pesa, au kuona taarifa za akaunti.',
    greeting: 'Karibu Wave! Naweza kukusaidia vipi leo?',
    unknown: 'Sikuelewa. Jaribu: "angalia salio", "tuma pesa", au "taarifa ya akaunti".',
  },
  fr: {
    check_balance: 'Votre solde actuel est de XOF 125,000. Dernière transaction : -XOF 15,000 (transfert à Amadou).',
    send_money: "Prêt à envoyer de l'argent. Veuillez indiquer le destinataire et le montant.",
    account_info: 'Compte : Wave Mobile Money. Statut : Actif. KYC : Vérifié. Niveau : Standard.',
    help: "Je peux vous aider à consulter votre solde, envoyer de l'argent ou voir les infos du compte.",
    greeting: 'Bienvenue sur Wave ! Comment puis-je vous aider ?',
    unknown: 'Je n\'ai pas compris. Essayez : "consulter solde", "envoyer argent" ou "infos compte".',
  },
  wo: {
    check_balance: 'Sa wàllu mooy XOF 125,000. Transfert gu mujj: -XOF 15,000 (yonnee Amadou).',
    send_money: 'Danga am sañ-sañ yonnee xaalis. Waxal kan ngay yonnee ak natta.',
    account_info: 'Kont: Wave Mobile Money. Doxin: Aktif. KYC: Dëgg na.',
    help: 'Manaa la ndimbali beega sa wàllu, yonnee xaalis walla xool sa kont.',
    greeting: 'Dalal jamm ci Wave! Nan la ndimbali tey?',
    unknown: 'Dégguma. Jéema: "beegam sama wàllu", "yonnee xaalis" walla "sama kont".',
  },
  ha: {
    check_balance: 'Kudin ka yanzu shine NGN 450,000. Cinikin karshe: -NGN 52,000 (aika zuwa Musa).',
    send_money: 'An shirya aika kudi. Da fatan za a bayyana mai karba da adadin.',
    account_info: 'Asusu: Wave Mobile Money. Matsayi: Yana aiki. KYC: An tabbatar.',
    help: 'Zan iya taimaka ka duba kudin ka, aika kudi, ko ganin bayanin asusu.',
    greeting: 'Barka da zuwa Wave! Yaya zan taimaka?',
    unknown: 'Ban fahimta ba. Gwada: "duba kudin", "aika kudi" ko "bayanin asusu".',
  },
  yo: {
    check_balance: 'Iye owo re lọwọlọwọ jẹ NGN 450,000. Idunadura to kẹhin: -NGN 52,000 (ranse si Bola).',
    send_money: 'Setan lati ranse owo. Jọwọ sọ ẹni ti yoo gba ati iye owo.',
    account_info: 'Akanti: Wave Mobile Money. Ipo: Nṣiṣẹ. KYC: Ti fidi mulẹ.',
    help: 'Mo le ran ọ lọwọ lati wo iye owo rẹ, ranse owo, tabi wo alaye akanti.',
    greeting: 'Kaabo si Wave! Bawo ni mo ṣe le ran ọ lọwọ?',
    unknown: 'Mi o ye mi. Gbiyanju: "wo iye owo mi", "ranse owo" tabi "alaye akanti".',
  },
  am: {
    check_balance: 'የአሁኑ ቀሪ ሂሳብዎ ETB 85,000 ነው። የመጨረሻ ግብይት: -ETB 12,000 (ወደ ከበደ ላክ)።',
    send_money: 'ገንዘብ ለመላክ ዝግጁ ነው። እባክዎ ተቀባዩን እና መጠኑን ያሳውቁ።',
    account_info: 'መለያ: Wave Mobile Money. ሁኔታ: ንቁ. KYC: ተረጋግጧል።',
    help: 'ቀሪ ሂሳብዎን ለማየት፣ ገንዘብ ለመላክ ወይም የመለያ መረጃ ለማየት ልረዳዎ እችላለሁ።',
    greeting: 'እንኳን ወደ Wave በደህና መጡ! እንዴት ልርዳዎ?',
    unknown: 'ይቅርታ አልገባኝም። ይሞክሩ: "ቀሪ ሂሳብ"፣ "ገንዘብ ላክ" ወይም "የመለያ መረጃ"።',
  },
  lg: {
    check_balance: 'Ssente zo kati kwe UGX 2,500,000. Entambula ey\'asembyeyo: -UGX 350,000 (yaweerezebwa Nakato).',
    send_money: 'Twetegefu okuweereza ssente. Bambi laga ani agenda okufuna ne omuwendo.',
    account_info: 'Akawunti: Wave Mobile Money. Embeera: Nkolagana. KYC: Ekakasiddwa.',
    help: 'Nsobola okukuyamba okukebera ssente zo, okuweereza ssente, oba okulaba ebikwata ku akawunti yo.',
    greeting: 'Tukusanyuse ku Wave! Nkuyambe ntya leero?',
    unknown: 'Sitegedde. Gezaako: "kebera ssente", "weereza ssente" oba "akawunti yange".',
  },
  pt: {
    check_balance: 'O seu saldo atual é MZN 75,000. Última transação: -MZN 8,500 (transferência para João).',
    send_money: 'Pronto para enviar dinheiro. Por favor indique o destinatário e o montante.',
    account_info: 'Conta: Wave Mobile Money. Estado: Ativa. KYC: Verificado. Nível: Padrão.',
    help: 'Posso ajudá-lo a consultar o saldo, enviar dinheiro ou ver informações da conta.',
    greeting: 'Bem-vindo ao Wave! Como posso ajudá-lo?',
    unknown: 'Não entendi. Tente: "consultar saldo", "enviar dinheiro" ou "informações da conta".',
  },
  ar: {
    check_balance: 'رصيدك الحالي هو MAD 12,500. آخر معاملة: -MAD 1,800 (تحويل إلى أحمد).',
    send_money: 'جاهز لإرسال المال. يرجى تحديد المستلم والمبلغ.',
    account_info: 'الحساب: Wave Mobile Money. الحالة: نشط. KYC: تم التحقق.',
    help: 'يمكنني مساعدتك في التحقق من رصيدك أو إرسال المال أو عرض معلومات الحساب.',
    greeting: 'مرحباً بك في Wave! كيف يمكنني مساعدتك؟',
    unknown: 'لم أفهم. جرب: "رصيدي"، "أرسل المال" أو "معلومات الحساب".',
  },
}

// Best-effort call to the AWS voice Lambda. Used ONLY to exercise the real
// backend (so the EventBridge -> Bedrock sentiment path is triggered) and to
// confirm reachability. Its language/intent/confidence are deliberately
// ignored — the Rust tokenizer only knows sw/en and mislabels loanwords.
async function pingLambda(text: string): Promise<boolean> {
  try {
    const res = await fetch(VOICE_API_URL, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ text }),
      signal: AbortSignal.timeout(10_000),
    })
    return res.ok
  } catch {
    return false
  }
}

export async function POST(request: NextRequest) {
  const start = performance.now()

  try {
    const guarded = await guardPost(request, {
      scope: 'voice',
      maxBytes: 4 * 1024,
      perIp: 60,
      global: 600,
    })
    if ('response' in guarded) return guarded.response
    const { text } = guarded.body

    if (!text || typeof text !== 'string' || text.length > 500) {
      return NextResponse.json({ error: 'Missing or invalid "text" field' }, { status: 400 })
    }

    // The local classifier is authoritative for language + intent + confidence.
    const { language, intent, confidence } = classify(text)

    // Still call the Lambda so the real voice -> EventBridge -> sentiment path
    // is exercised, but never let its result override the local classifier.
    const lambdaReached = await pingLambda(text)

    const response = RESPONSES[language]?.[intent] ?? RESPONSES.en.unknown

    return NextResponse.json({
      language,
      intent,
      confidence,
      response,
      source: lambdaReached ? 'local_classifier+aws_lambda' : 'local_classifier',
      latency_ms: Math.round(performance.now() - start),
    })
  } catch {
    return NextResponse.json({ error: 'Invalid request body' }, { status: 400 })
  }
}
