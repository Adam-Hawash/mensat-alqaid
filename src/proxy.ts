import { NextResponse } from "next/server";
import { GATE_HEADER, GATE_TOKEN } from "@/lib/gate";

/* ============================================================
   (و154) التحصين الكامل — منقول من منصة مستر شريف بالحرف:
   هيدرات الأمان على كل ردود المنصة (API + الصفحات) مش الـ API بس:
   - HSTS: المتصفح بيفضل HTTPS إجباري سنتين بعد أول زيارة
   - X-Content-Type-Options: nosniff — ممنوع تخمين أنواع الملفات
   - Referrer-Policy: no-referrer — مفيش تسريب مسارات للأsites التانية
   - X-Frame-Options: SAMEORIGIN + frame-ancestors 'self' — ممنوع
     موقع تاني يحط المنصة في iframe (كليك جاكينج)
   - Permissions-Policy: كاميرا/مايك/موقع جغرافي مقفولين
   - CSP كاملة لما الطلب https فعلًا: default-src 'self' +
     script-src 'self' 'unsafe-inline' (الـ inline ضروري لسكربتات
     hydration بتاع Next.js) + object-src 'none' + base-uri 'self'
     + form-action 'self' + img/media/font/frame https عشان فيديوهات
     المستر وملفات Drive والخطوط بره — الـ http Plain بيتمنع خالص
   نشر Coolify عبر http://IP:PORT بيفضل شغال من غير ما يتقفل بره
   (الـ CSP والـ redirect بيتحطوا لما الطلب فعلًا https بس).
   ============================================================ */
var HSTS = "max-age=63072000; includeSubDomains";
var CSP_STRICT = "default-src 'self'; script-src 'self' 'unsafe-inline'; style-src 'self' 'unsafe-inline' https://fonts.googleapis.com; img-src 'self' data: blob: https:; media-src 'self' blob: https:; font-src 'self' data: https://fonts.gstatic.com https:; connect-src 'self' https: wss:; frame-src 'self' https:; worker-src 'self' blob:; object-src 'none'; base-uri 'self'; form-action 'self'; frame-ancestors 'self'; upgrade-insecure-requests";

function secure(res) {
  res.headers.set("Cache-Control", "no-store");
  res.headers.set("Strict-Transport-Security", HSTS);
  res.headers.set("X-Content-Type-Options", "nosniff");
  res.headers.set("Referrer-Policy", "no-referrer");
  res.headers.set("X-Frame-Options", "SAMEORIGIN");
  res.headers.set("Permissions-Policy", "camera=(), microphone=(), geolocation=()");
  /* (و154) مسح إعلان HTTP/3 الميت — UDP/443 مقفول على السيرفر بالقياس من
     10 دول والبروكسي معلن h3 بكاش 30 يوم — كروم بيجرب QUIC الميت فيقع في
     «This page couldn't load». alt-svc: clear بيمسح الكاش فبترجع TCP فورًا
     — RFC 7838 §4.1. harm-free لو البروكسي فوقنا بيكتبه. */
  try {
    res.headers.set("Alt-Svc", "clear");
  } catch (eA) {}
  return res;
}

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
  var proto = String(request.headers.get("x-forwarded-proto") || "");
  var host = String(request.headers.get("x-forwarded-host") || request.nextUrl.host || "");
  var hostNoPort = String(host.split(":")[0] || "");
  var isIpHost = /^\d{1,3}(\.\d{1,3}){3}$/.test(hostNoPort) || hostNoPort === "localhost" || hostNoPort === "[::1]";
  var isHttps = proto.indexOf("https") !== -1;

  var gateFree =
    p.indexOf("/api/security/") === 0 ||
    p.indexOf("/api/push/") === 0 ||
    p.indexOf("/api/video-open/") === 0;
  if (!gateFree && p.indexOf("/api/") === 0 && !gateOk(request)) {
    var fb = secure(NextResponse.json({ error: "forbidden" }, { status: 403 }));
    return fb;
  }
  /* ملفات المنصة الثابتة — تعدي عادي من غير هيدرات زايدة */
  if (p.indexOf("/_next/") === 0 || p === "/favicon.ico" || p === "/sw.js" || p === "/manifest.json" || p.indexOf("/images/") === 0 || p.indexOf("/files/") === 0 || p.indexOf("/icons/") === 0) {
    return NextResponse.next();
  }
  /* إجبار https للدومينات الحقيقية — الوصول عبر IP بيفضل http زي ما هو */
  if (!isHttps && proto && proto.indexOf("http") !== -1 && !isIpHost) {
    var url = request.nextUrl.clone();
    url.protocol = "https:";
    var redirect = NextResponse.redirect(url, 308);
    redirect.headers.set("Strict-Transport-Security", HSTS);
    return redirect;
  }
  var res = secure(NextResponse.next());
  if (isHttps) {
    res.headers.set("Content-Security-Policy", CSP_STRICT);
  }
  return res;
}

export const config = {
  matcher: ["/api/:path*", "/((?!api|_next/static|_next/image|favicon.ico|sw.js|images|files|icons|manifest).*)"]
};
