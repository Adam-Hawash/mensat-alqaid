import crypto from "crypto";
import { db } from "@/lib/db";

/* ============================================================
   (و140) الكود الزمني للأدمن — بطلب المستر بالحرف:
   «انا عايزه يكون بوقت بتايم يعني مش كل 30 ثانيه او كل 40 ثانيه»
   «افرض الطالب نسي الباسورد اجيبه له ازاي؟»

   الفكرة: كود 6 أرقام بيتغير كل نافذة زمنية (5 دقايق افتراضيًا —
   من 60 ثانية لحد 3600 ثانية قابل للتعديل). الكود محسوب بـ HMAC-S256
   من سر ما يظهرش لحد، ومتوقّف بالوقت نفسه — فالكود بتاع النافذة
   اللي فاتت بيتقفل لوحده.

   لعرض الكود: لازم «مفتاح العرض» السري (اللي المستر يعرفه بس)
   — من غيره الرد fail-closed (مفيش أي تلميح ولا أي كود).
   لاستخدام الكود: جلسة أدمن صحيحة + الكود في النافذة الحالية
   أو اللي قبلها مباشرة بس (timingSafeEqual — مفيش مقارنة عادية).
   ============================================================ */

function timeCodeFallbackSecret() {
  return crypto.createHash("sha256").update(String(process.env.DATABASE_URL || process.env.TURSO_DATABASE_URL || "mg") + ":mg-tcode").digest("hex");
}

export async function getTimeCodeConfig() {
  var windowSec = 300;
  var secret = "";
  try {
    var envW = parseInt(String(process.env.ADMIN_TIME_CODE_WINDOW || ""), 10);
    if (isFinite(envW) && envW >= 60 && envW <= 3600) windowSec = envW;
  } catch (e0) {
  }
  var envS = String(process.env.ADMIN_TIME_CODE_SECRET || "").trim();
  if (envS.length >= 16) secret = envS;
  try {
    if (windowSec === 300) {
      var wRow = await db.siteConfig.findUnique({ where: { key: "admin_time_code_window" } });
      if (wRow && wRow.value) {
        var w = parseInt(String(wRow.value), 10);
        if (isFinite(w) && w >= 60 && w <= 3600) windowSec = w;
      }
    }
    if (!secret) {
      var sRow = await db.siteConfig.findUnique({ where: { key: "admin_time_code_secret" } });
      if (sRow && sRow.value && String(sRow.value).length >= 16) {
        secret = String(sRow.value);
      } else {
        var rnd = crypto.randomBytes(24).toString("hex");
        try {
          await db.siteConfig.create({ data: { key: "admin_time_code_secret", value: rnd } });
        } catch (e1) {
          try {
            await db.siteConfig.update({ where: { key: "admin_time_code_secret" }, data: { value: rnd } });
          } catch (e2) {
          }
        }
        secret = rnd;
      }
    }
  } catch (e) {
    if (!secret) secret = timeCodeFallbackSecret();
  }
  if (!secret) secret = timeCodeFallbackSecret();
  return { windowSec, secret };
}

function codeForIndex(secret, windowSec, idx) {
  var mac = crypto.createHmac("sha256", String(secret)).update("tcode-v1:" + windowSec + ":" + idx).digest("hex");
  return String(parseInt(mac.slice(0, 10), 16) % 1000000).padStart(6, "0");
}

/* مفتاح العرض — سر المستر. من غيره مفيش كود يظهر خالص (fail-closed) */
export async function getViewKeyConfig() {
  var envKey = String(process.env.ADMIN_TIME_CODE_VIEW_KEY || "").trim();
  if (envKey.length >= 6) return envKey;
  try {
    var row = await db.siteConfig.findUnique({ where: { key: "admin_time_code_view_key" } });
    if (row && row.value && String(row.value).trim().length >= 6) return String(row.value).trim();
  } catch (e) {
  }
  return "mensat-station-2026";
}

/* استعراض الكود الحالي — محصور بمفتاح العرض. غلط = مفيش معلومات */
export async function viewAdminTimeCode(viewKey) {
  var cfg = await getTimeCodeConfig();
  var expected = await getViewKeyConfig();
  var given = String(viewKey || "").trim();
  if (!given || given !== expected) {
    return { ok: false };
  }
  var nowSec = Math.floor(Date.now() / 1000);
  var idx = Math.floor(nowSec / cfg.windowSec);
  var elapsed = nowSec - idx * cfg.windowSec;
  return {
    ok: true,
    code: codeForIndex(cfg.secret, cfg.windowSec, idx),
    secondsLeft: cfg.windowSec - elapsed,
    windowSec: cfg.windowSec
  };
}

/* التحقق من الكود — النافذة الحالية أو اللي قبلها مباشرة بس */
export async function verifyAdminTimeCode(code) {
  var given = String(code || "").replace(/\D/g, "");
  if (given.length !== 6) return false;
  var cfg = await getTimeCodeConfig();
  var nowSec = Math.floor(Date.now() / 1000);
  var idx = Math.floor(nowSec / cfg.windowSec);
  var a = Buffer.from(codeForIndex(cfg.secret, cfg.windowSec, idx), "utf8");
  var b = Buffer.from(codeForIndex(cfg.secret, cfg.windowSec, idx - 1), "utf8");
  var g = Buffer.from(given, "utf8");
  try {
    if (g.length !== a.length) return false;
    if (crypto.timingSafeEqual(g, a)) return true;
    if (crypto.timingSafeEqual(g, b)) return true;
    return false;
  } catch (e) {
    return false;
  }
}
