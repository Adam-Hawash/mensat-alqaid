// @ts-nocheck
import { NextRequest, NextResponse } from 'next/server'
import { db, safeWrite } from '@/lib/db'
import { ADMIN_COOKIE, createAdminToken, getSessionSecret } from '@/lib/admin-session'
import bcrypt from 'bcryptjs'
import { looksHashed } from '@/lib/student-auth'
import { checkLock, recordLoginFail, recordLoginSuccess, lockMessage } from '@/lib/login-lockout'

export var maxDuration = 10

var DEFAULT_EMAIL = 'mr.amr history'
var DEFAULT_PASSWORD = 'Abohabiba2026'
var LEGACY_PASSWORD = 'Abo habiba2026'
var ADMIN_NAME = 'مستر عمرو رشدي'

/* (وN8) خنق بسيط ضد تجربة كلمات السر — 6 محاولات فاشلة في 10 دقايق
   لكل IP = قفل مؤقت. الحماية دي ضد القوة الغاشمة (السيرفرليس لكل
   نسخة لوحدها فمش قفل عالمي — بس بيرفع كلفة الهجوم جدًا) */
var failLog: Record<string, { n: number; firstAt: number; until: number }> = {}
var FAIL_WINDOW = 10 * 60 * 1000
var FAIL_MAX = 6
var LOCK_MS = 10 * 60 * 1000

function clientIp(request: NextRequest): string {
  try {
    var xf = request.headers.get('x-forwarded-for') || ''
    if (xf) return String(xf.split(',')[0] || '').trim() || 'local'
  } catch (e) {}
  return 'local'
}

export async function POST(request: NextRequest) {
  var body
  try {
    body = await request.json()
  } catch (e) {
    return NextResponse.json({ error: 'طلب غير صالح' }, { status: 400 })
  }

  var email = body.email
  var password = body.password

  if (!email || !password) {
    return NextResponse.json({ error: 'البريد وكلمة المرور مطلوبين' }, { status: 400 })
  }

  var cleanEmail = email.trim().toLowerCase()
  var cleanPassword = String(password || '').trim()

  /* ===== (و140) القفل التصاعدي في القاعدة — 5 غلطات = 5 دقايق ثم 20 ثم 80 ===== */
  try {
    var lock = await checkLock(cleanEmail)
    if (lock.locked) {
      return NextResponse.json({ error: lockMessage(lock) }, { status: 429 })
    }
  } catch (eL) {}

  /* ===== (وN8) خنق القوة الغاشمة ===== */
  var ip = clientIp(request)
  try {
    var rec = failLog[ip]
    if (rec && rec.until > Date.now()) {
      var mins = Math.ceil((rec.until - Date.now()) / 60000)
      return NextResponse.json({ error: 'محاولات كتير غلط — استنى ' + mins + ' دقيقة وجرب تاني' }, { status: 429 })
    }
  } catch (eT) {}

  /* الرفض الموحد — بيسجل المحاولة الفاشلة قبل ما يرد */
  var deny = async function (msg?: string) {
    try {
      var f140 = await recordLoginFail(cleanEmail)
      if (f140.lockedNow) {
        return NextResponse.json({ error: f140.message }, { status: 429 })
      }
      var now = Date.now()
      var r = failLog[ip]
      if (!r || now - r.firstAt > FAIL_WINDOW) {
        failLog[ip] = { n: 1, firstAt: now, until: 0 }
      } else {
        r.n++
        if (r.n >= FAIL_MAX) r.until = now + LOCK_MS
      }
    } catch (eF) {}
    return NextResponse.json({ error: msg || 'البريد أو كلمة المرور غلط' }, { status: 401 })
  }

  try {
    var admin = await db.admin.findFirst()

    if (!admin) {
      if (cleanEmail !== DEFAULT_EMAIL || (cleanPassword !== DEFAULT_PASSWORD && cleanPassword !== LEGACY_PASSWORD)) {
        return await deny()
      }
      admin = await safeWrite(function() {
        return db.admin.create({
          /* (و140) من أول لحظة: bcrypt في القاعدة — مش نص صريح */
          data: { email: DEFAULT_EMAIL, password: bcrypt.hashSync(DEFAULT_PASSWORD, 10), name: ADMIN_NAME },
        })
      })
    } else {
      /* (و140) المقارنة bcrypt-aware ضد الحساب المحفوظ + شيم الترحيل:
         كلمة الافتراضي القديمة بتشتغل مرة واحدة بس عشان المستر يعرف
         يدخل بعد الترقية، وفورًا بيتحول لحاش bcrypt — بعدها الشيم بيفشل */
      var storedPw = String(admin.password || '')
      var pwOk = false
      try {
        if (looksHashed(storedPw)) pwOk = bcrypt.compareSync(cleanPassword, storedPw)
        else pwOk = cleanPassword === storedPw
      } catch (eB) { pwOk = false }
      var matchDefault = (cleanEmail === String(admin.email || DEFAULT_EMAIL).trim().toLowerCase() &&
        (cleanPassword === DEFAULT_PASSWORD || cleanPassword === LEGACY_PASSWORD))
      if (!pwOk && !matchDefault) {
        return await deny()
      }
      /* الترقية لbcrypt فورًا (لو الحاش قديم/نص صريح أو الشيم اشتغل) */
      if (!looksHashed(storedPw) || matchDefault) {
        admin = await safeWrite(function() {
          return db.admin.update({
            where: { id: admin.id },
            data: { password: bcrypt.hashSync(cleanPassword, 10) },
          })
        })
      }
    }

    /* ===== (وN8) إصدار جلسة موقعة في كوكي HttpOnly =====
       دي التذكرة اللي كل راوتات الأدمن بتتحقق منها — جافاسكريبت
       في أدوات المطوّر مش قادر يقراها ولا يزوّرها */
    var isHttps = false
    try {
      isHttps = (request.headers.get('x-forwarded-proto') || '') === 'https' ||
        (new URL(request.url).protocol || '') === 'https:'
    } catch (eU) {}

    delete failLog[ip]

    try {
      recordLoginSuccess(cleanEmail)
    } catch (eLS) {}

    var secret = await getSessionSecret()
    var token = await createAdminToken(String(admin.id), secret)

    var adminWithoutPassword = { id: admin.id, email: admin.email, name: admin.name, createdAt: admin.createdAt, updatedAt: admin.updatedAt }

    var res = NextResponse.json({
      message: 'تم تسجيل الدخول',
      admin: adminWithoutPassword,
    })
    res.cookies.set({
      name: ADMIN_COOKIE,
      value: token,
      httpOnly: true,
      sameSite: 'lax',
      secure: isHttps,
      path: '/',
      maxAge: 12 * 60 * 60, /* (و140) 12 ساعة — بالوقت مش بالجهاز */
    })
    return res
  } catch (error) {
    console.error('Admin login error:', error)
    return NextResponse.json({ error: 'خطأ في السيرفر' }, { status: 500 })
  }
}
