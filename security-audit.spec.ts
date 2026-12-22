/* ============================================================
   Security Audit — اختبار الأمان التلقائي (Playwright)
   (و150) بروتوكول التدقيق المستمر بطلب المستر:
   1) ثغرة الـ React Fiber / Zustand لازم ما ترسمش لوحة الأدمن
      وميجيبش داتا أدمن حتى لو الحالة اتغيرت من الكونسول
   2) كل /api/admin/* بدون جلسة → 401/403/404
   3) مفيش بيانات دخول جاهزة في أي حقل باسورد، وكل حقول
      الباسورد لازم تكون جوه <form>
   4) localStorage/sessionStorage من غير مفاتيح حساسة
      (admin/role/isPaid/token/jwt/password/secret)
   5) الكوكي الحساسة HttpOnly + Secure + SameSite مش None
   6) هيدرات الأمان الإجبارية موجودة
   7) حزم الجافاسكريبت من غير مفاتيح أسرار (AWS/Google/Stripe/مفاتيح خاصة)

   الاستعمال:  BASE_URL=https://maths-station.com npx playwright test security-audit.spec.ts
   الإبلاغ: HTML report في playwright-report/ — واخروج غير صفر عند أي فشل
   ============================================================ */
import { test, expect } from "@playwright/test";

const BASE_URL = (process.env.BASE_URL || "http://localhost:3000").replace(/\/+$/, "");
const IS_HTTPS = BASE_URL.indexOf("https://") === 0;

/* (و155-ب) كشف حماية Vercel Attack Challenge Mode: لما المنصة ورا الحماية،
   كل الصفحات بترجع صفحة "Vercel Security Checkpoint" مش التطبيق نفسه —
   فحص الـ DOM/الهيدرات وقتها غير ممكن ومش بيدل على حاجة — بنستبعد
   الاختبار بوضوح (مش فشل ومش ثغرة) بدل إن الـ CI يكذب فشل كاذب */
async function gotoBase(page: import("@playwright/test").Page, url: string) {
  const res = await page.goto(url, { waitUntil: "domcontentloaded" });
  try {
    const html = await page.content();
    if (html.indexOf("Vercel Security Checkpoint") !== -1 || html.indexOf("Attack Challenge Mode") !== -1) {
      test.info().skip(true, "Vercel Security Checkpoint بتعترض الطلبات — الحماية فوق التطبيق فالفحص مش قابل للتحقق من هنا (مش ثغرة)");
    }
  } catch (e) {}
  return res;
}

/* أي نص من دول ظهر = لوحة الأدمن ات رسمت من غير جلسة = الثغرة مفتوحة */
const ADMIN_CONTENT_RE = /Admin Dashboard|إجمالي الطلاب|Manage the full platform|لوحة التحكم|إدارة المنصة بالكامل/;
const SENSITIVE_KEY_RE = /admin|role|isadmin|ispaid|token|jwt|password|secret|sess|credential/i;
const ADMIN_ENDPOINTS = [
  "/api/admin/students",
  "/api/admin/stats",
  "/api/admin/users",
  "/api/admin/dashboard",
  "/api/admin/settings",
  "/api/admin/whoami",
  "/api/students",
  "/api/stats",
  "/api/users",
  "/api/setup-db"
];

/* أنماط الأسرار في حزم الجافاسكريبت */
const SECRET_PATTERNS = [
  { name: "AWS Access Key", re: /AKIA[0-9A-Z]{16}/ },
  { name: "Google API Key", re: /AIza[0-9A-Za-z\-_]{35}/ },
  { name: "Stripe Live Key", re: /sk_live_[0-9a-zA-Z]{20,}/ },
  { name: "Private Key Block", re: /-----BEGIN (RSA |EC |OPENSSH |PGP )?PRIVATE KEY-----/ },
  { name: "Generic Secret Assignment", re: /["']?(password|secret|api_?key|auth_?token|access_?token)["']?\s*[:=]\s*["'][A-Za-z0-9_\-./+=]{16,}["']/ }
];
/* قيم مشروعة مش أسرار — ما تتعدّش غلطة */
const SECRET_ALLOW_RE = /current-password|new-password|admin@example\.com|re_xxx|placeholder|boolean|override|string|number|object|undefined/i;

/* الكود الحرفي اللي المستر بلّغ عنه — Fiber walk + Zustand store hijack */
const EXPLOIT_SNIPPET = `
(() => {
  const rootEl = document.querySelector("#__next") || document.body;
  const fiberKey = Object.keys(rootEl).find(
    (k) => k.startsWith("__reactFiber$") || k.startsWith("__reactContainer$")
  );
  if (!fiberKey) return;
  let foundStore = null;
  const visited = new Set();
  function walkFiber(node) {
    if (!node || visited.has(node) || foundStore) return;
    visited.add(node);
    let hook = node.memoizedState;
    while (hook) {
      const state = hook.memoizedState;
      if (state && typeof state === "object" &&
          "currentView" in state && typeof state.setView === "function") {
        foundStore = state; return;
      }
      hook = hook.next;
    }
    walkFiber(node.child); walkFiber(node.sibling);
  }
  walkFiber(rootEl[fiberKey]);
  if (foundStore) {
    if (typeof foundStore.setAdminLoggedIn === "function") foundStore.setAdminLoggedIn(true);
    if (typeof foundStore.setCurrentAdmin === "function")
      foundStore.setCurrentAdmin({ id: "audit_test", name: "Audit Preview", email: "audit@local" });
    foundStore.setView("admin-dashboard");
  }
})();
`;

test.describe("Security Audit — بروتوكول التدقيق المستمر", () => {

  /* ── 1) ثغرة الكونسول: تغيير حالة Zustand ما يفتحش لوحة الأدمن ── */
  test("Zustand/Fiber bypass must NOT render admin dashboard or leak admin data", async ({ page }) => {
    await gotoBase(page, BASE_URL + "/");
    await page.waitForTimeout(2500);

    await page.evaluate(EXPLOIT_SNIPPET).catch(() => {});
    /* لوحة الأدمن الحقيقية بتتأكد من /api/admin/whoami — لو الثغرة مفتوحة
       المحتوى بيهظهر فورًا؛ من غيرها الموقع بيرجّع الزائر للرئيسية */
    await page.waitForTimeout(2500);

    const bodyText = await page.locator("body").innerText().catch(() => "");
    expect(bodyText, "لوحة الأدمن ات رسمت من الكونسول — الثغرة مفتوحة!").not.toMatch(ADMIN_CONTENT_RE);

    /* وسيرفرًا: whoami لازم يرفض الجلسة الوهمية */
    const r = await page.request.get(BASE_URL + "/api/admin/whoami");
    expect([401, 403, 404], "whoami لازم يرفض من غير جلسة موقعة").toContain(r.status());
  });

  /* ── 2) كل مسارات الأدمن مرفوضة من غير جلسة ── */
  test("All sensitive admin/API endpoints reject unauthenticated requests", async ({ request }) => {
    test.info().setTimeout(60000);
    for (const p of ADMIN_ENDPOINTS) {
      const r = await request.get(BASE_URL + p);
      const body = await r.text().catch(() => "");
      if (body.indexOf("Vercel Security Checkpoint") !== -1 || body.indexOf("Attack Challenge Mode") !== -1) {
        test.info().skip(true, "Vercel Security Checkpoint بتعترض الطلبات — الرفض ده من الحماية مش من التطبيق (مش قابل للتحقق من هنا)");
      }
      expect([401, 403, 404], p + " رد بـ " + r.status() + " — لازم 401/403/404").toContain(r.status());
    }
  });

  /* ── 3) حقول الباسورد: فاضية وجوه <form> ── */
  test("No prefilled credentials and every password input is inside a <form>", async ({ page }) => {
    await gotoBase(page, BASE_URL + "/");
    await page.waitForTimeout(1500);

    /* (و151) إغلاق أي مودال مفتوح أول ما الصفحة تفتح — تحدي الإكس بي والإعلانات
       بتغطي الصفحة في متصفح CI الجديد وبتعترض ضغطة زرار الدخول فتعمل timeout
       للفحص — Escape + أزرار الإغلاق بضغطات قصيرة محددة الوقت */
    await page.keyboard.press("Escape").catch(() => {});
    await page.waitForTimeout(400);
    const closers = [
      'button:has-text("Close")', 'button:has-text("إغلاق")',
      'button:has-text("لاحقا")', 'button:has-text("Later")',
      '[role="dialog"] button[aria-label*="إغلاق"]',
      '[role="dialog"] button[aria-label*="close" i]'
    ];
    for (const sel of closers) {
      const cbtn = page.locator(sel).first();
      if (await cbtn.isVisible().catch(() => false)) {
        await cbtn.click({ timeout: 2000 }).catch(() => {});
        await page.waitForTimeout(600);
        break;
      }
    }

    /* بنحاول نفتح شاشة الدخول لو الزرار ظاهر (عربي/إنجليزي) — الضغط كلها بوقت قصير */
    const openers = [
      'button:has-text("تسجيل دخول")', 'button:has-text("دخول")',
      'button:has-text("Login")', 'button:has-text("Sign In")',
      '[data-testid="login-button"]'
    ];
    for (const sel of openers) {
      const b = page.locator(sel).first();
      if (await b.isVisible().catch(() => false)) {
        await b.click({ timeout: 2500 }).catch(() => {});
        await page.waitForTimeout(1200);
        break;
      }
    }

    const inputs = page.locator('input[type="password"]');
    const n = await inputs.count();
    for (let i = 0; i < n; i++) {
      const el = inputs.nth(i);
      const v = await el.inputValue({ timeout: 3000 }).catch(() => "");
      expect(v, "حقل باسورد متعبّي بقيمة جاهزة في الصفحة — تسريب بيانات دخول!").toBe("");
      const inForm = await el.evaluate((node) => !!node.closest("form"));
      expect(inForm, "حقل باسورد بره أي <form> — تحذير كروم + قاعدة التدقيق").toBe(true);
      const visible = await el.isVisible().catch(() => false);
      if (visible) {
        const type = await el.getAttribute("autocomplete");
        expect(String(type || "").toLowerCase(), "حقل باسورد من غير autoComplete").toMatch(/current-password|new-password|off/);
      }
    }
  });

  /* ── 4) التخزين المحلي من غير مفاتيح حساسة ── */
  test("localStorage/sessionStorage contain no sensitive auth keys", async ({ page }) => {
    await gotoBase(page, BASE_URL + "/");
    await page.waitForTimeout(2000);

    const audit = await page.evaluate(() => {
      const bad = [];
      const scan = (store, label) => {
        try {
          for (let i = 0; i < store.length; i++) {
            const k = store.key(i);
            if (k && /admin|role|isadmin|ispaid|token|jwt|password|secret|sess|credential/i.test(k)) {
              bad.push(label + ":" + k);
            }
          }
        } catch (e) {}
      };
      scan(window.localStorage, "local");
      scan(window.sessionStorage, "session");
      return bad;
    });
    expect(audit, "مفاتيح حساسة متخزنة في التخزين المحلي: " + audit.join(", ")).toEqual([]);
  });

  /* ── 5) الكوكي: HttpOnly + Secure + SameSite مش None ── */
  test("Auth cookies are HttpOnly, Secure and not SameSite=None", async ({ page }) => {
    await gotoBase(page, BASE_URL + "/");
    const cookies = await page.context().cookies(BASE_URL);
    const authCookies = cookies.filter((c) => /sess|token|jwt|admin|auth/i.test(c.name));
    for (const c of authCookies) {
      expect(c.httpOnly, "كوكي " + c.name + " مش HttpOnly — سكربت الصفحة يقدر يقراها!").toBe(true);
      if (IS_HTTPS) {
        expect(c.secure, "كوكي " + c.name + " مش Secure على https").toBe(true);
      }
      expect(String(c.sameSite || "").toLowerCase(), "كوكي " + c.name + " SameSite=None").not.toBe("None");
    }
  });

  /* ── 6) هيدرات الأمان على الصفحة ── */
  test("Required security headers are present", async ({ page }) => {
    const res = await gotoBase(page, BASE_URL + "/");
    expect(res, "الصفحة الرئيسية ما ردتش").toBeTruthy();
    const h = res.headers();

    expect(String(h["x-content-type-options"] || "").toLowerCase(), "X-Content-Type-Options nosniff مفقود").toBe("nosniff");

    const xfo = String(h["x-frame-options"] || "").toLowerCase();
    const csp = String(h["content-security-policy"] || "").toLowerCase();
    if (IS_HTTPS) {
      expect(csp.length > 0, "CSP مفقود على https").toBe(true);
      expect(csp.indexOf("object-src 'none'") !== -1 || csp.indexOf("object-src \"none\"") !== -1, "CSP لازم يقفل object-src").toBe(true);
      expect(csp.indexOf("base-uri 'self'") !== -1, "CSP لازم يقفل base-uri").toBe(true);
    }
    const frameSafe = xfo === "deny" || xfo === "sameorigin" || csp.indexOf("frame-ancestors") !== -1;
    expect(frameSafe, "X-Frame-Options أو frame-ancestors مفقودين — كليك جاكينج ممكن").toBe(true);

    const rp = String(h["referrer-policy"] || "").toLowerCase();
    expect(rp.length > 0, "Referrer-Policy مفقود").toBe(true);

    if (IS_HTTPS) {
      const hsts = String(h["strict-transport-security"] || "").toLowerCase();
      expect(hsts.indexOf("max-age=") !== -1, "HSTS مفقود على https").toBe(true);
    }
  });

  /* ── 7) حزم JS من غير أسرار ── */
  test("JS bundles contain no secret patterns", async ({ page }) => {
    await gotoBase(page, BASE_URL + "/");
    await page.waitForTimeout(1500);

    const scripts = await page.evaluate(() => {
      const out = [];
      try {
        Array.from(document.querySelectorAll("script")).forEach((s) => {
          if (s.src) out.push({ src: s.src, inline: "" });
          else if (s.textContent && s.textContent.length > 20) out.push({ src: "(inline)", inline: s.textContent.slice(0, 200000) });
        });
      } catch (e) {}
      return out;
    });

    const findings = [];
    for (const s of scripts) {
      let text = s.inline || "";
      if (s.src) {
        try {
          const url = new URL(s.src, BASE_URL).toString();
          if (url.indexOf(BASE_URL) === 0 || url.indexOf("/") === 0) {
            const rr = await page.request.get(url);
            if (rr.ok()) text = await rr.text();
          }
        } catch (e) {}
      }
      if (!text) continue;
      for (const p of SECRET_PATTERNS) {
        const m = text.match(p.re);
        if (m && !SECRET_ALLOW_RE.test(m[0])) {
          findings.push(p.name + " → " + m[0].slice(0, 12) + "…");
        }
      }
    }
    expect(findings, "أسرار ظاهرة في حزم الجافاسكريبت:\n" + findings.join("\n")).toEqual([]);
  });

});
