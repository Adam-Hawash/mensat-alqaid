// @ts-nocheck
/* ============================================================
   (و140) خزنة كلمات السر — منقولة من مستر شريف (منطق و156):
   - القاعدة بتحفظ نسخة متشفّرة AES-256-GCM من كلمة السر الصريحة
     (عمود passwordEnc) — اللي يسرق القاعدة مبيشوفش كلمات السر.
   - الفك بيسيرفري بس جوّه API الأدمن بعد التحقق من الجلسة
     + مفتاح العرض + الكود الزمني.
   - المفتاح من البيئة (PASSWORD_VAULT_KEY) أو تلقائي في SiteConfig.
   صيغة النص المخزّن: pwv1:<base64(iv|tag|ciphertext)>
   ============================================================ */
import crypto from "crypto";
import { db } from "@/lib/db";
import { looksHashed } from "@/lib/student-auth";

var PREFIX = "pwv1:";
var cachedKey = null;

async function vaultKey() {
  if (cachedKey) return cachedKey;
  var envKey = String(process.env.PASSWORD_VAULT_KEY || "").trim();
  if (/^[0-9a-fA-F]{64}$/.test(envKey)) {
    cachedKey = Buffer.from(envKey.toLowerCase(), "hex");
    return cachedKey;
  }
  try {
    var row = await db.siteConfig.findUnique({ where: { key: "password_vault_key" } });
    if (row && row.value && /^[0-9a-fA-F]{64}$/.test(String(row.value))) {
      cachedKey = Buffer.from(String(row.value).toLowerCase(), "hex");
      return cachedKey;
    }
    var rnd = crypto.randomBytes(32).toString("hex");
    try {
      await db.siteConfig.create({ data: { key: "password_vault_key", value: rnd } });
    } catch (e1) {
      try {
        await db.siteConfig.update({ where: { key: "password_vault_key" }, data: { value: rnd } });
      } catch (e2) {
      }
    }
    cachedKey = Buffer.from(rnd, "hex");
    return cachedKey;
  } catch (e) {
    cachedKey = crypto.createHash("sha256").update(String(process.env.DATABASE_URL || process.env.TURSO_DATABASE_URL || "mg") + ":mg-pw-vault").digest();
    return cachedKey;
  }
}

export async function encPw(plain) {
  try {
    var t = String(plain == null ? "" : plain);
    if (!t) return "";
    var key = await vaultKey();
    var iv = crypto.randomBytes(12);
    var cipher = crypto.createCipheriv("aes-256-gcm", key, iv);
    var ct = Buffer.concat([cipher.update(t, "utf8"), cipher.final()]);
    var tag = cipher.getAuthTag();
    return PREFIX + Buffer.concat([iv, tag, ct]).toString("base64");
  } catch (e) {
    return "";
  }
}

export async function decPw(enc) {
  try {
    var t = String(enc == null ? "" : enc);
    if (t.indexOf(PREFIX) !== 0) return "";
    var raw = Buffer.from(t.slice(PREFIX.length), "base64");
    if (raw.length < 29) return "";
    var key = await vaultKey();
    var iv = raw.subarray(0, 12);
    var tag = raw.subarray(12, 28);
    var ct = raw.subarray(28);
    var decipher = crypto.createDecipheriv("aes-256-gcm", key, iv);
    decipher.setAuthTag(tag);
    return Buffer.concat([decipher.update(ct), decipher.final()]).toString("utf8");
  } catch (e) {
    return "";
  }
}

/* عرض كلمة السر للأدمن: الأولوية للنسخة المتشفّرة، ولو نص صريح قديم
   بيتعرض زي ما هو (الترميم بيلفّه لحاش + نسخة أول ما ينفّذ)،
   ولو حاش bcrypt ومفيش نسخة → "" و isHashed=true */
export async function adminPasswordOut(row) {
  var shown = "";
  try {
    shown = await decPw(row && row.passwordEnc);
  } catch (eD) {
    shown = "";
  }
  var stored = String((row && row.password) || "");
  var isHashed = looksHashed(stored);
  if (!shown && !isHashed) shown = stored;
  return { password: shown, passwordIsHashed: !shown && isHashed };
}
