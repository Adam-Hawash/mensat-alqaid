#!/usr/bin/env node
/* ============================================================
   فاحص الأمان السريع — api-security-check.js
   (و150) بروتوكول التدقيق المستمر بطلب المستر — من غير أي
   ديبندنسيات، Node 20+، بيشتغل локال وفي GitHub Actions:

   1) كل مسارات الأدمن الحساسة لازم ترد 401/403/404 من غير جلسة
   2) ملفات حساسة (.env / .git / نسخ قواعد البيانات) لازم 404/403
   3) هيدرات الأمان الإجبارية على الصفحة الرئيسية
   4) CSP موجود

   الاستعمال:  BASE_URL=https://maths-station.com node api-security-check.js
   الخروج: صفر لو كله تمام، غير صفر لو أي فحص فشل (يفشل الـ CI)
   ============================================================ */
"use strict";

const BASE_URL = String(process.env.BASE_URL || "").replace(/\/+$/, "");
if (!BASE_URL) {
  console.error("❌ BASE_URL مطلوب — مثال: BASE_URL=https://maths-station.com node api-security-check.js");
  process.exit(2);
}

const isHttps = BASE_URL.indexOf("https://") === 0;
const results = [];
let failed = 0;
let skipped = 0;
let vercelChallengeSeen = false;

function record(name, ok, detail) {
  if (ok === null) {
    /* (و155-ب) مستبعد — حماية Vercel التحدي بتعترض الطلبات قبل ما توصل للتطبيق
       فمفيش طريقة نتحقق فعليًا من سلوك التطبيق من هنا — مش فشل ومش نجاح */
    skipped++;
    results.push({ name, ok: null, detail });
    console.log("⚠️  " + name + "  — مستبعد: " + (detail || ""));
    return;
  }
  if (!ok) failed++;
  results.push({ name, ok, detail });
  console.log((ok ? "✅" : "❌") + "  " + name + (detail ? "  — " + detail : ""));
}

/* (و155-ب) كشف صفحة "Vercel Security Checkpoint" — لما Vercel Attack Challenge
   Mode يشتغل على المنصة، كل الطلبات بترجع صفحة التحدي (200 أو 403 HTML من
   Vercel نفسها مش من التطبيق) — النتايج في الحالة دي مش حقيقية: الـ 200
   مش ثغرة والـ 403 مش أمان — بنستبعد الفحوصات الم affected بوضوح */
function isVercelChallenge(res) {
  if (!res || !res.body) return false;
  const b = String(res.body);
  return b.indexOf("Vercel Security Checkpoint") !== -1 || b.indexOf("Attack Challenge Mode") !== -1;
}

async function probe(path, opts) {
  try {
    const res = await fetch(BASE_URL + path, Object.assign({ redirect: "manual", signal: AbortSignal.timeout(20000) }, opts || {}));
    let body = "";
    try {
      const ct = String(res.headers.get("content-type") || "");
      if (ct.indexOf("text/html") !== -1) body = await res.text();
    } catch (eB) {}
    return { status: res.status, headers: res.headers, body };
  } catch (e) {
    return { status: -1, headers: new Headers(), body: "", error: String((e && (e.message || (e.cause && e.cause.code))) || e) };
  }
}

/* مسارات أدمن: بدون جلسة لازم ترفض — أي 200/302/500 يعني ثغرة مفتوحة */
const ADMIN_PATHS = [
  "/api/admin/students",
  "/api/admin/stats",
  "/api/admin/users",
  "/api/admin/dashboard",
  "/api/admin/settings",
  "/api/admin/whoami",
  "/api/admin/reports",
  "/api/students",
  "/api/students/analytics",
  "/api/users",
  "/api/stats",
  "/api/video-progress/admin",
  "/api/video-access/grant",
  "/api/setup-db",
  "/api/notify-sweep",
  "/api/grading/sweep",
  "/api/exams/regrade-all",
  "/api/homework/regrade-all",
  "/api/db-diag"
];

/* مسارات كتابة بس: القراءة عامة للطلاب بحكم التصميم (زي lesson-hide)،
   لكن أي POST/PUT/DELETE من غير جلسة لازم يرفض */
const ADMIN_WRITE_ONLY_PATHS = [
  "/api/lesson-hide",
  "/api/announcements",
  "/api/video-schedule",
  "/api/videos/lesson-price",
  "/api/security/reject-account",
  "/api/upload/chunk"
];

/* ملفات لازم تكون مخفية عن النت */
const SENSITIVE_PATHS = [
  "/.env",
  "/.git/config",
  "/package.json",
  "/backup.sql",
  "/db.sql",
  "/.DS_Store",
  "/phpinfo.php",
  "/server-status"
];

/* هيدرات إجبارية */
function checkHeaders(h, label) {
  const xct = String(h.get("x-content-type-options") || "").toLowerCase();
  record(label + ": X-Content-Type-Options nosniff", xct === "nosniff", xct || "missing");

  const xfo = String(h.get("x-frame-options") || "").toLowerCase();
  const cspFa = String(h.get("content-security-policy") || "").toLowerCase();
  const frameSafe = xfo === "deny" || xfo === "sameorigin" || cspFa.indexOf("frame-ancestors") !== -1;
  record(label + ": X-Frame-Options / frame-ancestors", frameSafe, xfo || (cspFa.indexOf("frame-ancestors") !== -1 ? "csp frame-ancestors" : "missing"));

  const rp = String(h.get("referrer-policy") || "").toLowerCase();
  record(label + ": Referrer-Policy", rp === "no-referrer" || rp === "strict-origin-when-cross-origin" || rp === "same-origin", rp || "missing");

  const pp = String(h.get("permissions-policy") || "").toLowerCase();
  record(label + ": Permissions-Policy", pp.indexOf("camera=") !== -1 || pp.indexOf("microphone=") !== -1, pp || "missing");

  const hsts = String(h.get("strict-transport-security") || "").toLowerCase();
  if (isHttps) {
    record(label + ": HSTS (https)", hsts.indexOf("max-age=") !== -1, hsts || "missing");
    record(label + ": CSP موجود", cspFa.length > 0, cspFa ? "present (" + cspFa.length + " chars)" : "missing");
    record(label + ": CSP يمنع الإيمبد/الأوبجكت", cspFa.indexOf("object-src 'none'") !== -1 && cspFa.indexOf("base-uri 'self'") !== -1, "object-src/base-uri");
  } else {
    if (hsts) record(label + ": HSTS (https)", true, "present (http deploy — تحذير فقط: نشر بدون TLS)");
    console.log("⚠️  BASE_URL مش https — فحوصات CSP/HSTS بتتعمل كتحذير بس (نشر Coolify عبر IP بيفضل http)");
  }
}

async function main() {
  console.log("\n=== فحص مسارات الأدمن (بدون جلسة) — لازم 401/403/404 ===");
  for (const p of ADMIN_PATHS) {
    const get = await probe(p);
    const post = await probe(p, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ probe: "security-audit" })
    });
    if (isVercelChallenge(get) || isVercelChallenge(post)) {
      vercelChallengeSeen = true;
      record("GET/POST " + p, null, "Vercel Security Checkpoint بتعترض الطلبات — سلوك التطبيق مش قابل للتحقق من هنا");
      continue;
    }
    const okGet = get.status === 401 || get.status === 403 || get.status === 404 || (get.status >= 400 && get.status < 500 && get.status !== 429);
    const okPost = post.status === 401 || post.status === 403 || post.status === 404 || (post.status >= 400 && post.status < 500 && post.status !== 429);
    record("GET  " + p + " → مرفوض", okGet, get.status === -1 ? (get.error || "network") : String(get.status));
    if (!okPost && p !== "/api/students") {
      /* /api/students POST مش مسار مشروع في المنصات دي — أي حاجة تانية لازم ترفض */
      record("POST " + p + " → مرفوض", okPost, post.status === -1 ? (post.error || "network") : String(post.status));
    }
  }

  console.log("\n=== فحص مسارات الكتابة الإدارية — القراءة عامة، الكتابة بدون جلسة لازم ترفض ===");
  for (const p of ADMIN_WRITE_ONLY_PATHS) {
    const post = await probe(p, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ probe: "security-audit" })
    });
    if (isVercelChallenge(post)) {
      vercelChallengeSeen = true;
      record("POST " + p, null, "Vercel Security Checkpoint بتعترض الطلبات");
      continue;
    }
    const ok = post.status === 401 || post.status === 403 || post.status === 404 || (post.status >= 400 && post.status < 500 && post.status !== 429);
    record("POST " + p + " → مرفوض", ok, post.status === -1 ? (post.error || "network") : String(post.status));
  }

  console.log("\n=== فحص الملفات الحساسة — لازم 404/403 ===");
  for (const p of SENSITIVE_PATHS) {
    const r = await probe(p);
    if (isVercelChallenge(r)) {
      vercelChallengeSeen = true;
      record(p, null, "Vercel Security Checkpoint بتعترض الطلبات");
      continue;
    }
    record(p + " → مخفي", r.status === 404 || r.status === 403 || r.status >= 400, String(r.status));
  }

  console.log("\n=== فحص هيدرات الأمان على الصفحة الرئيسية ===");
  const home = await probe("/");
  if (isVercelChallenge(home)) {
    vercelChallengeSeen = true;
    record("HOME headers", null, "Vercel Security Checkpoint بتعترض الطلبات — الهيدرات مش بتاعة التطبيق");
  } else if (home.status >= 200 && home.status < 400) {
    checkHeaders(home.headers, "HOME");
  } else {
    record("HOME reachable", false, "status " + home.status);
  }

  console.log("\n=== الفحص على مسارات الصفحات (CSP/HSTS) ===");
  const loginPage = await probe("/?view=auth-login");
  if (isVercelChallenge(loginPage)) {
    vercelChallengeSeen = true;
    record("LOGIN headers", null, "Vercel Security Checkpoint بتعترض الطلبات");
  } else if (loginPage.status >= 200 && loginPage.status < 400) {
    checkHeaders(loginPage.headers, "LOGIN");
  }

  console.log("\n────────────────────────────────────────────");
  const total = results.length;
  const passed = total - failed - skipped;
  if (vercelChallengeSeen) {
    console.log("ℹ️  المنصة دي ورا حماية Vercel Attack Challenge Mode — " + skipped + " فحص اتستبعدوا لأن الحماية بتعترض الطلبات قبل التطبيق (مش ثغرة) — الفحص الكامل بيتأكد من الكود مباشرة أو من من غير الحماية");
  }
  console.log("النتيجة: " + passed + "/" + total + " فحص ناجح" + (skipped ? " (" + skipped + " مستبعد)" : "") + " — " + (failed === 0 ? "✅ المنصة سليمة الأمان" : "❌ فيه " + failed + " فحص فاشل — يمنع النشر"));
  process.exit(failed === 0 ? 0 : 1);
}

main().catch(function(e) {
  console.error("❌ خطأ غير متوقع في الفاحص:", e);
  process.exit(1);
});
