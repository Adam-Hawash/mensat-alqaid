"use client";
/* eslint-disable no-var, prefer-const, @typescript-eslint/no-explicit-any */
import { useEffect } from "react";
import { getDeviceCandidates, getDeviceId } from "@/lib/device";

/* ============================================================
   DevToolsGuard v2 — بوابة أدوات المطوّر بالتصعيد الكامل
   (طلب المستر الحرفي: «محدش يفتح الديفلوبر تولز — بالتحذير والعداد —
   ولو فتحها تاني: كل ما يفتح المنصة من على الجهاز يجي له الشاشة السودة»)
   1) تحذير أول فتح + عدّاد تنازلي حي (8 ثواني بالحائط — تجميد
      الـ debugger عمره ما بيوقفه ولا بيمدده — درس ر6).
   2) قفل الأدوات جوه المهلة = مسامحة كاملة، والمنصة ترجع زي ما كانت.
   3) العدّ خلص والأدوات لسه مفتوحة، أو فتحها تاني في أي وقت بعدين
      = شاشة سودة دائمة على الجهاز: localStorage + كوكي سنة +
      IndexedDB + حظر الجهاز على السيرفر (DeviceBan) — حتى لو مسح
      بيانات المتصفح الشاشة السودة ترجع أول ما يفتح المنصة.
   4) كشف مضاد للإضافات (الإكستنشنز اللي بتتحكم في أدوات المطوّر):
      طبقات مستقلة عن بعضها — فخ الـ console (%c + table) +
      فجوة الأبعاد بامتصاص الزووم + Web Worker بـ debugger timing
      (الـ Worker ملوش علاقة بأي override للكونسول في الصفحة).
   5) حظر مدخلات المتصفح: F12 + Ctrl/Cmd+Shift+I/J/C + Ctrl/Cmd+U
      + كليك يمين — للأدمن استثناء كامل (مفاتيح admin في الذاكرة).
   6) الشاشة السودة بتعيد نفسها لوحدها لو حد شالها (MutationObserver).
   حارس الأدمن: أي مفتاح admin في localStorage = الحارس كله متجاهل.
   ============================================================ */

const BAN_KEY = "dv_guard_banned";
const WARN_KEY = "dv_guard_warned";
const TAB_LOCK_KEY = "dv_guard_tab_locked";
const COOKIE_KEY = "dv_guard_banned_c";
const IDB_NAME = "dv-guard-db";
const IDB_STORE = "flags";
const COUNTDOWN_SECONDS = 8;
const TICK_MS = 1200;

export function DevToolsGuard() {
  useEffect(function () {
    if (typeof window === "undefined") return;

    /* ===== استثناء الأدمن — قبل أي حاجة ===== */
    try {
      for (var li = 0; li < localStorage.length; li++) {
        var lk = localStorage.key(li) || "";
        if (/admin/i.test(lk)) return;
      }
    } catch (e) {}

    var done = false;
    var warnActive = false;
    var warnedEver = false;
    var cleanStreak = 0;
    var detectedNow = false;
    var deadline = 0;
    var tickTimer: any = null;
    var workerRef: any = null;
    var mountedAt = Date.now();

    function isAdminDevice() {
      try {
        for (var i = 0; i < localStorage.length; i++) {
          var k = localStorage.key(i) || "";
          if (/admin/i.test(k)) return true;
        }
      } catch (e) {}
      return false;
    }

    /* ===== الشاشة ===== */
    function baseStyles() {
      return "position:fixed;inset:0;z-index:2147483647;background:#000;display:flex;align-items:center;justify-content:center;direction:rtl;font-family:system-ui,-apple-system,Segoe UI,sans-serif;color:#fff;text-align:center;padding:24px";
    }
    function ensureOverlay() {
      var o = document.getElementById("dv-guard");
      if (!o) {
        o = document.createElement("div");
        o.id = "dv-guard";
        o.setAttribute("role", "alert");
        o.setAttribute("aria-live", "assertive");
        o.style.cssText = baseStyles();
        if (document.body) document.body.appendChild(o);
        try {
          document.body.style.overflow = "hidden";
        } catch (e) {}
      }
      return o;
    }
    function renderWarning(remaining: number) {
      var o = ensureOverlay();
      var secs = remaining > 0 ? remaining : COUNTDOWN_SECONDS;
      o.innerHTML =
        '<div style="max-width:560px;display:flex;flex-direction:column;align-items:center;gap:14px">' +
        '<div style="font-size:60px;line-height:1">🛡️</div>' +
        '<div style="font-size:24px;font-weight:900">أدوات المطوّر ممنوعة على المنصة</div>' +
        '<div style="font-size:56px;font-weight:900;color:#ef4444;line-height:1.1;min-width:90px" id="dv-guard-count">' + secs + "</div>" +
        '<div style="font-size:15px;color:#fca5a5;font-weight:800;line-height:1.9">اقفل أدوات المطوّر <b style="color:#ef4444">دلوقتي</b> قبل ما العدّ يخلص — لو فضلت مفتوحة، المنصة هتتقفل بشاشة سودة على الجهاز ده <b style="color:#ef4444">نهائيًا</b></div>' +
        '<div style="font-size:13px;color:#d4d4d8;line-height:1.9">ولو فتحتها مرة تانية بعد ما تقفلها — كل ما تفتح المنصة من الجهاز ده هتلاقي الشاشة السودة</div>' +
        '<div style="font-size:12px;color:#71717a">المحاولة دي مرصودة على السيرفر</div>' +
        "</div>";
    }
    function renderFinal() {
      done = true;
      stopAll();
      try {
        document.body.style.overflow = "hidden";
      } catch (e) {}
      var o = ensureOverlay();
      o.innerHTML =
        '<div style="max-width:560px;display:flex;flex-direction:column;align-items:center;gap:16px">' +
        '<div style="font-size:60px;line-height:1">⛔</div>' +
        '<div style="font-size:26px;font-weight:900">اتقفل الدخول للمنصة</div>' +
        '<div style="font-size:14px;color:#d4d4d8;line-height:1.9">أدوات المطوّر ممنوعة تمامًا — فتحتها بعد التحذير.<br/>الجهاز ده اتحظر من المنصة وده مكان دايم.</div>' +
        '<div style="font-size:12px;color:#71717a">لو ده حصل بالغلط كلّم المستر وهو يراجع الموضوع</div>' +
        "</div>";
      try {
        var mo = new MutationObserver(function () {
          if (done && !document.getElementById("dv-guard")) {
            var o2 = ensureOverlay();
            o2.innerHTML =
              '<div style="max-width:560px;display:flex;flex-direction:column;align-items:center;gap:16px"><div style="font-size:60px;line-height:1">⛔</div><div style="font-size:26px;font-weight:900">اتقفل الدخول للمنصة</div><div style="font-size:14px;color:#d4d4d8;line-height:1.9">الجهاز ده اتحظر من المنصة وده مكان دايم.</div></div>';
          }
        });
        mo.observe(document.documentElement, { childList: true, subtree: true });
      } catch (eM) {}
    }

    /* ===== التخزين الدائم للجهاز ===== */
    function setCookieBan() {
      try {
        document.cookie = COOKIE_KEY + "=1; path=/; max-age=31536000; SameSite=Lax";
      } catch (e) {}
    }
    function hasCookieBan() {
      try {
        return document.cookie.indexOf(COOKIE_KEY + "=1") !== -1;
      } catch (e) {
        return false;
      }
    }
    function idbFlagSet() {
      try {
        var req = indexedDB.open(IDB_NAME, 1);
        req.onupgradeneeded = function () {
          try {
            req.result.createObjectStore(IDB_STORE);
          } catch (e) {}
        };
        req.onsuccess = function () {
          try {
            var tx = req.result.transaction(IDB_STORE, "readwrite");
            tx.objectStore(IDB_STORE).put("1", "banned");
          } catch (e) {}
        };
      } catch (e) {}
    }
    function idbFlagRead(cb: (v: boolean) => void) {
      try {
        var req = indexedDB.open(IDB_NAME, 1);
        req.onsuccess = function () {
          try {
            var tx = req.result.transaction(IDB_STORE, "readonly");
            var g = tx.objectStore(IDB_STORE).get("banned");
            g.onsuccess = function () {
              cb(!!g.result);
            };
            g.onerror = function () {
              cb(false);
            };
          } catch (e) {
            cb(false);
          }
        };
        req.onerror = function () {
          cb(false);
        };
      } catch (e) {
        cb(false);
      }
    }

    /* ===== هوية الجهاز + البلاغ للسيرفر ===== */
    function readStudentId() {
      try {
        for (var i = 0; i < localStorage.length; i++) {
          var k = localStorage.key(i) || "";
          if (/admin/i.test(k)) continue;
          if (k === "ln" || /student/i.test(k)) {
            var raw = localStorage.getItem(k) || "";
            if (raw && raw.charAt(0) === "{") {
              var o = JSON.parse(raw);
              if (o && o.id) return String(o.id);
            }
          }
        }
      } catch (e) {}
      return "";
    }
    function reportStrike(offense: number) {
      try {
        var payload: any = { offense: offense, studentId: readStudentId() };
        try {
          payload.candidates = getDeviceCandidates();
          payload.deviceId = getDeviceId();
        } catch (e) {}
        fetch("/api/security/devtools-strike", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify(payload),
          keepalive: true,
        }).catch(function () {});
      } catch (e) {}
    }
    function checkServerBan() {
      try {
        var payload: any = {};
        try {
          payload.deviceId = getDeviceId();
          payload.candidates = getDeviceCandidates();
        } catch (e) {}
        fetch("/api/security/devtools-check", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify(payload),
        })
          .then(function (r) {
            return r.json();
          })
          .then(function (d) {
            if (d && d.blocked && !done && !isAdminDevice()) renderFinal();
          })
          .catch(function () {});
      } catch (e) {}
    }

    function clearSessions() {
      try {
        var kill = [];
        for (var i = 0; i < localStorage.length; i++) {
          var k = localStorage.key(i) || "";
          if (k === "ln" || /student|parent/i.test(k)) kill.push(k);
        }
        for (var j = 0; j < kill.length; j++) localStorage.removeItem(kill[j]);
      } catch (e) {}
    }
    function pausePlayer() {
      try {
        window.dispatchEvent(new CustomEvent("mg_guard_pause"));
      } catch (e) {}
    }

    function punish() {
      try {
        localStorage.setItem(BAN_KEY, "1");
      } catch (e) {}
      try {
        sessionStorage.setItem(TAB_LOCK_KEY, "1");
      } catch (e) {}
      setCookieBan();
      idbFlagSet();
      clearSessions();
      reportStrike(2);
      pausePlayer();
      renderFinal();
    }

    /* ===== العدّاد (وقت الحائط — مش بيتأثر بأي تجميد) ===== */
    function startCountdown() {
      deadline = Date.now() + COUNTDOWN_SECONDS * 1000;
    }
    function remainingSeconds() {
      return Math.ceil((deadline - Date.now()) / 1000);
    }

    function onDetected() {
      if (done || isAdminDevice()) return;
      detectedNow = true;
      cleanStreak = 0;
      try {
        warnedEver = localStorage.getItem(WARN_KEY) === "1";
      } catch (e) {
        warnedEver = false;
      }
      if (warnedEver) {
        punish();
        return;
      }
      if (!warnActive) {
        try {
          localStorage.setItem(WARN_KEY, "1");
        } catch (e) {}
        warnActive = true;
        startCountdown();
        renderWarning(COUNTDOWN_SECONDS);
        pausePlayer();
        reportStrike(1);
      } else {
        var rem = remainingSeconds();
        if (rem <= 0) {
          punish();
        } else {
          var el = document.getElementById("dv-guard-count");
          if (el) {
            if (String(rem) !== el.textContent) el.textContent = String(rem);
          } else {
            renderWarning(rem);
          }
        }
      }
    }

    /* ===== طبقات الكشف المستقلة ===== */
    function consoleTrap() {
      var open = false;
      try {
        var trap = {};
        var fired = false;
        Object.defineProperty(trap, "dv", {
          configurable: false,
          enumerable: true,
          get: function () {
            fired = true;
            return 1;
          },
        });
        console.log("%c ", trap);
        console.table && console.table([trap]);
        console.clear && console.clear();
        open = fired;
      } catch (e) {
        open = false;
      }
      return open;
    }

    /* فجوة الأبعاد — خط أساس بيمتص الزووم والشريط، وممكن يتحدّث */
    var gapBaseline = 0;
    var gapStreak = 0;
    function measureGap() {
      var g = 0;
      try {
        g = (window.outerHeight - window.innerHeight) | 0;
      } catch (e) {}
      return g;
    }
    function windowGapOpen() {
      var g = measureGap();
      if (gapBaseline <= 0) {
        gapBaseline = g;
        return false;
      }
      var open = g - gapBaseline > 120;
      if (open) {
        gapStreak++;
        return gapStreak >= 2;
      }
      gapStreak = 0;
      /* خط أساس متحرك — الزووم والشريط بيتامتص لوحدهم بعد تيكات نضيفة */
      if (cleanStreak >= 5) gapBaseline = g;
      return false;
    }

    /* Web Worker — debugger timing خارج أي override للصفحة */
    function startWorker() {
      try {
        var wsrc =
          "var busy=0;setInterval(function(){if(busy)return;busy=1;var t0=Date.now();debugger;var d=Date.now()-t0;busy=0;if(d>120)self.postMessage(1);},1500);";
        var wurl = URL.createObjectURL(new Blob([wsrc], { type: "text/javascript" }));
        var w = new Worker(wurl);
        w.onmessage = function () {
          onDetected();
        };
        workerRef = w;
      } catch (eW) {}
    }

    /* ===== حظر مدخلات المتصفح ===== */
    function blockKeys() {
      try {
        var keyHandler = function (e: any) {
          if (isAdminDevice()) return;
          var k = String(e.key || "").toLowerCase();
          if (k === "f12") {
            e.preventDefault();
            e.stopPropagation();
            return false;
          }
          if ((e.ctrlKey || e.metaKey) && e.shiftKey && (k === "i" || k === "j" || k === "c")) {
            e.preventDefault();
            e.stopPropagation();
            return false;
          }
          if ((e.ctrlKey || e.metaKey) && k === "u") {
            e.preventDefault();
            e.stopPropagation();
            return false;
          }
        };
        var ctxHandler = function (e: any) {
          if (isAdminDevice()) return;
          e.preventDefault();
        };
        document.addEventListener("keydown", keyHandler, true);
        document.addEventListener("contextmenu", ctxHandler, true);
      } catch (e) {}
    }

    function stopAll() {
      try {
        if (tickTimer) clearInterval(tickTimer);
      } catch (e) {}
      try {
        if (workerRef) workerRef.terminate();
      } catch (e) {}
    }

    function tick() {
      if (done || isAdminDevice()) return;
      if (Date.now() - mountedAt < 1500) return;
      var open = consoleTrap() || windowGapOpen();
      if (open) {
        onDetected();
      } else if (warnActive) {
        cleanStreak++;
        if (cleanStreak >= 3) {
          /* قفل الأدوات جوه المهلة = مسامحة */
          warnActive = false;
          cleanStreak = 0;
          try {
            var o = document.getElementById("dv-guard");
            if (o && o.parentNode) o.parentNode.removeChild(o);
            document.body.style.overflow = "";
          } catch (e) {}
        }
      }
      if (warnActive && !document.getElementById("dv-guard")) {
        renderWarning(remainingSeconds());
      }
    }

    /* ===== الإقلاع ===== */
    var banned = false;
    try {
      banned = localStorage.getItem(BAN_KEY) === "1";
    } catch (e) {}
    try {
      if (sessionStorage.getItem(TAB_LOCK_KEY) === "1") banned = true;
    } catch (e) {}
    if (hasCookieBan()) banned = true;
    if (banned) {
      renderFinal();
      idbFlagRead(function (v) {
        if (v && !done) renderFinal();
      });
      return;
    }
    idbFlagRead(function (v) {
      if (v && !done && !isAdminDevice()) renderFinal();
    });
    checkServerBan();
    blockKeys();
    startWorker();
    tickTimer = setInterval(tick, TICK_MS);
    return function () {
      stopAll();
    };
  }, []);
  return null;
}
