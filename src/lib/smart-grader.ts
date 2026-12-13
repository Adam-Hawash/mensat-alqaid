// FILE: src/lib/smart-grader.ts (منصة القائد — الدراسات الاجتماعية والتاريخ)
// PURPOSE: Smart writing/essay answer grading shared by:
//   - /api/homework/grade-writing (live grading flow)
//   - (ومستقبلاً أي إعادة تصحيح بالذكاء)
//
// PRINCIPLE (what the teacher asked for — كلام المستر):
//   "الـ AI يصحح من الإجابة النموذجية اللي أنا مديها له — يصحح بذكاء،
//    يشوف فين الإجابة النهائية ويصحح بناءً على الإجابة النهائية وخطوات الحل"
//   Grade the MEANING + FINAL ANSWER of the student response against the
//   model answer — NOT the literal wording. If the student conveys the same
//   correct fact(s)/final value in their own words, it is CORRECT.
//   Every graded answer gets a DEFINITE verdict — "يحتاج تصحيح يدوي" only
//   when there is genuinely nothing to grade (no model answer / no AI).

import { callGemini as callGeminiCentral, GEMINI_MODELS, GEMINI_GRADING_MODELS } from '@/lib/gemini'
/* (2026-وN8) طلب المستر: «فيا ريت في نموذج أعلى من كده يفهم الماث» —
   محرك ZAI (GLM) بتفكير عميق مفعّل = استدلال رياضي حقيقي قبل أي حكم —
   مجاني بلا مفاتيح وبلا حصص، بيتقدّم كمحرك أول للتصحيح */
import { zaiGradeText } from './zai-grader'
import { repairModelJson, repairCorruptMath } from '@/lib/parse-ai-json'
/* (2026-و33) طلب المستر: التصحيح يوصف بذكاء وببرموز المنصة (كسور رأسية وأُس) —
   قواعد الرموز بتتحط في البرومبت والرد بيتنقّى من أي $ أو ** خام */
import { sanitizeMathText, NOTATION_RULES, ENGLISH_TERMS_RULE } from '@/lib/math-sanitize'
import { exactEquivalent, finalAnswerCandidates, modelFinalCandidates, verifyFinalAnswerEqual } from './ai-image-grader'

export interface WritingAnswer {
  question: string
  answer: string
  modelAnswer?: string
  acceptedAnswers?: string[]
  points: number
}

export interface GradedAnswer {
  question: string
  answer: string
  modelAnswer: string
  awardedPoints: number
  maxPoints: number
  isCorrect: boolean
  feedback: string
  gradingStatus: string
  needsGrading?: boolean
}

/* minimal text cleanup (منصة القائد مفيش عندها math-text منفصل — repairCorruptMath في parse-ai-json):
   يشيل حروف الاستبدال المكسورة + يصلح الباورات اللازقة القديمة (2¹0 → 2¹⁰) */
function repairText(s: string): string {
  return repairCorruptMath(String(s || ''))
}

/* ---------- normalization for the fast path ---------- */

/* (وN7) تطبيع ذكي شامل للمقارنة السريعة — طلب المستر: «مش حرف الكاف بس، قصدي
   كل الحروف… والمسافات والكلام ده، خليه يفهم بذكاء»: كل الحروف كابتن = سمول
   + كل المسافات تتشال نهائيًا + أرقام عربي = إنجليزي + تطبيع عربي
   (تشكيل/همزات/مقصورة/مربوطة) + رموز رياضية متكافئة */
export function normalizeForMatch(s: string): string {
  var t = String(s || '')
  try { t = t.normalize('NFKC') } catch (eN) {}
  t = t.toLowerCase()
  // invisible/bidi marks stuck from copy-paste — never meaningful
  t = t.replace(/[\u200B-\u200F\u202A-\u202E\u2066-\u2069\uFEFF]/g, '')
  // Arabic tashkeel (diacritics) — never meaningful in an answer
  t = t.replace(/[\u0610-\u061A\u064B-\u065F\u0670\u06D6-\u06ED]/g, '')
  // unify Arabic-Indic digits ٠-٩ → 0-9 (also Persian ۰-۹)
  t = t.replace(/[٠-٩]/g, function (d) { return String('٠١٢٣٤٥٦٧٨٩'.indexOf(d)) })
  t = t.replace(/[۰-۹]/g, function (d) { return String('۰۱۲۳۴۵۶۷۸۹'.indexOf(d)) })
  // Arabic letters: hamza forms = alef, alef maqsura = ya, ta marbuta = ha
  t = t.replace(/[أإآٱ]/g, 'ا').replace(/ى/g, 'ي').replace(/ة/g, 'ه').replace(/ؤ/g, 'و').replace(/ئ/g, 'ي')
  // math symbols: × · ✕ ✖ = *, ÷ = /, long dash/minus = -, Arabic decimal = .
  /* تصليح الدوت — فاصلة عشرية (عربي ، أو لاتيني ,) = نقطة . زي ما المستر عايز: 10,5 === 10.5 === ١٠٫٥ */
  t = t.replace(/(\d)\s*[،,]\s*(\d)/g, "$1.$2");
  t = t.replace(/[×·✕✖]/g, '*').replace(/÷/g, '/').replace(/[−–—―]/g, '-').replace(/٫/g, '.')
  // (وN7) ALL whitespace is removed — spaces NEVER matter: «K - 18» === «k-18»
  t = t.replace(/\s+/g, '')
  // strip decoration that never changes math value
  t = t.replace(/[\\$]/g, '')
  t = t.replace(/[.,؛،;:!?]+$/g, '')
  return t
}

/* extract the FINAL value segment (usually after the last = or : ) */
function finalSegment(s: string): string {
  var t = normalizeForMatch(s)
  var parts = t.split(/[=:]/)
  for (var i = parts.length - 1; i >= 0; i--) {
    var seg = (parts[i] || '').trim()
    if (seg) return seg
  }
  return t
}

function stripFactorForm(s: string): string {
  // aaaaaaa (letter repeated n times) ≈ a^n — collapse runs of 3+ same letter
  return s.replace(/([a-z])\1{2,}/g, function (m, ch) { return ch + '^' + m.length })
}

/*
 * quickSmartMatch — no-AI fast path (كلام المستر: يفهم الإجابة النهائية، مش بالحرف).
 * المقارنة هنا بالـ VALUE بتاع الإجابة النهائية بس (equivalence) — مفيش أي
 * contains/substring (ده كان بيدي نتايج غلط: "15" كانت بتتحسب صح لما الصح "5").
 * returns true  → graded correct without AI (القيم متكافئة رقميًا/رمزيًا)
 * returns false → caller decides (empty answers)
 * returns null  → send to AI (it UNDERSTANDS the answer and decides)
 */
export function quickSmartMatch(
  studentAnswer: string,
  modelAnswer: string,
  acceptedAnswers: string[]
): boolean | null {
  var st = normalizeForMatch(studentAnswer)
  if (!st) return false
  var stFinal = stripFactorForm(finalSegment(st))
  if (!stFinal) return null

  var candidates: string[] = []
  ;(acceptedAnswers || []).forEach(function (a) { if (a && String(a).trim()) candidates.push(String(a).trim()) })
  if (modelAnswer && String(modelAnswer).trim()) candidates.push(String(modelAnswer).trim())

  for (var i = 0; i < candidates.length; i++) {
    var cand = candidates[i]
    var candFinal = stripFactorForm(finalSegment(cand))
    // الإجابة النهائية متكافئة رغم اختلاف الشكل: 1952 = ١٩٥٢م = 50% = 0.5
    if (candFinal && stFinal && exactEquivalent(stFinal, candFinal)) return true
    // النموذج نفسه ممكن يكون قيمة مباشرة من غير = (مثلًا "1952" أو سنة ميلاد)
    if (exactEquivalent(stFinal, cand)) return true
  }
  // مش متأكدين إنها متكافئة → الـ AI يفهم الإجابة ويقرر (مش حكم حرفي)
  return null
}

/* ---------- AI grading ---------- */

function buildAiPrompt(needAI: WritingAnswer[]): string {
  var lines: string[] = []
  lines.push('You are an expert, STRICT school teacher of Social Studies (الدراسات الاجتماعية) and History for the Egyptian curriculum, grading student written answers.')
  lines.push('')
  lines.push('CORE PRINCIPLE — grade against the MODEL ANSWER (الإجابة النموذجية) by MEANING and by the FINAL answer, never by literal wording:')
  lines.push('1. Find the student\'s FINAL answer — usually the last thing they wrote: after the last "=", ":", a boxed/underlined value, or the concluding line. Steps leading to it matter only for partial credit.')
  lines.push('2. Compare the student\'s final answer + key facts with the model answer. The student does NOT need to copy the model word-for-word — if their answer conveys the same correct fact(s), names, dates or reasons in their own words, it is CORRECT (full points).')
  lines.push('- Equivalent forms are CORRECT: ١٩٥٢ = 1952 = 1952م, different Arabic spellings of the same name/term, the same points listed in a different order, numeric forms ٥٠٪ = 50% = 0.5, 3:4 = 3/4, 3,5 = 3.5; units and labels are IGNORED (12 سم = 12 cm = 12).')
  /* (2026-و37) نفس قاعدة gradeTextAnswer (برومبت الامتحان) — صيغة المعكوس:
     "1/4 = x" === "x = 1/4" — عشان إعادة التصحيح تبقى مطابقة للتسليم الأول */
  lines.push('- REVERSED equation forms are the SAME answer: "1/4 = x" === "x = 1/4" — the variable name and its side/position NEVER matter')
  /* (2026-وN6) طلب المستر الحرفي: «مش عايز يكون في فرق ما بين الـ k السمول والكابتن —
     الحروف السمول والكابتن تكون هي هي، المصحح يعمل بذكاء»
     (2026-وN7) واضافته: «مش حرف الكاف بس، قصدي كل الحروف… والمسافات والكلام ده» */
  lines.push('- LETTER CASE NEVER MATTERS for ALL letters: "K - 18" === "k - 18", "X = 5" === "x = 5", "2K + 3" === "2k + 3", "ABC" === "abc" — capital and small letters are THE SAME in math variables/units/answers. A difference ONLY in letter case (K vs k) is NEVER a wrong answer — full points')
  lines.push('- SPACES NEVER MATTER (وN7): "K - 18" === "k-18" === "K  -  18" === "K- 18" — missing, extra or doubled spaces NEVER change the answer')
  lines.push('- ARABIC FORMS NEVER MATTER (وN7): "مُستطيل" === "مستطيل" (tashkeel ignored), "أب" === "اب" === "إب" === "آب" (hamza forms = alef), "علي" === "على", "مربعه" === "مربعة" — Arabic diacritics and letter variants NEVER change the answer')
  lines.push('- The final value may be CONTAINED in the model answer (the model shows full steps/details, the student wrote only the final result) → still CORRECT.')
  lines.push('- Messy wording, extra details or unusual formatting NEVER make a correct final answer wrong. Understand BOTH sides before deciding.')
  lines.push('- UNDERSTAND the answer like you are talking with the student — never grade by literal string matching. A small slip in a MIDDLE part that the student self-corrected right after does NOT make the answer wrong when they ENDED at the correct final answer — judge where they ENDED.')
  lines.push('- ALWAYS decide: every graded answer gets a definite isCorrect true or false — never leave one undecided.')
  lines.push('')
  lines.push('NO MODEL ANSWER? ANSWER IT YOURSELF:')
  lines.push('- If the model answer is (none): read the QUESTION carefully, work out the correct complete answer yourself (names, dates, reasons, key facts — as a strict teacher would), then grade the student answer against YOUR own answer.')
  lines.push('- Grade on the key facts AND the reasoning: complete correct facts → full points; correct idea with a small gap → about half; wrong or unrelated → 0.')
  lines.push('')
  lines.push('Scoring rules:')
  lines.push('- Final answer/key facts equal to the model → full points, isCorrect: true (even if the wording is messy or partially unreadable)')
  lines.push('- Correct approach with partially correct key facts → proportional points (rounded), isCorrect: false')
  lines.push('- Random text, copying the question, unrelated work, or empty → 0, isCorrect: false')
  lines.push('- If the student answer contains an image marker like [📷 صورة مرفقة: …] and no text, treat it as Not answered (0) — image-only answers cannot be graded here')
  lines.push('')
  lines.push('READ CAREFULLY (worst failure = grading a correct answer as wrong):')
  lines.push('- Re-read the student final answer TWICE before deciding. Read every digit/word carefully. Never confuse digits — if the final value or key facts you read equal the model answer, it is CORRECT, full stop.')
  lines.push('- Assume the student MEANT the closest valid interpretation of what they wrote, unless it is clearly a different answer.')
  lines.push('')
  /* (2026-و39) طلب المستر: التصحيح يفهم الإجابة «كأنها شات» — في الواجب والامتحان:
     إجابات قصيرة عامية ناقصة من غير رموز («يعني 1952»، «الناتج ٢»…) بتتحكم بالمعنى
     والقيمة النهائية مش بالصياغة ولا بالفورمات */
  lines.push('CHAT-LIKE ANSWER UNDERSTANDING (2026-و39 — mandatory):')
  lines.push('- The student answer may be written like a CHAT MESSAGE: short, colloquial, incomplete, no formal notation ("يعني 1952", "الناتج ٢", "هو 8 صح", "الإجابة الرابعة"). Judge the MEANING and the final VALUE, never the wording or format.')
  lines.push('- If the wording differs from the model answer but the value/meaning is the same → CORRECT with full points. Colloquial fillers (يعني/بص/تقريبا), missing punctuation, spelling noise or casual phrasing NEVER make a correct value wrong.')
  lines.push('- If a phrase is ambiguous, pick the most plausible reading that matches the model answer before deciding wrong. Only mark wrong when the value/meaning is truly different.')
  lines.push('')
  lines.push('FEEDBACK STYLE (2026-و24-c + 2026-و30 — the teacher wants a PERSONAL note on EVERY question, like a teacher sitting with the student):')
  lines.push('- LANGUAGE IS MANDATORY: عامية مصرية بسيطة (Egyptian COLLOQUIAL Arabic) — ممنوع منعاً باتاً الفصحى. لا «حدث/ثم/قمت ب/خطأ في» — استخدم «بص، خلي بالك، اللي حصل إن، طبّق تاني، برافو، مش، ده/دي، عشان». Talk DIRECTLY to the student (استخدم «إنت») — 2-3 short sentences.')
  lines.push('- CORRECT: praise + say exactly WHAT the student did right (the key facts/points he covered and how). Example: «برافو عليك! غطيت أسباب الحدث الأساسية كلها بالترتيب وده اللي خلّى إجابتك صح — كمل كده.»')
  lines.push('- WRONG: (1) point at the EXACT part/key fact where the answer went wrong (the missing/wrong reason, date or term), (2) show the correct idea/way to answer it, (3) give the correct answer. Example: «بص يا بطل، اللي حصل إنك خلطت بين السبب السياسي والاقتصادي — خلي بالك، الصح إن الحدث حصل بسبب كذا والنتيجة كانت كذا. طبّق تاني وجاوب بالأسباب بالترتيب عشان تاخد الدرجة كاملة.»')
  lines.push('- NEVER generic. A bare «إجابة غلط» or «إجابة صح» alone is FORBIDDEN — every note must tell the student where he stands and what to do next. And NEVER write in فصحى (مثلاً «حدث خطأ في الإجابة» ممنوعة — قول «اللي حصل إنك غلطت في السبب ده»).')
  lines.push('')
  lines.push('MATH NOTATION IN FEEDBACK (2026-و33 — mandatory, the platform renders these as real symbols for the student):')
  lines.push(NOTATION_RULES)
  lines.push('')
  lines.push('ENGLISH/SUBJECT TERMS IN FEEDBACK (2026-و34 — mandatory, the platform lesson terms):')
  lines.push(ENGLISH_TERMS_RULE)
  lines.push('')
  lines.push('Return ONE valid JSON array ONLY — no markdown fences, no text before or after:')
  lines.push('[{"index":0,"awardedPoints":5,"isCorrect":true,"feedback":"..."}]')
  lines.push('The index matches the question order below.')
  lines.push('')
  lines.push('Questions to grade:')
  needAI.forEach(function (wa, idx) {
    lines.push('--- Question ' + idx + ' (max ' + (wa.points || 0) + ' pts) ---')
    lines.push('Question: ' + repairText(wa.question || ''))
    lines.push('Student answer: ' + repairText(wa.answer || ''))
    lines.push('Model answer (الإجابة النموذجية): ' + repairText(wa.modelAnswer || '(none)'))
    if (wa.acceptedAnswers && wa.acceptedAnswers.length > 0) {
      lines.push('Accepted final answers: ' + wa.acceptedAnswers.join(' | '))
    }
    lines.push('')
  })
  return lines.join('\n')
}

/* tolerant JSON-array extraction (survives trailing garbage / fences) */
function parseAiArray(text: string): any[] | null {
  if (!text) return null
  var m = text.match(/\[[\s\S]*\]/)
  if (!m) return null
  var raw = repairModelJson(m[0])
  try { return JSON.parse(raw) } catch (e) {}
  for (var i = raw.length - 1, a = 0; i > 0 && a < 200; i--) {
    var c = raw.charAt(i)
    if (c === ']' || c === '}') {
      a++
      try { return JSON.parse(raw.substring(0, i + 1)) } catch (e) {}
    }
  }
  return null
}

/*
 * gradeWritingSmart — full pipeline for a list of writing answers.
 * Fast path first (no AI needed for clean matches), AI for the rest.
 * Verdicts are decisive: 'manual' only when there is genuinely nothing
 * to grade (no model answer) or the AI itself failed — مش "تصحيح عشوائي".
 */
export async function gradeWritingSmart(writingAnswers: WritingAnswer[]): Promise<{
  graded: GradedAnswer[]
  aiUsed: boolean
}> {
  var graded: GradedAnswer[] = []
  var needAI: WritingAnswer[] = []
  var needAIIdx: number[] = []

  for (var i = 0; i < writingAnswers.length; i++) {
    var wa = writingAnswers[i]
    var maxPts = wa.points || 1
    var answerText = wa.answer || ''

    // empty → 0
    if (!answerText.trim() || answerText.trim() === '[📷 صورة مرفقة]') {
      graded[i] = {
        question: wa.question,
        answer: answerText,
        modelAnswer: wa.modelAnswer || '',
        awardedPoints: 0,
        maxPoints: maxPts,
        isCorrect: false,
        feedback: 'لم يتم الإجابة',
        gradingStatus: 'graded',
      }
      continue
    }

    // fast path
    var quick = quickSmartMatch(answerText, wa.modelAnswer || '', wa.acceptedAnswers || [])
    if (quick === true) {
      /* 2026-و24-c — الملاحظة السريعة بقت شخصية زي معلم بيتكلم مع الطالب.
         مرادف finalAnswerCandidates في منصة القائد: الجزء الأخير من الإجابة
         (بعد آخر = أو :) — لو مش موجود ناخد أول 40 حرف من الإجابة نفسها */
      var stParts = String(answerText || '').split(/[=:]/)
      var stCand = (stParts[stParts.length - 1] || '').trim() || answerText.trim().slice(0, 40)
      graded[i] = {
        question: wa.question,
        answer: answerText,
        modelAnswer: wa.modelAnswer || '',
        awardedPoints: maxPts,
        maxPoints: maxPts,
        isCorrect: true,
        feedback: 'برافو عليك ✓ الإجابة النهائية (' + String(stCand).slice(0, 40) + ') مطابقة للإجابة الصحيحة',
        gradingStatus: 'graded',
      }
      continue
    }

    // no model answer at all → STILL grade with AI (it answers the question itself)
    // (old behavior left this as "يحتاج تصحيح يدوي" — the teacher wants NOTHING left ungraded)

    needAI.push(wa)
    needAIIdx.push(i)
    graded[i] = {
      question: wa.question,
      answer: answerText,
      modelAnswer: wa.modelAnswer || '',
      awardedPoints: 0,
      maxPoints: maxPts,
      isCorrect: false,
      feedback: 'بانتظار التصحيح',
      gradingStatus: 'pending',
    }
  }

  if (needAI.length === 0) {
    return { graded: graded, aiUsed: false }
  }

  /* (2026-وN8) كان القفل هنا على مفتاح Gemini — دلوقتي المحرك الأول (ZAI)
     بيفهم الماث بتفكير عميق ومش محتاج مفتاح أصلًا، فبنكمل دايمًا والفولباك
     الحتمي (heuristic) تحت شغال لو كل المحركات وقعت */
  var promptN8 = buildAiPrompt(needAI)

  /* (2026-وN8) طلب المستر الحرفي: «فيا ريت في نموذج أعلى من كده يفهم الماث»
     المحرك 1: ZAI بتفكير عميق (Chain-of-Thought رياضي حقيقي — مجاني وبلا حصص)
     المحرك 2: Gemini Pro (أعلى موديل متاح عند المفتاح)
     المحرك 3: Gemini Flash (محاولة إعادة زي ما كانت) */
  var result = await zaiGradeText(promptN8, { timeoutMs: 90000, thinking: true })

  if (!result.ok || !result.text) {
    result = await callGeminiCentral({
      parts: [{ text: promptN8 }],
      /* (2026-وN8) سلسلة التصحيح: Pro أولاً وبعده Flash */
      models: GEMINI_GRADING_MODELS.concat(GEMINI_MODELS),
      generationConfig: { temperature: 0.1, maxOutputTokens: 8192 },
      timeoutMs: 90000,
    })
  }

  // one retry on transient failure
  if (!result.ok || !result.text) {
    result = await callGeminiCentral({
      parts: [{ text: promptN8 }],
      models: GEMINI_GRADING_MODELS.concat(GEMINI_MODELS),
      generationConfig: { temperature: 0.1, maxOutputTokens: 8192 },
      timeoutMs: 90000,
    })
  }

  if (!result.ok) {
    // AI failed twice → heuristic fallback (never leave anything ungraded)
    for (var k = 0; k < needAIIdx.length; k++) {
      var gi = needAIIdx[k]
      graded[gi] = heuristicFallback(graded[gi], needAI[k])
    }
    return { graded: graded, aiUsed: false }
  }

  var aiResults = parseAiArray(result.text || '')
  if (aiResults && Array.isArray(aiResults)) {
    var aiVerdictPairs: { n: number; idx: number }[] = []
    for (var n = 0; n < needAIIdx.length; n++) {
      var idx = needAIIdx[n]
      var wa2 = needAI[n]
      var aiRes: any = null
      for (var r = 0; r < aiResults.length; r++) {
        if (aiResults[r] && Number(aiResults[r].index) === n) { aiRes = aiResults[r]; break }
      }
      if (!aiRes) {
        // AI skipped this index → heuristic fallback for it
        graded[idx] = heuristicFallback(graded[idx], wa2)
        continue
      }
      var awarded = Math.min(Math.max(Math.round(Number(aiRes.awardedPoints) || 0), 0), wa2.points || 1)
      graded[idx].awardedPoints = awarded
      graded[idx].isCorrect = awarded >= Math.ceil((wa2.points || 1) * 0.5) && awarded > 0
      graded[idx].feedback = sanitizeMathText(String(aiRes.feedback || (awarded > 0 ? 'صحيح' : 'غير صحيح'))).slice(0, 300)
      graded[idx].gradingStatus = 'graded'
      aiVerdictPairs.push({ n: n, idx: idx })
    }
    /* (2026-و25 نقل 25-a) STRICT VERIFY — لكل إجابة الـ AI ما أعطاش الدرجة الكاملة
       (خصوصًا الأصفار اللي بتبوّظ الطالب) بنعمل نداء تحقق ثاني رخيص بيقارن
       قيم/حقائق الإجابة النهائية بس — لو نفس القيمة/الحقيقة يقلب صح كاملة.
       بحد أقصى 6 تحققات لكل دفعة عشان مهلة السيرفلس، وبتسلسل (مش متوازي). */
    var verifyBudget = 6
    for (var vp = 0; vp < aiVerdictPairs.length && verifyBudget > 0; vp++) {
      var pair = aiVerdictPairs[vp]
      var waV = needAI[pair.n]
      var gV = graded[pair.idx]
      var vMax = waV.points || 1
      if (!gV || gV.gradingStatus !== 'graded') continue
      if (Number(gV.awardedPoints) >= vMax) continue
      if (!waV.modelAnswer && !(waV.acceptedAnswers && waV.acceptedAnswers.length > 0)) continue
      var sVc = finalAnswerCandidates(waV.answer || '').slice(0, 3)
      if (sVc.length === 0) continue
      var mVc = modelFinalCandidates(waV.modelAnswer || '', waV.acceptedAnswers || []).slice(0, 3)
      if (mVc.length === 0) continue
      verifyBudget--
      try {
        var sameV = await verifyFinalAnswerEqual({ studentFinals: sVc, modelFinals: mVc, question: waV.question })
        if (sameV) {
          gV.awardedPoints = vMax
          gV.isCorrect = true
          gV.feedback = String('برافو عليك ✓ الإجابة النهائية (' + sVc[0] + ') مطابقة للإجابة الصحيحة — تم التأكد من القيمة مرتين').slice(0, 300)
        }
      } catch (vErr) { console.error('[gradeWritingSmart] verify error:', vErr) }
    }
  } else {
    for (var m2 = 0; m2 < needAIIdx.length; m2++) {
      graded[needAIIdx[m2]] = heuristicFallback(graded[needAIIdx[m2]], needAI[m2])
    }
  }

  return { graded: graded, aiUsed: true }
}

/*
 * gradeFallbackDecisive — public wrapper around the last-resort deterministic
 * grader. Used by /api/homework/submit whenever the AI call fails, so a
 * submission NEVER sits on "manual" status: there is always a definite
 * grade (final-answer equivalence → full, similarity → half, else 0).
 * The teacher can still override any verdict from the admin panel.
 */
export function gradeFallbackDecisive(wa: WritingAnswer): GradedAnswer {
  var slot: GradedAnswer = {
    question: wa.question,
    answer: wa.answer || '',
    modelAnswer: wa.modelAnswer || '',
    awardedPoints: 0,
    maxPoints: wa.points || 1,
    isCorrect: false,
    feedback: '',
    gradingStatus: 'graded',
  }
  return heuristicFallback(slot, wa)
}

/*
 * heuristicFallback — last-resort deterministic grading (no AI).
 * Compares the normalized FINAL segments (and overall text similarity) of the
 * student answer vs the model answer. Guarantees a definite grade so the
 * student NEVER sees "يحتاج تصحيح يدوي" — the teacher can still override.
 */
function heuristicFallback(slot: GradedAnswer, wa: WritingAnswer): GradedAnswer {
  var st = normalizeForMatch(wa.answer || '')
  var model = normalizeForMatch(wa.modelAnswer || '')
  var maxPts = wa.points || 1
  var awarded = 0
  var feedback = 'الإجابة مش مطابقة للإجابة النموذجية'

  /* (2026-و25 نقل 25-a) محاولة فعلية من الطالب؟ نص ≥ 3 حروف معنوية أو صورة مرفوعة */
  var realAttempt = (!!st && st.replace(/[^0-9a-zA-Z\u0600-\u06FF]/g, '').length >= 3) || /\[📷/.test(wa.answer || '')
  var hasImage = /\[📷/.test(wa.answer || '')

  /* (2026-و25 نقل 25-a) فاضي تمامًا (مفيش نص ومفيش صورة) → صفر صريح «لم يتم الإجابة»
     من أول سطر — نفس رسالة مسار gradeWritingSmart، مهما كان فيه نموذجية أو لا */
  if (!st && !hasImage) {
    return {
      question: slot.question,
      answer: slot.answer,
      modelAnswer: slot.modelAnswer,
      awardedPoints: 0,
      maxPoints: maxPts,
      isCorrect: false,
      feedback: 'لم يتم الإجابة',
      gradingStatus: 'graded',
    }
  }

  if (!model) {
    // nothing to compare with at all → count anything written as attempted work
    if (realAttempt) {
      awarded = Math.ceil(maxPts / 2)
      feedback = 'الإجابة مكتوبة بس محتاجة مراجعة المستر النهائية'
    } else {
      awarded = 0
      feedback = 'لم يتم الإجابة'
    }
  } else {
    var stFinal = stripFactorForm(finalSegment(st))
    var mFinal = stripFactorForm(finalSegment(model))
    var sim = bigramSimilarity(st, model)
    if (stFinal && mFinal && (stFinal === mFinal || exactEquivalent(stFinal, mFinal))) {
      awarded = maxPts
      feedback = 'الإجابة النهائية مطابقة للإجابة النموذجية ✓'
    } else if (sim >= 0.55) {
      awarded = Math.ceil(maxPts / 2)
      feedback = 'فيه تشابه جزئي مع الحل النموذجي — راجعها مع المستر'
    } else if (hasImage) {
      /* 2026-و25 نقل 25-a — صورة مرفوعة مقدرناش نقراها محليًا في المسار النصي →
         نص درجة المحاولة + مراجعة بدل صفر (زي decisiveImageFallback بالظبط) */
      awarded = Math.ceil(maxPts / 2)
      feedback = 'درجة مؤقتة — صورة الحل محتاجة مراجعة المستر وهيعدلها لو لزم'
    } else if (realAttempt && (sim >= 0.30 || sharedValueToken(st, model))) {
      /* 2026-و25 نقل 25-a — علاج «كله غلط. حرام»: محاولة حقيقية فيها علاقة بالحل
         (كلمة/رقم مشترك أو تشابه ≥ 0.30) ومقدرناش نحكم بقوة ← نص الدرجة
         + ملاحظة مراجعة صريحة — ممنوع صفر صامت. المستر يقدر يعدلها من لوحته
         لو الغلط حقيقي. */
      awarded = Math.ceil(maxPts / 2)
      feedback = 'درجة مؤقتة — مقدرناش نحكم بدقة على إجابتك والمستر هيعدلها لو لزم'
    }
    /* كلام ضايع تمامًا (مفيش أي كلمة/رقم مشترك ولا تشابه) → 0 زي ما هو */
  }

  return {
    question: slot.question,
    answer: slot.answer,
    modelAnswer: slot.modelAnswer,
    awardedPoints: awarded,
    maxPoints: maxPts,
    isCorrect: awarded >= Math.ceil(maxPts * 0.5) && awarded > 0,
    feedback: feedback,
    gradingStatus: 'graded',
  }
}

/* bigram Dice similarity 0..1 — cheap, deterministic */
function bigramSimilarity(a: string, b: string): number {
  var cleanA = a.replace(/[^0-9a-z\u0600-\u06FF]/g, '')
  var cleanB = b.replace(/[^0-9a-z\u0600-\u06FF]/g, '')
  if (cleanA.length < 2 || cleanB.length < 2) return 0
  var grams: Record<string, number> = {}
  var total = 0
  for (var i = 0; i < cleanA.length - 1; i++) {
    var g = cleanA.substring(i, i + 2)
    grams[g] = (grams[g] || 0) + 1
    total++
  }
  var hits = 0
  for (var j = 0; j < cleanB.length - 1; j++) {
    var g2 = cleanB.substring(j, j + 2)
    if (grams[g2] && grams[g2] > 0) { hits++; grams[g2]-- }
  }
  var denom = total + (cleanB.length - 1)
  return denom > 0 ? (2 * hits) / denom : 0
}

/* (2026-و25 نقل 25-a) هل إجابة الطالب فيها أي رقم أو كلمة موجودة في النموذج؟
   ده الدليل الرخيص إن فيه علاقة حقيقية بين شغل الطالب والحل — بساعده نمنع
   صفر صامت لمحاولة حقيقية مقدرناش نحكم بقية (في الدراسات: أسماء/تواريخ/مصطلحات
   هي الإشارة القوية — "الزعيم سعد زغلول 1924" ضد نموذج فيه "سعد زغلول" بيتشاركوا). */
function sharedValueToken(studentNorm: string, modelNorm: string): boolean {
  if (!studentNorm || !modelNorm) return false
  var tokens = studentNorm.match(/\d+(?:\.\d+)?|[a-z\u0600-\u06FF]{2,}/g) || []
  for (var i = 0; i < tokens.length; i++) {
    if (modelNorm.indexOf(tokens[i]) !== -1) return true
  }
  return false
}
