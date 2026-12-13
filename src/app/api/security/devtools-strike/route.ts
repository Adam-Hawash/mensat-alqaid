import { NextRequest, NextResponse } from 'next/server'
import { db } from '@/lib/db'
import { verifyAdminRequest } from '@/lib/admin-session'

export const runtime = 'nodejs'

// ============================================================
// (ز19) POST /api/security/devtools-strike
// ============================================================
// بيتمسح حساب الطالب بعد ما مهلة أدوات المطوّر (35 ثانية) تخلص
// في DevToolsGuard — طلب المستر الحرفي: «لو ما قفلتش حسابك هيتمسح».
//
// الحماية من التلاعب: الطلب لازم يجي **من نفس جهاز إنشاء الحساب**
// (بصمة deviceId/deviceFp/creationDeviceId/creationDeviceFp) —
// يعني مينفش بمعرّف الطالب تمسح حساب طالب تاني من جهازك.
// لو مفيش تطابق → بنرد ok:true من غير مسح (صامت).
// ============================================================

var STUDENT_TABLES = [
  // جداول بعمود studentId — اللي ملهاش العمود بترمي خطأ وبيتم تجاهله
  'payment', 'examResult', 'studentActivity', 'videoProgress', 'videoAccess',
  'playTicket', 'complaint', 'notification', 'homeworkResult', 'assistantUse',
  'battlePlayer', 'challengeEntry', 'flashcardScore', 'parentNotification',
  'parentStudent', 'deviceMessage',
]

var banTableChecked = false;
async function ensureDeviceBanTable() {
  if (banTableChecked) return;
  banTableChecked = true;
  try {
    await db.$executeRawUnsafe(
      "CREATE TABLE IF NOT EXISTS DeviceBan (id TEXT PRIMARY KEY, deviceId TEXT DEFAULT '', deviceFp TEXT DEFAULT '', reason TEXT DEFAULT '', createdAt DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP)"
    );
  } catch (e) {
  }
}
async function insertDeviceBan(identity, reason) {
  var idv = String(identity || "").slice(0, 160);
  if (!idv) return;
  try {
    var exists = await db.$queryRawUnsafe(
      "SELECT id FROM DeviceBan WHERE deviceId = ? OR deviceFp = ? LIMIT 1",
      idv,
      idv
    );
    if (exists && exists.length) return;
    await db.$executeRawUnsafe(
      "INSERT INTO DeviceBan (id, deviceId, deviceFp, reason, createdAt) VALUES (?, ?, ?, ?, CURRENT_TIMESTAMP)",
      require("node:crypto").randomBytes(16).toString("hex"),
      idv,
      idv,
      String(reason || "devtools").slice(0, 60)
    );
  } catch (e) {
  }
}

export async function POST(request: NextRequest) {
  try {
    /* جلسة أدمن موقعة = جهاز المستر — ما بيتسجل عليه أي بلاغ ولا حظر:
       العدّاد بيظهر له زي الكل بس المخالفة مسامحة داخل الجلسة */
    try {
      var adm = await verifyAdminRequest();
      if (adm) return NextResponse.json({ ok: true, admin: true });
    } catch (eAdm) {}
    var body: any = {}
    try { body = await request.json() } catch (e) { body = {} }
    var studentId = String(body.studentId || '')
    var offense = Number(body.offense || 0);
    var sentPre = [];
    try {
      if (body.deviceId) sentPre.push(String(body.deviceId));
      if (Array.isArray(body.candidates)) {
        for (var i0 = 0; i0 < body.candidates.length; i0++) {
          if (body.candidates[i0]) sentPre.push(String(body.candidates[i0]));
        }
      }
    } catch (ePre) {
    }
    sentPre = sentPre.filter(function (x, idx) {
      return x && sentPre.indexOf(x) === idx;
    });
    /* المخالفة التانية = حظر الجهاز على السيرفر في كل الأحوال — بالطالب
       أو من غيره (الشاشة السودة الدائمة مش محتاجة حساب) */
    if (offense === 2 && sentPre.length) {
      await ensureDeviceBanTable();
      for (var d0 = 0; d0 < sentPre.length; d0++) {
        await insertDeviceBan(sentPre[d0], "devtools");
      }
    }
    if (!studentId || studentId.indexOf('temp-') === 0) {
      return NextResponse.json({ ok: true, deleted: false })
    }

    var student: any = null
    try { student = await db.student.findUnique({ where: { id: studentId } }) } catch (e) { student = null }
    if (!student) return NextResponse.json({ ok: true, deleted: false })

    // إثبات الجهاز: بصمة الجهاز المرسلة لازم تطابق بصمات جهاز الحساب
    var sent = sentPre;
    var owned = [student.deviceId, student.deviceFp, student.creationDeviceId, student.creationDeviceFp]
      .filter(Boolean)
      .map(function (x: string) { return String(x) })
    var deviceMatch = false
    for (var s = 0; s < sent.length; s++) {
      if (sent[s] && owned.indexOf(sent[s]) !== -1) { deviceMatch = true; break }
    }
    if (!deviceMatch) return NextResponse.json({ ok: true, deleted: false, reason: 'device-mismatch' })

    // المخالفة الأولى (offense=1) = تحذير بس — الحارس الجديد بيبعت 1 عند أول كشف،
    // والمسح هنا لازم يحصل في المخالفة التانية بس (زي Zicola) — من غير البوابة دي
    // أول تحذير هيمسح حساب الطالب غلط.
    if (offense !== 2) {
      return NextResponse.json({ ok: true, deleted: false, warned: true })
    }

    // مسح كل ما يخص الطالب (الجداول اللي ملهاش العمود بتفشل بصمت)
    var dbAny = db as any
    for (var t = 0; t < STUDENT_TABLES.length; t++) {
      try {
        if (dbAny[STUDENT_TABLES[t]] && dbAny[STUDENT_TABLES[t]].deleteMany) {
          await dbAny[STUDENT_TABLES[t]].deleteMany({ where: { studentId: studentId } })
        }
      } catch (e) {}
    }

    // ولي الأمر المرتبط — يتسحب بس لو مالوش أبناء تانيين مربوطين
    try {
      var parents: any[] = await dbAny.parent.findMany({ where: { studentId: studentId } })
      for (var p = 0; p < parents.length; p++) {
        var otherKids = 0
        try { otherKids = await dbAny.parentStudent.count({ where: { parentId: parents[p].id } }) } catch (e) { otherKids = 0 }
        try { if (!otherKids) await dbAny.parent.delete({ where: { id: parents[p].id } }) } catch (e) {}
      }
    } catch (e) {}

    try { await db.student.delete({ where: { id: studentId } }) } catch (e) {}
    return NextResponse.json({ ok: true, deleted: true })
  } catch (error: any) {
    console.error('devtools-strike error:', error)
    return NextResponse.json({ ok: false, error: error.message || 'Server error' }, { status: 200 })
  }
}
