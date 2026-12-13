import { NextResponse } from "next/server";
import { GATE_HEADER, GATE_TOKEN } from "@/lib/gate";

/* بوابة العملاء: أي نداء API من الكونسول (fetch/XHR يدوي من غير هيدر
   X-App-Gate) بيرجّع forbidden فورًا — طلب المستر الحرفي: كل حاجة
   في أدوات المطوّر تبقى Forbidden وما تجيبش أي معلومات زي المنصات الكبيرة.
   كود المنصة نفسه بيبعت الهيدر مع كل النداءات عبر باتش أول الـ body.
   تحميلات الصور/الفيديو/الـ iframe (Sec-Fetch-Dest مش empty) وما يطلع
   من السيرفر نفسه بتعدي عادي عبر فحص Sec-Fetch-Dest — فالمنصة بتشتغل
   والكونسول بس اللي بيتقفل. مسارات الحارس والـ push وبلاغ إقفال الفيديو
   (sendBeacon مش بيشيل هيدرز) مستثناة. */
function gateOk(request) {
  try {
    if (request.headers.get(GATE_HEADER) === GATE_TOKEN) return true;
  } catch (e) {}
  try {
    var dest = String(request.headers.get("sec-fetch-dest") || "").toLowerCase();
    if (!dest) return true;
    if (dest !== "empty") return true;
  } catch (e2) {
    return true;
  }
  return false;
}

export function proxy(request) {
  var p = String(request.nextUrl.pathname || "");
  var gateFree =
    p.indexOf("/api/security/") === 0 ||
    p.indexOf("/api/push/") === 0 ||
    p.indexOf("/api/video-open/") === 0;
  if (!gateFree && p.indexOf("/api/") === 0 && !gateOk(request)) {
    var fb = NextResponse.json({ error: "forbidden" }, { status: 403 });
    fb.headers.set("Cache-Control", "no-store");
    return fb;
  }
  var res = NextResponse.next();
  res.headers.set("Cache-Control", "no-store");
  res.headers.set("X-Content-Type-Options", "nosniff");
  res.headers.set("Referrer-Policy", "strict-origin-when-cross-origin");
  return res;
}

export const config = {
  matcher: ["/api/:path*"]
};
