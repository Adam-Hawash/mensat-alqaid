import { db } from "@/lib/db";

/* ============================================================
   (و140) قفل محاولات الدخول التصاعدي — بالحرف بطلب المستر:
   «كل واحد ليه خمس مرات... استنى خمس دقايق. دخل خمس دقايق طلعت
   غلط استنى 20 دقيقه وهكذا... وانا اقدر اغير في ارقام الدقايق»

   القاعدة:
   - 5 محاولات غلط (قابلة للتعديل) → قفل 5 دقايق (قابلة للتعديل)
   - بعد انتهاء القفل، أول غلط → قفل المرحلة اللي بعدها فورًا:
     5 د → 20 د → 80 د → 320 د ... (المضاعف قابل للتعديل، افتراضي 4)
   - الدخول الصح بيمسح القفل والعدّاد خالص.
   - العدّاد في قاعدة البيانات (مش الذاكرة) — يعني شغال على كل
     نسخ السيرفر وبعدين إعادة تشغيل ما يمسحوش.

   ** الإصلاح الحاسم للثغرة: الأوقات بتتخزن بالثواني (10 أرقام)
   مش بالثواني+ملي (13 رقم) — الـ 13 رقم كانت بتكسر قراءة INT
   في libsql بصمت («does not fit in an INT column») فالقفل ما كانش
   بيشتغل أصلًا. الثواني آمنة لحد 2038. **
   ============================================================ */

let _tableReady = false;

async function ensureTable() {
  if (_tableReady) return;
  try {
    await db.$executeRawUnsafe(
      "CREATE TABLE IF NOT EXISTS LoginThrottle (id TEXT PRIMARY KEY, subject TEXT NOT NULL UNIQUE, failCount INTEGER NOT NULL DEFAULT 0, lockStage INTEGER NOT NULL DEFAULT 0, lockedUntilSec INTEGER NOT NULL DEFAULT 0, totalFails INTEGER NOT NULL DEFAULT 0, lastFailAtSec INTEGER NOT NULL DEFAULT 0, updatedAt DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP)"
    );
    _tableReady = true;
  } catch (e) {
    try {
      await db.$executeRawUnsafe("CREATE TABLE IF NOT EXISTS LoginThrottle (id TEXT PRIMARY KEY, subject TEXT NOT NULL UNIQUE, failCount INTEGER NOT NULL DEFAULT 0, lockStage INTEGER NOT NULL DEFAULT 0, lockedUntilSec INTEGER NOT NULL DEFAULT 0, totalFails INTEGER NOT NULL DEFAULT 0, lastFailAtSec INTEGER NOT NULL DEFAULT 0, updatedAt DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP)");
      _tableReady = true;
    } catch (e2) {
    }
  }
}

export async function getLockoutConfig() {
  var maxAttempts = 5;
  var baseMinutes = 5;
  var multiplier = 4;
  try {
    var rows = await db.siteConfig.findMany({
      where: { key: { in: ["lockout_max_attempts", "lockout_base_minutes", "lockout_multiplier"] } }
    });
    for (var i = 0; i < rows.length; i++) {
      var k = String(rows[i].key);
      var v = parseInt(String(rows[i].value), 10);
      if (!isFinite(v)) continue;
      if (k === "lockout_max_attempts" && v >= 1 && v <= 20) maxAttempts = v;
      if (k === "lockout_base_minutes" && v >= 1 && v <= 1440) baseMinutes = v;
      if (k === "lockout_multiplier" && v >= 1 && v <= 20) multiplier = v;
    }
  } catch (e) {
  }
  return { maxAttempts, baseMinutes, multiplier };
}

function normalizeSubject(s) {
  return String(s || "").replace(/\s+/g, "").toLowerCase().slice(0, 120);
}

/* فحص القفل — locked = مرفوض التسجيل أصلاً */
export async function checkLock(subject) {
  await ensureTable();
  var subj = normalizeSubject(subject);
  if (!subj) return { locked: false, remainingMin: 0, stage: 0 };
  var nowSec = Math.floor(Date.now() / 1000);
  try {
    var rows = await db.$queryRawUnsafe("SELECT failCount, lockStage, lockedUntilSec FROM LoginThrottle WHERE subject = ? LIMIT 1", subj);
    var row = rows && rows[0];
    if (!row) return { locked: false, remainingMin: 0, stage: 0 };
    var untilSec = Number(row.lockedUntilSec || 0);
    if (untilSec > nowSec) {
      return { locked: true, remainingMin: Math.max(1, Math.ceil((untilSec - nowSec) / 60)), stage: Number(row.lockStage || 0) };
    }
    return { locked: false, remainingMin: 0, stage: Number(row.lockStage || 0) };
  } catch (e) {
    return { locked: false, remainingMin: 0, stage: 0 };
  }
}

export function lockMessage(check) {
  if (!check || !check.locked) return "";
  return "محاولات غلط كتير — الحساب مقفول مؤقتًا. استنى " + check.remainingMin + " دقيقة وجرّب تاني (المرحلة " + (check.stage + 1) + ")";
}

/* تسجيل غلطة — بيرجّع لو القفل اشتغل دلوقتي ورسالته */
export async function recordLoginFail(subject, cfg) {
  await ensureTable();
  var subj = normalizeSubject(subject);
  if (!subj) return { lockedNow: false, message: "" };
  var conf = cfg || (await getLockoutConfig());
  var nowSec = Math.floor(Date.now() / 1000);
  try {
    var rows = await db.$queryRawUnsafe("SELECT id, failCount, lockStage, lockedUntilSec, totalFails FROM LoginThrottle WHERE subject = ? LIMIT 1", subj);
    var row = rows && rows[0];
    if (!row) {
      /* أول غلطة */
      var willLock = conf.maxAttempts <= 1;
      await db.$executeRawUnsafe(
        "INSERT INTO LoginThrottle (id, subject, failCount, lockStage, lockedUntilSec, totalFails, lastFailAtSec, updatedAt) VALUES (?, ?, ?, 0, ?, 1, ?, CURRENT_TIMESTAMP)",
        "lt" + Date.now().toString(36) + Math.random().toString(36).slice(2, 8), subj,
        willLock ? conf.maxAttempts : 1,
        willLock ? nowSec + conf.baseMinutes * 60 : 0,
        nowSec
      );
      if (willLock) return { lockedNow: true, message: "محاولات غلط كتير — استنى " + conf.baseMinutes + " دقيقة وجرّب تاني" };
      return { lockedNow: false, message: "" };
    }
    var failCount = Number(row.failCount || 0);
    var stage = Number(row.lockStage || 0);
    var totalFails = Number(row.totalFails || 0);
    var untilSec = Number(row.lockedUntilSec || 0);
    /* الإصلاح الحاسم: بعد ما القفل الأول يخلص، أول غلطة بعد كده = قفل
       المرحلة التالية فورًا (شرط stage > 0) — مش محتاجين 5 غلطات تانية */
    if (failCount >= conf.maxAttempts || stage > 0) {
      stage = stage + 1;
      /* (و140) التصعيد بالحرف بطلب المستر: أول قفل 5 د — بعده أول غلطة
         تقفل 20 د (base × multiplier^1) — ثم 80 — ثم 320... */
      var minutes = conf.baseMinutes * Math.pow(conf.multiplier, stage);
      if (minutes > 1440) minutes = 1440;
      var newUntilSec = nowSec + Math.floor(minutes * 60); /* بالثواني — مش ملي ثانية */
      await db.$executeRawUnsafe(
        "UPDATE LoginThrottle SET failCount = 0, lockStage = ?, lockedUntilSec = ?, totalFails = ?, lastFailAtSec = ?, updatedAt = CURRENT_TIMESTAMP WHERE subject = ?",
        stage, newUntilSec, totalFails + 1, nowSec, subj
      );
      return { lockedNow: true, message: "محاولات غلط كتير — استنى " + Math.round(minutes) + " دقيقة وجرّب تاني" };
    }
    failCount = failCount + 1;
    var lockNow = failCount >= conf.maxAttempts;
    if (lockNow) {
      await db.$executeRawUnsafe(
        "UPDATE LoginThrottle SET failCount = ?, lockStage = ?, lockedUntilSec = ?, totalFails = ?, lastFailAtSec = ?, updatedAt = CURRENT_TIMESTAMP WHERE subject = ?",
        conf.maxAttempts, stage, nowSec + conf.baseMinutes * 60, totalFails + 1, nowSec, subj
      );
      return { lockedNow: true, message: "محاولات غلط كتير — استنى " + conf.baseMinutes + " دقيقة وجرّب تاني" };
    }
    await db.$executeRawUnsafe(
      "UPDATE LoginThrottle SET failCount = ?, totalFails = ?, lastFailAtSec = ?, updatedAt = CURRENT_TIMESTAMP WHERE subject = ?",
      failCount, totalFails + 1, nowSec, subj
    );
    var left = conf.maxAttempts - failCount;
    return { lockedNow: false, message: left <= 2 ? "تنبيه: باقي " + left + " محاولة قبل قفل الحساب مؤقتًا" : "" };
  } catch (e) {
    return { lockedNow: false, message: "" };
  }
}

/* الدخول الصح = مسح كل حاجة */
export async function recordLoginSuccess(subject) {
  await ensureTable();
  var subj = normalizeSubject(subject);
  if (!subj) return;
  try {
    await db.$executeRawUnsafe("DELETE FROM LoginThrottle WHERE subject = ?", subj);
  } catch (e) {
  }
}

/* فتح القفل يدويًا من لوحة الأدمن */
export async function clearLock(subject) {
  await ensureTable();
  var subj = normalizeSubject(subject);
  if (!subj) return;
  try {
    await db.$executeRawUnsafe("DELETE FROM LoginThrottle WHERE subject = ?", subj);
  } catch (e) {
  }
}
