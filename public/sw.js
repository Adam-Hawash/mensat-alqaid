/* ============================================================
   (2026-و89) sw.js — Service Worker موحّد
   (و89) إشعارات أولياء الأمور — push + notificationclick
   (Z-6) PWA — تثبيت المنصة كتطبيق (باسم المنصة وأيقونة الفافيكون)
   + صفحة أوفلاين للتنقلات لما النت يقطع.

   - push: بيستقبل الحمولة { title, body, url, tag, icon } ويعرضها
     على شاشة القفل/النظام بره المنصة.
   - notificationclick: ضغطة ولي الأمر على الإشعار → فتح المنصة
     على /#parent-login (شاشة دخول ولي الأمر — وبعد الدخول يشوف
     الإشعار جوه المنصة). لو المنصة مفتوحة بالفعل بيتُركّز ونفس
     الصفحة بتوجّه نفسها (لوولي الأمر مسجل → بورتال الإشعارات).
   - fetch (Z-6): التنقلات شبكة أولاً وصفحة أوفلاين احتياط —
     ممنوع كاش أي API/ملفات (بيانات حية).
   ============================================================ */

/* (Z-6) PWA — كاش صفحة الأوفلاين بس */
var PWA_CACHE = 'zc-pwa-v3'
var OFFLINE_URL = '/offline.html'

self.addEventListener('install', function (event) {
  self.skipWaiting()
  event.waitUntil(
    caches.open(PWA_CACHE).then(function (cache) {
      return cache.addAll([OFFLINE_URL])
    }).catch(function () {})
  )
})

self.addEventListener('activate', function (event) {
  event.waitUntil(
    caches.keys().then(function (keys) {
      return Promise.all(
        keys.filter(function (k) { return k !== PWA_CACHE }).map(function (k) { return caches.delete(k) })
      )
    }).then(function () {
      return self.clients.claim()
    })
  )
})

/* (Z-6) PWA — التنقلات: شبكة أولاً وصفحة أوفلاين كاحتياط.
   غير التنقلات (API/ملفات/فيديو) — تمرير عادي من غير أي كاش */
self.addEventListener('fetch', function (event) {
  var req = event.request
  if (req.mode === 'navigate') {
    /* (و155) مهلة قصوى لكل محاولة شبكة — 10 ثواني بس:
       على الأجهزة اللي كاشحها كاش QUIC الميت (السيرفر كان معلن h3 وUDP مقفول)
       الـ fetch بيتعلق ثواني طويلة قبل ما كروم يفصل لـ TCP — ومن غير مهلة
       كانت المحاولات بيمدموا في تعليق طويل قبل صفحة الأوفلاين.
       دلوقتي: كل محاولة معملة timeout فالفشل بيتكشف بسرعة والاتصال
       الشغال (TCP) بيكسب من المحاولة اللي بعدها فورًا. */
    function fetchWithTimeout(r, ms) {
      var ctrl = new AbortController()
      var t = setTimeout(function () { try { ctrl.abort() } catch (eA) {} }, ms)
      return fetch(r, { signal: ctrl.signal }).finally(function () { clearTimeout(t) })
    }
    /* (ز17) فشل أول fetch؟ غالبًا خدعة شبكة لحظية — إعادة محاولة بعد ٧٠٠ms
       قبل ما نطوع صفحة الأوفلاين (المستر: الصفحة كانت بتظهر مع إن النت شغال) */
    event.respondWith(
      fetchWithTimeout(req, 10000).catch(function () {
        return new Promise(function (resolveRetry) {
          setTimeout(function () {
            fetchWithTimeout(req, 10000).then(resolveRetry).catch(function () {
              /* (و152) من غير Response.error() — الرد الفاضي اللي بيولّد صفحة كروم
                 «This page couldn't load / Reload» — بديل: أوفلاين من الكاش أو 503 HTML */
              caches.match(OFFLINE_URL).then(function (hit) {
                if (hit) { resolveRetry(hit); return; }
                caches.open(PWA_CACHE).then(function (c) {
                  return c.add(OFFLINE_URL).then(function () { return c.match(OFFLINE_URL) });
                }).then(function (hit2) {
                  resolveRetry(hit2 || new Response(
                    '<!doctype html><html lang="ar" dir="rtl"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><title>المنصة</title></head><body style="margin:0;min-height:100vh;display:flex;align-items:center;justify-content:center;background:#0F0D0A;color:#F5EFE0;font-family:system-ui,sans-serif;text-align:center"><div><h1 style="font-size:20px;color:#E5BE5A">المنصة بتقفل وتفتح لحظة — نشر جديد</h1><p style="color:#B9AF97">اعمل إعادة محاولة بعد ثواني</p><button onclick="location.reload()" style="background:#C49A38;color:#0F0D0A;font-weight:700;border:0;border-radius:12px;padding:12px 28px;font-size:15px;cursor:pointer">إعادة المحاولة</button></div></body></html>',
                    { status: 503, headers: { 'Content-Type': 'text/html; charset=utf-8', 'Cache-Control': 'no-store' } }
                  ));
                }).catch(function () {
                  resolveRetry(new Response(
                    '<!doctype html><html lang="ar" dir="rtl"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><title>المنصة</title></head><body style="margin:0;min-height:100vh;display:flex;align-items:center;justify-content:center;background:#0F0D0A;color:#F5EFE0;font-family:system-ui,sans-serif;text-align:center"><div><h1 style="font-size:20px;color:#E5BE5A">المنصة بتقفل وتفتح لحظة — نشر جديد</h1><p style="color:#B9AF97">اعمل إعادة محاولة بعد ثواني</p><button onclick="location.reload()" style="background:#C49A38;color:#0F0D0A;font-weight:700;border:0;border-radius:12px;padding:12px 28px;font-size:15px;cursor:pointer">إعادة المحاولة</button></div></body></html>',
                    { status: 503, headers: { 'Content-Type': 'text/html; charset=utf-8', 'Cache-Control': 'no-store' } }
                  ));
                });
              })
            })
          }, 700)
        })
      })
    )
  }
})

/* ===== (و89) إشعارات أولياء الأمور — زي ما هي حرفيًا ===== */

self.addEventListener('push', function (event) {
  var data = {}
  try {
    data = event.data ? event.data.json() : {}
  } catch (err) {
    data = { title: '🔔 إشعار جديد', body: event.data ? event.data.text() : '' }
  }
  var title = String(data.title || '🔔 إشعار جديد')
  var options = {
    body: String(data.body || ''),
    icon: String(data.icon || '/push-icon.png'),
    badge: String(data.badge || '/push-icon.png'),
    tag: String(data.tag || 'parent-notification'),
    renotify: true,
    vibrate: [200, 100, 200],
    requireInteraction: false,
    data: { url: String(data.url || '/#parent-login') },
  }
  event.waitUntil(self.registration.showNotification(title, options))
})

self.addEventListener('notificationclick', function (event) {
  event.notification.close()
  var raw = (event.notification.data && event.notification.data.url) ? String(event.notification.data.url) : '/#parent-login'
  event.waitUntil(
    (async function () {
      var base = new URL(self.registration.scope)
      var target
      try { target = new URL(raw, base).href } catch (e) { target = base.origin + '/#parent-login' }
      var pathOnly = target.split('#')[0]

      var clientList = await self.clients.matchAll({ type: 'window', includeUncontrolled: true })
      for (var i = 0; i < clientList.length; i++) {
        var c = clientList[i]
        if (c.url && c.url.split('#')[0] === pathOnly) {
          /* المنصة مفتوحة بالفعل — نركزها ونحولها جوه صفحتها نفسها
             (لوولي الأمر مسجل → بورتال الإشعارات / غير كده → شاشة الدخول) */
          try { await c.focus() } catch (eFocus) {}
          try { c.postMessage({ type: 'parent-notification-click', url: raw }) } catch (eMsg) {}
          return
        }
      }
      return self.clients.openWindow(target)
    })()
  )
})
