// @ts-nocheck
import { NextResponse } from 'next/server'
import { db, safeWrite } from '@/lib/db'
import { verifyAdminRequest } from '@/lib/admin-session'
import bcrypt from 'bcryptjs'
import { looksHashed } from '@/lib/student-auth'

var DEFAULT_EMAIL = 'mr.amr history'
var DEFAULT_PASSWORD = 'Abo habiba2026'
var DEFAULT_NAME = 'مستر عمرو رشدي'

export async function GET() {
  try {
    /* (وN8) إعدادات الأدمن (الإيميل + إنشاء الحساب) — بجلسة موقعة */
    var adminGet = await verifyAdminRequest()
    if (!adminGet) {
      return NextResponse.json({ error: 'غير مصرح — سجل دخول الأدمن تاني' }, { status: 401 })
    }
    var admin = await db.admin.findFirst()
    if (!admin) {
      admin = await db.admin.create({
        /* (و140) bcrypt من أول لحظة */
        data: { email: DEFAULT_EMAIL, password: bcrypt.hashSync(DEFAULT_PASSWORD, 10), name: DEFAULT_NAME },
      })
    }
    var safe = { id: admin.id, email: admin.email, name: admin.name, createdAt: admin.createdAt, updatedAt: admin.updatedAt }
    return NextResponse.json({ admin: safe })
  } catch (error) {
    console.error('Admin settings fetch error:', error)
    return NextResponse.json({ error: 'Server error' }, { status: 500 })
  }
}

export async function PUT(request) {
  try {
    /* (وN8) تغيير إيميل/باسورد الأدمن — بجلسة موقعة إلزامية */
    var adminPut = await verifyAdminRequest()
    if (!adminPut) {
      return NextResponse.json({ error: 'غير مصرح — سجل دخول الأدمن تاني' }, { status: 401 })
    }
    var body = await request.json()
    var oldPassword = body.oldPassword
    var newEmail = body.newEmail
    var newPassword = body.newPassword

    if (!oldPassword || !oldPassword.trim()) {
      return NextResponse.json({ error: 'يجب إدخال كلمة المرور الحالية' }, { status: 400 })
    }

    var admin = await db.admin.findFirst()
    if (!admin) {
      return NextResponse.json({ error: 'الحساب غير موجود' }, { status: 404 })
    }

    /* (و140) مقارنة bcrypt-aware */
    var oldOk = false
    try {
      oldOk = looksHashed(String(admin.password || ''))
        ? bcrypt.compareSync(oldPassword.trim(), String(admin.password || ''))
        : oldPassword.trim() === String(admin.password || '')
    } catch (eB) { oldOk = false }
    if (!oldOk) {
      return NextResponse.json({ error: 'كلمة المرور الحالية غلط' }, { status: 401 })
    }

    var updateData = {}
    var changesMade = false

    if (newEmail && newEmail.trim() && newEmail.trim() !== admin.email) {
      updateData.email = newEmail.trim()
      changesMade = true
    }

    if (newPassword !== undefined && newPassword !== null && String(newPassword).trim() !== '') {
      var trimmedPass = String(newPassword).trim()
      if (trimmedPass.length < 6) {
        return NextResponse.json({ error: 'كلمة المرور الجديدة لازم 6 حروف على الأقل' }, { status: 400 })
      }
      /* (و140) الكلمة الجديدة بتتخزن bcrypt */
      updateData.password = bcrypt.hashSync(trimmedPass, 10)
      changesMade = true
    }

    if (!changesMade) {
      return NextResponse.json({ error: 'مفيش حاجة تتغير' }, { status: 400 })
    }

    updateData.updatedAt = new Date()

    var updated = await safeWrite(function() {
      return db.admin.update({
        where: { id: admin.id },
        data: updateData,
      })
    })

    var safe = { id: updated.id, email: updated.email, name: updated.name, createdAt: updated.createdAt, updatedAt: updated.updatedAt }
    return NextResponse.json({ message: 'تم تحديث الإعدادات بنجاح', admin: safe })
  } catch (error) {
    console.error('Admin settings update error:', error)
    return NextResponse.json({ error: 'Server error', detail: error.message }, { status: 500 })
  }
}
