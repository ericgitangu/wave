import { test } from 'node:test'
import assert from 'node:assert/strict'
import { classify, type Language, type Intent } from './voice-classifier.ts'

interface Case {
  text: string
  lang: Language
  intent: Exclude<Intent, 'unknown'>
}

// --- Fixed demo samples: voice-demo/page.tsx COMMANDS (10 langs x 5 intents,
//     column order check_balance, send_money, account_info, help, greeting).
const FIXED: Case[] = [
  // English
  { text: 'Check my balance', lang: 'en', intent: 'check_balance' },
  { text: 'Send money to John', lang: 'en', intent: 'send_money' },
  { text: 'Account info', lang: 'en', intent: 'account_info' },
  { text: 'Help me', lang: 'en', intent: 'help' },
  { text: 'Hello', lang: 'en', intent: 'greeting' },
  // Swahili
  { text: 'Angalia salio langu', lang: 'sw', intent: 'check_balance' },
  { text: 'Tuma pesa', lang: 'sw', intent: 'send_money' },
  { text: 'Akaunti yangu', lang: 'sw', intent: 'account_info' },
  { text: 'Nisaidie', lang: 'sw', intent: 'help' },
  { text: 'Habari', lang: 'sw', intent: 'greeting' },
  // French
  { text: 'Consulter mon solde', lang: 'fr', intent: 'check_balance' },
  { text: "Envoyer de l'argent", lang: 'fr', intent: 'send_money' },
  { text: 'Infos du compte', lang: 'fr', intent: 'account_info' },
  { text: 'Aidez-moi', lang: 'fr', intent: 'help' },
  { text: 'Bonjour', lang: 'fr', intent: 'greeting' },
  // Wolof
  { text: 'Beegam sama wàllu', lang: 'wo', intent: 'check_balance' },
  { text: 'Yonnee xaalis', lang: 'wo', intent: 'send_money' },
  { text: 'Sama kont', lang: 'wo', intent: 'account_info' },
  { text: 'Ndimbali', lang: 'wo', intent: 'help' },
  { text: 'Nanga def', lang: 'wo', intent: 'greeting' },
  // Hausa
  { text: 'Duba kudin na', lang: 'ha', intent: 'check_balance' },
  { text: 'Aika kudi', lang: 'ha', intent: 'send_money' },
  { text: 'Bayanin asusu', lang: 'ha', intent: 'account_info' },
  { text: 'Taimako', lang: 'ha', intent: 'help' },
  { text: 'Sannu', lang: 'ha', intent: 'greeting' },
  // Yoruba
  { text: 'Wo iye owo mi', lang: 'yo', intent: 'check_balance' },
  { text: 'Ranse owo', lang: 'yo', intent: 'send_money' },
  { text: 'Alaye akanti', lang: 'yo', intent: 'account_info' },
  { text: 'Iranlowo', lang: 'yo', intent: 'help' },
  { text: 'Bawo ni', lang: 'yo', intent: 'greeting' },
  // Amharic
  { text: 'ቀሪ ሂሳብ', lang: 'am', intent: 'check_balance' },
  { text: 'ገንዘብ ላክ', lang: 'am', intent: 'send_money' },
  { text: 'የመለያ መረጃ', lang: 'am', intent: 'account_info' },
  { text: 'እርዳታ', lang: 'am', intent: 'help' },
  { text: 'ሰላም', lang: 'am', intent: 'greeting' },
  // Luganda
  { text: 'Kebera ssente zange', lang: 'lg', intent: 'check_balance' },
  { text: 'Weereza ssente', lang: 'lg', intent: 'send_money' },
  { text: 'Akawunti yange', lang: 'lg', intent: 'account_info' },
  { text: 'Obuyambi', lang: 'lg', intent: 'help' },
  { text: 'Oli otya', lang: 'lg', intent: 'greeting' },
  // Portuguese
  { text: 'Consultar saldo', lang: 'pt', intent: 'check_balance' },
  { text: 'Enviar dinheiro', lang: 'pt', intent: 'send_money' },
  { text: 'Dados da conta', lang: 'pt', intent: 'account_info' },
  { text: 'Ajuda', lang: 'pt', intent: 'help' },
  { text: 'Olá', lang: 'pt', intent: 'greeting' },
  // Arabic
  { text: 'رصيدي', lang: 'ar', intent: 'check_balance' },
  { text: 'أرسل المال', lang: 'ar', intent: 'send_money' },
  { text: 'معلومات الحساب', lang: 'ar', intent: 'account_info' },
  { text: 'مساعدة', lang: 'ar', intent: 'help' },
  { text: 'مرحبا', lang: 'ar', intent: 'greeting' },
]

// --- Free-form sentences (>= 3 per language), lowercase/speech-like included.
const FREEFORM: Case[] = [
  // English
  { text: 'I want to check how much money I have', lang: 'en', intent: 'check_balance' },
  { text: 'Please send money to my mother', lang: 'en', intent: 'send_money' },
  { text: 'Show me my account details', lang: 'en', intent: 'account_info' },
  { text: 'Can you help me please', lang: 'en', intent: 'help' },
  { text: 'Good morning', lang: 'en', intent: 'greeting' },
  // Swahili
  { text: 'Nataka kutuma pesa kwa mama', lang: 'sw', intent: 'send_money' },
  { text: 'Naomba kujua salio langu', lang: 'sw', intent: 'check_balance' },
  { text: 'Nisaidie tafadhali', lang: 'sw', intent: 'help' },
  // French
  { text: "Je voudrais envoyer de l'argent à ma mère", lang: 'fr', intent: 'send_money' },
  { text: 'Quel est mon solde actuel', lang: 'fr', intent: 'check_balance' },
  { text: "J'ai besoin d'aide", lang: 'fr', intent: 'help' },
  // Wolof
  { text: 'Damay beegam sama wallu', lang: 'wo', intent: 'check_balance' },
  { text: 'Begg naa yonnee xaalis', lang: 'wo', intent: 'send_money' },
  { text: 'Ndimbali su la neexee', lang: 'wo', intent: 'help' },
  // Hausa
  { text: 'Ina son duba kudin na', lang: 'ha', intent: 'check_balance' },
  { text: 'Zan aika kudi zuwa Musa', lang: 'ha', intent: 'send_money' },
  { text: 'Ina bukatar taimako', lang: 'ha', intent: 'help' },
  // Yoruba
  { text: 'Mo fe wo iye owo mi', lang: 'yo', intent: 'check_balance' },
  { text: 'Mo fe ranse owo si Bola', lang: 'yo', intent: 'send_money' },
  { text: 'Mo nilo iranlowo', lang: 'yo', intent: 'help' },
  // Amharic
  { text: 'የቀሪ ሂሳብ ማወቅ እፈልጋለሁ', lang: 'am', intent: 'check_balance' },
  { text: 'ገንዘብ መላክ እፈልጋለሁ', lang: 'am', intent: 'send_money' },
  { text: 'እርዳታ እፈልጋለሁ', lang: 'am', intent: 'help' },
  // Luganda
  { text: 'Kebera ssente zange leero', lang: 'lg', intent: 'check_balance' },
  { text: 'Weereza ssente eri Nakato', lang: 'lg', intent: 'send_money' },
  { text: 'Nneetaaga obuyambi', lang: 'lg', intent: 'help' },
  // Portuguese
  { text: 'Quero consultar o meu saldo', lang: 'pt', intent: 'check_balance' },
  { text: 'Preciso de enviar dinheiro', lang: 'pt', intent: 'send_money' },
  { text: 'Preciso de ajuda', lang: 'pt', intent: 'help' },
  // Arabic
  { text: 'أريد معرفة رصيدي', lang: 'ar', intent: 'check_balance' },
  { text: 'أريد أن أرسل المال', lang: 'ar', intent: 'send_money' },
  { text: 'أحتاج إلى مساعدة', lang: 'ar', intent: 'help' },
]

function runCase(c: Case, label: string) {
  const r = classify(c.text)
  assert.equal(r.language, c.lang, `[${label}] language for "${c.text}" => got ${r.language} (${r.intent})`)
  assert.equal(r.intent, c.intent, `[${label}] intent for "${c.text}" => got ${r.intent} (${r.language})`)
  assert.notEqual(r.intent, 'unknown', `[${label}] "${c.text}" must not be unknown`)
  assert.ok(r.confidence >= 0.6, `[${label}] "${c.text}" confidence ${r.confidence} must be >= 0.6`)
}

for (const c of FIXED) {
  test(`fixed: ${c.lang}/${c.intent} "${c.text}"`, () => runCase(c, 'fixed'))
}
for (const c of FREEFORM) {
  test(`freeform: ${c.lang}/${c.intent} "${c.text}"`, () => runCase(c, 'freeform'))
}

// --- Arabic clitic/substring regression: the greeting "as-salamu alaykum"
//     must not be mis-read as check_balance because "كم" is inside "عليكم".
test('trap: "السلام عليكم" is Arabic greeting (not check_balance)', () => {
  const r = classify('السلام عليكم')
  assert.equal(r.language, 'ar')
  assert.equal(r.intent, 'greeting')
})
test('trap: "كم المبلغ المتبقي" still resolves Arabic check_balance', () => {
  const r = classify('كم المبلغ المتبقي')
  assert.equal(r.language, 'ar')
  assert.equal(r.intent, 'check_balance')
})

// --- Regression traps called out in the brief.
test('trap: "Check my balance" is English (not Swahili)', () => {
  assert.equal(classify('Check my balance').language, 'en')
})
test('trap: "Nisaidie" is Swahili help (not English)', () => {
  const r = classify('Nisaidie')
  assert.equal(r.language, 'sw')
  assert.equal(r.intent, 'help')
})
test('trap: "Habari" is Swahili greeting (not English)', () => {
  const r = classify('Habari')
  assert.equal(r.language, 'sw')
  assert.equal(r.intent, 'greeting')
})

// --- Robustness: punctuation, casing, filler words, speech-like transcripts.
test('robust: lowercase unpunctuated speech transcript', () => {
  const r = classify('check my balance please')
  assert.equal(r.language, 'en')
  assert.equal(r.intent, 'check_balance')
})
test('robust: empty string -> unknown, low confidence', () => {
  const r = classify('')
  assert.equal(r.intent, 'unknown')
  assert.ok(r.confidence < 0.6)
})
