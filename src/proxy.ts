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
  /* (و155) إصلاح و154 (Alt-Svc: clear) كان باطل الفعالية — القصة الكاملة:
     البروكسي فوقنا على السيرفر بيكتب alt-svc: h3=":443"; ma=2592000 جنبه
     على كل رد مع إن UDP/443 مقفول (QUIC ميت — قياسات من 10 دول) — فالرد
     كان بيطلع فيهما هيدرين مع بعض «h3=..., clear» ودي تركيبة باطلة
     RFC 7838 §4.1 وكروم بيتجاهلها فكاش QUIC الميت (كاش 30 يوم) بيفضل
     شغال والمتصفح بيجرب الميت فيقع في «This page couldn't load / Reload».
     الحل (و155): بنعلن h3 تاني بصلاحية ma=0 — آخر إعلان لنفس الخدمة هو
     اللي بيسود في كاش المتصفح فالكاش بيتصفّر فورًا وبيرجع TCP الشغال
     من أول رد على كل جهاز. */
  try {
    res.headers.set("Alt-Svc", 'h3=":443"; ma=0');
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
  /* (و155) شفاء الأجهزة العالقة مرة واحدة لكل جهاز — القصة:
     الأجهزة اللي لسه شايلة SW قديم بايظ (النسخ اللي قبل و152 كانت بترجع
     Response.error() على فشل الشبكة = صفحة كروم الخام «This page couldn't
     load / Reload») عايشة في دولاب مقفول: الصفحة ما بتفتحش ⇒ الـ SW
     الجديد عمره ما بينزل ⇒ الـ SW البايظ بيفضل يعترض كل التنقلات.
     Clear-Site-Data: "cache", "storage" بيلغي تسجيل الـ SW القديم فورًا
     من أول تحميل ناجح ويصفي كاش HTML/الداتا المحلية القديمة —
     وبكده الجهاز يتعافى نهائيًا من أول زيارة.
     الأمان: الكوكيز مش متلمسة (الجلسات HttpOnly للطالب والأدمن بتفضل
     شغالة زي ما هي) — والإشعارات بتتسجل من جديد أوتوماتيك لما الطالب
     يفتح البورتال. مرة واحدة لكل جهاز عبر كوكيز علامة — بعدها مفيش
     أي مسح تاني خالص. عمّرنا ما نبعتها على الـ API ولا ملفات المنصة
     الثابتة (رجعوا قبل كده من غير هيدرات زايدة) ولا صفحة الأوفلاين. */
  var HEAL_COOKIE = "mg_sw_heal_2026_v3";
  var healedAlready = false;
  try {
    healedAlready = !!request.cookies.get(HEAL_COOKIE);
  } catch (eH1) {}
  if (!healedAlready && p !== "/offline.html") {
    res.headers.set("Clear-Site-Data", '"cache", "storage"');
    try {
      res.cookies.set({
        name: HEAL_COOKIE,
        value: "1",
        path: "/",
        maxAge: 365 * 24 * 60 * 60,
        sameSite: "lax",
        httpOnly: true,
        secure: isHttps
      });
    } catch (eH2) {}
  }
  return res;
}

export const config = {
  matcher: ["/api/:path*", "/((?!api|_next/static|_next/image|favicon.ico|sw.js|images|files|icons|manifest).*)"]
};
