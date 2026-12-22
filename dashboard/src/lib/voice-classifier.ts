// Authoritative voice classifier for the Afri-Voice demo.
//
// This module is the single source of truth for language + intent + confidence.
// It is deliberately independent of the AWS Lambda: the Lambda's Rust tokenizer
// only distinguishes Swahili vs English (and mislabels loanwords such as
// "balance" as Swahili), so the dashboard must never let the Lambda's language
// or confidence override the result computed here.
//
// Matching strategy:
//   - Latin-script languages (en, sw, fr, wo, ha, yo, pt): tokenized,
//     word-boundary matching after diacritic-folding and punctuation stripping.
//   - Ge'ez (am) and Arabic (ar): substring matching on the raw codepoints
//     (these scripts are detected first and short-circuit language selection).

export type Language =
  | 'en' | 'sw' | 'fr' | 'wo' | 'ha' | 'yo' | 'am' | 'lg' | 'pt' | 'ar'

export type Intent =
  | 'check_balance' | 'send_money' | 'account_info' | 'help' | 'greeting'
  | 'unknown'

export interface Classification {
  language: Language
  intent: Intent
  confidence: number
}

type IntentMap = Partial<Record<Exclude<Intent, 'unknown'>, string[]>>

interface LangSpec {
  code: Language
  // 'latin' = token/word-boundary matching; others = substring matching.
  script: 'latin' | 'geez' | 'arabic'
  // Distinctive words that identify the language (used for detection).
  markers: string[]
  // Keyword lists per intent. Multi-word entries are matched as substrings of
  // the normalized text; single Latin words are matched on word boundaries.
  intents: IntentMap
}

// Intent resolution order: earlier intents win ties.
const INTENT_ORDER: Exclude<Intent, 'unknown'>[] = [
  'check_balance', 'send_money', 'account_info', 'help', 'greeting',
]

const LANGUAGES: LangSpec[] = [
  {
    code: 'en',
    script: 'latin',
    markers: ['my', 'check', 'send', 'money', 'account', 'info', 'details', 'help', 'hello', 'hi', 'hey', 'good', 'please', 'show', 'want', 'how'],
    intents: {
      check_balance: ['balance', 'check', 'how much', 'remaining'],
      send_money: ['send', 'transfer', 'wire', 'money to'],
      account_info: ['account', 'info', 'details', 'profile'],
      help: ['help', 'support', 'assist'],
      greeting: ['hello', 'hi', 'hey', 'good morning', 'good afternoon', 'good evening'],
    },
  },
  {
    code: 'sw',
    script: 'latin',
    markers: ['salio', 'angalia', 'tuma', 'kutuma', 'pesa', 'akaunti', 'nisaidie', 'msaada', 'habari', 'mambo', 'jambo', 'vipi', 'sasa', 'karibu', 'yangu', 'langu', 'nataka', 'naomba', 'kujua', 'tafadhali'],
    intents: {
      check_balance: ['angalia', 'salio', 'kiasi'],
      send_money: ['tuma', 'kutuma', 'peleka', 'tuma pesa'],
      account_info: ['akaunti', 'taarifa'],
      help: ['nisaidie', 'msaada', 'saidia'],
      greeting: ['habari', 'mambo', 'jambo', 'vipi', 'sasa', 'karibu'],
    },
  },
  {
    code: 'fr',
    script: 'latin',
    markers: ['solde', 'consulter', 'envoyer', 'argent', 'compte', 'infos', 'aidez', 'aide', 'bonjour', 'salut', 'bonsoir', 'coucou', 'mon', 'ma', 'mes', 'voudrais', 'virement', 'transfert', 'besoin', 'quel', 'combien'],
    intents: {
      check_balance: ['solde', 'consulter', 'combien', 'reste'],
      send_money: ['envoyer', 'argent', 'transfert', 'virement'],
      account_info: ['compte', 'informations', 'infos', 'details'],
      help: ['aidez', 'aide', 'probleme', 'assistance'],
      greeting: ['bonjour', 'salut', 'bonsoir', 'coucou'],
    },
  },
  {
    code: 'wo',
    script: 'latin',
    markers: ['beegam', 'wallu', 'yonnee', 'xaalis', 'kont', 'ndimbali', 'nanga', 'def', 'sama', 'damay', 'begg', 'jappale', 'neexee'],
    intents: {
      check_balance: ['beegam', 'wallu', 'natta'],
      send_money: ['yonnee', 'wacce'],
      account_info: ['kont', 'xibaar', 'informasioon'],
      help: ['ndimbali', 'jappale', 'wallum'],
      greeting: ['nanga def', 'salaam', 'jaam', 'nanga'],
    },
  },
  {
    code: 'ha',
    script: 'latin',
    markers: ['duba', 'kudin', 'kudi', 'aika', 'tura', 'asusu', 'bayanin', 'bayani', 'taimako', 'taimaka', 'sannu', 'barka', 'son', 'ina', 'bukatar', 'zan'],
    intents: {
      check_balance: ['duba', 'kudin', 'balance'],
      send_money: ['aika', 'tura', 'aika kudi'],
      account_info: ['asusu', 'bayani', 'bayanin asusu'],
      help: ['taimako', 'taimaka', 'matsala'],
      greeting: ['sannu', 'barka', 'ina kwana', 'ina wuni'],
    },
  },
  {
    code: 'yo',
    script: 'latin',
    markers: ['iye', 'owo', 'ranse', 'alaye', 'akanti', 'iranlowo', 'bawo', 'pele', 'nilo', 'gbese'],
    intents: {
      check_balance: ['wo iye', 'owo mi', 'balance', 'iye owo'],
      send_money: ['ranse', 'fi owo', 'gbese'],
      account_info: ['akanti', 'alaye', 'iroyin'],
      help: ['iranlowo', 'ran mi lowo'],
      greeting: ['bawo ni', 'bawo', 'e karo', 'e kaale', 'pele o'],
    },
  },
  {
    code: 'lg',
    script: 'latin',
    markers: ['kebera', 'ssente', 'zange', 'weereza', 'akawunti', 'yange', 'obuyambi', 'oli', 'otya', 'njagala', 'senda', 'nneetaaga', 'leero'],
    intents: {
      check_balance: ['kebera', 'ssente zange', 'balance'],
      send_money: ['weereza', 'senda', 'weereza ssente'],
      account_info: ['akawunti', 'ebikwata', 'akawunti yange'],
      help: ['yamba', 'obuyambi', 'buzibu'],
      greeting: ['oli otya', 'ki kati', 'wasuze otya', 'gyendi'],
    },
  },
  {
    code: 'pt',
    script: 'latin',
    markers: ['consultar', 'saldo', 'enviar', 'dinheiro', 'dados', 'conta', 'ajuda', 'ola', 'bom', 'dia', 'tarde', 'noite', 'meu', 'minha', 'quero', 'preciso', 'quanto'],
    intents: {
      check_balance: ['saldo', 'consultar', 'quanto', 'verificar saldo'],
      send_money: ['enviar', 'dinheiro', 'transferir'],
      account_info: ['conta', 'informacoes', 'dados', 'perfil'],
      help: ['ajuda', 'ajudar', 'socorro'],
      greeting: ['ola', 'bom dia', 'boa tarde', 'boa noite'],
    },
  },
  {
    code: 'am',
    script: 'geez',
    markers: ['ቀሪ', 'ሂሳብ', 'ገንዘብ', 'ላክ', 'መለያ', 'መረጃ', 'እርዳታ', 'ሰላም', 'እፈልጋለሁ', 'ማወቅ'],
    intents: {
      check_balance: ['ቀሪ', 'ሂሳብ', 'ስንት'],
      send_money: ['ላክ', 'ገንዘብ', 'አስተላልፍ'],
      account_info: ['መለያ', 'መረጃ'],
      help: ['እርዳታ', 'እገዛ', 'ችግር'],
      greeting: ['ሰላም', 'እንደምን', 'ታዲያስ'],
    },
  },
  {
    code: 'ar',
    script: 'arabic',
    markers: ['رصيد', 'رصيدي', 'المال', 'أرسل', 'معلومات', 'الحساب', 'حساب', 'مساعدة', 'مرحبا', 'السلام', 'أريد', 'أحتاج'],
    intents: {
      check_balance: ['رصيد', 'كم'],
      send_money: ['أرسل', 'المال', 'حوالة', 'تحويل'],
      account_info: ['معلومات', 'بيانات', 'الحساب'],
      help: ['مساعدة', 'ساعدني'],
      greeting: ['مرحبا', 'السلام', 'أهلا', 'صباح الخير'],
    },
  },
]

const GEEZ_RE = /[\u1200-\u137F]/
const ARABIC_RE = /[\u0600-\u06FF]/

/** Fold Latin diacritics, lowercase, strip punctuation, collapse whitespace. */
export function normalizeLatin(text: string): string {
  return text
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '') // combining marks (accents)
    .toLowerCase()
    .replace(/[^\p{L}\p{N}\s]/gu, ' ') // punctuation/apostrophes -> space
    .replace(/\s+/g, ' ')
    .trim()
}

/** Normalize a non-Latin (Ge'ez / Arabic) string: lowercase + collapse space. */
function normalizeOther(text: string): string {
  return text.toLowerCase().replace(/\s+/g, ' ').trim()
}

/**
 * Count keyword hits. Single-word keywords match differently per script:
 *   - latin:  whole-token match (word boundaries)
 *   - arabic: whole token OR token that starts with the keyword, so clitic
 *             suffixes work ("رصيدي" = "رصيد"+"ي") but a keyword is never matched
 *             as an interior substring (otherwise "كم" would match inside
 *             "عليكم", the greeting "as-salamu alaykum").
 *   - geez:   substring, because verb roots appear inside inflected forms
 *             (e.g. "ላክ" inside "መላክ").
 * Multi-word phrases always match as substrings.
 */
function countHits(normalized: string, tokens: Set<string>, keywords: string[], script: LangSpec['script']): number {
  let hits = 0
  for (const kw of keywords) {
    if (kw.includes(' ')) {
      if (normalized.includes(kw)) hits++
    } else if (script === 'latin') {
      if (tokens.has(kw)) hits++
    } else if (script === 'arabic') {
      if (tokens.has(kw)) {
        hits++
      } else {
        for (const t of tokens) {
          if (t.startsWith(kw)) { hits++; break }
        }
      }
    } else {
      if (normalized.includes(kw)) hits++
    }
  }
  return hits
}

function scoreLanguage(spec: LangSpec, normalized: string, tokens: Set<string>): number {
  let score = countHits(normalized, tokens, spec.markers, spec.script)
  for (const kws of Object.values(spec.intents)) {
    score += countHits(normalized, tokens, kws as string[], spec.script)
  }
  return score
}

function bestIntentFor(spec: LangSpec, normalized: string, tokens: Set<string>): { intent: Intent; hits: number } {
  let best: Intent = 'unknown'
  let bestHits = 0
  for (const intent of INTENT_ORDER) {
    const kws = spec.intents[intent]
    if (!kws) continue
    const hits = countHits(normalized, tokens, kws, spec.script)
    if (hits > bestHits) {
      bestHits = hits
      best = intent
    }
  }
  return { intent: best, hits: bestHits }
}

/**
 * Classify free-form text (typed or a speech transcript) into a language,
 * intent, and confidence. Never trusts an upstream Lambda's language/confidence.
 */
export function classify(text: string): Classification {
  const raw = text ?? ''
  const hasGeez = GEEZ_RE.test(raw)
  const hasArabic = ARABIC_RE.test(raw)

  const normalizedLatin = normalizeLatin(raw)
  const tokens = new Set(normalizedLatin.split(' ').filter(Boolean))
  const normalizedOther = normalizeOther(raw)

  // Script detection short-circuits language selection for non-Latin input.
  let candidates = LANGUAGES
  if (hasGeez) candidates = LANGUAGES.filter((l) => l.script === 'geez')
  else if (hasArabic) candidates = LANGUAGES.filter((l) => l.script === 'arabic')

  let bestLang: LangSpec | null = null
  let bestLangScore = 0
  for (const spec of candidates) {
    const normalized = spec.script === 'latin' ? normalizedLatin : normalizedOther
    const score = scoreLanguage(spec, normalized, tokens)
    if (score > bestLangScore) {
      bestLangScore = score
      bestLang = spec
    }
  }

  if (!bestLang || bestLangScore === 0) {
    // No signal — default to English with a low confidence "unknown".
    return { language: 'en', intent: 'unknown', confidence: 0.3 }
  }

  const normalized = bestLang.script === 'latin' ? normalizedLatin : normalizedOther
  const { intent, hits } = bestIntentFor(bestLang, normalized, tokens)

  if (intent === 'unknown' || hits === 0) {
    // Language is known but no intent matched — modest confidence, not 0.4-unknown.
    return { language: bestLang.code, intent: 'unknown', confidence: Math.min(0.6, 0.4 + bestLangScore * 0.05) }
  }

  // Confidence grows with intent-keyword hits and overall language signal.
  const confidence = Math.min(0.98, 0.62 + hits * 0.12 + Math.max(0, bestLangScore - hits) * 0.03)
  return { language: bestLang.code, intent, confidence: Number(confidence.toFixed(2)) }
}
