import { NextRequest, NextResponse } from 'next/server'
import { db, safeWrite } from '@/lib/db'
import { passwordMatches, storePassword, looksHashed } from '@/lib/student-auth'
import { checkLock, recordLoginFail, recordLoginSuccess, lockMessage } from '@/lib/login-lockout'
import { encPw } from '@/lib/password-vault'
import { makeLibsqlClient, ensureSchema } from '@/lib/ensure-schema'
import { gradeWhere, storeGrade } from '@/lib/grade-names' // (S-4b توحيد الصفوف)
import { sweepStaleVideoOpens } from '@/lib/video-open-log' // (ر5) فخ الفيديو
import { verifyAdminRequest } from '@/lib/admin-session'

// ============================================================
// نظام ربط الجهاز — إصدار 5 (البساطة نفسها)
// ============================================================
// طلب المستر الحرفي (المرة دي من غير أي تعقيد):
//   "أي طالب يعمل تسجيل دخول دلوقتي أو يعمل إنشاء حساب — تاخد بيانات
//    الجهاز بتاعته وهو ده الجهاز اللي يدخل بيه على طول، جهاز واحد بس"
//
// القواعد (كلها):
//   1) أول تسجيل دخول ناجح (أو إنشاء حساب) → الجهاز ده بيتسجل **للأبد**
//   2) أي جهاز تاني → مرفوض برسالة واضحة (يروح قسم الشكاوي)
//   3) المستر عنده زرار واحد بس في لوحة التحكم: "فك الربط" — بعد فك
//      الربط أول جهاز يدخل تاني بيبقى جهاز الحساب الجديد للأبد
//   4) مفيش أي إعادة ربط تلقائية لأي جهاز غريب — عمرها ما تحصل
// ============================================================

// ===== إصلاح ذاتي للجدول (مهم للإنتاج) =====
var schemaReady: Promise<void> | null = null
function ensureStudentSchema(): Promise<void> {
  if (!schemaReady) {
    schemaReady = (async function () {
      // إصلاح الجدول الذاتي (أعمدة ناقصة في الإنتاج)
      try {
        var client = makeLibsqlClient()
        if (client) {
          try { await ensureSchema(client) } finally { try { await client.close() } catch (e2) {} }
        }
      } catch (e) {}
      /* (2026-و29) عمود مجموعة الطالب — لوحة الأدمن بتقرأه في findMany
         فلازم يتضاف قبل أول استعلام (نفس نمط defensive ALTERs في المشروع) */
      try { await db.$executeRawUnsafe("ALTER TABLE Student ADD COLUMN groupId TEXT DEFAULT ''") } catch (e) {}
      // ============================================================
      // **فك ربط كل الأجهزة الموجودة — لمرة واحدة (طلب المستر 2026-ح)**
      // ============================================================
      // "بص من أول دلوقتي أنا عاوزك تعملي دي: لحاجة تفك الربط خالص
      //  من على كل الأجهزة اللي موجودة" — بنمسح كل الروابط القديمة
      // (اللي كانت متلخبطة وبتحجب طلاب من أجهزتهم) وبنبدأ صفحة جديدة:
      // أول جهاز يعمله تسجيل دخول بعد التحديث = جهاز الحساب للأبد.
      // العلم في SiteConfig بيمنع تكرار المسح.
      try {
        var flag = null as any
        try { flag = await db.siteConfig.findUnique({ where: { key: 'device_reset_v5' } }) } catch (e0) {}
        if (!flag || flag.value !== '1') {
          try {
            await db.student.updateMany({
              data: { deviceId: '', deviceFp: '', deviceTraits: '', creationDeviceId: '', creationDeviceFp: '', allowAllDevices: false },
            })
            try {
              await db.siteConfig.create({ data: { key: 'device_reset_v5', value: '1' } })
            } catch (e1) {
              try { await db.siteConfig.update({ where: { key: 'device_reset_v5' }, data: { value: '1' } }) } catch (e2) {}
            }
            console.log('[device-reset-v5] تم فك ربط كل الأجهزة القديمة — أول تسجيل دخول بعد كده بيربط الحساب بجهازه للأبد')
          } catch (e3) {
            console.error('[device-reset-v5] failed:', e3)
          }
        }
      } catch (eReset) {}
      // ============================================================
      // (ز30 — طلب المستر) توحيد حالة الطلاب المتقبلين تلقائيًا
      // ============================================================
      // الطلاب اللي اتسجلوا في فترة القبول التلقائي الأولانية كانوا بيتكتبوا
      // بـ status='active' — وده مش مفهوم عند بقية المنصة (تسجيل الدخول
      // والفلترة والإحصائيات والإشعارات كلها بتفهم 'approved') فكان الطالب
      // بياخد «تم حذف حسابك» لو عمل دخول! بنوحدهم كلهم على 'approved' لمرة واحدة.
      try {
        var migFlag = null as any
        try { migFlag = await db.siteConfig.findUnique({ where: { key: 'status_active_migration_v1' } }) } catch (eM0) {}
        if (!migFlag || migFlag.value !== '1') {
          var migrated = 0
          try { migrated = await db.$executeRawUnsafe("UPDATE Student SET status = 'approved' WHERE status = 'active'") } catch (eM1) {}
          try {
            await db.siteConfig.create({ data: { key: 'status_active_migration_v1', value: '1' } })
          } catch (eM2) {
            try { await db.siteConfig.update({ where: { key: 'status_active_migration_v1' }, data: { value: '1' } }) } catch (eM3) {}
          }
          if (migrated > 0) console.log('[status-migration-v1] تم تحويل ' + migrated + ' طالب من active إلى approved — كلهم مقبولين زي ما المستر عايز')
        }
      } catch (eMig) {}
    })()
  }
  return schemaReady
}

// ===== أدوات تصنيف قيم الجهاز =====
// الهوية الفريدة (dev_) = رقم عشوائي لكل متصفح — الأساس في المطابقة
// البصمة (dv3_/dv2_) = ناتج خصائص الجهاز — بتنقذ الدخول لو بيانات المتصفح اتمسحت
function pickDeviceIds(candidates: string[]): { uuid: string; fp: string; uuids: string[]; dv3: string[]; dv2: string[] } {
  var uuids: string[] = []
  var dv3: string[] = []
  var dv2: string[] = []
  for (var i = 0; i < candidates.length; i++) {
    var c = candidates[i]
    if (!c) continue
    if (c.indexOf('dev_') === 0) { if (uuids.indexOf(c) === -1) uuids.push(c) }
    else if (
      c.indexOf('dv3_') === 0 ||
      /* (وN8) البصمات المستقرة الجديدة dv3g_/dv3s_ بتتحسب عيلة البصمة —
         عشان نفس الجهاز يتعرف عليه حتى لو الكانفس/GPU أو الزوم غيروا
         البصمة الكاملة بعد تحديث المتصفح */
      c.indexOf('dv3g_') === 0 ||
      c.indexOf('dv3s_') === 0
    ) {
      if (dv3.indexOf(c) === -1) dv3.push(c)
    }
    else if (c.indexOf('dv2_') === 0) { if (dv2.indexOf(c) === -1) dv2.push(c) }
  }
  return { uuid: uuids[0] || '', fp: (dv3[0] || dv2[0] || ''), uuids: uuids, dv3: dv3, dv2: dv2 }
}

// ===== مطابقة مكوّنات الجهاز (التعرف على نفس الموبايل/الكمبيوتر فعلًا) =====
// لو الهوية والبصمة اختلفوا (مسح بيانات المتصفح / لف الشاشة / تحديث المتصفح)
// بنقارن مكوّنات الجهاز المخزنة مع الواردة: الشاشة + المنصة لازم يتطابقوا،
// والباقي 70%+ — كده نفس الجهاز بيتعرف عليه حتى بعد مسح بيانات التصفح،
// وموبايل تاني مختلف بيرفض (ده اللي يمنع مشاركة الحسابات).
function parseTraitsJson(s: any): Record<string, string> | null {
  try {
    if (!s || typeof s !== 'string' || s.length < 10 || s.length > 4000) return null
    var o = JSON.parse(s)
    if (!o || typeof o !== 'object' || Array.isArray(o)) return null
    return o
  } catch (e) { return null }
}

// مقاس الشاشة بيتقارن من غير ترتيب (الصغير×الكبير) — لف الموبايل ما يكسرش المطابقة
function dimsPair(t: Record<string, string>): string {
  var a = parseInt(t.sw || '0', 10) || 0
  var b = parseInt(t.sh || '0', 10) || 0
  return a < b ? a + 'x' + b : b + 'x' + a
}

function traitsMatchSameDevice(stored: Record<string, string> | null, fresh: Record<string, string> | null): boolean {
  if (!stored || !fresh) return false
  if (stored.fallback === '1' || fresh.fallback === '1') return false
  if (dimsPair(stored) !== dimsPair(fresh)) return false
  var hard = ['platform']
  for (var i = 0; i < hard.length; i++) {
    if (String(stored[hard[i]] || '') !== String(fresh[hard[i]] || '')) return false
  }
  var keys = ['ua', 'lang', 'langs', 'cd', 'aw', 'ah', 'cores', 'mem', 'touch', 'tz', 'canvas', 'webgl']
  var hit = 0
  for (var j = 0; j < keys.length; j++) {
    if (String(stored[keys[j]] || '') === String(fresh[keys[j]] || '')) hit++
  }
  /* (وN8) العتبة نزلت 0.7 → 0.55 — طلب المستر عشان ناس كتير في مصر
     اتقفلت من جهازها: تحديث المتصفح بيغير الكانفس + الزوم بيغير الأبعاد
     المتاحة + مسح بيانات التصفح بيغير اللغات — المكوّنات الصلبة
     (المقاس + المنصة) لازمة دايمًا، والباقي نصهم كفاية */
  return hit / keys.length >= 0.55
}

var LEGACY_IDS = ['null', 'undefined', 'dev_null', 'none', '']
function cleanId(v: any): string {
  var s = String(v || '').trim()
  return LEGACY_IDS.indexOf(s) !== -1 ? '' : s
}

// أنواع الأجهزة المسموح تخزينها: موبايل/تابلت/كمبيوتر
var DEVICE_TYPES = ['mobile', 'tablet', 'computer']
function pickDeviceType(v: any): string {
  return typeof v === 'string' && DEVICE_TYPES.indexOf(v) !== -1 ? v : ''
}

/* (وN8) إخفاء الحساس من ردود الطالب — كلمة السر ومكوّنات الجهاز
   عمرها ما ترجع للطالب/لأي حد مش أدمن (كانوا بيتسربوا في رد الدخول) */
function safeStudentOut(s: any): any {
  if (!s) return s
  return {
    id: s.id,
    name: s.name,
    phone: s.phone,
    grade: s.grade,
    status: s.status,
    parentName: s.parentName || '',
    parentPhone: s.parentPhone || '',
    isPaidAccess: !!s.isPaidAccess,
    loginCount: s.loginCount || 0,
    lastLogin: s.lastLogin || null,
    deviceType: s.deviceType || '',
    createdAt: s.createdAt,
    updatedAt: s.updatedAt,
    watchedVideoCount: 0,
    _count: s._count,
  }
}

export async function GET(request: NextRequest) {
  try {
    await ensureStudentSchema()
    var searchParams = new URL(request.url).searchParams
    var phone = searchParams.get('phone')
    var grade = searchParams.get('grade')
    var status = searchParams.get('status')
    var keyword = searchParams.get('keyword')
    var page = parseInt(searchParams.get('page') || '1')
    var pageSize = parseInt(searchParams.get('pageSize') || '20')

    if (phone) {
      // ===== تسجيل الدخول =====
      var password = searchParams.get('password') || ''
      var candidates: string[] = []
      try {
        var rawIds = JSON.parse(searchParams.get('deviceIds') || '[]')
        if (Array.isArray(rawIds)) {
          for (var ci = 0; ci < rawIds.length; ci++) {
            if (typeof rawIds[ci] === 'string' && rawIds[ci] && candidates.indexOf(rawIds[ci]) === -1) candidates.push(rawIds[ci])
          }
        }
      } catch (e) {}
      var deviceIdParam = searchParams.get('deviceId') || ''
      if (deviceIdParam && candidates.indexOf(deviceIdParam) === -1) candidates.unshift(deviceIdParam)
      var current = pickDeviceIds(candidates)
      /* ===== (2026-و37) علاج «الباسورد غلط» العشوائية رغم صحة البيانات =====
         التشخيص كان 3 أسباب مجتمعة:
         (أ) قراءة الطالب من Turso من غير إعادة محاولة — أي CONNRESET/BUSY لحظي
             كان بيرجّع فشل والدخول بيقع على «غلط» بعد إعادة المحاولة اليدوية
         (ب) الرقم بيتقارن حرفيًا — طالب كتب رقمه بمسافة أو +20 أو أرقام عربية
             كان بياخد «مش لاقيينك» رغم إن حسابه موجود
         (ج) الباسورد بيتقارن حساس لحالة الحروف — الكيبورد بيكتب أول حرف
             كابيتال لوحده (Auto-Capitalization) وكان بيكسر الدخول الصح
         الحل: تطبيع الرقم (مسافات/+20/أرقام عربية) + مقارنة باسورد غير حساسة
         لحالة الحروف + إعادة محاولة القراءة مع withRetry + سبب واضح في الرد */
      var normLoginPhone = function (v: string): string {
        var t = String(v || '')
        t = t.replace(/[٠-٩]/g, function (d) { return String('٠١٢٣٤٥٦٧٨٩'.indexOf(d)) })
        t = t.replace(/[۰-۹]/g, function (d) { return String('۰۱۲۳۴۵۶۷۸۹'.indexOf(d)) })
        var digits = t.replace(/[^0-9]/g, '')
        // +20 1XXXXXXXXX (12+ رقم بيبدأ بـ 20) → 0 + آخر 11 رقم
        if (digits.length === 12 && digits.indexOf('20') === 0) digits = '0' + digits.slice(2)
        else if (digits.length > 11) digits = digits.slice(digits.length - 11)
        else if (digits.length === 10 && digits.indexOf('1') === 0) digits = '0' + digits
        return digits
      }
      var phoneVariants: string[] = [phone]
      var phoneNorm = normLoginPhone(phone)
      if (phoneNorm && phoneVariants.indexOf(phoneNorm) === -1) phoneVariants.push(phoneNorm)
      if (phoneNorm.length === 11 && phoneNorm.indexOf('0') === 0) {
        var phoneIntl = '20' + phoneNorm.slice(1)
        if (phoneVariants.indexOf(phoneIntl) === -1) phoneVariants.push(phoneIntl)
      }
      var noStore = { 'Cache-Control': 'no-store' }
      try {
        var student = null as any
        var findByPhone = function (p: string) {
          return safeWrite(function () { return db.student.findFirst({ where: { phone: p } }) })
        }
        try {
          student = await findByPhone(phoneVariants[0])
          if (!student) {
            for (var pvi = 1; pvi < phoneVariants.length; pvi++) {
              student = await findByPhone(phoneVariants[pvi])
              if (student) break
            }
          }
        } catch (qErr: any) {
          await ensureStudentSchema()
          student = await findByPhone(phoneVariants[0])
          if (!student) {
            for (var pvj = 1; pvj < phoneVariants.length; pvj++) {
              student = await findByPhone(phoneVariants[pvj])
              if (student) break
            }
          }
        }
        if (!student) {
          /* (و140) قفل تصاعدي — الرقم الغلط كمان بيعدّ */
          try {
            var lockNF = await checkLock(phoneNorm)
            if (lockNF.locked) {
              return NextResponse.json({ students: [], total: 0, page: 1, pageSize: 1, totalPages: 0, reason: 'wrong_password', error: lockMessage(lockNF) }, { status: 429, headers: noStore })
            }
            var nf = await recordLoginFail(phoneNorm)
            if (nf.lockedNow) {
              return NextResponse.json({ students: [], total: 0, page: 1, pageSize: 1, totalPages: 0, reason: 'wrong_password', error: nf.message }, { status: 429, headers: noStore })
            }
          } catch (eLNF) {}
          /* سبب واضح للواجهة: الرقم نفسه مش مسجل — بدل رسالة «الباسورد غلط» المضللة */
          return NextResponse.json({ students: [], total: 0, page: 1, pageSize: 1, totalPages: 0, reason: 'not_found' }, { headers: noStore })
        }
        // الباسورد الأول — لو غلط مفيش أي حاجة اسمها جهاز
        // (2026-و29) المقارنة بعد تطبيع الأرقام العربية/الفارسية + شيل المسافات
        // — الطالب اللي بيكتب باسورده بأرقام عربية (١٢٣٤٥٦) كان بيضل «غلط» رغم صحته
        // (2026-و37) + المقارنة بقت مش حساسة لحالة الحروف (كابيتال لوج الكيبورد)
        var normPwd = function (v: string): string {
          var t = String(v || '')
          t = t.replace(/[٠-٩]/g, function (d) { return String('٠١٢٣٤٥٦٧٨٩'.indexOf(d)) })
          t = t.replace(/[۰-۹]/g, function (d) { return String('۰۱۲۳۴۵۶۷۸۹'.indexOf(d)) })
          return t.replace(/\s+/g, '').trim().toLowerCase()
        }
        /* (و140) مقارنة bcrypt-aware — القاعدة ما فيهاش نص صريح بعد الترقية */
        var storedPw140 = String((student as any).password || '')
        var pwOk140 = passwordMatches(storedPw140, password)
        if (!password || !pwOk140) {
          try {
            var fAcc = await recordLoginFail(phoneNorm)
            if (fAcc.lockedNow) {
              return NextResponse.json({ students: [], total: 0, page: 1, pageSize: 1, totalPages: 0, reason: 'wrong_password', error: fAcc.message }, { status: 429, headers: noStore })
            }
          } catch (eLF) {}
          return NextResponse.json({ students: [], total: 0, page: 1, pageSize: 1, totalPages: 0, reason: 'wrong_password' }, { headers: noStore })
        }
        /* (و140) الدخول الصح بيمسح القفل + يرقّي الحاش القديم لbcrypt + نسخة الخزنة */
        try {
          recordLoginSuccess(phoneNorm)
        } catch (eLS) {}
        try {
          var updates140: any = {}
          if (!looksHashed(storedPw140)) updates140.password = hashPassword(password)
          if (!String((student as any).passwordEnc || '')) updates140.passwordEnc = await encPw(storePassword(password))
          if (Object.keys(updates140).length) {
            await safeWrite(function () { return db.student.update({ where: { id: (student as any).id }, data: updates140 }) })
          }
        } catch (eV140) {}
        // الحسابات المرفوضة ممنوع تدخل خالص — رسالة المستر الحرفية (ر5)
        var st = (student as any).status
        if (st === 'rejected' || st === 'refused') {
          return NextResponse.json(
            { students: [], deviceBlocked: false, error: '❌ حسابك مرفوض من المنصة — لو عندك أي استفسار كلم المستر' },
            { status: 403 }
          )
        }

        // (ر5) فخ الفيديو — الفحص الصارم عند الدخول: أي فتح فيديو عالق
        // أكتر من 60 ثانية من غير قفل = الطالب عاند بعد مهلة التحذير
        // وحاجب طلبات المنصة → الحساب يترفض أول ما يحاول يدخل تاني
        try {
          var sweptLogin = await sweepStaleVideoOpens(String((student as any).id))
          if (sweptLogin) {
            return NextResponse.json(
              { students: [], deviceBlocked: false, error: '❌ حسابك مرفوض من المنصة — لو ده حصل بالغلط كلم المستر' },
              { status: 403 }
            )
          }
        } catch (eSweep) {}

        // ============================================================
        // قاعدة الجهاز الواحد — بأبسط شكل ممكن:
        //   مفيش ربط؟ → الجهاز ده بيتسجل دلوقتي للأبد ✅
        //   فيه ربط ومطابق؟ → دخول عادي ✅
        //   فيه ربط ومش مطابق؟ → رفض 403 🚫
        // ============================================================
        var allowAll = !!(student as any).allowAllDevices
        if (!allowAll) {
          var storedId = cleanId((student as any).deviceId)
          var storedFp = cleanId((student as any).deviceFp)
          // احتياط للنسخ القديمة: ربط مخزن في أعمدة الإنشاء
          if (!storedId) storedId = cleanId((student as any).creationDeviceId)
          if (!storedFp) storedFp = cleanId((student as any).creationDeviceFp)
          var freshTraits = parseTraitsJson(searchParams.get('deviceTraits') || '')
          var freshTraitsStr = freshTraits ? JSON.stringify(freshTraits) : ''
          var storedTraits = parseTraitsJson((student as any).deviceTraits || '')
          var inDeviceType = pickDeviceType(searchParams.get('deviceType'))

          // المطابقة: الهوية أولًا، بعدين البصمة، بعدين مكوّنات الجهاز
          var uuidOk = !!storedId && storedId.indexOf('dev_') === 0 && current.uuids.indexOf(storedId) !== -1
          var fpOk = !uuidOk && !!storedFp && current.dv3.concat(current.dv2).indexOf(storedFp) !== -1
          var traitsOk = !uuidOk && !fpOk && traitsMatchSameDevice(storedTraits, freshTraits)

          if (!storedId && !storedFp) {
            // ---------- أول تسجيل دخول (أول ما يتربط للأبد) ----------
            var bindId = current.uuid || ''
            var bindFp = current.fp || ''
            if (bindId || bindFp) {
              try {
                await db.student.update({
                  where: { id: student.id },
                  data: {
                    deviceId: bindId,
                    deviceFp: bindFp,
                    creationDeviceId: bindId,
                    creationDeviceFp: bindFp,
                    deviceTraits: freshTraitsStr,
                    deviceType: inDeviceType || (student as any).deviceType || '',
                  },
                })
                ;(student as any).deviceId = bindId
                ;(student as any).deviceFp = bindFp
                try {
                  await db.studentActivity.create({
                    data: { studentId: student.id, action: 'device_bound', details: 'الجهاز ده بقى جهاز الحساب — أول تسجيل دخول (نوع الجهاز: ' + (inDeviceType || 'غير معروف') + ')' },
                  })
                } catch (aErr) {}
              } catch (bErr) {
                console.error('Device bind error:', bErr)
                // فشل تخزين الربط ما يمنعش الدخول — الطالب أهم حاجة
              }
            }
            // لو المتصفح مبعتش أي قيم جهاز خالص → مسموح يدخل عادي (مفيش إيه نتحقق بيه)
          } else if (!uuidOk && !fpOk && !traitsOk) {
            // ---------- جهاز مختلف → رفض ----------
            try {
              var blockCount = await db.studentActivity.count({
                where: { studentId: student.id, action: 'device_blocked', createdAt: { gte: new Date(Date.now() - 60 * 60 * 1000) } },
              })
              if (blockCount < 10) {
                // سجل نظيف للمستر من غير أي أكواد تقنية — النوع والتاريخ بس
                await db.studentActivity.create({
                  data: {
                    studentId: student.id,
                    action: 'device_blocked',
                    details: 'محاولة دخول من جهاز تاني (اتمنعت) — نوع الجهاز: ' + (inDeviceType || 'غير معروف'),
                  },
                })
              }
            } catch (bErr2) {}
            return NextResponse.json(
              {
                students: [],
                deviceBlocked: true,
                error: '🚫 الحساب ده مربوط بجهاز تاني — لازم تدخل من الجهاز اللي اتسجلت بيه أول مرة. لو غيرت الجهاز أو حصلت أي مشكلة اكتبها في قسم الشكاوي.',
              },
              { status: 403 }
            )
          } else {
            // ---------- نفس الجهاز اتأكد → دخول + شفاء ذاتي للربط ----------
            // (وN8) الشفاء الذاتي الكامل: أي مطابقة (بصمة كاملة/مستقرة/مكوّنات)
            // بتحدّث الهوية والبصمة والمكوّنات — عشان بعد مسح بيانات المتصفح
            // أو تحديثه الطالب ما يقعش تاني في «جهاز تاني» وهو على جهازه
            var needUpdate = false
            var upd: Record<string, any> = {}
            if ((uuidOk || fpOk || traitsOk) && current.uuid && current.uuid !== storedId) {
              upd.deviceId = current.uuid
              upd.creationDeviceId = current.uuid
              needUpdate = true
            }
            if (current.fp && current.fp !== ((student as any).deviceFp || '')) {
              upd.deviceFp = current.fp
              upd.creationDeviceFp = current.fp
              needUpdate = true
            }
            if (freshTraitsStr && freshTraitsStr !== ((student as any).deviceTraits || '')) {
              // بنحدّث المكوّنات بس لو نفس الجهاز الفيزيائي (بالمطابقة) — أمان
              if (traitsOk || uuidOk || fpOk) {
                upd.deviceTraits = freshTraitsStr
                needUpdate = true
              }
            }
            if (traitsOk && !uuidOk && !fpOk) {
              /* (وN8) سجل الشفاء الذاتي للمستر — التعرف كان بمطابقة المكوّنات
                 (الهوية والبصمة اتبدلوا: مسح بيانات/تحديث متصفح) — الجهاز نفسه */
              try {
                await db.studentActivity.create({
                  data: { studentId: student.id, action: 'device_selfheal', details: 'اتعرفنا على نفس الجهاز بمطابقة المكوّنات بعد تغيّر الهوية/البصمة (مسح بيانات أو تحديث متصفح) — واتجدد الربط تلقائيًا (نوع الجهاز: ' + (inDeviceType || 'غير معروف') + ')' },
                })
              } catch (shErr) {}
            }
            if (inDeviceType && !(student as any).deviceType) {
              upd.deviceType = inDeviceType
              needUpdate = true
            }
            if (needUpdate) {
              try {
                await db.student.update({ where: { id: student.id }, data: upd })
                if (upd.deviceId) (student as any).deviceId = upd.deviceId
                if (upd.deviceFp) (student as any).deviceFp = upd.deviceFp
              } catch (uErr) {
                console.error('Device refresh error:', uErr)
              }
            }
          }
        }

        return NextResponse.json({ students: [safeStudentOut(student)], total: 1, page: 1, pageSize: 1, totalPages: 1 }, { headers: noStore })
      } catch (loginErr: any) {
        console.error('Student login error:', loginErr)
        return NextResponse.json(
          { students: [], total: 0, page: 1, pageSize: 1, totalPages: 0, error: 'حدث خطأ مؤقت في السيرفر — جرب تاني بعد لحظات' },
          { status: 500, headers: noStore }
        )
      }
    }

    // ===== قائمة الطلاب (لوحة التحكم) =====
    /* (وN8) هنا كانت الثغرة الكبرى: القايمة كلها بدون أي فحص أدمن —
       أي حد يعمل fetch('/api/students') بيجيب كل الطلاب بأرقامهم
       وكلمات السر نص صريح. النهارده: جلسة أدمن موقعة إلزامية */
    var listAdmin = await verifyAdminRequest()
    if (!listAdmin) {
      return NextResponse.json(
        { error: 'غير مصرح — تسجيل دخول الأدمن مطلوب' },
        { status: 401 }
      )
    }
    var where: Record<string, unknown> = {}
    // (S-4b توحيد الصفوف) قراية كل صيغ نفس الصف
    if (grade) where.grade = gradeWhere(grade)
    if (status) where.status = status
    /* (2026-ز12 — طلب المستر): الطالب المرفوض = اتحذف من المنصة —
       مش بيظهر في أي قايمة عادية للأدمن (بيظهر بس لو اتطلب
       status=rejected صراحة زي تاب «مرفوض»)، ومحاولات دخوله أو
       تسجيله من جديد بترد عليه «حسابك مرفوض من المنصة» */
    else where.status = { notIn: ['rejected', 'refused'] }
    if (keyword) {
      where.OR = [
        { name: { contains: keyword } },
        { phone: { contains: keyword } },
      ]
    }

    var [students, total] = await Promise.all([
      db.student.findMany({
        where,
        orderBy: { createdAt: 'desc' },
        skip: (page - 1) * pageSize,
        take: pageSize,
        include: { _count: { select: { activities: true } } },
      }),
      db.student.count({ where }),
    ])

    var allStudentIds = students.map(function (s) { return s.id })
    var watchedVideos = allStudentIds.length > 0
      ? await db.studentActivity.groupBy({
          by: ['studentId'],
          where: { studentId: { in: allStudentIds }, action: 'watched_video' },
          _count: { id: true },
        })
      : []
    var watchMap: Record<string, number> = {}
    for (var w = 0; w < watchedVideos.length; w++) {
      watchMap[watchedVideos[w].studentId] = watchedVideos[w]._count.id
    }

    // آخر محاولة دخول ممنوعة لكل طالب — المستر يشوف التاريخ بس (من غير أكواد)
    var blockMap: Record<string, { details: string; createdAt: Date }> = {}
    if (allStudentIds.length > 0) {
      try {
        var recentBlocks = await db.studentActivity.findMany({
          where: { studentId: { in: allStudentIds }, action: 'device_blocked' },
          orderBy: { createdAt: 'desc' },
          take: 300,
        })
        for (var bi = 0; bi < recentBlocks.length; bi++) {
          var bStu = recentBlocks[bi].studentId
          if (!blockMap[bStu]) blockMap[bStu] = { details: recentBlocks[bi].details || '', createdAt: recentBlocks[bi].createdAt }
        }
      } catch (bkErr) {}
    }

    var studentsWithStats = students.map(function (s) {
      return { ...s, watchedVideoCount: watchMap[s.id] || 0, lastDeviceBlock: blockMap[s.id] || null }
    })

    return NextResponse.json({
      students: studentsWithStats,
      total: total,
      page: page,
      pageSize: pageSize,
      totalPages: Math.ceil(total / pageSize),
    })
  } catch (error) {
    console.error('Students fetch error:', error)
    return NextResponse.json({ error: 'Failed to fetch students' }, { status: 500 })
  }
}

export async function POST(request: NextRequest) {
  try {
    await ensureStudentSchema()
    var body = await request.json()
    var name = body.name || ''
    var phone = body.phone || ''
    var grade = body.grade || ''
    /* (Z-30) القبول التلقائي للطلاب — طلب المستر (كل المنصات):
       لو مفيش status صريح في الطلب → نقرأ إعداد student_auto_approve من
       إعدادات المنصة (افتراضي مفعّل '1'):
         - مفعّل → الطالب يتسجل 'approved' على طول ويدخل المنصة فورًا
         - مقفول → الوضع القديم 'pending' ويستنى موافقة الأدمن
       الأدمن يتحكم فيه من الإعدادات (شاشة إعدادات الحساب) */
    var status = body.status || ''
    var autoApproved = false
    if (!status) {
      try {
        var autoRows: any = await db.$queryRawUnsafe("SELECT value FROM SiteConfig WHERE key = 'student_auto_approve' LIMIT 1")
        var autoOn = !(autoRows && autoRows.length && String(autoRows[0] && autoRows[0].value) === '0')
        status = autoOn ? 'approved' : 'pending'
      } catch (eCfg) {
        status = 'approved' /* لو قراءة الإعداد فشلت — القبول التلقائي هو الافتراضي */
      }
    }
    autoApproved = status === 'approved'
    var parentName = body.parentName || body.fatherName || ''
    var parentPhone = body.parentPhone || body.motherPhone || ''
    var password = body.password || ''
    // ربط الجهاز: جهاز إنشاء الحساب بيتسجل من أول لحظة وهو ده جهاز الحساب
    var rawDeviceId = typeof body.deviceId === 'string' ? body.deviceId : ''
    var deviceId = ['null', 'undefined', 'dev_null', 'none'].indexOf(rawDeviceId) !== -1 ? '' : rawDeviceId
    var deviceFp = ''
    var deviceTraits = typeof body.deviceTraits === 'string' && body.deviceTraits.length <= 4000 ? body.deviceTraits : ''
    var deviceType = pickDeviceType(body.deviceType)
    var creationDeviceId = deviceId.indexOf('dev_') === 0 ? deviceId : ''
    var creationDeviceFp = ''
    if (Array.isArray(body.deviceIds)) {
      for (var di = 0; di < body.deviceIds.length; di++) {
        var cand = body.deviceIds[di]
        if (typeof cand !== 'string' || !cand || ['null', 'undefined', 'dev_null', 'none'].indexOf(cand) !== -1) continue
        if (!deviceId && cand.indexOf('dev_') === 0) deviceId = cand
        if (!deviceFp && (cand.indexOf('dv3_') === 0 || cand.indexOf('dv2_') === 0)) deviceFp = cand
        if (!creationDeviceId && cand.indexOf('dev_') === 0) creationDeviceId = cand
        if (!creationDeviceFp && (cand.indexOf('dv3_') === 0 || cand.indexOf('dv2_') === 0)) creationDeviceFp = cand
      }
    }
    if (!deviceId && deviceFp) deviceId = deviceFp

    if (!name || !phone || !grade) {
      return NextResponse.json({ error: 'الاسم ورقم الهاتف والصف مطلوبين' }, { status: 400 })
    }

    // ===== فحص الرقم قبل التسجيل (مهم جدًا) =====
    // لو الرقم متسجل قبل كده → رسالة عربية ودودة فورًا — عمرها ما يوصل
    // للطالب أي خطأ تقني (زي SQLite UNIQUE اللي ظهر على الموبايل)
    try {
      var dup = await db.student.findFirst({ where: { phone }, select: { id: true, status: true } })
      if (dup) {
        /* (2026-ز12 — طلب المستر): المرفوض لو حاول يسجل تاني بنفس الرقم
           → رسالة الرفض الصريحة بالعربي (ر5) زي الدخول بالظبط */
        var dupSt = String((dup as any).status || '')
        if (dupSt === 'rejected' || dupSt === 'refused') {
          return NextResponse.json(
            { error: '❌ حسابك مرفوض من المنصة — لو عندك أي استفسار كلم المستر' },
            { status: 403 }
          )
        }
        return NextResponse.json(
          { error: '⚠️ الرقم ده متسجل قبل كده في المنصة — لو الحساب ده بتاعك اعمل تسجيل دخول عادي بالرقم وكلمة السر، ولو نسيت كلمة السر أو قابلتك أي مشكلة اكتبها في قسم الشكاوي' },
          { status: 409 }
        )
      }
    } catch (dupErr) {
      console.error('Duplicate phone pre-check error:', dupErr)
    }

    var student: any = null
    try {
      student = await db.student.create({
        data: {
          name: name,
          phone: phone,
          grade: storeGrade(grade), // (S-4b) بالاسم المعتمد
          status: status,
          parentName: parentName,
          parentPhone: parentPhone,
          password: password,
          deviceId: deviceId,
          deviceFp: deviceFp,
          deviceTraits: deviceTraits,
          deviceType: deviceType,
          creationDeviceId: creationDeviceId,
          creationDeviceFp: creationDeviceFp,
        },
      })
    } catch (cErr: any) {
      // حماية مزدوجة: بعض بيئات الإنتاج بترجّع خطأ القيد الفريد كرسالة خام
      // مش كخطأ P2002 معروف — فبنفحص نص الرسالة نفسها
      var cMsg = String((cErr && (cErr.message || '')) || '')
      if ((cErr && cErr.code === 'P2002') || cMsg.indexOf('UNIQUE constraint failed: Student.phone') !== -1) {
        return NextResponse.json(
          { error: '⚠️ الرقم ده متسجل قبل كده في المنصة — لو الحساب ده بتاعك اعمل تسجيل دخول عادي بالرقم وكلمة السر، ولو نسيت كلمة السر أو قابلتك أي مشكلة اكتبها في قسم الشكاوي' },
          { status: 409 }
        )
      }
      throw cErr
    }

    try {
      await db.studentActivity.create({
        data: { studentId: student.id, action: 'registered', details: 'Registered as ' + grade + (autoApproved ? ' — قبول تلقائي فوري' : ' — في انتظار المراجعة') },
      })
    } catch (_) {}

    fetch((process.env.NEXT_PUBLIC_BASE_URL || '') + '/api/notify-admin', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ studentName: name, studentPhone: phone, studentGrade: grade, parentName: parentName, parentPhone: parentPhone }),
    }).catch(function () {})

    return NextResponse.json({ message: 'Student created', student: safeStudentOut(student) }, { status: 201 })
  } catch (error: any) {
    console.error('Student create error:', error)
    return NextResponse.json({ error: 'Failed to create student: ' + (error.message || 'Unknown error') }, { status: 500 })
  }
}
