// ============================================================
// (وN8) /api/admin/whoami — بوابة الجلسة الموقعة
// بيرجع بيانات الأدمن لو الكوكي الموقعة سليمة، أو 401 لو لأ.
// بتستخدم من:
//   - DevToolsGuard: عشان الأدمن الحقيقي بس اللي مستثنى من الحارس
//   - AdminDashboard: الجلسات القديمة قبل تحديث الأمان بتنمسح لوحدها
//     وصفحة تسجيل الدخول بتظهر بدل لوحة ميتة 401 في كل حتة
// ============================================================
import { NextResponse } from 'next/server'
import { db } from '@/lib/db'
import { verifyAdminRequest } from '@/lib/admin-session'

export const dynamic = 'force-dynamic'

export async function GET() {
  try {
    var adminId = await verifyAdminRequest()
    if (!adminId) {
      return NextResponse.json({ error: 'unauthorized' }, { status: 401 })
    }
    var a = await db.admin.findUnique({ where: { id: adminId } })
    if (!a) {
      return NextResponse.json({ error: 'unauthorized' }, { status: 401 })
    }
    return NextResponse.json({ admin: { id: a.id, email: a.email, name: a.name } })
  } catch (e) {
    return NextResponse.json({ error: 'Server error' }, { status: 500 })
  }
}
