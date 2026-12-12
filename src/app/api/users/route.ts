// @ts-nocheck
import { NextRequest, NextResponse } from 'next/server'
import { db } from '@/lib/db'
import { verifyAdminRequest } from '@/lib/admin-session'

/* (وN8) الثغرة الأخيرة من عايلة التسريبات: كان بيرجّع كل الطلاب
   full rows (كلمة السر + كل حاجة) لأي حد بدون أي فحص خالص —
   دلوقتي: جلسة أدمن موقعة + قص الأسرار من الرد */
function safeUserOut(s: any): any {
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
  }
}

export async function GET(request: NextRequest) {
  try {
    var adminId = await verifyAdminRequest()
    if (!adminId) {
      return NextResponse.json({ error: 'غير مصرح — تسجيل دخول الأدمن مطلوب' }, { status: 401 })
    }
    const students = await db.student.findMany({
      orderBy: { createdAt: 'desc' },
    })
    return NextResponse.json(students.map(safeUserOut))
  } catch (error) {
    return NextResponse.json({ error: 'Failed to fetch users' }, { status: 500 })
  }
}
