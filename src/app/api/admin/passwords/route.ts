// @ts-nocheck
import { NextResponse } from "next/server";
import { db } from "@/lib/db";
import { verifyAdminRequest } from "@/lib/admin-session";
import { verifyAdminTimeCode, getViewKeyConfig } from "@/lib/admin-time-code";
import { adminPasswordOut } from "@/lib/password-vault";
import { rateLimitRequest } from "@/lib/rate-limit";

export var maxDuration = 10;
export var dynamic = "force-dynamic";

/* ============================================================
   (و140) خزنة الباسوردات — للادمن فقط — بالحرف بطلب المستر:
   «حط لي الباسوردات في الادمن بس تبقى ظاهرة للادمن»
   «افرض الطالب نسي الباسورد اجيبه له ازاي؟»

   3 طبقات حماية إجبارية — أي طبقة ناقصة = رفض فوري:
   1) جلسة أدمن صحيحة (كوكي موقّع 12 ساعة — و140)
   2) مفتاح العرض السري
   3) الكود الزمني (6 أرقام بيتغير كل نافذة زمنية)

   الفك بيتعمل سيرفريًا بس عبر خزنة و156 (AES-256-GCM — pwv1:).
   الطلاب اللي كلمتهم حاش bcrypt ومفيش نسخة لسه بيتعرضوا بعلامة
   «متشفّرة» — وبتظهر لوحدهم أول دخول صح (منطق و156).
   ============================================================ */

function maskPhone(p) {
  var s = String(p || "");
  if (s.length < 6) return s;
  return s.slice(0, 3) + "***" + s.slice(-3);
}

export async function POST(request) {
  try {
    /* الطبقة 1: جلسة أدمن */
    var adminId = await verifyAdminRequest();
    if (!adminId) {
      return NextResponse.json({ error: "غير مصرح" }, { status: 401 });
    }
    var blocked = rateLimitRequest(request, {
      key: "admin-passwords:" + adminId,
      limit: 6,
      windowMs: 60 * 1e3,
      message: "طلبات كتير أوي — استنى دقيقة"
    });
    if (blocked) return blocked;
    var body = null;
    try {
      body = await request.json();
    } catch (e0) {
    }
    var viewKey = String((body && body.viewKey) || "").trim();
    var code = String((body && body.code) || "");
    var search = String((body && body.search) || "").replace(/\s+/g, "").toLowerCase();
    /* الطبقة 2: مفتاح العرض */
    var expectedKey = await getViewKeyConfig();
    if (!viewKey || viewKey !== expectedKey) {
      return NextResponse.json({ error: "مفتاح العرض غلط" }, { status: 403 });
    }
    /* الطبقة 3: الكود الزمني */
    var codeOk = await verifyAdminTimeCode(code);
    if (!codeOk) {
      return NextResponse.json({ error: "الكود الزمني غلط أو انتهى — خد الكود الجديد وجرّب تاني" }, { status: 403 });
    }
    var out = [];
    /* الطلاب */
    var students = [];
    try {
      students = await db.student.findMany({
        select: { id: true, name: true, phone: true, grade: true, status: true, passwordEnc: true, password: true },
        orderBy: { createdAt: "desc" }
      });
    } catch (eS) {
      try {
        students = await db.student.findMany({
          select: { id: true, name: true, phone: true, grade: true, status: true, password: true },
          orderBy: { createdAt: "desc" }
        });
      } catch (eS2) {
        students = [];
      }
    }
    for (var i = 0; i < students.length; i++) {
      var s = students[i];
      var nm = String(s.name || "");
      var ph = String(s.phone || "");
      if (search && nm.replace(/\s+/g, "").toLowerCase().indexOf(search) === -1 && ph.indexOf(search) === -1) continue;
      var pw = await adminPasswordOut(s);
      out.push({
        id: s.id, kind: "student", name: nm, phone: maskPhone(ph),
        grade: String(s.grade || ""), status: String(s.status || ""),
        password: pw.password,
        state: pw.password ? "ok" : (pw.passwordIsHashed ? "hashed" : "empty")
      });
    }
    /* أولياء الأمور */
    var parents = [];
    var parentNames = {};
    try {
      parents = await db.parent.findMany({
        select: { id: true, name: true, phone: true, studentId: true, passwordEnc: true, password: true },
        orderBy: { createdAt: "desc" }
      });
      if (parents.length) {
        var sids = [];
        for (var q0 = 0; q0 < parents.length; q0++) {
          if (parents[q0].studentId) sids.push(parents[q0].studentId);
        }
        if (sids.length) {
          var rel = await db.student.findMany({ where: { id: { in: sids } }, select: { id: true, name: true } });
          for (var q1 = 0; q1 < rel.length; q1++) parentNames[rel[q1].id] = rel[q1].name;
        }
      }
    } catch (eP) {
      parents = [];
    }
    for (var p1 = 0; p1 < parents.length; p1++) {
      var pa = parents[p1];
      var pnm = String(pa.name || "");
      var pph = String(pa.phone || "");
      if (search && pnm.replace(/\s+/g, "").toLowerCase().indexOf(search) === -1 && pph.indexOf(search) === -1) continue;
      var ppw = await adminPasswordOut(pa);
      out.push({
        id: pa.id, kind: "parent", name: pnm, phone: maskPhone(pph),
        grade: pa.studentId && parentNames[pa.studentId] ? "ولي أمر — " + parentNames[pa.studentId] : "ولي أمر",
        status: "parent",
        password: ppw.password,
        state: ppw.password ? "ok" : (ppw.passwordIsHashed ? "hashed" : "empty")
      });
    }
    return NextResponse.json({
      ok: true,
      count: out.length,
      items: out
    }, { headers: { "Cache-Control": "no-store" } });
  } catch (e) {
    return NextResponse.json({ error: "خطأ في السيرفر" }, { status: 500 });
  }
}
