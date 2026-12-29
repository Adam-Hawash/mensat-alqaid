import { NextRequest, NextResponse } from 'next/server'
import { db, safeWrite } from '@/lib/db'
import { passwordMatches, storePassword, looksHashed, hashPassword } from '@/lib/student-auth'
import { checkLock, recordLoginFail, recordLoginSuccess, lockMessage } from '@/lib/login-lockout'
import { encPw } from '@/lib/password-vault'

/* (2026-و38) شفاء ذاتي لجدول Parent — نفس حماية مسار التسجيل */
var parentDdlDone: Promise<void> | null = null
function ensureParentTable(): Promise<void> {
  if (!parentDdlDone) {
    parentDdlDone = (async function () {
      try {
        await db.$executeRawUnsafe("CREATE TABLE IF NOT EXISTS Parent (id TEXT PRIMARY KEY, name TEXT NOT NULL DEFAULT '', phone TEXT NOT NULL UNIQUE, password TEXT NOT NULL DEFAULT '', studentId TEXT NOT NULL, createdAt DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP, updatedAt DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP)")
        try { await db.$executeRawUnsafe('CREATE INDEX IF NOT EXISTS idx_parent_student ON Parent(studentId)') } catch (e) {}
      } catch (e) {
        parentDdlDone = null
      }
    })()
  }
  return parentDdlDone
}

// ============================================================
// (2026-و37) دخول ولي الأمر — برقم تليفونه الشخصي وباسورده هو
// (مفيش ربط جهاز للأولياء — الربط دي للطلاب بس عشان منع مشاركة الحسابات)
// ============================================================

export async function POST(request: NextRequest) {
  try {
    var body: any = null
    try { body = await request.json() } catch (e) { body = null }
    var phone = body ? String(body.phone || '').trim() : ''
    var password = body ? String(body.password || '') : ''

    var normPhone = function (v: string): string {
      var t = String(v || '')
      t = t.replace(/[٠-٩]/g, function (d) { return String('٠١٢٣٤٥٦٧٨٩'.indexOf(d)) })
      t = t.replace(/[۰-۹]/g, function (d) { return String('۰۱۲۳۴۵۶۷۸۹'.indexOf(d)) })
      var digits = t.replace(/[^0-9]/g, '')
      if (digits.length === 12 && digits.indexOf('20') === 0) digits = '0' + digits.slice(2)
      else if (digits.length > 11) digits = digits.slice(digits.length - 11)
      else if (digits.length === 10 && digits.indexOf('1') === 0) digits = '0' + digits
      return digits
    }
    var normPwd = function (v: string): string {
      var t = String(v || '')
      t = t.replace(/[٠-٩]/g, function (d) { return String('٠١٢٣٤٥٦٧٨٩'.indexOf(d)) })
      t = t.replace(/[۰-۹]/g, function (d) { return String('۰۱۲۳۴۵۶۷۸۹'.indexOf(d)) })
      return t.replace(/\s+/g, '').trim().toLowerCase()
    }

    var phoneNorm = normPhone(phone)
    if (!phoneNorm || !password) {
      return NextResponse.json({ error: 'اكتب رقم تليفونك وباسوردك' }, { status: 400 })
    }

    try { await ensureParentTable() } catch (eDdl) {}

    var parent = null as any
    try {
      parent = await safeWrite(function () { return db.parent.findFirst({ where: { phone: phoneNorm } }) })
    } catch (e1) {
      try { parent = await db.parent.findFirst({ where: { phone: phoneNorm } }) } catch (e2) {}
    }
    /* (و140) قفل تصاعدي لولي الأمر */
    try {
      var lockPar = await checkLock(phoneNorm)
      if (lockPar.locked) {
        return NextResponse.json({ error: lockMessage(lockPar) }, { status: 429 })
      }
    } catch (eLP) {}
    /* (و140) مقارنة bcrypt-aware */
    if (!parent || !passwordMatches(String(parent.password || ''), password)) {
      try {
        var fPar = await recordLoginFail(phoneNorm)
        if (fPar.lockedNow) {
          return NextResponse.json({ error: fPar.message }, { status: 429 })
        }
      } catch (eLF) {}
      return NextResponse.json({ error: 'الباسورد أو الرقم بتاعك غلط' }, { status: 401 })
    }

    try {
      recordLoginSuccess(phoneNorm)
    } catch (eLS) {}
    /* (و140) ترقية حاش قديم + نسخة الخزنة */
    try {
      var updatesPar: any = {}
      if (!looksHashed(String(parent.password || ''))) updatesPar.password = hashPassword(password)
      if (!String((parent as any).passwordEnc || '')) updatesPar.passwordEnc = await encPw(storePassword(password))
      if (Object.keys(updatesPar).length) {
        await safeWrite(function () { return db.parent.update({ where: { id: parent.id }, data: updatesPar }) })
      }
    } catch (eVPar) {}

    var student: any = null
    try { student = await db.student.findUnique({ where: { id: parent.studentId } }) } catch (sErr) {}

    return NextResponse.json({
      success: true,
      parent: {
        id: parent.id,
        name: parent.name,
        phone: parent.phone,
        studentId: parent.studentId,
        student: student
          ? { id: student.id, name: student.name, grade: student.grade, status: student.status, isPaidAccess: !!student.isPaidAccess }
          : null,
      },
    })
  } catch (err: any) {
    console.error('Parent login error:', err)
    return NextResponse.json({ error: 'حدث خطأ مؤقت في السيرفر — جرب تاني بعد لحظات' }, { status: 500 })
  }
}
