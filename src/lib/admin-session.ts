// ============================================================
// جلسة الأدمن الآمنة — (وN8) إغلاق الثغرة الأمنية الكبرى
// ============================================================
// الثغرة اللي اتجابت بالظبط (وبقت مشكلة في مصر):
//   كان الأدمن متأكد من الـ adminId بس — رقم موجود في قاعدة البيانات
//   والعميل بيبعته كبارامتر عادي. ومفيش حاجة سرية في التحقق خالص.
//   أسوأ من كده: راوتات كاملة كانت بدون أي فحص أدمن أصلًا.
//
// الحل (المعيار الصحيح):
//   1) عند تسجيل الدخول السيرفر بيصدر "تذكرة موقعة" HMAC-SHA256
//      بكلمة سر سرية على السيرفر — التذكرة مربوط بالـ adminId +
//      وقت انتهاء (90 يوم).
//   2) التذكرة بتتخزن في كوكي **HttpOnly** — جافاسكريبت في أدوات
//      المطوّر مش شايفها ولا يقدر يكتبها (document.cookie محجوب
//      عنها) — يعني الطالب اللي بيفتح Console مش هيعرف يزوّرها.
//   3) كل فحص أدمن بيتحقق من التوقيع + إن الحساب لسه موجود.
//   4) السر: ADMIN_SESSION_SECRET من متغيرات البيئة (Vercel)، ولو
//      مفيش → سر عشوائي بيتولد مرة واحدة ويتخزن في SiteConfig.
import { cookies, headers } from 'next/headers'
import crypto from 'crypto'
import { db } from '@/lib/db'

export const ADMIN_COOKIE = 'mg_admin_sess'
const SESSION_DAYS = 90

/** سر توقيع الجلسات — env أولًا، ولو مفيش سر دايم في قاعدة البيانات */
export async function getSessionSecret(): Promise<string> {
  var envSecret = String(process.env.ADMIN_SESSION_SECRET || '')
  if (envSecret.length >= 16) return envSecret
  try {
    var row = null as any
    try { row = await db.siteConfig.findUnique({ where: { key: 'admin_session_secret' } }) } catch (e0) {}
    if (row && row.value && String(row.value).length >= 16) return String(row.value)
    var rnd = crypto.randomBytes(32).toString('hex')
    try { await db.siteConfig.create({ data: { key: 'admin_session_secret', value: rnd } }) }
    catch (e1) {
      try { await db.siteConfig.update({ where: { key: 'admin_session_secret' }, data: { value: rnd } }) } catch (e2) {}
    }
    return rnd
  } catch (e) {
    // قاعدة البيانات مش متاحة — سر مستقر مشتق من الداتابيز URL (نادر جدًا)
    return crypto.createHash('sha256').update(String(process.env.DATABASE_URL || process.env.TURSO_DATABASE_URL || 'mg') + ':mg-admin-session').digest('hex')
  }
}

/** إصدار تذكرة موقعة للأدمن: adminId.exp.signature */
export function createAdminToken(adminId: string, secret: string): string {
  var exp = Date.now() + SESSION_DAYS * 24 * 60 * 60 * 1000
  var payload = String(adminId) + '.' + exp
  var sig = crypto.createHmac('sha256', secret).update(payload).digest('hex')
  return payload + '.' + sig
}

function timingEq(a: string, b: string): boolean {
  try {
    var ba = Buffer.from(String(a || ''), 'utf8')
    var bb = Buffer.from(String(b || ''), 'utf8')
    if (ba.length !== bb.length || ba.length === 0) return false
    return crypto.timingSafeEqual(ba, bb)
  } catch (e) {
    return false
  }
}

/** التحقق من التذكرة — بيرجع adminId لو صالحة أو '' لو مزورة/منتهية */
export async function verifyAdminToken(token: string, expectedAdminId?: string): Promise<string> {
  var t = String(token || '')
  var parts = t.split('.')
  if (parts.length !== 3) return ''
  var adminId = parts[0]
  var exp = parseInt(parts[1], 10)
  var sig = parts[2]
  if (!adminId || !exp || !isFinite(exp) || exp < Date.now()) return ''
  if (expectedAdminId && adminId !== String(expectedAdminId)) return ''
  try {
    var secret = await getSessionSecret()
    var expect = crypto.createHmac('sha256', secret).update(adminId + '.' + exp).digest('hex')
    if (!timingEq(sig, expect)) return ''
  } catch (e) {
    return ''
  }
  return adminId
}

/**
 * فحص جلسة الأدمن من الكوكي (أو الهيدر الاحتياطي) — بيرجع adminId
 * لو الجلسة موقعة صح والحساب لسه موجود، أو '' لو مفيش جلسة صالحة.
 * ده بوابة الأمان الموحدة اللي كل راوتات الأدمن بتعدي منها.
 */
export async function verifyAdminRequest(expectedAdminId?: string): Promise<string> {
  try {
    var token = ''
    try {
      var c = await cookies()
      token = c.get(ADMIN_COOKIE)?.value || ''
    } catch (e0) {}
    if (!token) {
      try {
        var h = await headers()
        token = h.get('x-mg-admin-token') || ''
      } catch (e1) {}
    }
    if (!token) return ''
    var adminId = await verifyAdminToken(token, expectedAdminId)
    if (!adminId) return ''
    // الحساب لسه موجود؟ لو الأدمن اتحذف الجلسة بتتموت فورًا
    var a = null as any
    try { a = await db.admin.findUnique({ where: { id: adminId } }) } catch (e2) {}
    if (!a) return ''
    return adminId
  } catch (e) {
    return ''
  }
}
