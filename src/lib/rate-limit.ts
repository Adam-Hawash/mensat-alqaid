// @ts-nocheck
/* محدّد المعدّل الموحّد — جولة التحصين v2
   نافذة منزلقة في الذاكرة: 10 طلبات/دقيقة لكل مفتاح (IP أو حساب).
   الطلب رقم 11 بيرجّع 429 فورًا من غير ما يوصل للداتا أصلًا.
   ملاحظة صريحة: العدّاد ده في الذاكرة — في نشر واحد/كونتينر واحد
   بيقف زي الفل؛ لو النشر بقى multi-instance يتحول لمخزن مشترك. */
var WINDOW_MS_DEFAULT = 60 * 1000;
var LIMIT_DEFAULT = 10;
var MAX_KEYS = 8000;
var buckets = new Map();
var lastSweep = 0;

function sweep(now) {
  if (now - lastSweep < 30 * 1000 && buckets.size < MAX_KEYS) return;
  lastSweep = now;
  try {
    var keys = [];
    buckets.forEach(function(v, k) {
      if (!v || v.reset <= now) keys.push(k);
    });
    for (var i = 0; i < keys.length; i++) buckets.delete(keys[i]);
    if (buckets.size > MAX_KEYS) {
      var n = 0;
      buckets.forEach(function(v, k) {
        if (n++ > MAX_KEYS / 2) buckets.delete(k);
      });
    }
  } catch (e) {
  }
}

export function clientIp(request) {
  try {
    var xf = request.headers.get("x-forwarded-for") || "";
    if (xf) {
      var first = String(xf.split(",")[0] || "").trim();
      if (first) return first;
    }
  } catch (e) {
  }
  try {
    var xr = request.headers.get("x-real-ip") || "";
    if (xr) return String(xr).trim();
  } catch (e2) {
  }
  return "local";
}

/* بيعد المحاولة ويرجّع حالة المفتاح. ok=false معناها المفتاح عدّى الحد */
export function rateHit(key, limit, windowMs) {
  var lim = Math.max(1, parseInt(limit, 10) || LIMIT_DEFAULT);
  var win = Math.max(1000, parseInt(windowMs, 10) || WINDOW_MS_DEFAULT);
  var now = Date.now();
  sweep(now);
  var k = String(key || "");
  if (!k) return { ok: true, remaining: lim, retryAfterMs: 0 };
  try {
    var rec = buckets.get(k);
    if (!rec || rec.reset <= now) {
      buckets.set(k, { count: 1, reset: now + win });
      return { ok: true, remaining: lim - 1, retryAfterMs: 0 };
    }
    rec.count++;
    if (rec.count > lim) {
      return { ok: false, remaining: 0, retryAfterMs: Math.max(1, rec.reset - now) };
    }
    return { ok: true, remaining: lim - rec.count, retryAfterMs: 0 };
  } catch (e) {
    return { ok: true, remaining: lim, retryAfterMs: 0 };
  }
}

/* الاستعمال في الراوت:
   var blocked = rateLimitRequest(request, { key: "login:" + ip, limit: 10 });
   if (blocked) return blocked;  ← NextResponse 429 جاهزة */
export function rateLimitRequest(request, opts) {
  try {
    var o = opts || {};
    var key = String(o.key || "");
    if (!key) return null;
    var hit = rateHit(key, o.limit, o.windowMs);
    if (hit.ok) return null;
    var secs = Math.ceil(hit.retryAfterMs / 1000);
    var msg = o.message || "محاولات كتير أوي — استنى دقيقة وجرّب تاني";
    var res = {
      error: msg,
      code: "rate_limited",
      retryAfter: secs
    };
    return new Response(JSON.stringify(res), {
      status: 429,
      headers: {
        "Content-Type": "application/json; charset=utf-8",
        "Cache-Control": "no-store",
        "Retry-After": String(secs)
      }
    });
  } catch (e) {
    return null;
  }
}

/* مفتاح موحّد: IP + معرّف الحساب (زي ما البرومبت طالب: لكل IP ولكل حساب) */
export function loginKeys(prefix, request, identifier) {
  var ip = clientIp(request);
  var id = String(identifier || "").trim().slice(0, 80) || "-";
  return [
    prefix + ":ip:" + ip,
    prefix + ":acc:" + id
  ];
}
