// @ts-nocheck
/* التحقق الموحّد من كلمات سر الطلاب/ولي الأمر — جولة التحصين v2
   القاعدة: كلمة السر تتقرأ مرة واحدة بس (في تسجيل الدخول) وعمرها ما
   ترجع في أي response — وكل مقارنة جديدة بتبقى bcrypt-aware:
   لو المخزّن hash → bcrypt.compare، لو نص عادي → مقارنة مطبّعة
   وترقية فورية لبكريبت بعد أول دخول ناجح. */
import bcrypt from "bcryptjs";

export function looksHashed(s) {
  return /^\$2[aby]\$/.test(String(s || "")) || /^\$argon2/.test(String(s || ""));
}

/* تطبيع موحّد: أرقام عربية/فارسية → لاتيني، شيل مسافات، صغير الحروف */
export function normPwd(v) {
  var t = String(v == null ? "" : v);
  t = t.replace(/[\u0660-\u0669]/g, function(d) {
    return String("\u0660\u0661\u0662\u0663\u0664\u0665\u0666\u0667\u0668\u0669".indexOf(d));
  });
  t = t.replace(/[\u06F0-\u06F9]/g, function(d) {
    return String("\u06F0\u06F1\u06F2\u06F3\u06F4\u06F5\u06F6\u06F7\u06F8\u06F9".indexOf(d));
  });
  return t.replace(/\s+/g, "").trim().toLowerCase();
}

export function passwordMatches(stored, input) {
  var s = String(stored || "");
  var i = normPwd(input);
  if (!i) return false;
  try {
    if (looksHashed(s)) {
      /* (و149 التحصين) جولة إصلاح «الباسورد الصح بيتقول غلط»:
         الهashes القديمة كانت متتولّد مرتين — مرة من النص المطبّع
         ومرة من النص الخام في مسارات قديمة — فالمقارنة بتجرب التطبيع
         الأول وبعدين النص الخام قبل ما تقول غلط. */
      if (i && bcrypt.compareSync(i, s)) return true;
      var raw = String(input == null ? "" : input).trim();
      if (raw && raw !== i && bcrypt.compareSync(raw, s)) return true;
      return false;
    }
  } catch (e) {
    return false;
  }
  return normPwd(s) === i;
}

/* hash موحّد من المدخل المطبّع — نفس التطبيع اللي بيتقارن بيه */
export function hashPassword(input) {
  return bcrypt.hashSync(normPwd(input), 10);
}

/* (و149 التحصين) التخزين الجديد: نص صريح منسّق — طلب المستر الحرفي:
   «الباسوردات الناس اللي مدخلوش من بعد التحديث عندهم مشفرة زي اللي في
   الصورة... غير لي الحاجات دي» — كلمة السر لازم تظهر للمستر في لوحة
   التحكم زي ما الطالب كتبها بالظبط، لأن تسجيل ولي الأمر بيبني على
   كلمة سر الطالب والمستر بيقراها للناس. المقارنة بتظل تطبّعية
   (حروف صغيرة/مسافات/أرقام عربية) فالإدخال بأي شكل بيدخل عادي. */
export function storePassword(input) {
  var t = String(input == null ? "" : input).replace(/\s+/g, " ").trim();
  return t.slice(0, 100);
}
