import { cookies, headers } from "next/headers";
import crypto from "crypto";
import { db } from "@/lib/db";
export const ADMIN_COOKIE = "mg_admin_sess";

/* ============================================================
   (و140) جلسة الأدمن الزمنية — بالوقت مش بالجهاز — بطلب المستر بالحرف:
   «المنصه حافظه البصمه لجهازي فحفظت اني ادمن فبتدخلني على طول. انا
   عايزه يكون بوقت بتايم» — يعني:
   1) الجلسة 12 ساعة بالحرف — بعد كده الدخول مطلوب من جديد (كانت 90 يوم
      — دي سبب «حافظة الأدمن على الجهاز»).
   2) التوكن 4 أجزاء id.epoch.exp.sig — العصر (epoch) من قاعدة البيانات:
      أي «اطرد كل الجلسات» بيزوّد العصر ويقتل كل الجلسات القديمة فورًا
      حتى لو الكوكي لسه موجود على الجهاز.
   3) التوكنات القديمة (3 أجزاء) مرفوضة نهائيًا — أول نشر بعد و140
      بيخرّج أي أدمن قديم من أي جهاز ويرجّعه لدخول نظيف.
   ============================================================ */
const SESSION_HOURS = 12;

export async function getSessionSecret() {
  var envSecret = String(process.env.ADMIN_SESSION_SECRET || "");
  if (envSecret.length >= 16) return envSecret;
  try {
    var row = null;
    try {
      row = await db.siteConfig.findUnique({ where: { key: "admin_session_secret" } });
    } catch (e0) {
    }
    if (row && row.value && String(row.value).length >= 16) return String(row.value);
    var rnd = crypto.randomBytes(32).toString("hex");
    try {
      await db.siteConfig.create({ data: { key: "admin_session_secret", value: rnd } });
    } catch (e1) {
      try {
        await db.siteConfig.update({ where: { key: "admin_session_secret" }, data: { value: rnd } });
      } catch (e2) {
      }
    }
    return rnd;
  } catch (e) {
    return crypto.createHash("sha256").update(String(process.env.DATABASE_URL || process.env.TURSO_DATABASE_URL || "mg") + ":mg-admin-session").digest("hex");
  }
}

/* العصر الحالي — 1 افتراضيًا — بيتولد أول مرة تلقائيًا */
export async function getAdminEpoch() {
  try {
    var row = await db.siteConfig.findUnique({ where: { key: "admin_session_epoch" } });
    if (row && row.value) {
      var n = parseInt(String(row.value), 10);
      if (isFinite(n) && n >= 1) return n;
    }
    try {
      await db.siteConfig.create({ data: { key: "admin_session_epoch", value: "1" } });
    } catch (eC) {
      try {
        await db.siteConfig.update({ where: { key: "admin_session_epoch" }, data: { value: "1" } });
      } catch (eU) {
      }
    }
    return 1;
  } catch (e) {
    return 1;
  }
}

/* طرد كل الجلسات: العصر بيزوّد واحد فأي توكن قديم بيفشل فورًا */
export async function bumpAdminEpoch() {
  var cur = await getAdminEpoch();
  var next = cur + 1;
  try {
    var existing = await db.siteConfig.findUnique({ where: { key: "admin_session_epoch" } });
    if (existing) {
      await db.siteConfig.update({ where: { key: "admin_session_epoch" }, data: { value: String(next) } });
    } else {
      await db.siteConfig.create({ data: { key: "admin_session_epoch", value: String(next) } });
    }
  } catch (e) {
    return cur;
  }
  return next;
}

export async function createAdminToken(adminId, secret) {
  var epoch = await getAdminEpoch();
  var exp = Date.now() + SESSION_HOURS * 60 * 60 * 1e3;
  var payload = String(adminId) + "." + epoch + "." + exp;
  var sig = crypto.createHmac("sha256", secret).update(payload).digest("hex");
  return payload + "." + sig;
}

function timingEq(a, b) {
  try {
    var ba = Buffer.from(String(a || ""), "utf8");
    var bb = Buffer.from(String(b || ""), "utf8");
    if (ba.length !== bb.length || ba.length === 0) return false;
    return crypto.timingSafeEqual(ba, bb);
  } catch (e) {
    return false;
  }
}

export async function verifyAdminToken(token, expectedAdminId) {
  var t = String(token || "");
  var parts = t.split(".");
  /* و140: 4 أجزاء إجباري — التوكن القديم (3 أجزاء / 90 يوم) مرفوض نهائيًا */
  if (parts.length !== 4) return "";
  var adminId = parts[0];
  var epoch = parseInt(parts[1], 10);
  var exp = parseInt(parts[2], 10);
  var sig = parts[3];
  if (!adminId || !isFinite(epoch) || epoch < 1 || !exp || !isFinite(exp) || exp < Date.now()) return "";
  var curEpoch = await getAdminEpoch();
  if (epoch !== curEpoch) return "";
  if (expectedAdminId && adminId !== String(expectedAdminId)) return "";
  try {
    var secret = await getSessionSecret();
    var expect = crypto.createHmac("sha256", secret).update(adminId + "." + epoch + "." + exp).digest("hex");
    if (!timingEq(sig, expect)) return "";
  } catch (e) {
    return "";
  }
  return adminId;
}

export async function verifyAdminRequest(expectedAdminId) {
  try {
    var token = "";
    try {
      var c = await cookies();
      token = c.get(ADMIN_COOKIE)?.value || "";
    } catch (e0) {
    }
    if (!token) {
      try {
        var h = await headers();
        token = h.get("x-mg-admin-token") || "";
      } catch (e1) {
      }
    }
    if (!token) return "";
    var adminId = await verifyAdminToken(token, expectedAdminId);
    if (!adminId) return "";
    var a = null;
    try {
      a = await db.admin.findUnique({ where: { id: adminId } });
    } catch (e2) {
    }
    if (!a) return "";
    return adminId;
  } catch (e) {
    return "";
  }
}
