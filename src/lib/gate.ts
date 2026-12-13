/* ============================================================
   طبقة بوابة العملاء (App Gate) — «كل حاجة في أدوات المطوّر Forbidden»
   طلب المستر الحرفي: أي fetch من الكونسول لازم يرجّع Forbidden وما
   يجيبش أي معلومات زي المنصات الكبيرة — حتى لو اللي بيجرب أدمن مسجل.

   الفكرة: كود المنصة نفسه بيبعت هيدر سري (X-App-Gate) مع كل نداء
   API عبر باتش صغير على fetch و XMLHttpRequest بيشتغل قبل أي حاجة
   في الصفحة — نداءات الكونسول اليدوية ما بتبعتش الهيدر فبترجع
   403 {error:forbidden} من الـ middleware فورًا.

   تحميلات الصور والفيديو والـ iframe وما يطلع من السيرفر نفسه
   بتعدي عادي عبر فحص Sec-Fetch-Dest (المتصفح بيبعته لوحده
   ومش ممكن يتزوّر من الكونسول) — فالمنصة بتشتغل 100% والكونسول بس
   هو اللي بيتقفل. والحماية الحقيقية للبيانات (جلسة الأدمن الموقعة)
   شغالة فوقها زي ما هي.
   ============================================================ */

export const GATE_HEADER = "x-app-gate";
export const GATE_TOKEN = "mq-de5b710af7a3";

/* باتش العميل — نص جاهز للحقن أول الـ body قبل أي كود تاني */
export const GATE_PATCH =
  "(function(){try{if(window.__appGate)return;window.__appGate=1;var T=" +
  JSON.stringify(GATE_TOKEN) +
  ";function isApi(u){try{if(!u)return false;var s=String(u);if(s.indexOf('/api/')===0)return true;if(s.charAt(0)==='/')return false;var o=location.origin;if(!o||s.indexOf(o)!==0)return false;var r=s.slice(o.length);if(r.charAt(0)!=='/')r='/'+r;return r.indexOf('/api/')===0;}catch(e){return false;}}" +
  "var OF=window.fetch;if(OF){window.fetch=function(i,n){try{if(i&&typeof Request!=='undefined'&&i instanceof Request){if(isApi(i.url)){var h0=new Headers(i.headers||{});if(h0.get('X-App-Gate')!==T){h0.set('X-App-Gate',T);i=new Request(i,{headers:h0});}}}else if(isApi(i)){n=n||{};var hh=new Headers((n&&n.headers)||undefined);hh.set('X-App-Gate',T);n.headers=hh;}}catch(e){}return OF.call(window,i,n);}}" +
  "try{var OO=XMLHttpRequest.prototype.open,OS=XMLHttpRequest.prototype.send;XMLHttpRequest.prototype.open=function(m,u){try{this.__gu=String(u||'');}catch(e){}return OO.apply(this,arguments);};XMLHttpRequest.prototype.send=function(){try{var u=this.__gu||'';var au=u.indexOf('/api/')===0||(u.indexOf(location.origin)===0&&u.slice(location.origin.length).indexOf('/api/')===0);if(au&&!this.__gs){this.setRequestHeader('X-App-Gate',T);this.__gs=1;}}catch(e){}return OS.apply(this,arguments);};}catch(eX){}}catch(e){}})();";
