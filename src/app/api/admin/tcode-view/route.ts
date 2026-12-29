// @ts-nocheck
import { NextResponse } from "next/server";
import { viewAdminTimeCode } from "@/lib/admin-time-code";
import { rateLimitRequest } from "@/lib/rate-limit";

export var maxDuration = 10;
export var dynamic = "force-dynamic";

/* (و140) استعراض الكود الزمني — محصور بمفتاح العرض السري بتاع المستر:
   من غير المفتاح الصح مفيش أي كود ولا أي معلومة (fail-closed).
   ده مش محتاج جلسة أدمن — عشان المستر يشوف الكود من موبايله/جهازه
   من غير ما يدخل اللوحة، بس مفتاح العرض لازم يتطابق بالحرف.
   + تقييد معدل صارم عشان الكود ما يتخمنش. */
export async function GET(request) {
  try {
    var blocked = rateLimitRequest(request, {
      key: "tcode-view",
      limit: 20,
      windowMs: 60 * 1e3,
      message: "طلبات كتير أوي — استنى دقيقة"
    });
    if (blocked) return blocked;
    var key = new URL(request.url).searchParams.get("key") || "";
    var r = await viewAdminTimeCode(key);
    if (!r || !r.ok) {
      /* رد موحد بلا أي معلومة — غلط المفتاح = نفس الرد */
      return NextResponse.json({ ok: false, error: "مفتاح العرض غلط" }, { status: 403 });
    }
    return NextResponse.json({
      ok: true,
      code: r.code,
      secondsLeft: r.secondsLeft,
      windowSec: r.windowSec
    }, { headers: { "Cache-Control": "no-store" } });
  } catch (e) {
    return NextResponse.json({ ok: false, error: "خطأ في السيرفر" }, { status: 500 });
  }
}
