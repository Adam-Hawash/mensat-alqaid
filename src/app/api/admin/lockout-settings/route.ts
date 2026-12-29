// @ts-nocheck
import { NextResponse } from "next/server";
import { db } from "@/lib/db";
import { verifyAdminRequest } from "@/lib/admin-session";
import { getLockoutConfig } from "@/lib/login-lockout";
import { rateLimitRequest } from "@/lib/rate-limit";

export var maxDuration = 10;
export var dynamic = "force-dynamic";

/* (و140) إعدادات القفل — للأدمن فقط — بالحرف بطلب المستر:
   «وانا اقدر اغير في ارقام الدقايق» — الأرقام بتتخزن في SiteConfig
   وبتشتغل على كل نسخ السيرفر فورًا من غير نشر جديد. */
export async function GET() {
  try {
    var adminId = await verifyAdminRequest();
    if (!adminId) return NextResponse.json({ error: "غير مصرح" }, { status: 401 });
    var cfg = await getLockoutConfig();
    return NextResponse.json({ ok: true, config: cfg }, { headers: { "Cache-Control": "no-store" } });
  } catch (e) {
    return NextResponse.json({ error: "خطأ في السيرفر" }, { status: 500 });
  }
}

export async function POST(request) {
  try {
    var adminId = await verifyAdminRequest();
    if (!adminId) return NextResponse.json({ error: "غير مصرح" }, { status: 401 });
    var blocked = rateLimitRequest(request, {
      key: "lockout-settings:" + adminId,
      limit: 10,
      windowMs: 60 * 1e3,
      message: "طلبات كتير أوي"
    });
    if (blocked) return blocked;
    var body = null;
    try {
      body = await request.json();
    } catch (e0) {
    }
    var updates = [];
    var maxA = parseInt(String((body && body.maxAttempts) ?? ""), 10);
    if (isFinite(maxA) && maxA >= 1 && maxA <= 20) updates.push(["lockout_max_attempts", String(maxA)]);
    var baseM = parseInt(String((body && body.baseMinutes) ?? ""), 10);
    if (isFinite(baseM) && baseM >= 1 && baseM <= 1440) updates.push(["lockout_base_minutes", String(baseM)]);
    var mult = parseInt(String((body && body.multiplier) ?? ""), 10);
    if (isFinite(mult) && mult >= 1 && mult <= 20) updates.push(["lockout_multiplier", String(mult)]);
    for (var i = 0; i < updates.length; i++) {
      try {
        var existing = await db.siteConfig.findUnique({ where: { key: updates[i][0] } });
        if (existing) {
          await db.siteConfig.update({ where: { key: updates[i][0] }, data: { value: updates[i][1] } });
        } else {
          await db.siteConfig.create({ data: { key: updates[i][0], value: updates[i][1] } });
        }
      } catch (eU) {
      }
    }
    if (!updates.length) {
      return NextResponse.json({ error: "مفيش أرقام صالحة — المحاولات من 1 لـ 20 والدقايق من 1 لـ 1440 والمضاعف من 1 لـ 20" }, { status: 400 });
    }
    var cfg = await getLockoutConfig();
    return NextResponse.json({ ok: true, config: cfg });
  } catch (e) {
    return NextResponse.json({ error: "خطأ في السيرفر" }, { status: 500 });
  }
}
