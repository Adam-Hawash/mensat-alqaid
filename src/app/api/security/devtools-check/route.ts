import { NextResponse } from "next/server";
import { db } from "@/lib/db";
import { verifyAdminRequest } from "@/lib/admin-session";
export const runtime = "nodejs";

/* فحص حظر الجهاز — الشاشة السودة الدائمة بطلب المستر:
   «لو فتح أدوات المطوّر تاني: كل ما يفتح المنصة من على الجهاز يجي له الشاشة السودة»
   الجهاز المحظور بيتسجل في جدول DeviceBan عند المخالفة التانية، والفحص ده
   بيشتغل أول ما المنصة تفتح — فحتى لو الطالب مسح بيانات المتصفح،
   الشاشة السودة بترجع فورًا لأن السيرفر هو اللي بيقول الجهاز محظور. */

var checkLog = {};
var tableChecked = false;

async function ensureDeviceBanTable() {
  if (tableChecked) return;
  tableChecked = true;
  try {
    await db.$executeRawUnsafe(
      "CREATE TABLE IF NOT EXISTS DeviceBan (id TEXT PRIMARY KEY, deviceId TEXT DEFAULT '', deviceFp TEXT DEFAULT '', reason TEXT DEFAULT '', createdAt DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP)"
    );
  } catch (e) {}
}

function clientIp(request) {
  try {
    var xf = request.headers.get("x-forwarded-for") || "";
    if (xf) return String(xf.split(",")[0] || "").trim() || "local";
  } catch (e) {}
  return "local";
}

function rateLimited(ip) {
  var now = Date.now();
  var arr = (checkLog[ip] || []).filter(function (t) {
    return now - t < 6e4;
  });
  if (arr.length >= 120) {
    checkLog[ip] = arr;
    return true;
  }
  arr.push(now);
  checkLog[ip] = arr;
  return false;
}

export async function POST(request) {
  try {
    /* جلسة أدمن موقعة = جهاز المستر — بيتقرر على السيرفر مش من المتصفح
       (الحارس بيخلي العدّاد يظهر للأدمن زي الكل، بس من غير حظر دائم) */
    var adminSession = false;
    try {
      var adm = await verifyAdminRequest();
      if (adm) adminSession = true;
    } catch (eA) {
      adminSession = false;
    }
    var ip = clientIp(request);
    if (rateLimited(ip)) {
      return NextResponse.json({ ok: false, blocked: false, adminSession: adminSession, error: "طلبات كتير" }, { status: 429 });
    }
    var body = {};
    try {
      body = await request.json();
    } catch (e) {
      body = {};
    }
    var identities = [];
    try {
      if (body.deviceId) identities.push(String(body.deviceId));
      if (Array.isArray(body.candidates)) {
        for (var i = 0; i < body.candidates.length; i++) {
          if (body.candidates[i]) identities.push(String(body.candidates[i]));
        }
      }
    } catch (e) {}
    identities = identities.filter(function (x, idx) {
      return x && identities.indexOf(x) === idx;
    });
    if (identities.length === 0) {
      return NextResponse.json({ ok: true, blocked: false, adminSession: adminSession });
    }
    if (adminSession) {
      /* جهاز الأدمن الموثق عمره ما بيتحظر على السيرفر */
      return NextResponse.json({ ok: true, blocked: false, adminSession: true });
    }
    await ensureDeviceBanTable();
    var placeholders = identities.map(function () {
      return "?";
    }).join(",");
    var rows = [];
    try {
      rows = await db.$queryRawUnsafe(
        "SELECT id FROM DeviceBan WHERE deviceId IN (" + placeholders + ") OR deviceFp IN (" + placeholders + ") LIMIT 1",
        identities,
        identities
      );
    } catch (e) {
      rows = [];
    }
    return NextResponse.json({ ok: true, blocked: !!(rows && rows.length), adminSession: false });
  } catch (error) {
    return NextResponse.json({ ok: false, blocked: false }, { status: 200 });
  }
}
