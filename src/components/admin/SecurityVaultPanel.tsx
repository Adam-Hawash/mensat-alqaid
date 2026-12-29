"use client";

import { useState, useEffect, useRef, useCallback } from "react";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Badge } from "@/components/ui/badge";
import { ShieldCheck, KeyRound, Timer, Copy, Search, RefreshCw, LogOut, Lock, Eye } from "lucide-react";

/* ============================================================
   (و140) تاب الأمان — خزنة الباسوردات + القفل + الجلسة
   بطلب المستر بالحرف:
   «حط لي الباسوردات في الادمن بس تبقى ظاهرة للادمن»
   «افرض الطالب نسي الباسورد اجيبه له ازاي؟»
   «كل واحد ليه خمس مرات... استنى خمس دقايق... وانا اقدر اغير
   في ارقام الدقايق»
   «الجلسة مش بالجهاز بالوقت»

   3 خطوات للأدمن عشان يشوف باسورد أي طالب:
   1) يكتب مفتاح العرض السري (اللي هو لوحده يعرفه)
   2) ياخد الكود الزمني (6 أرقام بيتغير كل 5 دقايق)
   3) تظهر القايمة بالبحث والنسخ
   ============================================================ */

type VaultItem = {
  id: string;
  kind: string;
  name: string;
  phone: string;
  grade: string;
  status: string;
  password: string;
  state: string;
};

export function SecurityVaultPanel() {
  var [viewKey, setViewKey] = useState("");
  var [tcode, setTcode] = useState("");
  var [tcodeLeft, setTcodeLeft] = useState(0);
  var [tcodeErr, setTcodeErr] = useState("");
  var [tcodeBusy, setTcodeBusy] = useState(false);
  var [items, setItems] = useState<VaultItem[]>([]);
  var [vaultErr, setVaultErr] = useState("");
  var [vaultBusy, setVaultBusy] = useState(false);
  var [vaultOpen, setVaultOpen] = useState(false);
  var [search, setSearch] = useState("");
  var [copied, setCopied] = useState("");
  var [showPw, setShowPw] = useState<Record<string, boolean>>({});

  /* القفل */
  var [maxAttempts, setMaxAttempts] = useState("5");
  var [baseMinutes, setBaseMinutes] = useState("5");
  var [multiplier, setMultiplier] = useState("4");
  var [lockMsg, setLockMsg] = useState("");
  var [lockBusy, setLockBusy] = useState(false);

  var [bumpMsg, setBumpMsg] = useState("");
  var [bumpBusy, setBumpBusy] = useState(false);

  /* العدّاد التنازلي للكود الزمني */
  useEffect(function() {
    if (tcodeLeft <= 0) return;
    var t = setInterval(function() {
      setTcodeLeft(function(v) {
        if (v <= 1) {
          clearInterval(t);
          setTcode("");
          return 0;
        }
        return v - 1;
      });
    }, 1000);
    return function() {
      clearInterval(t);
    };
  }, [tcodeLeft]);

  var fetchTcode = useCallback(async function() {
    if (!viewKey.trim()) {
      setTcodeErr("اكتب مفتاح العرض الأول");
      return;
    }
    setTcodeBusy(true);
    setTcodeErr("");
    try {
      var res = await fetch("/api/admin/tcode-view?key=" + encodeURIComponent(viewKey.trim()));
      var data = await res.json();
      if (data && data.ok) {
        setTcode(data.code);
        setTcodeLeft(data.secondsLeft || 0);
      } else {
        setTcode("");
        setTcodeLeft(0);
        setTcodeErr(data && data.error ? data.error : "مفتاح العرض غلط");
      }
    } catch (e) {
      setTcodeErr("تعذر الاتصال — جرّب تاني");
    }
    setTcodeBusy(false);
  }, [viewKey]);

  var fetchLockCfg = useCallback(async function() {
    try {
      var res = await fetch("/api/admin/lockout-settings");
      if (!res.ok) return;
      var data = await res.json();
      if (data && data.config) {
        setMaxAttempts(String(data.config.maxAttempts));
        setBaseMinutes(String(data.config.baseMinutes));
        setMultiplier(String(data.config.multiplier));
      }
    } catch (e) {
    }
  }, []);

  useEffect(function() {
    fetchLockCfg();
  }, [fetchLockCfg]);

  var saveLockCfg = async function() {
    setLockBusy(true);
    setLockMsg("");
    try {
      var res = await fetch("/api/admin/lockout-settings", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          maxAttempts: parseInt(maxAttempts, 10),
          baseMinutes: parseInt(baseMinutes, 10),
          multiplier: parseInt(multiplier, 10)
        })
      });
      var data = await res.json();
      if (data && data.ok) {
        setLockMsg("تم الحفظ — القاعد الجديدة شغالة فورًا");
        setMaxAttempts(String(data.config.maxAttempts));
        setBaseMinutes(String(data.config.baseMinutes));
        setMultiplier(String(data.config.multiplier));
      } else {
        setLockMsg(data && data.error ? data.error : "تعذر الحفظ");
      }
    } catch (e) {
      setLockMsg("تعذر الاتصال");
    }
    setLockBusy(false);
  };

  var openVault = async function() {
    if (!viewKey.trim()) {
      setVaultErr("اكتب مفتاح العرض الأول");
      return;
    }
    if (!tcode) {
      setVaultErr("خد الكود الزمني الأول (زرار الاستعراض فوق)");
      return;
    }
    setVaultBusy(true);
    setVaultErr("");
    try {
      var res = await fetch("/api/admin/passwords", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ viewKey: viewKey.trim(), code: tcode, search: search })
      });
      var data = await res.json();
      if (data && data.ok) {
        setItems(data.items || []);
        setVaultOpen(true);
      } else {
        setVaultErr(data && data.error ? data.error : "تعذر فتح الخزنة");
        setItems([]);
        setVaultOpen(false);
      }
    } catch (e) {
      setVaultErr("تعذر الاتصال — جرّب تاني");
    }
    setVaultBusy(false);
  };

  var copyPw = async function(it: VaultItem) {
    try {
      await navigator.clipboard.writeText(it.password);
      setCopied(it.id);
      setTimeout(function() {
        setCopied("");
      }, 1500);
    } catch (e) {
    }
  };

  var bumpSessions = async function() {
    setBumpBusy(true);
    setBumpMsg("");
    try {
      var res = await fetch("/api/admin/bump-sessions", { method: "POST" });
      var data = await res.json();
      setBumpMsg(data && data.message ? data.message : "تم");
    } catch (e) {
      setBumpMsg("تعذر الاتصال");
    }
    setBumpBusy(false);
  };

  var filtered = items.filter(function(it) {
    var q = search.replace(/\s+/g, "").toLowerCase();
    if (!q) return true;
    return it.name.replace(/\s+/g, "").toLowerCase().indexOf(q) !== -1 || it.phone.indexOf(q) !== -1;
  });

  return (
    <div className="space-y-6" dir="rtl">
      {/* خزنة الباسوردات */}
      <Card>
        <CardHeader>
          <CardTitle className="flex items-center gap-2 text-base sm:text-lg">
            <KeyRound className="h-5 w-5 text-emerald-600" />
            خزنة كلمات السر — للادمن بس
          </CardTitle>
          <CardDescription className="text-xs sm:text-sm">
            الطالب نسي الباسورد؟ يبقى عندك المفتاح. الباسوردات متخزنة متشفّرة (AES-256-GCM) —
            اللي يفتحها محتاج جلسة أدمن + مفتاح العرض السري + الكود الزمني اللي بيتغير كل 5 دقايق.
            الهكر ولو وصل للقاعدة ما يشوفش حاجة.
          </CardDescription>
        </CardHeader>
        <CardContent className="space-y-4">
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 items-end">
            <div className="sm:col-span-2">
              <label className="text-xs font-bold text-muted-foreground">مفتاح العرض السري</label>
              <Input
                type="password"
                value={viewKey}
                onChange={function(e) {
                  setViewKey(e.target.value);
                }}
                placeholder="المفتاح السري بتاعك (متخزنش عند حد تاني)"
                dir="ltr"
                className="mt-1"
                autoComplete="off"
              />
            </div>
            <Button onClick={fetchTcode} disabled={tcodeBusy} className="w-full">
              <Timer className="h-4 w-4 ml-1" />
              {tcodeBusy ? "جاري..." : "استعرض الكود الزمني"}
            </Button>
          </div>

          {tcode && (
            <div className="rounded-lg border border-emerald-300 bg-emerald-50 dark:bg-emerald-950/40 p-4 flex items-center justify-between gap-3">
              <div>
                <div className="text-xs text-muted-foreground font-bold">الكود الزمني الحالي</div>
                <div className="text-3xl font-black tracking-[0.3em] text-emerald-700 dark:text-emerald-300 font-mono" dir="ltr">
                  {tcode}
                </div>
              </div>
              <div className="text-left">
                <div className="text-2xl font-black text-emerald-700 dark:text-emerald-300" dir="ltr">
                  {Math.floor(tcodeLeft / 60)}:{String(tcodeLeft % 60).padStart(2, "0")}
                </div>
                <div className="text-[11px] text-muted-foreground">باقي على تغيّر الكود</div>
              </div>
            </div>
          )}
          {tcodeErr && <p className="text-sm text-red-600 font-bold">{tcodeErr}</p>}

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 items-end">
            <div className="sm:col-span-2">
              <label className="text-xs font-bold text-muted-foreground">بحث بالاسم أو الرقم</label>
              <Input
                value={search}
                onChange={function(e) {
                  setSearch(e.target.value);
                }}
                placeholder="مثال: أحمد أو 010..."
                className="mt-1"
              />
            </div>
            <Button onClick={openVault} disabled={vaultBusy} className="w-full" variant="default">
              <Eye className="h-4 w-4 ml-1" />
              {vaultBusy ? "جاري الفتح..." : "افتح الخزنة"}
            </Button>
          </div>
          {vaultErr && <p className="text-sm text-red-600 font-bold">{vaultErr}</p>}

          {vaultOpen && (
            <div className="rounded-lg border overflow-hidden">
              <div className="bg-muted/60 px-3 py-2 text-xs font-bold flex items-center justify-between">
                <span className="flex items-center gap-1">
                  <ShieldCheck className="h-4 w-4 text-emerald-600" />
                  {filtered.length} سجل — طلاب وأولياء أمور
                </span>
                <span className="text-muted-foreground">الكود الزمني انتهى؟ استعرض كود جديد وافتح تاني</span>
              </div>
              <div className="max-h-[420px] overflow-y-auto divide-y">
                {filtered.length === 0 && (
                  <div className="p-4 text-sm text-muted-foreground text-center">مفيش نتايج للبحث ده</div>
                )}
                {filtered.map(function(it) {
                  return (
                    <div key={it.id} className="px-3 py-2 flex items-center gap-2 flex-wrap text-sm">
                      <Badge variant="outline" className="text-[10px] shrink-0">
                        {it.kind === "parent" ? "ولي أمر" : "طالب"}
                      </Badge>
                      <span className="font-bold">{it.name}</span>
                      <span className="text-muted-foreground font-mono text-xs" dir="ltr">
                        {it.phone}
                      </span>
                      <span className="text-muted-foreground text-xs">{it.grade}</span>
                      <span className="mr-auto flex items-center gap-1">
                        {it.state === "ok" ? (
                          <>
                            <span className="font-mono font-bold text-emerald-700 dark:text-emerald-300" dir="ltr">
                              {showPw[it.id] === false ? "••••••" : it.password || "—"}
                            </span>
                            <Button
                              size="sm"
                              variant="ghost"
                              className="h-7 px-1"
                              onClick={function() {
                                setShowPw(function(v) {
                                  var nv = Object.assign({}, v);
                                  nv[it.id] = v[it.id] === false ? true : false;
                                  return nv;
                                });
                              }}
                              title="إظهار/إخفاء"
                            >
                              <Eye className="h-3.5 w-3.5" />
                            </Button>
                            <Button size="sm" variant="ghost" className="h-7 px-1" onClick={function() { copyPw(it); }} title="نسخ">
                              <Copy className="h-3.5 w-3.5" />
                              {copied === it.id && <span className="text-[10px] text-emerald-600 font-bold">تم النسخ</span>}
                            </Button>
                          </>
                        ) : it.state === "hashed" ? (
                          <Badge variant="secondary" className="text-[10px] bg-amber-100 text-amber-800">
                            متشفّرة bcrypt — صفرّها من تاب الطلاب عشان الطالب يدخل بكلمة جديدة وبس ظهرلك
                          </Badge>
                        ) : (
                          <span className="text-muted-foreground text-xs">—</span>
                        )}
                      </span>
                    </div>
                  );
                })}
              </div>
            </div>
          )}
        </CardContent>
      </Card>

      {/* إعدادات القفل */}
      <Card>
        <CardHeader>
          <CardTitle className="flex items-center gap-2 text-base sm:text-lg">
            <Lock className="h-5 w-5 text-amber-600" />
            قفل محاولات الدخول — الأرقام بيدك
          </CardTitle>
          <CardDescription className="text-xs sm:text-sm">
            كل حساب (طالب/ولي أمر/أدمن) له عدد محاولات غلط — بعدها قفل مؤقت.
            وبعد القفل، أول غلطة تانية تقفل المرحلة اللي بعدها فورًا (الزمن بيضاعف).
            الدخول الصح بيمسح العدّاد خالص.
          </CardDescription>
        </CardHeader>
        <CardContent className="space-y-4">
          <div className="grid grid-cols-1 sm:grid-cols-4 gap-3 items-end">
            <div>
              <label className="text-xs font-bold text-muted-foreground">محاولات مسموحة</label>
              <Input type="number" min={1} max={20} value={maxAttempts} onChange={function(e) { setMaxAttempts(e.target.value); }} className="mt-1" dir="ltr" />
            </div>
            <div>
              <label className="text-xs font-bold text-muted-foreground">أول قفل (دقايق)</label>
              <Input type="number" min={1} max={1440} value={baseMinutes} onChange={function(e) { setBaseMinutes(e.target.value); }} className="mt-1" dir="ltr" />
            </div>
            <div>
              <label className="text-xs font-bold text-muted-foreground">المضاعف (كل مرحلة ×)</label>
              <Input type="number" min={1} max={20} value={multiplier} onChange={function(e) { setMultiplier(e.target.value); }} className="mt-1" dir="ltr" />
            </div>
            <Button onClick={saveLockCfg} disabled={lockBusy} className="w-full">
              <RefreshCw className="h-4 w-4 ml-1" />
              {lockBusy ? "جاري..." : "احفظ"}
            </Button>
          </div>
          {lockMsg && <p className="text-sm text-emerald-700 font-bold">{lockMsg}</p>}
          <p className="text-xs text-muted-foreground">
            مثال بالأرقام الحالية: 5 غلطات → قفل {baseMinutes} د → بعدها أول غلطة {Number(baseMinutes) * Number(multiplier)} د → {Number(baseMinutes) * Number(multiplier) * Number(multiplier)} د...
          </p>
        </CardContent>
      </Card>

      {/* الجلسة */}
      <Card>
        <CardHeader>
          <CardTitle className="flex items-center gap-2 text-base sm:text-lg">
            <LogOut className="h-5 w-5 text-red-600" />
            جلسة الأدمن — بالوقت مش بالجهاز
          </CardTitle>
          <CardDescription className="text-xs sm:text-sm">
            الدخول للوحة بيمشي 12 ساعة بالحرف — بعدها محتاج تسجل دخول من جديد على أي جهاز.
            وفي زرار طرد فوري لكل الجلسات لو حسيت إن جهاز تاني لسه فاتح اللوحة.
          </CardDescription>
        </CardHeader>
        <CardContent className="space-y-3">
          <Button onClick={bumpSessions} disabled={bumpBusy} variant="destructive" className="w-full sm:w-auto">
            <LogOut className="h-4 w-4 ml-1" />
            {bumpBusy ? "جاري الطرد..." : "اطرد كل جلسات الأدمن فورًا"}
          </Button>
          {bumpMsg && <p className="text-sm text-emerald-700 font-bold">{bumpMsg}</p>}
        </CardContent>
      </Card>
    </div>
  );
}
