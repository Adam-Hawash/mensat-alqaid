"use client";
/* ============================================================
   (و153) الشفاء الذاتي للـ Service Worker — إصلاح صفحة كروم
   «This page couldn't load / Reload to try again» نهائيًا:
   - المستخدم اللي عنده SW قديم من نشر قديم: أول ما يفتح المنصة
     بنعمل فحص تحديث فوري (reg.update) فالـ SW الجديد بينزل ويستلم
     التحكم في ثواني، وبنّعمل إعادة تحميل واحدة تلقائية — المستخدم
     مش محتاج يعمل Reload بنفسه ولا مرتين.
   - الحماية من اللوب: علم في الجلسة (تحميل واحد كحد أقصى لكل تاب)
     + إعادة التحميل فقط لو الاستلام حصل في أول 10 ثواني من فتح
     الصفحة — فمفيش مقاطعة وسط امتحان أو واجب.
   - أول تنصيب للـ SW (مفيش controller قبلها) عمره ما يعيد تحميل.
   ============================================================ */
import { useEffect } from "react";

export function SwSelfHeal() {
  useEffect(function () {
    try {
      if (typeof navigator === "undefined" || !("serviceWorker" in navigator)) return;
      /* فحص تحديث فوري عند الفتح — بدل انتظار فحص المتصفح الدوري */
      navigator.serviceWorker.getRegistration().then(function (reg) {
        if (reg) {
          try { reg.update(); } catch (eU) {}
        }
      }).catch(function () {});
      var hadController = !!navigator.serviceWorker.controller;
      var bootedAt = Date.now();
      var handler = function () {
        /* أول تنصيب — مفيش إعادة تحميل */
        if (!hadController) return;
        /* الاستلام حصل وسط الاستخدام — مش هنقطع المستخدم، النسخة الجديدة هتجي مع التنقل الجاي */
        if (Date.now() - bootedAt > 1e4) return;
        /* حماية اللوب: تحميل واحد لكل تاب في الجلسة */
        try {
          if (sessionStorage.getItem("mg_sw_heal") === "1") return;
          sessionStorage.setItem("mg_sw_heal", "1");
        } catch (eS) {
          return;
        }
        try { window.location.reload(); } catch (eR) {}
      };
      navigator.serviceWorker.addEventListener("controllerchange", handler);
      return function () {
        try { navigator.serviceWorker.removeEventListener("controllerchange", handler); } catch (eC) {}
      };
    } catch (e) {}
  }, []);
  return null;
}
