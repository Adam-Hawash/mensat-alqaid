'use client'
  
import { useAppStore, GRADE_SHORT_NAMES, type Student, type Video as VideoType, type Homework, type Exam, type Announcement, type ExamResult, type GalleryImage, type Stats, gradesFromConfig, type GradeItem } from '@/stores/app-store'
import { chunkedUpload } from '@/lib/chunked-upload'
import { Button } from '@/components/ui/button'
import { Skeleton } from '@/components/ui/skeleton'
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { Badge } from '@/components/ui/badge'
import { Switch } from '@/components/ui/switch'
import { Dialog, DialogContent, DialogHeader, DialogTitle } from '@/components/ui/dialog'
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs'
import { SecurityVaultPanel } from "./SecurityVaultPanel"
import { Textarea } from '@/components/ui/textarea'
import { FractionText } from '@/components/FractionText'
import {
  Users, UserCheck, Clock, Video, ClipboardList, FileText,
  Megaphone, Plus, Check, X, Trash2, LogOut, Loader2,
  BarChart3, RefreshCw, Settings, Upload, MessageSquare,
  Link2, Activity, Eye, ImagePlus, Trophy, UserX, Camera,
  PlayCircle, Pause, Film, Search, FileDown, PictureInPicture2, Save, Sparkles, Wallet,
  /* (و45) LinkIcon — زرار «أو ضع رابط PDF» في وضع الكتاب */
  LinkIcon, Smartphone, RotateCcw, ShieldCheck, Monitor, Tablet, Flag, GraduationCap, CalendarClock, UsersRound, PieChart, BookOpen, ChevronDown, Swords, Ban,
  KeyRound,
} from 'lucide-react'
import { AdminComplaints } from './AdminComplaints'
import { CMSPanel } from './CMSPanel'
import { VideoProtectionSettings } from './VideoProtectionSettings'
import { SocialLinksPanel } from './SocialLinksPanel'
/* (2026-و29) نظام المجموعات — تاب + منتقيات الاستهداف للمجموعات + جدولة فيديو للمجموعات */
import { GroupsManager } from './GroupsManager'
import { ParentsManager } from './ParentsManager'
import { AdminItemAnalytics } from './AdminItemAnalytics'
import { GroupTargetPicker } from './GroupTargetPicker'
import { VideoGroupScheduleDialog } from './VideoGroupScheduleDialog'
import { CommunityPanel } from './CommunityPanel'
import { ActivityPanel } from './ActivityPanel'
import { GradesSchedulePanel } from './GradesSchedulePanel'
import { PaymentsPanel } from '@/components/PaymentsPanel'
import { StudentTargetPicker, parseTargetStudentIds } from '@/components/admin/StudentTargetPicker'
/* (2026-و40) استخراج من صفحات كتاب PDF — تصوير الصفحات على المتصفح بـ pdf.js */
import { openPdf, renderPageToJpeg } from '@/lib/pdf-pages'
/* (2026-و40-w) ورقة العمل: قص رسومات الأسئلة + عرض الجداول/الرسومات في المراجعة
   (و45) isWritingQuestion — تصنيف موحّد: سؤال له اختيارات (حتى لو صور) = اختياري */
import { ensureFigureUrls, isWritingQuestion } from '@/lib/question-figures'
import { WorksheetTableReadonly, WorksheetFigure } from '@/components/worksheet/WorksheetParts'
/* (و52 + ز42) محرر قص الرسمات اليدوي — لصق تلقائي على أقرب رسمة حقيقية + مقترحات مرئية + ضبط دقيق */
import FigureCropEditor, { type FigureCropTarget } from './FigureCropEditor'
/* (2026-و40) الكتب والملازم — تاب مكتبة الكتب للطالب */
import { BooksManager } from './BooksManager'
/* (ز13) تحدي المستر — بنك أسئلة + فلاش كاردز + إنشاء التحدي الأسبوعي */
import { TeacherChallengePanel } from './TeacherChallengePanel'
import { useState, useEffect, useRef, useMemo, Fragment } from 'react'
import Image from 'next/image'
import { toast } from 'sonner'

/* (24-e) قايمة الصفوف الديناميكية من إعدادات الأدمن (grades_data) — المستر بقدر يضيف/يمسح صف ويظهر في كل المنصة فورًا — منقول من maths-genius */
function useGradesList(): GradeItem[] {
  const siteConfig = useAppStore(function (s) { return s.siteConfig })
  return useMemo(function () { return gradesFromConfig(siteConfig) }, [siteConfig])
}

/* ===== (2026-و25 نقل 25-b1) مساعدات إعدادات الامتحان والجدولة ===== */
function formatEgyptian(d: any): string {
  try {
    var dt = new Date(d)
    if (isNaN(dt.getTime())) return ''
    return dt.toLocaleDateString('ar-EG', { weekday: 'long', day: 'numeric', month: 'long' }) + ' — ' + dt.toLocaleTimeString('ar-EG', { hour: 'numeric', minute: '2-digit' })
  } catch { return '' }
}

function toLocalInputValue(d: any): string {
  try {
    var dt = new Date(d)
    if (isNaN(dt.getTime())) return ''
    var pad = function (n: number) { return (n < 10 ? '0' : '') + n }
    return dt.getFullYear() + '-' + pad(dt.getMonth() + 1) + '-' + pad(dt.getDate()) + 'T' + pad(dt.getHours()) + ':' + pad(dt.getMinutes())
  } catch { return '' }
}

function isScheduledFuture(d: any): boolean {
  try { if (!d) return false; return new Date(d).getTime() > Date.now() } catch { return false }
}

/* (2026-و22) بادج حكم التصحيح الذكي — درجة مؤقتة بدل «AI: غلط» الوهمي
   (طلب المستر: «بيقلب لي السؤال غلط أصلاً من غير ما يقرأه» — لما الـAI
   مش متأكد بيحط درجة مؤقتة والمستر يعدلها، فالبادج لازم يقول كده صريح) */
function writingVerdictBadge(aq: any): { cls: string; text: string } {
  if (aq.needsGrading) return { cls: 'bg-gray-500/10 text-gray-600', text: 'بيتصحح بالذكاء الاصطناعي…' }
  if (aq.aiIsCorrect === true) return { cls: 'bg-emerald-500/10 text-emerald-600', text: 'AI: صح' }
  var awarded = Number(aq.awardedPoints || 0)
  var maxP = Number(aq.maxPoints || aq.points || 0)
  if (awarded > 0) return { cls: 'bg-amber-500/10 text-amber-600', text: 'درجة مؤقتة (' + awarded + '/' + maxP + ') — راجعها وعدّلها' }
  return { cls: 'bg-red-500/10 text-red-600', text: 'AI: غلط' }
}

/* (2026-و22) صف الأدمن = طالب كامل — بنختار أهم حكم على أسئلته المقالية:
   المعلق أولًا (بيتصحح…) ثم الدرجة المؤقتة ثم الغلط ثم الصح */
function writingVerdictBadgeForStudent(was: any[]): { cls: string; text: string } | null {
  if (!Array.isArray(was) || was.length === 0) return null
  var badges = was.map(function (wa: any) { return writingVerdictBadge(wa) })
  var pick = function (frag: string): { cls: string; text: string } | null {
    for (var i = 0; i < badges.length; i++) { if (badges[i].cls.indexOf(frag) >= 0) return badges[i] }
    return null
  }
  return pick('bg-gray') || pick('bg-amber') || pick('bg-red') || pick('bg-emerald')
}

/* (2026-و24-c) لووب إعادة التصحيح الجماعي — بيلوب على regrade-all على دفعات
   لحد ما remaining === 0 (النتايج القديمة المخزنة كانت فضلت غلط للأبد).
   الـ skip هو مؤشر العميل جوه القايمة عشان كل نداء يكمّل من عند اللي فات. */
async function runRegradeAllBatches(apiPath: string, idKey: string, id: string): Promise<boolean> {
  var skip = 0
  var guard = 0
  while (guard++ < 500) {
    var body: any = { limit: 6, skip: skip }
    body[idKey] = id
    var res = await fetch(apiPath, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(body),
    })
    var d: any = {}
    try { d = await res.json() } catch (e) {}
    if (!res.ok || !d.success) {
      toast.error((d && d.error) || 'فشل إعادة التصحيح الجماعي — جرب تاني', { duration: 8000 })
      return false
    }
    if (d.total > 0) toast.success('اتصحح ' + d.fixed + ' — باقي ' + d.remaining, { duration: 3500 })
    skip += (typeof d.processed === 'number' && d.processed > 0) ? d.processed : (d.fixed || 0)
    if (d.remaining === 0 || d.processed === 0) break
  }
  return true
}

/* زرار «🔁 إعادة تصحيح الكل بالذكاء الاصطناعي» — بيعيد تصحيح كل التسليمات
   المخزنة (واجب/امتحان) على دفعات مع سبينر وقفل أثناء الشغل */
function RegradeAllButton({ apiPath, idKey, id, onDone, label, title }: { apiPath: string; idKey: string; id: string; onDone?: () => void; label?: string; title?: string }) {
  const [busy, setBusy] = useState(false)
  const run = async function () {
    if (busy || !id) return
    setBusy(true)
    var ok = false
    try {
      ok = await runRegradeAllBatches(apiPath, idKey, id)
    } catch (err: any) {
      toast.error('خطأ في الاتصال: ' + ((err && err.message) || ''), { duration: 8000 })
    }
    setBusy(false)
    if (ok) {
      toast.success('خلصت إعادة التصحيح بالذكاء الاصطناعي ✓', { duration: 5000 })
      if (onDone) onDone()
    }
  }
  return (
    <Button
      type="button"
      size="sm"
      variant="outline"
      className="h-7 px-2 text-[10px] border-purple-500/40 text-purple-600 hover:bg-purple-500/10 shrink-0"
      onClick={run}
      disabled={busy || !id}
      title={title || 'إعادة تصحيح كل التسليمات المخزنة بالذكاء الاصطناعي — على دفعات لحد ما تخلص'}
    >
      {busy ? <Loader2 className="h-3 w-3 ml-1 animate-spin" /> : '🔁'}
      {busy ? 'بيصحح الكل…' : (label || 'إعادة تصحيح الكل بالذكاء الاصطناعي')}
    </Button>
  )
}

/* زرار فردي «🔁 تصحيح بالـ AI» لنتيجة واحدة — بينادي regrade بـ resultId (منصة القائد — مفيهاش RegradeButton بتاع شيماء) */
function RegradeOneButton({ kind, resultId, onDone }: { kind: 'homework' | 'exam'; resultId: string; onDone?: () => void }) {
  const [busy, setBusy] = useState(false)
  const regrade = async function () {
    if (busy) return
    setBusy(true)
    try {
      var res = await fetch('/api/' + (kind === 'homework' ? 'homework' : 'exams') + '/regrade', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ resultId: resultId }),
      })
      var d: any = {}
      try { d = await res.json() } catch (e) {}
      if (res.ok && d.success) {
        toast.success('اتصحح بالذكاء: ' + d.score + ' / ' + d.maxScore + ' ✓', { duration: 5000 })
        if (onDone) onDone()
      } else {
        toast.error(d.error || 'فشل إعادة التصحيح — جرب تاني', { duration: 8000 })
      }
    } catch (err: any) {
      toast.error('خطأ في الاتصال: ' + (err.message || ''), { duration: 8000 })
    }
    setBusy(false)
  }
  return (
    <Button
      type="button"
      size="sm"
      variant="outline"
      className="h-6 px-1.5 text-[9px] border-purple-500/40 text-purple-600 hover:bg-purple-500/10 shrink-0"
      onClick={regrade}
      disabled={busy}
      title="إعادة تصحيح النتيجة دي بالذكاء الاصطناعي"
    >
      {busy ? <Loader2 className="h-2.5 w-2.5 ml-1 animate-spin" /> : '🔁'}
      {busy ? 'بيصحح…' : 'تصحيح بالـ AI'}
    </Button>
  )
}

export function AdminDashboard() {
  const { adminTab, setAdminTab, logout, currentAdmin, setCurrentAdmin } = useAppStore()
  const [stats, setStats] = useState<Stats | null>(null)
  const [showSettings, setShowSettings] = useState(false)
  const [settingsOldPass, setSettingsOldPass] = useState('')
  const [settingsEmail, setSettingsEmail] = useState('')
  const [settingsNewPass, setSettingsNewPass] = useState('')
  const [settingsSaving, setSettingsSaving] = useState(false)
  const [settingsLoading, setSettingsLoading] = useState(false)
  const [resendApiKey, setResendApiKey] = useState('')
  const [resendSaving, setResendSaving] = useState(false)
  const [heroDevUrl, setHeroDevUrl] = useState('')
  const [heroDevSaving, setHeroDevSaving] = useState(false)
  const [heroDevLabel, setHeroDevLabel] = useState('')
  const [madeByLabel, setMadeByLabel] = useState('')
  const [heroLabelSaving, setHeroLabelSaving] = useState(false)
  const [vodafoneCash, setVodafoneCash] = useState('')
  const [instapay, setInstapay] = useState('')
  const [fawry, setFawry] = useState('')
  const [paymentSaving, setPaymentSaving] = useState(false)
  /* (Z-30) القبول التلقائي للطلاب الجدد — طلب المستر */
  const [autoApprove, setAutoApprove] = useState(true)
  const [autoApproveSaving, setAutoApproveSaving] = useState(false)
  // عداد الشكاوى الجديدة — بيدور كل دقيقة عشان المستر يشوف الشكاوى أول بأول
  const [newComplaints, setNewComplaints] = useState(0)
  useEffect(function () {
    var alive = true
    async function loadComplaintCount() {
      try {
        var r = await fetch('/api/complaints?status=new')
        var d = await r.json()
        if (alive) setNewComplaints(Number(d.newCount || 0))
      } catch (e) { /* صامت */ }
    }
    loadComplaintCount()
    var t = setInterval(loadComplaintCount, 60000)
    return function () { alive = false; clearInterval(t) }
  }, [])

  /* ===== (ز19) بادج «المدفوعات» — طلب المستر: «لما يكون في طالب دفع جيجلي
     إشعار زي الشكاوي بالظبط» — عداد طلبات الدفع المستنية (pending) بيدور
     كل دقيقة + فوريًا لما الأدمن يقبل/يرفض (حدث mg_payments_changed). */
  const [pendingPayments, setPendingPayments] = useState(0)
  useEffect(function () {
    var alive = true
    async function loadPendingCount() {
      try {
        var r = await fetch('/api/payments?status=pending&pageSize=1')
        var d = await r.json()
        if (alive) setPendingPayments(Number((d.counts && d.counts.pending) || 0))
      } catch (e) { /* صامت */ }
    }
    loadPendingCount()
    var t = setInterval(loadPendingCount, 60000)
    function onPaymentsChanged() { loadPendingCount() }
    window.addEventListener('mg_payments_changed', onPaymentsChanged)
    return function () { alive = false; clearInterval(t); window.removeEventListener('mg_payments_changed', onPaymentsChanged) }
  }, [])

  /* ===== (و46) بادج «المجتمعات» — طلب المستر: «في المجتمع لو حد بعت رسالة
     يجي له إشعار» — رسايل الطلاب الجديدة (بعد آخر فتح للمجتمع) بتظهر كعداد
     على التاب — وفتح التاب بيسجل إنها اتشافت. بيدور كل 60 ثانية. */
  const [newCommunityCount, setNewCommunityCount] = useState(0)
  const adminCommunitySeenKey = 'mg_admin_community_seen'
  useEffect(function () {
    var alive = true
    var check = async function () {
      try {
        var r = await fetch('/api/discussions?pageSize=100', { cache: 'no-store' })
        var j = await r.json()
        var list: any[] = Array.isArray(j && j.discussions) ? j.discussions : []
        if (!alive) return
        var seen = ''
        try { seen = localStorage.getItem(adminCommunitySeenKey) || '' } catch (e) {}
        if (adminTab === 'community') {
          /* التاب مفتوح دلوقتي = كله اتشاف */
          try { localStorage.setItem(adminCommunitySeenKey, new Date().toISOString()) } catch (e) {}
          setNewCommunityCount(0)
          return
        }
        if (!seen) { try { localStorage.setItem(adminCommunitySeenKey, new Date().toISOString()) } catch (e) {} return }
        var seenTime = new Date(seen).getTime()
        if (isNaN(seenTime)) return
        var n = list.filter(function (d: any) {
          if (!d || d.isAdminReply || d.studentId === 'admin') return false
          var t2 = new Date(d.createdAt || '').getTime()
          return isFinite(t2) && t2 > seenTime
        }).length
        setNewCommunityCount(n)
      } catch (e) { /* صامت */ }
    }
    check()
    var t = setInterval(check, 60000)
    return function () { alive = false; clearInterval(t) }
  }, [adminTab])

  const fetchStats = async () => {
    try {
      const res = await fetch("/api/stats");
      const data = await res.json();
      /* الكروت بتفضل فاضية لو الرد كان {error:forbidden} بدون فحص —
         مفيش إحصائيات من غير جلسة أدمن صالحة (كروت فاضية = علة ظاهرة) */
      if (res.ok && data && typeof data.totalStudents === "number") {
        setStats(data);
      } else {
        setStats(null);
      }
    } catch {
    }
  }

  useEffect(() => { fetchStats() }, [])

  // (وN8) بوابة الجلسة الآمنة: الجلسات القديمة (قبل تحديث الأمان) ملهاش
  // كوكي موقعة — بنسأل السيرفر أول ما اللوحة تفتح: لو الجلسة مش معتمدة
  // بنمسح الجلسة القديمة من المتصفح وصفحة تسجيل الدخول بتظهر لوحدها
  // (بدل لوحة كل الـ APIs فيها 401 بدون explanation)
  const whoamiRanRef = useRef(false)
  useEffect(() => {
    if (whoamiRanRef.current) return
    whoamiRanRef.current = true
    fetch('/api/admin/whoami', { cache: 'no-store' })
      .then(function (r) {
        if (!r.ok) {
          try { localStorage.removeItem('mg_admin') } catch (e) {}
          window.location.href = '/'
        }
      })
      .catch(function () { /* السيرفر مش متاح — منشغلش اللوحة بلا داعي */ })
  }, [])

  // التصحيح التلقائي الشامل: أول ما الأدمن يفتح اللوحة بنضف النتايج اليتيمة
  // (واجبات/امتحانات اتحذفت ودرجاتها فضلت) وبنصحح أي نتيجة قديمة ناقصة
  // بالذكاء الاصطناعي — لحد ما مفيش "يحتاج تصحيح يدوي" خالص. المستر يقدر
  // يعدّل أي درجة بعدها عادي من زرار التعديل.
  const sweepRanRef = useRef(false)
  useEffect(() => {
    if (sweepRanRef.current) return
    sweepRanRef.current = true
    ;(async () => {
      let sweptAny = false
      try {
        for (let i = 0; i < 40; i++) {
          const res = await fetch('/api/grading/sweep', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ limit: 5 }),
          })
          const data = await res.json()
          if (data && (data.fixed > 0 || (data.cleanedOrphans && (data.cleanedOrphans.homework > 0 || data.cleanedOrphans.exam > 0)))) sweptAny = true
          if (!data || data.done || data.remaining === 0) break
        }
      } catch { /* silent — التنضيف بيتعمل كمان من routes تانية */ }
      if (sweptAny) fetchStats()
    })()
  }, [])

  const openSettings = async () => {
    setShowSettings(true)
    setSettingsLoading(true)
    try {
      const res = await fetch('/api/admin/settings')
      const data = await res.json()
      if (data.admin) {
        setSettingsEmail(data.admin.email || '')
        if (data.admin.email && setCurrentAdmin) setCurrentAdmin({ ...currentAdmin!, email: data.admin.email })
      }
      // Load Resend API key
      try {
        const cfgRes = await fetch('/api/config')
        const cfgData = await cfgRes.json()
        setResendApiKey(cfgData.resend_api_key || '')
        setHeroDevUrl(cfgData.hero_developer_url || '')
        setHeroDevLabel(cfgData.hero_developer_label || 'Hero Developer')
        setMadeByLabel(cfgData.footer_made_by_label || 'Developed by Adam Hawash')
        setVodafoneCash(cfgData.payment_vodafone_cash || '')
        setInstapay(cfgData.payment_instapay || '')
        setFawry(cfgData.payment_fawry || '')
        /* (Z-30) القبول التلقائي — افتراضي مفعّل */
        setAutoApprove(String(cfgData.student_auto_approve ?? '1') !== '0')
      } catch { /* silent */ }
    } catch { /* silent */ }
    setSettingsLoading(false)
  }

  const saveSettings = async () => {
    if (!settingsOldPass) { toast.error('أدخل كلمة المرور الحالية'); return }
    setSettingsSaving(true)
    try {
      const res = await fetch('/api/admin/settings', {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ oldPassword: settingsOldPass, newEmail: settingsEmail, newPassword: settingsNewPass }),
      })
      if (res.ok) {
        const data = await res.json()
        toast.success('تم تحديث الإعدادات')
        if (data.admin && setCurrentAdmin) setCurrentAdmin(data.admin)
        setSettingsOldPass(''); setSettingsNewPass(''); setShowSettings(false)
      } else {
        try { const d = await res.json(); toast.error(d.error || 'خطأ') } catch { toast.error('خطأ في السيرفر') }
      }
    } catch { toast.error('خطأ في الاتصال') }
    setSettingsSaving(false)
  }

  return (
    <div className="flex-1 py-6 px-4 sm:px-6">
      <div className="mx-auto max-w-7xl">
        <div className="flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4 mb-6">
          <div>
            <h1 className="text-xl sm:text-2xl font-bold">لوحة التحكم | Admin Dashboard</h1>
            <p className="text-sm text-muted-foreground mt-1">إدارة المنصة التعليمية بالكامل</p>
          </div>
          <div className="flex gap-2">
            <Button variant="outline" size="sm" onClick={fetchStats}><RefreshCw className="h-4 w-4 ml-1" />تحديث</Button>
            <Button variant="outline" size="sm" onClick={openSettings}><Settings className="h-4 w-4 ml-1" />الإعدادات</Button>
            <Button variant="outline" size="sm" onClick={logout}><LogOut className="h-4 w-4 ml-1" />خروج</Button>
          </div>
        </div>

        {stats && (
          <div className="grid gap-4 grid-cols-2 lg:grid-cols-5 mb-6">
            <StatCard icon={Users} label="إجمالي الطلاب" value={stats.totalStudents} color="bg-[#0D9488]/10 text-[#0D9488]" />
            <StatCard icon={Clock} label="بانتظار الموافقة" value={stats.pendingStudents} color="bg-amber-500/10 text-amber-600 dark:text-amber-400" />
            <StatCard icon={UserCheck} label="طلاب مفعلين" value={stats.approvedStudents} color="bg-teal-50 text-teal-600 dark:text-teal-400" />
            <StatCard icon={Video} label="إجمالي الفيديوهات" value={stats.totalVideos} color="bg-violet-50 text-violet-500 dark:text-violet-400" />
            <StatCard icon={Wallet} label="مدفوعات معلقة" value={(stats as any).pendingPayments || 0} color="bg-amber-500/10 text-amber-600 dark:text-amber-400" />
          </div>
        )}

        <Tabs value={adminTab} onValueChange={setAdminTab} className="space-y-6">
          <TabsList className="flex flex-wrap h-auto gap-1 bg-muted/50 p-1">
            <TabsTrigger value="students" className="text-xs sm:text-sm gap-1"><Users className="h-4 w-4" /><span className="hidden sm:inline">الطلاب</span></TabsTrigger>
            <TabsTrigger value="security-vault" className="text-xs sm:text-sm gap-1 text-emerald-600 dark:text-emerald-400"><KeyRound className="h-4 w-4" /><span className="hidden sm:inline">{T("الأمان", "Security")}</span></TabsTrigger>
            {/* (2026-ز19) تاب أولياء الأمور — مين موجود ومين ابنه — زي وائل */}
            <TabsTrigger value="parents" className="text-xs sm:text-sm gap-1"><UserCheck className="h-4 w-4" /><span className="hidden sm:inline">أولياء الأمور</span></TabsTrigger>
            {/* (2026-و29) تاب المجموعات — طلب المستر: تقسيم الطلاب مجموعات بأسماء الأيام */}
            <TabsTrigger value="groups" className="text-xs sm:text-sm gap-1"><UsersRound className="h-4 w-4" /><span className="hidden sm:inline">المجموعات</span></TabsTrigger>
            <TabsTrigger value="my-students" className="text-xs sm:text-sm gap-1"><BarChart3 className="h-4 w-4" /><span className="hidden sm:inline">طلابي</span></TabsTrigger>
            <TabsTrigger value="videos" className="text-xs sm:text-sm gap-1"><Video className="h-4 w-4" /><span className="hidden sm:inline">الفيديوهات</span></TabsTrigger>
            <TabsTrigger value="homework" className="text-xs sm:text-sm gap-1"><ClipboardList className="h-4 w-4" /><span className="hidden sm:inline">الواجبات</span></TabsTrigger>
            <TabsTrigger value="exams" className="text-xs sm:text-sm gap-1"><FileText className="h-4 w-4" /><span className="hidden sm:inline">الامتحانات</span></TabsTrigger>
            {/* (2026-و38) تحليلات الأسئلة — أكتر سؤال الطلاب غلطت فيه + أساميهم — طلب المستر */}
            <TabsTrigger value="item-analytics" className="text-xs sm:text-sm gap-1 text-violet-600 dark:text-violet-400"><PieChart className="h-4 w-4" /><span className="hidden sm:inline">تحليلات الأسئلة</span></TabsTrigger>
            <TabsTrigger value="announcements" className="text-xs sm:text-sm gap-1"><Megaphone className="h-4 w-4" /><span className="hidden sm:inline">الإعلانات</span></TabsTrigger>
            <TabsTrigger value="community" className="text-xs sm:text-sm gap-1"><MessageSquare className="h-4 w-4" /><span className="hidden sm:inline">المجتمعات</span>{newCommunityCount > 0 && <span className="inline-flex items-center justify-center min-w-[18px] h-[18px] px-1 rounded-full bg-emerald-500 text-white text-[10px] font-bold">{newCommunityCount > 99 ? '99+' : newCommunityCount}</span>}</TabsTrigger>
            <TabsTrigger value="activity" className="text-xs sm:text-sm gap-1"><Activity className="h-4 w-4" /><span className="hidden sm:inline">المتابعة</span></TabsTrigger>
            <TabsTrigger value="gallery" className="text-xs sm:text-sm gap-1"><Camera className="h-4 w-4" /><span className="hidden sm:inline">معرض الصور</span></TabsTrigger>
            <TabsTrigger value="cms" className="text-xs sm:text-sm gap-1"><Settings className="h-4 w-4" /><span className="hidden sm:inline">المحتوى</span></TabsTrigger>
            <TabsTrigger value="social" className="text-xs sm:text-sm gap-1"><Link2 className="h-4 w-4" /><span className="hidden sm:inline">الروابط</span></TabsTrigger>
            <TabsTrigger value="payments" className="text-xs sm:text-sm gap-1 text-amber-600 dark:text-amber-400"><Wallet className="h-4 w-4" /><span className="hidden sm:inline">المدفوعات</span>{pendingPayments > 0 && <span className="inline-flex items-center justify-center min-w-[18px] h-[18px] px-1 rounded-full bg-amber-500 text-white text-[10px] font-bold">{pendingPayments}</span>}</TabsTrigger>
            <TabsTrigger value="ai-extract" className="text-xs sm:text-sm gap-1 text-purple-600 dark:text-purple-400"><Sparkles className="h-4 w-4" /><span className="hidden sm:inline">استخراج AI</span></TabsTrigger>
            <TabsTrigger value="complaints" className="text-xs sm:text-sm gap-1 text-red-600 dark:text-red-400"><Flag className="h-4 w-4" /><span className="hidden sm:inline">الشكاوي</span>{newComplaints > 0 && <span className="inline-flex items-center justify-center min-w-[18px] h-[18px] px-1 rounded-full bg-red-500 text-white text-[10px] font-bold">{newComplaints}</span>}</TabsTrigger>
            {/* (24-e) طلب المستر: إدارة الصفوف الدراسية (إضافة/حذف صف + عربي/إنجليزي/إيموجي) + مواعيد السنتر (حذف/إضافة يوم وحصة) — في كل المنصات */}
            <TabsTrigger value="grades-schedule" className="text-xs sm:text-sm gap-1 text-emerald-600 dark:text-emerald-400"><GraduationCap className="h-4 w-4" /><span className="hidden sm:inline">الصفوف والمواعيد</span></TabsTrigger>
            {/* (2026-و40) الكتب والملازم — مكتبة PDF الطالب يفتحها/يحملها */}
            <TabsTrigger value="books" className="text-xs sm:text-sm gap-1 text-sky-600 dark:text-sky-400"><BookOpen className="h-4 w-4" /><span className="hidden sm:inline">الكتب والملازم</span></TabsTrigger>
            {/* (ز13) تحدي المستر — نفس لوحة ماث جينيس (الأدمن عربي زي ما هو) */}
            <TabsTrigger value="teacher-challenge" className="text-xs sm:text-sm gap-1 text-amber-600 dark:text-amber-400"><Swords className="h-4 w-4" /><span className="hidden sm:inline">تحدي المستر</span></TabsTrigger>
          </TabsList>

          <TabsContent value="students"><StudentsManager onStatsRefresh={fetchStats} /></TabsContent>
          <TabsContent value="security-vault"><SecurityVaultPanel /></TabsContent>
          {/* (2026-ز19) تاب أولياء الأمور */}
          <TabsContent value="parents"><ParentsManager adminId={(currentAdmin && currentAdmin.id) || ''} /></TabsContent>
          {/* (2026-و29) تاب المجموعات — طلب المستر: تقسيم الطلاب مجموعات بأسماء الأيام */}
          <TabsContent value="groups"><GroupsManager /></TabsContent>
          <TabsContent value="my-students"><MyStudentsPanel /></TabsContent>          <TabsContent value="videos"><VideoManager onStatsRefresh={fetchStats} /></TabsContent>
          <TabsContent value="homework">
            <ContentManager<Homework> title="إدارة الواجبات" apiPath="/api/homework" itemName="homework" regradeAllKind="homework"
              fields={{ title: { label: 'عنوان الواجب', type: 'text' }, content: { label: 'المحتوى', type: 'textarea' } }}
              renderTitle={(item) => item.title} renderSubtitle={(item) => item.content?.substring(0, 80) || (item.filePath ? `📎 ${item.fileType}` : '')}
              supportFileUpload fileCategory="homework" acceptedTypes=".pdf,.doc,.docx,image/*" supportAnswerKey supportThumbnail supportMCQ onRefresh={fetchStats} />
          </TabsContent>
          <TabsContent value="exams"><ExamTrackingPanel /></TabsContent>
          <TabsContent value="item-analytics"><AdminItemAnalytics /></TabsContent>
          <TabsContent value="announcements">
            <ContentManager<Announcement> title="إدارة الإعلانات" apiPath="/api/announcements" itemName="announcements"
              fields={{ title: { label: 'العنوان', type: 'text' }, content: { label: 'المحتوى', type: 'textarea' } }}
              renderTitle={(item) => item.title} renderSubtitle={(item) => item.content?.substring(0, 100) + '...'} onRefresh={fetchStats} />
          </TabsContent>
          <TabsContent value="community"><CommunityPanel /></TabsContent>
          <TabsContent value="activity"><ActivityPanel /></TabsContent>
          <TabsContent value="gallery"><GalleryManager /></TabsContent>
          <TabsContent value="cms"><CMSPanel /></TabsContent>
          <TabsContent value="social"><SocialLinksPanel /></TabsContent>
          <TabsContent value="payments"><PaymentsPanel onRefresh={fetchStats} /></TabsContent>
          <TabsContent value="ai-extract"><AIExtractionPanel onRefresh={fetchStats} /></TabsContent>
          <TabsContent value="complaints"><AdminComplaints /></TabsContent>
          {/* (24-e) طلب المستر: إدارة الصفوف الدراسية (إضافة/حذف صف + عربي/إنجليزي/إيموجي) + مواعيد السنتر (حذف/إضافة يوم وحصة) — في كل المنصات */}
          <TabsContent value="grades-schedule"><GradesSchedulePanel /></TabsContent>
          {/* (2026-و40) الكتب والملازم */}
          <TabsContent value="books"><BooksManager /></TabsContent>
          {/* (ز13) تحدي المستر — بنك أسئلة/فلاش كاردز/التحدي الأسبوعي */}
          <TabsContent value="teacher-challenge"><TeacherChallengePanel /></TabsContent>
        </Tabs>

        {/* Admin Settings Dialog */}
        {showSettings && (
          <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 backdrop-blur-sm" onClick={() => setShowSettings(false)}>
            <div className="bg-card border rounded-2xl p-6 w-full max-w-md mx-4 shadow-2xl max-h-[85vh] overflow-y-auto" onClick={(e) => e.stopPropagation()}>
              <div className="flex items-center justify-between mb-5">
                <h3 className="text-lg font-bold flex items-center gap-2"><Settings className="h-5 w-5 text-primary" />إعدادات الحساب</h3>
                <Button variant="ghost" size="icon" className="h-8 w-8" onClick={() => setShowSettings(false)}><X className="h-4 w-4" /></Button>
              </div>
              {settingsLoading ? (
                <div className="flex justify-center py-8"><Loader2 className="h-6 w-6 animate-spin text-primary" /></div>
              ) : (
                <div className="space-y-4">
                  <div className="space-y-1.5">
                    <Label className="text-xs">البريد الإلكتروني الجديد</Label>
                    <Input value={settingsEmail} onChange={(e) => setSettingsEmail(e.target.value)} placeholder="admin@example.com" dir="ltr" type="email" />
                  </div>
                  <div className="space-y-1.5">
                    <Label className="text-xs">كلمة المرور الجديدة (اختياري)</Label>
                    <Input value={settingsNewPass} onChange={(e) => setSettingsNewPass(e.target.value)} placeholder="6 حروف على الأقل" type="password" />
                  </div>
                  <div className="border-t pt-4">
                    <p className="text-[10px] text-muted-foreground mb-2">لكي تحفظ التغييرات، أدخل كلمة المرور الحالية:</p>
                    <div className="space-y-1.5">
                      <Label className="text-xs">كلمة المرور الحالية *</Label>
                      <Input value={settingsOldPass} onChange={(e) => setSettingsOldPass(e.target.value)} placeholder="أدخل كلمة المرور الحالية" type="password" className="border-destructive/30 focus-visible:ring-destructive/30" />
                    </div>
                  </div>
                  {/* Resend API Key */}
                  <div className="border-t pt-4 space-y-3">
                    <div className="flex items-center justify-between">
                      <p className="text-xs font-semibold text-muted-foreground">مفتاح Resend API للإيميلات</p>
                      <Button size="sm" variant="outline" onClick={async () => {
                        setResendSaving(true)
                        try {
                          await fetch('/api/config', { method: 'PUT', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ resend_api_key: resendApiKey }) })
                          toast.success('تم حفظ مفتاح Resend')
                        } catch { toast.error('خطأ في الحفظ') }
                        setResendSaving(false)
                      }} disabled={resendSaving}>
                        {resendSaving ? <Loader2 className="h-3 w-3 animate-spin" /> : <Save className="h-3 w-3" />}
                      </Button>
                    </div>
                    <Input value={resendApiKey} onChange={(e) => setResendApiKey(e.target.value)} placeholder="re_xxxxxxxxxxxx" dir="ltr" type="password" className="font-mono text-xs" />
                    <p className="text-[10px] text-muted-foreground">يُستخدم لإرسال إشعارات بالبريد للطلاب. احصل عليه من resend.com</p>
                  </div>
                  {/* Hero Developer Portfolio URL */}
                  <div className="border-t pt-4 space-y-3">
                    <div className="flex items-center justify-between">
                      <p className="text-xs font-semibold text-muted-foreground">رابط Hero Developer Portfolio</p>
                      <Button size="sm" variant="outline" onClick={async () => {
                        setHeroDevSaving(true)
                        try {
                          const res = await fetch('/api/config', { method: 'PUT', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ hero_developer_url: heroDevUrl }) })
                          if (res.ok) {
                            // Update siteConfig in store so footer/hero reflect instantly
                            const cfg = useAppStore.getState().siteConfig
                            useAppStore.getState().setSiteConfig({ ...cfg, hero_developer_url: heroDevUrl })
                            toast.success('تم حفظ رابط Hero Developer')
                          } else { toast.error('خطأ في الحفظ') }
                        } catch { toast.error('خطأ في الحفظ') }
                        setHeroDevSaving(false)
                      }} disabled={heroDevSaving}>
                        {heroDevSaving ? <Loader2 className="h-3 w-3 animate-spin" /> : <Save className="h-3 w-3" />}
                      </Button>
                    </div>
                    <Input value={heroDevUrl} onChange={(e) => setHeroDevUrl(e.target.value)} placeholder="https://hero-developer-portfolio-11.vercel.app" dir="ltr" type="url" className="font-mono text-xs" />
                    <p className="text-[10px] text-muted-foreground">الرابط يظهر في الفوتر. غيّره في أي وقت وبيتنعكس فوراً.</p>
                  </div>
                  {/* Hero Developer & Made by Labels */}
                  <div className="border-t pt-4 space-y-3">
                    <div className="flex items-center justify-between">
                      <p className="text-xs font-semibold text-muted-foreground">كلمات المُطوّر (Hero Developer / Made by)</p>
                      <Button size="sm" variant="outline" onClick={async () => {
                        setHeroLabelSaving(true)
                        try {
                          const res = await fetch('/api/config', { method: 'PUT', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ hero_developer_label: heroDevLabel, footer_made_by_label: madeByLabel }) })
                          if (res.ok) {
                            const cfg = useAppStore.getState().siteConfig
                            useAppStore.getState().setSiteConfig({ ...cfg, hero_developer_label: heroDevLabel, footer_made_by_label: madeByLabel })
                            toast.success('تم حفظ كلمات المُطوّر')
                          } else { toast.error('خطأ في الحفظ') }
                        } catch { toast.error('خطأ في الحفظ') }
                        setHeroLabelSaving(false)
                      }} disabled={heroLabelSaving}>
                        {heroLabelSaving ? <Loader2 className="h-3 w-3 animate-spin" /> : <Save className="h-3 w-3" />}
                      </Button>
                    </div>
                    <div className="space-y-1.5">
                      <Label className="text-xs">كلمة Hero Developer (النص الظاهر)</Label>
                      <Input value={heroDevLabel} onChange={(e) => setHeroDevLabel(e.target.value)} placeholder="Hero Developer" className="text-xs" />
                    </div>
                    <div className="space-y-1.5">
                      <Label className="text-xs">كلمة Made by ... (النص الظاهر في الفوتر)</Label>
                      <Input value={madeByLabel} onChange={(e) => setMadeByLabel(e.target.value)} placeholder="Developed by Adam Hawash" className="text-xs" />
                    </div>
                    <p className="text-[10px] text-muted-foreground">غيّر النصوص اللي بتظهر جنب أيقونة المُطوّر في الفوتر. مثلاً ممكن تكتب "Developed by Adam Hawash" أو أي كلمات تختارها.</p>
                  </div>
                  {/* Payment Numbers */}
                  <div className="border-t pt-4 space-y-3">
                    <p className="text-xs font-semibold text-muted-foreground">أرقام الدفع (تظهر للطالب عند الدفع)</p>
                    <div className="space-y-1.5">
                      <Label className="text-xs">فودافون كاش</Label>
                      <Input value={vodafoneCash} onChange={(e) => setVodafoneCash(e.target.value)} placeholder="01012345678" dir="ltr" className="font-mono text-xs" />
                    </div>
                    <div className="space-y-1.5">
                      <Label className="text-xs">إنستا باي</Label>
                      <Input value={instapay} onChange={(e) => setInstapay(e.target.value)} placeholder="@username" dir="ltr" className="font-mono text-xs" />
                    </div>
                    <div className="space-y-1.5">
                      <Label className="text-xs">فوري</Label>
                      <Input value={fawry} onChange={(e) => setFawry(e.target.value)} placeholder="01098765432" dir="ltr" className="font-mono text-xs" />
                    </div>
                    <Button className="w-full" onClick={async () => {
                      setPaymentSaving(true)
                      try {
                        const res = await fetch('/api/config', { method: 'PUT', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ payment_vodafone_cash: vodafoneCash, payment_instapay: instapay, payment_fawry: fawry }) })
                        if (res.ok) {
                          const cfg = useAppStore.getState().siteConfig
                          useAppStore.getState().setSiteConfig({ ...cfg, payment_vodafone_cash: vodafoneCash, payment_instapay: instapay, payment_fawry: fawry })
                          toast.success('تم حفظ أرقام الدفع')
                        } else { toast.error('خطأ في الحفظ') }
                      } catch { toast.error('خطأ في الحفظ') }
                      setPaymentSaving(false)
                    }} disabled={paymentSaving}>
                      {paymentSaving ? <Loader2 className="h-4 w-4 ml-1 animate-spin" /> : <Save className="h-4 w-4 ml-1" />}
                      {paymentSaving ? 'جاري الحفظ...' : 'حفظ أرقام الدفع'}
                    </Button>
                  </div>
                  {/* (Z-30) القبول التلقائي للطلاب الجدد — طلب المستر */}
                  <div className="border-t pt-4 space-y-2">
                    <div className="flex items-center justify-between gap-3">
                      <div className="min-w-0">
                        <p className="text-xs font-semibold text-foreground">قبول الطلاب الجدد تلقائيًا</p>
                        <p className="text-[10px] text-muted-foreground leading-relaxed">لما يكون مفعّل: أي طالب يسجل يدخل المنصة فورًا من غير انتظار موافقتك. لما يتقفل: التسجيلات تبقى «قيد المراجعة» وتوافق عليها بنفسك من تاب الطلاب.</p>
                      </div>
                      <Switch checked={autoApprove} onCheckedChange={async (v: boolean) => {
                        setAutoApprove(v)
                        setAutoApproveSaving(true)
                        try {
                          const res = await fetch('/api/config', { method: 'PUT', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ student_auto_approve: v ? '1' : '0' }) })
                          if (res.ok) {
                            const cfg = useAppStore.getState().siteConfig
                            useAppStore.getState().setSiteConfig({ ...cfg, student_auto_approve: v ? '1' : '0' })
                            toast.success(v ? 'القبول التلقائي مفعّل — الطلاب الجدد يدخلوا فورًا' : 'القبول التلقائي متقفل — التسجيلات تستنى موافقتك')
                          } else { toast.error('خطأ في الحفظ'); setAutoApprove(!v) }
                        } catch { toast.error('خطأ في الاتصال'); setAutoApprove(!v) }
                        setAutoApproveSaving(false)
                      }} disabled={autoApproveSaving} aria-label="قبول الطلاب الجدد تلقائيًا" />
                    </div>
                  </div>
                  <div className="flex gap-2 pt-2">
                    <Button onClick={saveSettings} disabled={settingsSaving || !settingsOldPass} className="flex-1">
                      {settingsSaving ? <Loader2 className="h-4 w-4 ml-1 animate-spin" /> : <Save className="h-4 w-4 ml-1" />}
                      {settingsSaving ? 'جاري الحفظ...' : 'حفظ التغييرات'}
                    </Button>
                    <Button variant="outline" onClick={() => { setShowSettings(false); setSettingsOldPass(''); setSettingsNewPass('') }}>إلغاء</Button>
                  </div>
                </div>
              )}
            </div>
          </div>
        )}
      </div>
    </div>
  )
}

/* ========== STAT CARD ========== */
function StatCard({ icon: Icon, label, value, color }: { icon: any; label: string; value: number; color: string }) {
  return (
    <Card>
      <CardContent className="p-4 flex items-center gap-3">
        <div className={`h-10 w-10 rounded-lg flex items-center justify-center shrink-0 ${color}`}><Icon className="h-5 w-5" /></div>
        <div><p className="text-2xl font-bold">{value}</p><p className="text-xs text-muted-foreground">{label}</p></div>
      </CardContent>
    </Card>
  )
}

/* ========== STUDENTS MANAGER ========== */
function StudentsManager({ onStatsRefresh }: { onStatsRefresh: () => void }) {
  const gradesList = useGradesList()
  const [students, setStudents] = useState<Student[]>([])
  const [loading, setLoading] = useState(true)
  const [filter, setFilter] = useState<'all' | 'pending' | 'approved' | 'rejected'>('pending')
  const [filterGrade, setFilterGrade] = useState('')
  const [selectedStudentId, setSelectedStudentId] = useState<string | null>(null)
  const [studentProgress, setStudentProgress] = useState<any>(null)
  const [loadingProgress, setLoadingProgress] = useState(false)

  const loadStudents = async (showLoader = true) => {
    if (showLoader) setLoading(true)
    try {
      /* (2026-ص2) pageSize 1000 — كان 100 بس، والطلاب بعد المية ما كانوش بيظهروا خالص */
      const params = new URLSearchParams({ pageSize: '1000' })
      if (filter !== 'all') params.set('status', filter)
      if (filterGrade) params.set('grade', filterGrade)
      const res = await fetch(`/api/students?${params}`)
      const data = await res.json()
      setStudents(data.students || [])
    } catch { toast.error('خطأ في تحميل الطلاب') }
    setLoading(false)
  }

  useEffect(() => { loadStudents() }, [filter, filterGrade])

  // ملاحظة: قفل الأجهزة بقى صارم ودايمًا (شغال على السيرفر من غير مفتاح) —
  // الحساب بيتقفل على الجهاز اللي اتعمل بيه بس، والتحكم بيبقى لكل طالب
  // من زرار "سماح" في إدارة الطلاب.

  const loadStudentProgress = async (studentId: string) => {
    setSelectedStudentId(studentId)
    setLoadingProgress(true)
    try {
      const res = await fetch(`/api/students/${studentId}/progress`)
      const data = await res.json()
      setStudentProgress(data)
    } catch { toast.error('خطأ في تحميل بيانات الطالب') }
    setLoadingProgress(false)
  }

  const closeStudentDetails = () => {
    setSelectedStudentId(null)
    setStudentProgress(null)
  }

  const handleAction = async (id: string, status: 'approved' | 'rejected') => {
    try {
      await fetch(`/api/students/${id}`, { method: 'PUT', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ status }) })
      toast.success(status === 'approved' ? 'تم قبول الطالب' : 'تم رفض الطالب')
      loadStudents(false); onStatsRefresh()
    } catch { toast.error('خطأ في تحديث حالة الطالب') }
  }

  /* (ر5 — طلب المستر): رفض الحساب نهائيًا — الطالب مش بيدخل المنصة خالص
     ومش هيقدر يجي تاني، والمستر هو الوحيد اللي يقدر يعيد تفعيله.
     الرفض مش مسح — الحساب بيفضل موجود بأول بياناته. */
  const handleRejectAction = async (id: string) => {
    if (!window.confirm('رفض الحساب نهائيًا؟ الطالب مش هيقدر يدخل المنصة خالص لحد ما تعيد تفعيله من هنا.')) return
    try {
      await fetch(`/api/students/${id}`, { method: 'PUT', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ status: 'rejected' }) })
      toast.success('تم رفض الحساب — الطالب متمنعش يدخل المنصة نهائيًا')
      loadStudents(false); onStatsRefresh()
    } catch { toast.error('خطأ في رفض الحساب') }
  }

  /* (ر5 — طلب المستر): إعادة التفعيل — الطالب المرفوض (من فخ الفيديو أو
     يدويًا) بيرجع يدخل المنصة عادي بحسابه وجهازه زي ما كان */
  const handleRestoreAction = async (id: string) => {
    if (!window.confirm('إعادة تفعيل الحساب؟ الطالب هيرجع يدخل المنصة عادي تاني.')) return
    try {
      await fetch(`/api/students/${id}`, { method: 'PUT', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ status: 'approved' }) })
      toast.success('تم إعادة تفعيل الحساب — الطالب يقدر يدخل عادي تاني')
      loadStudents(false); onStatsRefresh()
    } catch { toast.error('خطأ في إعادة تفعيل الحساب') }
  }

  /* (ز19 — طلب المستر): زرار الباسكت = حذف نهائي حقيقي من قاعدة البيانات —
     الطالب بيتمسح هو وكل صفوفه (نتايج/تقدم/إشعارات/ولي الأمر/الدفعات...)
     وما يبقاش موجود أصلًا في أي قايمة — مش مجرد «مقفول» أو مرفوض.
     DELETE /api/students/[id] بيعمل cascade كامل لكل الجداول المرتبطة. */
  const handleRejectDelete = async (id: string) => {
    if (!window.confirm('حذف الطالب نهائيًا؟ هيتتمسح من المنصة بكل بياناته وما هيبقاش موجود أصلًا.')) return
    try {
      const res = await fetch(`/api/students/${id}`, { method: 'DELETE' })
      if (!res.ok) throw new Error()
      toast.success('تم حذف الطالب نهائيًا من المنصة — مش موجود أصلًا دلوقتي')
      loadStudents(false); onStatsRefresh()
    } catch { toast.error('خطأ في حذف الطالب') }
  }

  // ===== فك ربط الجهاز — الزرار الوحيد للمستر (منظومة الجهاز الواحد) =====
  // بعد فك الربط: أول جهاز يعمله الطالب تسجيل دخول بيبقى جهاز حسابه **للأبد**
  const handleUnbind = async (id: string) => {
    if (!window.confirm('فك ربط الجهاز؟ بعد كده أول جهاز يعمله الطالب تسجيل دخول هيبقى هو جهاز حسابه للأبد.')) return
    try {
      const res = await fetch(`/api/students/${id}`, { method: 'PUT', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ resetDevice: true }) })
      if (!res.ok) throw new Error()
      toast.success('تم فك الربط — أول جهاز يسجل دخول بعد كده هيبقى هو جهاز الحساب للأبد')
      loadStudents(false)
    } catch { toast.error('خطأ في فك الربط — جرب تاني') }
  }

  const statusColors: Record<string, string> = { pending: 'bg-amber-100 text-amber-700 dark:bg-amber-900/30 dark:text-amber-400', approved: 'bg-teal-50 text-teal-700 dark:bg-emerald-900/30 dark:text-emerald-400', rejected: 'bg-rose-50 text-rose-400 dark:bg-red-900/30 dark:text-red-400', refused: 'bg-rose-50 text-rose-400 dark:bg-red-900/30 dark:text-red-400', paid: 'bg-sky-100 text-sky-700 dark:bg-sky-900/30 dark:text-sky-400', active: 'bg-teal-50 text-teal-700 dark:bg-emerald-900/30 dark:text-emerald-400' }
  const statusLabels: Record<string, string> = { pending: 'قيد المراجعة', approved: 'مقبول', rejected: 'مرفوض', refused: 'مرفوض', paid: 'مدفوع', active: 'مفعل' }
  // أسماء أنواع الأجهزة بالعربي — تظهر في بادج الطالب
  const deviceTypeLabels: Record<string, string> = { mobile: 'موبايل', tablet: 'تابلت', computer: 'كمبيوتر' }
  const deviceIcon = (t?: string) => t === 'computer' ? <Monitor className="h-2.5 w-2.5" /> : t === 'tablet' ? <Tablet className="h-2.5 w-2.5" /> : <Smartphone className="h-2.5 w-2.5" />

  // Student Details Panel
  if (selectedStudentId && studentProgress) {
    const { summary, videoProgress: vp, examResults: er } = studentProgress
    return (
      <Card>
        <CardHeader className="pb-3">
          <div className="flex items-center justify-between">
            <CardTitle className="text-lg">تفاصيل الطالب: {studentProgress.student.name}</CardTitle>
            <Button variant="outline" size="sm" onClick={closeStudentDetails}>رجوع</Button>
          </div>
          <p className="text-xs text-muted-foreground">الصف: {studentProgress.student.grade}</p>
        </CardHeader>
        <CardContent className="space-y-6">
          {/* Summary Stats */}
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
            <div className="text-center p-3 rounded-lg bg-purple-500/10"><p className="text-xl font-bold text-purple-600 dark:text-purple-400">{summary.totalVideosWatched}</p><p className="text-[10px] text-muted-foreground">فيديو شاهده</p></div>
            <div className="text-center p-3 rounded-lg bg-blue-500/10"><p className="text-xl font-bold text-blue-600 dark:text-blue-400">{summary.avgWatchPercent}%</p><p className="text-[10px] text-muted-foreground">متوسط المشاهدة</p></div>
            <div className="text-center p-3 rounded-lg bg-emerald-500/10"><p className="text-xl font-bold text-emerald-600 dark:text-emerald-400">{summary.avgExamScore}</p><p className="text-[10px] text-muted-foreground">متوسط الامتحانات</p></div>
            <div className="text-center p-3 rounded-lg bg-amber-500/10"><p className="text-xl font-bold text-amber-600 dark:text-amber-400">{summary.examsPassed}/{summary.totalExamsTaken}</p><p className="text-[10px] text-muted-foreground">شاطر/إجمالي</p></div>
          </div>

          {/* Video Progress */}
          <div>
            <h4 className="font-semibold text-sm mb-3 flex items-center gap-2"><PlayCircle className="h-4 w-4 text-purple-500" />تقدم الفيديوهات ({summary.completedVideos} مكتمل من {summary.totalVideosWatched})</h4>
            {vp.length === 0 ? (
              <p className="text-xs text-muted-foreground text-center py-4">لم يشاهد أي فيديو بعد</p>
            ) : (
              <div className="space-y-2 max-h-[250px] overflow-y-auto custom-scrollbar">
                {vp.map((v: any) => (
                  <div key={v.id} className="flex items-center gap-3 p-2 rounded-lg border bg-card">
                    <div className="min-w-0 flex-1">
                      <p className="text-xs font-medium truncate">{v.videoTitle}</p>
                      <p className="text-[10px] text-muted-foreground">{v.videoGrade} | آخر مشاهدة: {new Date(v.lastWatchedAt).toLocaleDateString('ar-EG')}</p>
                    </div>
                    <div className="shrink-0 text-left" style={{ minWidth: '60px' }}>
                      <div className={`text-xs font-bold ${v.percent >= 90 ? 'text-teal-600' : v.percent >= 50 ? 'text-amber-600' : 'text-rose-400'}`}>{v.percent}%</div>
                      <div className="h-1.5 w-full bg-muted rounded-full mt-1"><div className={`h-full rounded-full ${v.percent >= 90 ? 'bg-teal-500' : v.percent >= 50 ? 'bg-amber-500' : 'bg-red-500'}`} style={{ width: `${v.percent}%` }} /></div>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>

          {/* Exam Results */}
          <div>
            <h4 className="font-semibold text-sm mb-3 flex items-center gap-2"><Trophy className="h-4 w-4 text-amber-500" />نتائج الامتحانات</h4>
            {er.length === 0 ? (
              <p className="text-xs text-muted-foreground text-center py-4">لم يؤدِ أي امتحان بعد</p>
            ) : (
              <div className="space-y-2 max-h-[250px] overflow-y-auto custom-scrollbar">
                {er.map((e: any) => (
                  <div key={e.id} className="flex items-center gap-3 p-2 rounded-lg border bg-card">
                    <div className="min-w-0 flex-1">
                      <p className="text-xs font-medium truncate">{e.examTitle}</p>
                      <p className="text-[10px] text-muted-foreground">{e.examGrade} | {new Date(e.submittedAt).toLocaleDateString('ar-EG')}</p>
                    </div>
                    <div className="shrink-0 text-left" style={{ minWidth: '60px' }}>
                      <div className={`text-xs font-bold ${e.passed ? 'text-emerald-600' : 'text-rose-400'}`}>{e.score}/{e.maxScore}</div>
                      <Badge className={`text-[9px] mt-1 ${e.passed ? 'bg-teal-50 text-teal-700' : 'bg-rose-50 text-rose-400'}`}>{e.passed ? 'شاطر' : 'عايز مراجعة على الدروس'}</Badge>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
        </CardContent>
      </Card>
    )
  }

  // Loading student details
  if (selectedStudentId && loadingProgress) {
    return (
      <Card>
        <CardContent className="flex justify-center py-16"><Loader2 className="h-8 w-8 animate-spin text-primary" /></CardContent>
      </Card>
    )
  }

  return (
    <Card>
      <CardHeader className="pb-3">
        <div className="flex flex-col sm:flex-row items-start sm:items-center justify-between gap-3">
          <CardTitle className="text-lg">إدارة الطلاب</CardTitle>
          <div className="flex gap-1 flex-wrap items-center">
            <select value={filterGrade} onChange={(e) => setFilterGrade(e.target.value)} className="h-8 rounded-md border border-input bg-transparent px-2 text-xs">
              <option value="">كل الصفوف</option>
              {gradesList.map((g) => <option key={g.ar} value={g.ar}>{(g.emoji ? g.emoji + ' ' : '') + g.ar}</option>)}
            </select>
            <div className="flex gap-1 bg-muted rounded-lg p-1">
              {(['pending', 'all', 'approved', 'rejected'] as const).map((f) => (
                <Button key={f} variant={filter === f ? 'default' : 'ghost'} size="sm" className="text-xs h-7 px-2" onClick={() => setFilter(f)}>
                  {f === 'pending' ? 'بانتظار' : f === 'approved' ? 'مقبول' : f === 'rejected' ? 'مرفوض' : 'الكل'}
                </Button>
              ))}
            </div>
            {/* (Z-30) مفتاح القبول التلقائي اتنقل لشاشة الإعدادات (إعدادات الحساب) */}
          </div>
        </div>
      </CardHeader>
      <CardContent>
        {loading ? <div className="flex justify-center py-10"><Loader2 className="h-6 w-6 animate-spin text-primary" /></div> : students.length === 0 ? (
          <p className="text-center text-muted-foreground py-10 text-sm">لا يوجد طلاب</p>
        ) : (
          <div className="space-y-3 max-h-[500px] overflow-y-auto custom-scrollbar">
            {students.map((s) => (
              <div key={s.id} className="flex flex-col sm:flex-row items-start sm:items-center justify-between gap-3 p-3 rounded-lg border bg-card">
                <div className="space-y-1 min-w-0 flex-1">
                  <div className="flex items-center gap-2 flex-wrap">
                    <span className="font-semibold text-sm">{s.name}</span>
                    <Badge variant="secondary" className={`text-[10px] ${statusColors[s.status]}`}>{statusLabels[s.status]}</Badge>
                    {(s as any).allowAllDevices === true ? (
                      <Badge className="text-[9px] bg-emerald-100 text-emerald-700 dark:bg-emerald-900/30 dark:text-emerald-400 flex items-center gap-0.5"><ShieldCheck className="h-2.5 w-2.5" />سماح كل الأجهزة</Badge>
                    ) : ((s as any).deviceId || (s as any).creationDeviceId) ? (
                      <Badge variant="outline" className="text-[9px] border-primary/40 text-primary flex items-center gap-0.5">{deviceIcon((s as any).deviceType)}مربوط بجهاز{deviceTypeLabels[(s as any).deviceType] ? ' — ' + deviceTypeLabels[(s as any).deviceType] : ''}</Badge>
                    ) : (
                      <Badge variant="outline" className="text-[9px] text-muted-foreground">هيتربط بأول جهاز يدخل بيه</Badge>
                    )}
                    {s.loginCount > 0 && <span className="text-[10px] text-muted-foreground flex items-center gap-0.5"><Eye className="h-3 w-3" />{s.loginCount} دخول</span>}
                    {(s as any).watchedVideoCount > 0 && <span className="text-[10px] text-purple-600 dark:text-purple-400 flex items-center gap-0.5"><Video className="h-3 w-3" />{(s as any).watchedVideoCount} فيديو</span>}
                  </div>
                  <div className="flex items-center gap-2 flex-wrap" dir="ltr">
                    <p className="text-xs text-muted-foreground">{s.phone}</p>
                    {/* (2026-و29) طلب المستر الحرفي: الرقم والباسورد اللي الطالب دخل بيه
                        ظاهرين في اللوحة عشان نساعده لما ينسى — زرار نسخ جنب كل واحد */}
                    {(s as any).password ? (
                      <button
                        type="button"
                        className="text-[10px] font-mono bg-muted hover:bg-muted/70 border border-border rounded px-1.5 py-0.5 text-muted-foreground hover:text-foreground transition-colors cursor-pointer"
                        title="اضغط لنسخ كلمة السر"
                        onClick={function () {
                          try {
                            navigator.clipboard.writeText(String((s as any).password || ''))
                            toast.success('تم نسخ كلمة السر — ابعتها للطالب')
                          } catch (e) { toast.error('انسخها يدويًا: ' + (s as any).password) }
                        }}
                      >🔑 {(s as any).password}</button>
                    ) : (
                      <span className="text-[10px] text-muted-foreground">🔑 —</span>
                    )}
                  </div>
                  <p className="text-xs text-muted-foreground">ولي الأمر: {s.parentName} <span dir="ltr">({s.parentPhone})</span></p>
                  <div className="flex items-center gap-3 flex-wrap">
                    <Badge variant="outline" className="text-[10px]">{s.grade}</Badge>
                    {s.lastLogin && <p className="text-[10px] text-muted-foreground">آخر دخول: {new Date(s.lastLogin).toLocaleDateString('ar-EG')}</p>}
                  </div>
                  {/* محاولات الدخول الممنوعة — سطر نظيف بالعربي من غير أي أكواد تقنية */}
                  {(s as any).lastDeviceBlock?.details && (s as any).allowAllDevices !== true && (
                    <p className="text-[10px] text-red-600 dark:text-red-400 leading-relaxed">
                      ⛔ في محاولات دخول من جهاز تاني اترفضت — آخر محاولة: {new Date((s as any).lastDeviceBlock.createdAt).toLocaleString('ar-EG', { day: 'numeric', month: 'numeric', hour: '2-digit', minute: '2-digit' })}
                    </p>
                  )}
                </div>
                <div className="flex items-center gap-1.5 shrink-0 flex-wrap justify-end">
                  <Button size="icon" variant="ghost" className="h-8 w-8 text-blue-600 hover:bg-blue-50 dark:hover:bg-blue-900/20" onClick={() => loadStudentProgress(s.id)} title="تفاصيل"><BarChart3 className="h-4 w-4" /></Button>
                  {/* فك الربط — التحكم الوحيد: بعد الفك أول جهاز يدخل بيبقى جهاز الحساب للأبد */}
                  {((s as any).deviceId || (s as any).creationDeviceId) && (s as any).allowAllDevices !== true && (
                    <Button size="sm" variant="outline" className="h-8 px-2.5 text-xs border-amber-400 bg-amber-50 text-amber-700 hover:bg-amber-100 dark:bg-amber-900/20 dark:text-amber-400" onClick={() => handleUnbind(s.id)} title="فك ربط الجهاز — أول جهاز يسجل دخول بعد كده هيبقى هو جهاز الحساب الجديد للأبد"><RotateCcw className="h-3.5 w-3.5" />فك الربط</Button>
                  )}
                  {s.status === 'pending' && (<>
                    <Button size="icon" variant="ghost" className="h-8 w-8 text-emerald-600 hover:bg-emerald-50 dark:hover:bg-emerald-900/20" onClick={() => handleAction(s.id, 'approved')}><Check className="h-4 w-4" /></Button>
                                      </>)}
                  {/* (ر5 — طلب المستر): رفض الحساب نهائيًا + إعادة التفعيل —
                      الحساب المرفوض مش بيدخل خالص وبيظهر في تاب «مرفوض» */}
                  {s.status !== 'rejected' && s.status !== 'refused' && (
                    <Button size="icon" variant="ghost" className="h-8 w-8 text-rose-600 hover:bg-rose-50 dark:hover:bg-rose-900/20" onClick={() => handleRejectAction(s.id)} title="رفض الحساب — مش هيقدر يدخل خالص لحد ما تعيد تفعيله"><Ban className="h-4 w-4" /></Button>
                  )}
                  {(s.status === 'rejected' || s.status === 'refused') && (
                    <Button size="sm" variant="outline" className="h-8 px-2.5 text-xs border-emerald-400 bg-emerald-50 text-emerald-700 hover:bg-emerald-100 dark:bg-emerald-900/20 dark:text-emerald-400 dark:border-emerald-700" onClick={() => handleRestoreAction(s.id)} title="إعادة التفعيل — الطالب يرجع يدخل عادي"><RotateCcw className="h-3.5 w-3.5" />إعادة التفعيل</Button>
                  )}
                  {/* (ز19 — طلب المستر): زرار الباسكت = حذف نهائي حقيقي — الطالب مش موجود أصلًا */}
                  <Button size="icon" variant="ghost" className="h-8 w-8 text-muted-foreground hover:text-destructive" onClick={() => handleRejectDelete(s.id)} title="حذف نهائي من النظام"><Trash2 className="h-4 w-4" /></Button>
                </div>
              </div>
            ))}
          </div>
        )}
      </CardContent>
    </Card>
  )
}

/* ========== VIDEO MANAGER (with REAL XHR upload progress) ========== */
function VideoManager({ onStatsRefresh }: { onStatsRefresh: () => void }) {
  const gradesList = useGradesList()
  const currentAdmin = useAppStore(function (s) { return s.currentAdmin })
  const adminId = currentAdmin?.id || ''
  const [videos, setVideos] = useState<VideoType[]>([])
  const [loading, setLoading] = useState(true)
  const [showForm, setShowForm] = useState(false)
  const [formGrade, setFormGrade] = useState('')
  const [formTitle, setFormTitle] = useState('')
  const [formUrl, setFormUrl] = useState('')
  const [formPrice, setFormPrice] = useState('')
  const [formFile, setFormFile] = useState<File | null>(null)
  const [formThumbnail, setFormThumbnail] = useState<File | null>(null)
  const [formThumbnailUrl, setFormThumbnailUrl] = useState('')
  /* (و45) قيمة الصورة المصغرة الأوتوماتيكية الأخيرة — عشان الكتابة اليدوية للأدمن
     ما تتبدلش غلط: أوتوماتيك بيبدّل أوتوماتيك، واليدوي محترم */
  const [autoThumbRef, setAutoThumbRef] = useState('')
  const [thumbCapturing, setThumbCapturing] = useState(false)
  const [submitting, setSubmitting] = useState(false)
  const [uploadProgress, setUploadProgress] = useState(0)
  const [uploading, setUploading] = useState(false)
  const [uploadStatus, setUploadStatus] = useState('')
  const [filterGrade, setFilterGrade] = useState('')
  // (2026-ف — رجعة نظام الجدولة القديم زي ما كان بالظبط)
  // الجدولة: وقت فتح + طلاب هيشوفوا عداد تنازلي + إخفاء الفيديو عن طلاب
  const [scheduleOpen, setScheduleOpen] = useState(false)
  const [selectedVideoForSchedule, setSelectedVideoForSchedule] = useState<VideoType | null>(null)
  /* (2026-و29) جدولة المجموعات للفيديو — منفصلة عن جدولة الطلاب القديمة (اللي فضلت زي ما هي) */
  const [groupScheduleOpen, setGroupScheduleOpen] = useState(false)
  const [selectedVideoForGroups, setSelectedVideoForGroups] = useState<VideoType | null>(null)
  const [scheduleStudents, setScheduleStudents] = useState<string[]>([])
  const [hiddenStudents, setHiddenStudents] = useState<string[]>([])
  const [scheduleUnlockAt, setScheduleUnlockAt] = useState('')
  const [scheduleSaving, setScheduleSaving] = useState(false)
  const [allStudents, setAllStudents] = useState<any[]>([])
  const videoFileRef = useRef<HTMLInputElement>(null)
  const thumbFileRef = useRef<HTMLInputElement>(null)
  /* (2026-ص2) ملاحظة المستر على الدرس — بتظهر للطالب أول ما يفتح الدرس بمودال «ملاحظة خد بالك» وزرار تمام أزرق */
  const [noteTarget, setNoteTarget] = useState<{ ids: string[]; title: string } | null>(null)
  const [noteText, setNoteText] = useState('')
  const [noteSaving, setNoteSaving] = useState(false)

  const loadVideos = async (showLoader = true) => {
    if (showLoader) setLoading(true)
    try {
      const params = new URLSearchParams({ pageSize: '100' })
      if (filterGrade) params.set('grade', filterGrade)
      // adminId → الأدمن بيشوف القايمة كاملة (بما فيها url/filePath للمعاينة)
      if (adminId) params.set('adminId', adminId)
      const res = await fetch(`/api/videos?${params}`)
      if (!res.ok) {
        try { const errData = await res.json(); toast.error('خطأ في تحميل الفيديوهات: ' + (errData.error || ''), { duration: 8000 }) } catch { toast.error('خطأ في السيرفر', { duration: 8000 }) }
      } else {
        const data = await res.json()
        setVideos(data.videos || [])
      }
    } catch (err: any) { toast.error('خطأ: ' + (err.message || ''), { duration: 8000 }) }
    setLoading(false)
  }

  useEffect(() => { loadVideos() }, [filterGrade])

  /* (2026-ص2) حفظ ملاحظة الدرس + مسح الملاحظة بنص فاضي — الـ API بيحدد noteUpdatedAt لوحده */
  const saveLessonNote = async () => {
    if (!noteTarget) return
    setNoteSaving(true)
    try {
      const results = await Promise.all(noteTarget.ids.map(function (id) {
        return fetch('/api/videos/' + id, {
          method: 'PATCH',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ adminId: adminId, note: noteText }),
        })
      }))
      const failed = results.filter(function (r) { return !r.ok }).length
      if (failed > 0) { toast.error('اتحفظت بعض الأجزاء بس — جرب تاني', { duration: 6000 }) }
      else { toast.success(noteText.trim() ? 'تم حفظ الملاحظة — هتظهر للطلاب أول ما يفتحوا الدرس' : 'تم مسح الملاحظة') }
      setNoteTarget(null)
      loadVideos(false)
    } catch { toast.error('خطأ في حفظ الملاحظة — جرب تاني') }
    setNoteSaving(false)
  }

  // Upload using shared chunked upload utility
  const uploadFileWithProgress = async (file: File, category: string, onProgress: (pct: number) => void, statusMsg: (msg: string) => void): Promise<string> => {
    const result = await chunkedUpload(file, category, onProgress, statusMsg)
    return result.filePath
  }

  const handleSubmit = async () => {
    if (!formTitle.trim() || !formGrade) { toast.error('أدخل العنوان واختر الصف'); return }
    if (!formUrl && !formFile) { toast.error('أدخل رابط فيديو (يوتيوب أو أي موقع) أو ارفع ملف فيديو'); return }
    setSubmitting(true)
    setUploading(true)
    try {
      let videoPath = ''
      let videoType = ''
      let thumbnailPath = ''

      if (formFile) {
        setUploadStatus('جاري رفع الفيديو...')
        videoPath = await uploadFileWithProgress(formFile, 'videos', setUploadProgress, setUploadStatus)
        videoType = formFile.type
      }

      if (formThumbnail) {
        setUploadStatus('جاري رفع الصورة المصغرة...')
        setUploadProgress(0)
        thumbnailPath = await uploadFileWithProgress(formThumbnail, 'thumbnails', setUploadProgress, setUploadStatus)
      }

      setUploadStatus('جاري الحفظ...')
      const body: Record<string, string> = {
        title: formTitle.trim(),
        grade: formGrade,
        url: formUrl.trim(),
        price: formPrice.trim() || '0',
        adminId: adminId,
      }
      if (videoPath) { body.filePath = videoPath; body.fileType = videoType }
      if (thumbnailPath) { body.thumbnail = thumbnailPath }
      else if (formThumbnailUrl.trim()) { body.thumbnail = formThumbnailUrl.trim() }

      const res = await fetch('/api/videos', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(body),
      })

      if (res.ok) {
        toast.success('تم إضافة الفيديو بنجاح! سيظهر للصف ' + formGrade)
        setShowForm(false)
        setFormTitle(''); setFormUrl(''); setFormGrade(''); setFormPrice('')
        setFormFile(null); setFormThumbnail(null); setFormThumbnailUrl(''); setAutoThumbRef('')
        loadVideos(false)
        onStatsRefresh()
      } else {
        /* (و45) رسالة الخطأ الحقيقية بتوصل للمستر — مفيش «في مشكلة» من غير سبب */
        var errDetail = ''
        try { const d = await res.json(); errDetail = String(d.error || d.detail || '') } catch { errDetail = 'السيرفر رجّع كود ' + res.status }
        toast.error(errDetail ? 'الفيديو ما اتضافش: ' + errDetail : 'الفيديو ما اتضافش — حصلت مشكلة في السيرفر، حاول تاني', { duration: 10000 })
      }
    } catch (err: any) {
      var netMsg = String(err && err.message ? err.message : '')
      toast.error('الفيديو ما اتضافش — مشكلة اتصال بالسيرفر: ' + (netMsg || 'الشبكة مقطوعة'), { duration: 10000 })
    }
    setSubmitting(false)
    setUploading(false)
    setUploadProgress(0)
    setUploadStatus('')
  }

  const handleDelete = async (id: string) => {
    try {
      await fetch(`/api/videos/${id}?adminId=${encodeURIComponent(adminId)}`, { method: 'DELETE' })
      toast.success('تم حذف الفيديو')
      loadVideos(false)
      onStatsRefresh()
    } catch { toast.error('خطأ في الحذف') }
  }

  // ===== أدوات الجدولة القديمة (زي نظام الفيديوهات الأول بالظبط) =====
  const loadStudentsForSchedule = async (grade: string) => {
    try {
      var res = await fetch('/api/students?pageSize=200' + (grade ? '&grade=' + encodeURIComponent(grade) : ''))
      var data = await res.json()
      setAllStudents((data.students || []).filter(function(s: any) { return s.status === 'approved' || s.status === 'paid' }))
    } catch { setAllStudents([]) }
  }

  const loadExistingSchedule = async (videoId: string) => {
    try {
      var res = await fetch('/api/video-schedule?videoId=' + videoId)
      var data = await res.json()
      if (data.schedules && data.schedules.length > 0) {
        var sch = data.schedules[0]
        setScheduleStudents(sch.studentIds || [])
        setHiddenStudents(sch.hiddenStudentIds || [])
        if (sch.unlockAt) {
          var d = new Date(sch.unlockAt)
          var local = new Date(d.getTime() - d.getTimezoneOffset() * 60000)
          setScheduleUnlockAt(local.toISOString().slice(0, 16))
        } else {
          setScheduleUnlockAt('')
        }
      } else {
        setScheduleStudents([])
        setHiddenStudents([])
        setScheduleUnlockAt('')
      }
    } catch {}
  }

  const handleScheduleSave = async () => {
    if (!selectedVideoForSchedule) return
    if (!scheduleUnlockAt && scheduleStudents.length === 0 && hiddenStudents.length === 0) {
      toast.error('حدد وقت أو طلاب للجدولة أو الإخفاء')
      return
    }
    setScheduleSaving(true)
    try {
      var res = await fetch('/api/video-schedule', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          videoId: selectedVideoForSchedule.id,
          studentIds: scheduleStudents,
          unlockAt: scheduleUnlockAt ? new Date(scheduleUnlockAt).toISOString() : null,
          hiddenStudentIds: hiddenStudents,
        }),
      })
      if (res.ok) {
        toast.success('تم الحفظ - الجدولة والإخفاء')
        setScheduleOpen(false)
        setScheduleStudents([])
        setHiddenStudents([])
        setScheduleUnlockAt('')
      } else {
        toast.error('فشل الحفظ')
      }
    } catch { toast.error('خطأ في الاتصال') }
    setScheduleSaving(false)
  }

  const getYouTubeId = (url: string) => {
    /* (و45) دعم كل صيغ يوتيوب: watch?v= و youtu.be و shorts و live و embed */
    const match = url.match(/(?:youtu\.be\/|youtube\.com\/(?:watch\?v=|embed\/|v\/|shorts\/|live\/))([\w-]{11})/)
    return match ? match[1] : null
  }

  /* ===== (و45) الصورة المصغرة الأوتوماتيكية — طلب المستر =====
     يوتيوب → نفس صورة الفيديو من i.ytimg.com (hqdefault)
     ملف مرفوع → لقطة حقيقية من الفيديو نفسه (canvas عند ~1 ثانية أو 10% من المدة)
     والأدمن دايمًا يقدر يعمّل override بصورة من عنده */
  const applyAutoThumb = function (val: string) {
    setAutoThumbRef(val)
    setFormThumbnailUrl(val)
  }

  const handleVideoUrlChange = function (val: string) {
    setFormUrl(val)
    var ytId = getYouTubeId(val)
    var nextAuto = ytId ? 'https://i.ytimg.com/vi/' + ytId + '/hqdefault.jpg' : ''
    if (nextAuto) {
      applyAutoThumb(nextAuto)
    } else if (autoThumbRef && formThumbnailUrl === autoThumbRef) {
      /* اللينك بقي مش يوتيوب والصورة الحالية أوتوماتيك قديمة → نفرغها */
      applyAutoThumb('')
    }
  }

  /* لقطة من ملف الفيديو: بنحمّل أول ثانية (أو 10% من المدة) ونرسمها على canvas 640px */
  const captureVideoFrame = async function (file: File): Promise<string> {
    return new Promise(function (resolve) {
      var url = ''
      try { url = URL.createObjectURL(file) } catch (e) { resolve(''); return }
      var v = document.createElement('video')
      v.preload = 'metadata'; v.muted = true
      var settled = false
      var done = function (val: string) {
        if (settled) return
        settled = true
        try { URL.revokeObjectURL(url) } catch (e) {}
        resolve(val)
      }
      var timer = setTimeout(function () { done('') }, 10000)
      v.onloadedmetadata = function () {
        try {
          var t = isFinite(v.duration) && v.duration > 0 ? Math.min(Math.max(v.duration * 0.1, 0.5), 3) : 1
          v.onseeked = function () {
            try {
              var w = 640
              var ratio = (v.videoWidth && v.videoHeight) ? (v.videoHeight / v.videoWidth) : 0.5625
              var canvas = document.createElement('canvas')
              canvas.width = w
              canvas.height = Math.max(1, Math.round(w * ratio))
              var ctx = canvas.getContext('2d')
              if (!ctx) { clearTimeout(timer); done(''); return }
              ctx.drawImage(v, 0, 0, canvas.width, canvas.height)
              var dataUrl = canvas.toDataURL('image/jpeg', 0.82)
              clearTimeout(timer)
              done(dataUrl)
            } catch (e) { clearTimeout(timer); done('') }
          }
          v.currentTime = t
        } catch (e) { clearTimeout(timer); done('') }
      }
      v.onerror = function () { clearTimeout(timer); done('') }
      v.src = url
    })
  }

  const handleVideoFilePick = async function (f: File | null) {
    setFormFile(f)
    if (!f) return
    /* (و45) لقطة أوتوماتيكية من الفيديو نفسه — بترفع فورًا كصورة مصغرة */
    setThumbCapturing(true)
    try {
      var dataUrl = await captureVideoFrame(f)
      if (dataUrl) {
        var blob = await (await fetch(dataUrl)).blob()
        var asFile = new File([blob], 'video-thumb.jpg', { type: 'image/jpeg' })
        var up = await chunkedUpload(asFile, 'thumbnails')
        if (up && up.filePath) applyAutoThumb(up.filePath)
      }
    } catch (e) { /* اللقطة الأوتوماتيكية اختيارية — فشلها ما يمنعش إضافة الفيديو */ }
    setThumbCapturing(false)
  }

  return (
    <Card>
      <CardHeader className="pb-3">
        <div className="flex flex-col sm:flex-row items-start sm:items-center justify-between gap-3">
          <CardTitle className="text-lg flex items-center gap-2"><Film className="h-5 w-5 text-primary" />إدارة الفيديوهات</CardTitle>
          <div className="flex gap-2 items-center flex-wrap">
            <select value={filterGrade} onChange={(e) => setFilterGrade(e.target.value)} className="h-9 rounded-md border border-input bg-transparent px-3 text-sm">
              <option value="">كل الصفوف</option>
              {gradesList.map((g) => <option key={g.ar} value={g.ar}>{(g.emoji ? g.emoji + ' ' : '') + g.ar}</option>)}
            </select>
            <Button size="sm" onClick={() => setShowForm(!showForm)}><Plus className="h-4 w-4 ml-1" />إضافة فيديو</Button>
          </div>
        </div>
      </CardHeader>
      <CardContent className="space-y-4">
        {/* حماية الفيديوهات — الووترمارك الذكي + منظومة التذاكر */}
        <VideoProtectionSettings />

        {/* Add Video Form */}
        {showForm && (
          <div className="p-4 rounded-lg border bg-muted/30 space-y-3">
            <h4 className="font-semibold text-sm flex items-center gap-2"><Plus className="h-4 w-4" />إضافة فيديو جديد</h4>
            <div className="grid gap-3 sm:grid-cols-2">
              <div className="space-y-1.5">
                <Label className="text-xs">الصف الدراسي *</Label>
                <select value={formGrade} onChange={(e) => setFormGrade(e.target.value)} className="w-full h-9 rounded-md border border-input bg-transparent px-3 text-sm">
                  <option value="">اختر الصف</option>{gradesList.map((g) => <option key={g.ar} value={g.ar}>{(g.emoji ? g.emoji + ' ' : '') + g.ar}</option>)}
                </select>
              </div>
              <div className="space-y-1.5">
                <Label className="text-xs">عنوان الدرس *</Label>
                <Input value={formTitle} onChange={(e) => setFormTitle(e.target.value)} placeholder="مثال: الباب الأول - الكسور" />
              </div>
              <div className="space-y-1.5">
                <Label className="text-xs">السعر (ج.م) — اتركه فاضي للمجاني</Label>
                <Input value={formPrice} onChange={(e) => setFormPrice(e.target.value.replace(/[^0-9.]/g, ''))} placeholder="0" dir="ltr" type="number" min="0" step="0.01" />
              </div>
            </div>

            {/* YouTube URL */}
            <div className="space-y-1.5">
              <Label className="text-xs">رابط الفيديو — يوتيوب أو أي لينك من أي موقع (Cloudinary / Drive / Dropbox / mp4 مباشر…) — أو ارفع ملف فيديو. للتحكم في الجودات: ارفع على Cloudinary وهتلاقي قايمة جودات في المشغل</Label>
              <Input value={formUrl} onChange={(e) => handleVideoUrlChange(e.target.value)} placeholder="https://youtube.com/watch?v=… أو https://res.cloudinary.com/…/video/upload/v…/name.mp4" dir="ltr" />
              {getYouTubeId(formUrl) && (
                <div className="mt-2 w-40 aspect-video rounded-lg overflow-hidden border relative">
                  <Image src={`https://img.youtube.com/vi/${getYouTubeId(formUrl)}/mqdefault.jpg`} alt="thumbnail" fill className="object-cover" sizes="400px" unoptimized />
                </div>
              )}
            </div>

            {/* Video File Upload */}
            <div className="space-y-1.5">
              <Label className="text-xs">أو ارفع ملف فيديو</Label>
              <div className="flex items-center gap-2">
                <input ref={videoFileRef} type="file" accept="video/*" className="hidden" onChange={(e) => { handleVideoFilePick(e.target.files?.[0] || null) }} />
                <Button type="button" variant="outline" size="sm" onClick={() => videoFileRef.current?.click()} disabled={thumbCapturing}>
                  {thumbCapturing ? <Loader2 className="h-4 w-4 ml-1 animate-spin" /> : <Upload className="h-4 w-4 ml-1" />}{formFile ? formFile.name : 'اختر فيديو'}
                </Button>
                {formFile && <span className="text-xs text-muted-foreground">{(formFile.size / 1024 / 1024).toFixed(1)} MB</span>}
              </div>
              <p className="text-[10px] text-muted-foreground">لو الفيديو ملف مرفوع، هتاخد صورة مصغرة أوتوماتيك من وسط الفيديو نفسه — وتقدر تغيرها من خانة الصورة المصغرة لو عايز</p>
            </div>

            {/* Thumbnail Upload */}
            <div className="space-y-1.5">
              <Label className="text-xs">صورة مصغرة للفيديو (اختياري — بتتعمل أوتوماتيك لو سبتها فاضية)</Label>
              <div className="flex items-center gap-3">
                <input ref={thumbFileRef} type="file" accept="image/*" className="hidden" onChange={(e) => { setFormThumbnail(e.target.files?.[0] || null) }} />
                <Button type="button" variant="outline" size="sm" onClick={() => thumbFileRef.current?.click()}>
                  <PictureInPicture2 className="h-4 w-4 ml-1" />{formThumbnail ? formThumbnail.name : 'اختر صورة'}
                </Button>
                {formThumbnail && (
                  <div className="w-16 h-10 rounded border overflow-hidden relative">
                    <Image src={URL.createObjectURL(formThumbnail)} alt="thumb" fill className="object-cover" unoptimized />
                  </div>
                )}
              </div>
            </div>

            {/* Thumbnail URL */}
            <div className="space-y-1.5">
              <Label className="text-xs">أو رابط صورة مصغرة (اختياري — أوتوماتيك من اليوتيوب لو سبتها فاضي)</Label>
              <Input value={formThumbnailUrl} onChange={(e) => setFormThumbnailUrl(e.target.value)} placeholder="https://example.com/thumbnail.jpg" dir="ltr" />
              {formThumbnailUrl && (
                <div className="mt-2 w-40 aspect-video rounded-lg overflow-hidden border relative">
                  <Image src={formThumbnailUrl} alt="thumbnail" fill className="object-cover" sizes="400px" unoptimized />
                </div>
              )}
            </div>

            {/* Upload Progress */}
            {uploading && (
              <div className="space-y-1">
                <div className="flex items-center gap-2 text-xs text-muted-foreground">
                  <Loader2 className="h-3 w-3 animate-spin" />
                  {uploadStatus || 'جاري الرفع...'} {uploadProgress}%
                </div>
                <div className="h-2 bg-muted rounded-full overflow-hidden">
                  <div className="h-full bg-primary rounded-full transition-all duration-200" style={{ width: `${uploadProgress}%` }} />
                </div>
              </div>
            )}

            <div className="flex gap-2">
              <Button size="sm" onClick={handleSubmit} disabled={submitting || uploading}>
                {submitting || uploading ? <Loader2 className="h-4 w-4 animate-spin" /> : 'حفظ ونشر'}
              </Button>
              <Button size="sm" variant="outline" onClick={() => { setShowForm(false); setFormTitle(''); setFormUrl(''); setFormGrade(''); setFormFile(null); setFormThumbnail(null); setFormThumbnailUrl(''); setAutoThumbRef('') }}>إلغاء</Button>
            </div>
          </div>
        )}

        {/* Video List */}
        {loading ? <div className="flex justify-center py-10"><Loader2 className="h-6 w-6 animate-spin text-primary" /></div> : videos.length === 0 ? (
          <p className="text-center text-muted-foreground py-10 text-sm">لا توجد فيديوهات. أضف أول فيديو!</p>
        ) : (
          <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
            {videos.map((v) => {
              const ytId = getYouTubeId(v.url)
              const thumb = v.thumbnail || (ytId ? `https://img.youtube.com/vi/${ytId}/mqdefault.jpg` : null) || (v as any).thumb || null
              return (
                <div key={v.id} className="rounded-lg border bg-card overflow-hidden group">
                  <div className="relative aspect-video bg-black">
                    {thumb ? (
                      <Image src={thumb} alt={v.title} fill className="object-cover" sizes="200px" unoptimized />
                    ) : (
                      <div className="w-full h-full flex items-center justify-center"><Video className="h-8 w-8 text-white/30" /></div>
                    )}
                    <div className="absolute inset-0 bg-black/30 opacity-0 group-hover:opacity-100 transition-opacity flex items-center justify-center">
                      <PlayCircle className="h-10 w-10 text-white" />
                    </div>
                  </div>
                  <div className="p-3 space-y-1.5">
                    <p className="font-semibold text-sm truncate">{v.title}</p>
                    {/* (2026-ص2) بادج الملاحظة — الفيديو ده عليه ملاحظة للطلاب */}
                    {String((v as any).note || '').trim() && (
                      <Badge className="text-[10px] w-fit bg-sky-100 text-sky-700 dark:bg-sky-900/30 dark:text-sky-400">📝 عليه ملاحظة</Badge>
                    )}
                    <div className="flex items-center justify-between">
                    <Badge variant="outline" className="text-[10px]">{GRADE_SHORT_NAMES[v.grade] || v.grade}</Badge>
                      <div className="flex items-center gap-1">
                        {(v.filePath || (v as any).kind === 'file') && <Badge variant="secondary" className="text-[10px]">📎 ملف</Badge>}
                        {((v.url && !v.filePath) || (v as any).kind === 'youtube') && <Badge variant="secondary" className="text-[10px]">▶ YouTube</Badge>}
                      </div>
                    </div>
                    <p className="text-[10px] text-muted-foreground">{new Date(v.createdAt).toLocaleDateString('ar-EG')}</p>
                    <div className="flex items-center gap-1">
                      <Button size="sm" variant="ghost" className="flex-1 text-blue-600 hover:text-blue-700 hover:bg-blue-50 dark:hover:bg-blue-900/20 text-xs h-7" onClick={() => { setSelectedVideoForSchedule(v); setScheduleOpen(true); loadStudentsForSchedule(v.grade); loadExistingSchedule(v.id) }}>
                        <Clock className="h-3.5 w-3.5 mr-1" />جدولة
                      </Button>
                      {/* (2026-و29) جدولة المجموعات — كل مجموعة بميعادها والفيديو مخفي قبل الميعاد بدون عداد */}
                      <Button size="sm" variant="ghost" className="flex-1 text-teal-600 hover:text-teal-700 hover:bg-teal-50 dark:hover:bg-teal-900/20 text-xs h-7" onClick={() => { setSelectedVideoForGroups(v); setGroupScheduleOpen(true) }}>
                        <UsersRound className="h-3.5 w-3.5 mr-1" />المجموعات
                      </Button>
                      {/* (2026-ص2) ملاحظة الفيديو — بتظهر للطالب أول ما يفتحه */}
                      <Button size="sm" variant="ghost" className="flex-1 text-sky-600 hover:text-sky-700 hover:bg-sky-50 dark:hover:bg-sky-900/20 text-xs h-7" onClick={function () { setNoteTarget({ ids: [v.id], title: v.title }); setNoteText(String((v as any).note || '')) }}>
                        📝 ملاحظة
                      </Button>
                      <Button size="sm" variant="ghost" className="flex-1 text-destructive hover:text-destructive hover:bg-destructive/10 text-xs h-7" onClick={() => handleDelete(v.id)}>
                        <Trash2 className="h-3.5 w-3.5 mr-1" />حذف
                      </Button>
                    </div>
                  </div>
                </div>
              )
            })}
          </div>
        )}
      </CardContent>

      {/* Schedule popup - select students + unlock time (الجدولة القديمة زي ما كانت) */}
      {scheduleOpen && selectedVideoForSchedule && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/50" onClick={() => setScheduleOpen(false)}>
          <div className="bg-card border border-border rounded-xl p-5 shadow-2xl w-full max-w-lg max-h-[85vh] overflow-y-auto" onClick={function(e) { e.stopPropagation() }}>
            <div className="flex items-center justify-between mb-3">
              <div>
                <h3 className="font-bold text-sm">جدولة فيديو: {selectedVideoForSchedule.title}</h3>
                <p className="text-[10px] text-muted-foreground">حدد الطلاب اللي مش هتشوف الفيديو غير بعد الوقت ده</p>
              </div>
              <button type="button" onClick={() => setScheduleOpen(false)} className="text-muted-foreground hover:text-foreground">
                <X className="h-4 w-4" />
              </button>
            </div>

            {/* Unlock time */}
            <div className="mb-3">
              <Label className="text-xs font-semibold">وقت فتح الفيديو</Label>
              <Input
                type="datetime-local"
                value={scheduleUnlockAt}
                onChange={function(e) { setScheduleUnlockAt(e.target.value) }}
                className="mt-1"
              />
              <p className="text-[10px] text-muted-foreground mt-1">الطلاب المحددين هيشوفوا عداد تنازلي لحد الوقت ده</p>
            </div>

            {/* Select students for scheduling */}
            <div className="mb-3">
              <div className="flex items-center justify-between mb-2">
                <Label className="text-xs font-semibold">جدولة: الطلاب اللي هيشوفوا عداد ({scheduleStudents.length})</Label>
                <Button size="sm" variant="ghost" className="h-6 text-[10px]" onClick={() => { loadStudentsForSchedule(selectedVideoForSchedule.grade); loadExistingSchedule(selectedVideoForSchedule.id) }}>
                  تحميل + عرض الموجود
                </Button>
              </div>
              <div className="max-h-[150px] overflow-y-auto border rounded-md p-2 space-y-1">
                {allStudents.length === 0 ? (
                  <p className="text-[10px] text-muted-foreground text-center py-4">اضغط "تحميل" لعرض الطلاب</p>
                ) : (
                  allStudents.map(function(s) {
                    var isSelected = scheduleStudents.includes(s.id)
                    return (
                      <button
                        key={s.id}
                        type="button"
                        onClick={function() {
                          if (isSelected) { setScheduleStudents(scheduleStudents.filter(function(id) { return id !== s.id })) }
                          else { setScheduleStudents([...scheduleStudents, s.id]) }
                        }}
                        className={"w-full flex items-center gap-2 p-2 rounded-md text-xs transition-colors " + (isSelected ? 'bg-blue-50 dark:bg-blue-900/20 border border-blue-500/30' : 'bg-muted/30 hover:bg-muted/50')}
                      >
                        <div className={"h-4 w-4 rounded border-2 flex items-center justify-center " + (isSelected ? 'border-blue-500 bg-blue-500' : 'border-muted-foreground/30')}>
                          {isSelected && <Check className="h-3 w-3 text-white" />}
                        </div>
                        <span className="font-medium">{s.name}</span>
                      </button>
                    )
                  })
                )}
              </div>
            </div>

            {/* Hide video from students */}
            <div className="mb-3">
              <Label className="text-xs font-semibold text-red-600">إخفاء الفيديو عن طلاب ({hiddenStudents.length})</Label>
              <p className="text-[10px] text-muted-foreground mb-2">الطلاب دول مش هيشوفوا الفيديو خالص</p>
              <div className="max-h-[150px] overflow-y-auto border rounded-md p-2 space-y-1">
                {allStudents.length === 0 ? (
                  <p className="text-[10px] text-muted-foreground text-center py-4">اضغط "تحميل" فوق</p>
                ) : (
                  allStudents.map(function(s) {
                    var isHidden = hiddenStudents.includes(s.id)
                    return (
                      <button
                        key={'hide-' + s.id}
                        type="button"
                        onClick={function() {
                          if (isHidden) { setHiddenStudents(hiddenStudents.filter(function(id) { return id !== s.id })) }
                          else { setHiddenStudents([...hiddenStudents, s.id]) }
                        }}
                        className={"w-full flex items-center gap-2 p-2 rounded-md text-xs transition-colors " + (isHidden ? 'bg-red-50 dark:bg-red-900/20 border border-red-500/30' : 'bg-muted/30 hover:bg-muted/50')}
                      >
                        <div className={"h-4 w-4 rounded border-2 flex items-center justify-center " + (isHidden ? 'border-red-500 bg-red-500' : 'border-muted-foreground/30')}>
                          {isHidden && <Check className="h-3 w-3 text-white" />}
                        </div>
                        <span className="font-medium">{s.name}</span>
                      </button>
                    )
                  })
                )}
              </div>
            </div>

            <div className="flex gap-2">
              <Button onClick={handleScheduleSave} disabled={scheduleSaving} className="flex-1">
                {scheduleSaving ? <Loader2 className="h-4 w-4 animate-spin" /> : 'حفظ الجدولة'}
              </Button>
              <Button variant="outline" onClick={() => setScheduleOpen(false)}>إلغاء</Button>
            </div>
          </div>
        </div>
      )}


      {/* (2026-و29) نافذة جدولة المجموعات — كل مجموعة بميعادها، والفيديو مخفي قبل الميعاد بدون عداد */}
      {selectedVideoForGroups && (
        <VideoGroupScheduleDialog
          open={groupScheduleOpen}
          onOpenChange={setGroupScheduleOpen}
          videoId={selectedVideoForGroups.id}
          videoTitle={selectedVideoForGroups.title}
        />
      )}

      {/* (2026-ص2) نافذة ملاحظة الدرس — بتظهر للطالب أول ما يفتح الدرس */}
      {noteTarget && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/50" onClick={function () { if (!noteSaving) setNoteTarget(null) }}>
          <div className="bg-card border border-border rounded-xl p-5 shadow-2xl w-full max-w-lg" onClick={function (e) { e.stopPropagation() }}>
            <div className="flex items-center justify-between mb-1">
              <h3 className="font-bold text-sm flex items-center gap-2 flex-wrap">📝 ملاحظة على: <span className="text-primary">{noteTarget.title}</span></h3>
              <button type="button" onClick={function () { setNoteTarget(null) }} className="text-muted-foreground hover:text-foreground" aria-label="إغلاق">
                <X className="h-4 w-4" />
              </button>
            </div>
            <p className="text-[11px] text-muted-foreground mb-3">اكتب الملاحظة اللي عايزها — هتظهر للطالب أول ما يفتح الدرس ده في مودال «ملاحظة خد بالك» وزرار تمام. لو سبتها فاضية هتتمسح خالص</p>
            <Textarea
              value={noteText}
              onChange={function (e) { setNoteText(e.target.value) }}
              placeholder="مثال: ملاحظة خد بالك — الواجب بتاع الدرس ده لازم يتسلم قبل يوم الخميس..."
              rows={5}
              className="text-sm mb-3"
              aria-label="نص الملاحظة"
            />
            <div className="flex gap-2">
              <Button onClick={saveLessonNote} disabled={noteSaving} className="flex-1">
                {noteSaving ? <Loader2 className="h-4 w-4 animate-spin" /> : 'حفظ الملاحظة'}
              </Button>
              <Button variant="outline" disabled={noteSaving} onClick={function () { setNoteText('') }}>مسح النص</Button>
              <Button variant="ghost" disabled={noteSaving} onClick={function () { setNoteTarget(null) }}>إلغاء</Button>
            </div>
          </div>
        </div>
      )}
    </Card>
  )
}

/* ========== EXAM TRACKING PANEL ========== */
/* المعاينة الحية — زي ما الطالب هيشوف بالظبط (كسور وأسوس مُنسّقة بـ FractionText) */
function QuestionPreview({ question, options, correct, modelAnswer }: { question: string; options?: string[]; correct?: number; modelAnswer?: string }) {
  if (!question || !question.trim()) return null
  return (
    <div className="rounded-md border bg-background p-2">
      <p className="text-[9px] font-bold text-muted-foreground mb-1">👁️ المعاينة (زي ما الطالب هيشوفها):</p>
      <p className="text-sm" dir="ltr" style={{ textAlign: 'left' }}><FractionText text={question} /></p>
      {options && options.some((o) => o.trim()) && (
        <div className="mt-1.5 space-y-0.5">
          {options.map((o, oi2) => o.trim() ? (
            <p key={oi2} className={'text-xs ' + (correct === oi2 ? 'text-emerald-600 font-bold' : 'text-foreground/80')} dir="ltr" style={{ textAlign: 'left' }}>
              {String.fromCharCode(65 + oi2)}. <FractionText text={o} /> {correct === oi2 ? '✓' : ''}
            </p>
          ) : null)}
        </div>
      )}
      {modelAnswer !== undefined && modelAnswer.trim() && (
        <div className="mt-1.5">
          <p className="text-[9px] font-bold text-muted-foreground mb-0.5">الإجابة النموذجية:</p>
          <p className="text-xs text-foreground/90" dir="auto" style={{ textAlign: 'right' }}><FractionText text={modelAnswer} /></p>
        </div>
      )}
    </div>
  )
}

interface MCQQuestion {
  q: string
  options: string[]
  correct: number
  points: number
  type?: string
  modelAnswer?: string
}

/* ===== (2026-و25 نقل 25-b1) صف إعدادات الامتحان — تحت كل امتحان في قايمة التتبع =====
   سوتش الإجابات فوري (PATCH لحظي بـ toast) + دقائق الاختياري + موعد الظهور/إلغاؤه */
function ExamSettingsRow({ exam, adminId, onDone }: { exam: any; adminId: string; onDone?: () => void }) {
  var [showResult, setShowResult] = useState<boolean>(!!exam.showResult)
  var [minutes, setMinutes] = useState<string>(exam.timeLimitMin > 0 ? String(exam.timeLimitMin) : '')
  var [when, setWhen] = useState<string>(toLocalInputValue(exam.scheduledAt))
  var [busy, setBusy] = useState(false)
  var scheduledFuture = isScheduledFuture(exam.scheduledAt)
  /* (2026-و26) استهداف الطلاب — زي الفيديوهات بالظبط */
  var [targetOpen, setTargetOpen] = useState(false)
  var targetIds = parseTargetStudentIds(exam.targetStudentIds)
  /* (2026-و29) استهداف المجموعات — نفس النمط */
  var [groupTargetOpen, setGroupTargetOpen] = useState(false)
  var targetGids = parseTargetStudentIds(exam.targetGroupIds)
  var patch = async function (payload: Record<string, unknown>, okMsg: string) {
    setBusy(true)
    try {
      var res = await fetch('/api/exams/' + exam.id, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ adminId: adminId, ...payload }),
      })
      if (res.ok) { toast.success(okMsg); if (onDone) onDone() }
      else {
        var d: any = {}
        try { d = await res.json() } catch {}
        toast.error(d.error || 'فشل تحديث الإعدادات')
      }
    } catch { toast.error('خطأ في الاتصال') }
    setBusy(false)
  }

  /* (ر2 — طلب المستر) تغيير اسم الامتحان بعد النشر */
  var [renaming, setRenaming] = useState(false)
  var [nameVal, setNameVal] = useState('')
  var saveExamName = function () {
    var nv = nameVal.trim()
    if (!nv) { toast.error('اكتب الاسم الجديد الأول'); return }
    patch({ title: nv }, 'تم تغيير اسم الامتحان إلى «' + nv + '»')
    setNameVal(''); setRenaming(false)
  }

  return (
    <div className="mt-2 pt-2 border-t border-dashed space-y-2" onClick={function (e) { e.stopPropagation() }}>
      {/* (ر2 — طلب المستر) سطر تغيير اسم الامتحان */}
      <div className="flex items-center gap-1.5 flex-wrap">
        {!renaming ? (
          <Button type="button" size="sm" variant="outline" className="h-7 text-[10px] px-2"
            onClick={function () { setRenaming(true); setNameVal(exam.title || '') }}>
            📝 تغيير الاسم
          </Button>
        ) : (
          <>
            <Input value={nameVal} onChange={function (e) { setNameVal(e.target.value) }}
              placeholder={exam.title || ''} className="h-7 text-[11px] max-w-[240px]" />
            <Button type="button" size="sm" variant="outline" className="h-7 text-[10px] px-2"
              disabled={!nameVal.trim()} onClick={saveExamName}>حفظ الاسم</Button>
            <Button type="button" size="sm" variant="ghost" className="h-7 text-[10px] px-2"
              onClick={function () { setRenaming(false); setNameVal('') }}>إلغاء</Button>
          </>
        )}
      </div>
      {/* سوتش إظهار الإجابات — يكتب فورًا */}
      <div className="flex items-center justify-between gap-2">
        <div className="min-w-0">
          <p className="text-[11px] font-semibold">{showResult ? 'الإجابات ظاهرة للطلاب' : 'النتيجة عند المستر فقط'}</p>
          <p className="text-[9px] text-muted-foreground">{showResult ? 'الطالب يشوف درجة الاختياري وتفاصيل كل سؤال بعد التسليم' : 'افتح السوتش لو عايز الطالب يشوف الإجابات بعد التسليم'}</p>
        </div>
        <Switch
          checked={showResult}
          onCheckedChange={function (v) {
            setShowResult(v)
            patch({ showResult: v }, v ? 'الإجابات هتظهر للطلاب بعد التسليم' : 'الإجابات اتخفيت عن الطلاب')
          }}
          disabled={busy}
        />
      </div>
      {/* مدة الامتحان + موعد الظهور */}
      <div className="flex flex-wrap items-center gap-1.5">
        <Input type="number" min={0} placeholder="دقائق" value={minutes} onChange={function (e) { setMinutes(e.target.value) }} className="h-7 w-16 text-[11px]" dir="ltr" />
        <Button type="button" size="sm" variant="outline" className="h-7 text-[10px] px-2" disabled={busy} onClick={function () {
          var m = parseInt(minutes || '0', 10) || 0
          patch({ timeLimitMin: m }, m > 0 ? ('مدة الامتحان: ' + m + ' دقيقة') : 'اتلغى تقييد وقت الامتحان')
        }}>حفظ المدة</Button>
        <Input type="datetime-local" value={when} onChange={function (e) { setWhen(e.target.value) }} className="h-7 w-[185px] text-[11px]" dir="ltr" />
        <Button type="button" size="sm" variant="outline" className="h-7 text-[10px] px-2" disabled={busy || !when} onClick={function () {
          patch({ scheduledAt: new Date(when).toISOString() }, 'الامتحان هيظهر للطلاب في الموعد المحدد')
        }}>حفظ الموعد</Button>
        {scheduledFuture && (
          <Button type="button" size="sm" variant="ghost" className="h-7 text-[10px] px-2 text-destructive" disabled={busy} onClick={function () {
            setWhen('')
            patch({ scheduledAt: null }, 'اتلغت الجدولة — الامتحان ظاهر للطلاب فورًا')
          }}>إلغاء الجدولة</Button>
        )}
      </div>
      {scheduledFuture && (
        <Badge className="text-[9px] bg-blue-500 text-white">مجدول — يظهر {formatEgyptian(exam.scheduledAt)}</Badge>
      )}
      {/* (2026-و26) سطر 3: استهداف الطلاب — مين يشوف الامتحان (زي الفيديوهات) */}
      <div className="flex items-center gap-1.5 flex-wrap">
        <Badge variant={targetIds.length === 0 ? 'secondary' : 'default'} className="text-[9px] gap-1 cursor-pointer"
          onClick={function () { setTargetOpen(true) }}>
          👥 {targetIds.length === 0 ? 'ظاهر لكل الطلاب' : ('موجه لـ ' + targetIds.length + ' طالب')}
        </Badge>
        <Button type="button" variant="ghost" size="sm" className="h-7 text-[10px] px-2"
          onClick={function () { setTargetOpen(true) }}>
          تحديد الطلاب
        </Button>
        {/* (2026-و29) استهداف المجموعات — مجموعة السبت/التلات... مع ميعاد الظهور */}
        <Badge variant={targetGids.length === 0 ? 'secondary' : 'default'} className="text-[9px] gap-1 cursor-pointer bg-teal-600 text-white border-teal-600"
          onClick={function () { setGroupTargetOpen(true) }}>
          🧑‍🤝‍🧑 {targetGids.length === 0 ? 'كل المجموعات' : ('موجه لـ ' + targetGids.length + ' مجموعة')}
        </Badge>
        <Button type="button" variant="ghost" size="sm" className="h-7 text-[10px] px-2"
          onClick={function () { setGroupTargetOpen(true) }}>
          تحديد المجموعات
        </Button>
      </div>
      <StudentTargetPicker
        open={targetOpen}
        onOpenChange={setTargetOpen}
        apiPath="/api/exams"
        itemId={exam.id}
        initialIds={targetIds}
        itemTitle={exam.title}
        adminId={adminId}
        onSaved={function () { if (onDone) onDone() }}
      />
      <GroupTargetPicker
        open={groupTargetOpen}
        onOpenChange={setGroupTargetOpen}
        apiPath="/api/exams"
        itemId={exam.id}
        initialIds={targetGids}
        itemTitle={exam.title}
        adminId={adminId}
        onSaved={function () { if (onDone) onDone() }}
      />
    </div>
  )
}

function ExamTrackingPanel() {
  const gradesList = useGradesList()
  const currentAdmin = useAppStore(function (s) { return s.currentAdmin })
  const adminId = currentAdmin?.id || ''
  const [exams, setExams] = useState<Exam[]>([])
  const [selectedExam, setSelectedExam] = useState<string>('')
  const [results, setResults] = useState<ExamResult[]>([])
  const [notTaken, setNotTaken] = useState<any[]>([])
  const [loading, setLoading] = useState(true)
  const [showForm, setShowForm] = useState(false)
  const [formGrade, setFormGrade] = useState('')
  const [formTitle, setFormTitle] = useState('')
  const [formContent, setFormContent] = useState('')
  const [formFile, setFormFile] = useState<File | null>(null)
  const [formFilePath, setFormFilePath] = useState('')
  const [formFileType, setFormFileType] = useState('')
  const [formFileUrl, setFormFileUrl] = useState('')
  const [formPassScore, setFormPassScore] = useState(50)
  const [formQuestions, setFormQuestions] = useState<MCQQuestion[]>([])
  const [showQBuilder, setShowQBuilder] = useState(false)
  const [submitting, setSubmitting] = useState(false)
  const [uploading, setUploading] = useState(false)
  const [uploadStatusMsg, setUploadStatusMsg] = useState('')
  const [answerKeyFile, setAnswerKeyFile] = useState<File | null>(null)
  const [answerKeyPath, setAnswerKeyPath] = useState('')
  const [answerKeyType, setAnswerKeyType] = useState('')
  const [answerKeyUrl, setAnswerKeyUrl] = useState('')
  const [uploadingAnswerKey, setUploadingAnswerKey] = useState(false)
  const [thumbnailFile, setThumbnailFile] = useState<File | null>(null)
  const [thumbnailPath, setThumbnailPath] = useState('')
  const [thumbnailUrl, setThumbnailUrl] = useState('')
  /* نماذج الامتحان العشوائية (طلب المستر): استخراج أكتر من ملف لنفس الامتحان،
     كل نموذج مفصول لوحده — والطالب بيشوف نموذج واحد بس بيتحدد عشوائيًا
     ثابت لحسابه على السيرفر (في /api/exams لما الطلب يكون بstudentId) */
  const [examModels, setExamModels] = useState<Array<{ name: string; filePath: string; fileType: string; questions: any[] }>>([])
  /* (2026-و) طلب المستر: التوزيع مش إجباري يكون عشوائي — عشوائي 🎲 أو نموذج واحد ثابت للكل 📌 */
  const [modelMode, setModelMode] = useState<'random' | 'fixed'>('random')
  const [fixedModelName, setFixedModelName] = useState('')
  const [modelExtracting, setModelExtracting] = useState(false)
  /* (2026-و25 نقل 25-b1) إعدادات الامتحان عند الإنشاء: سوتش إظهار الإجابات
     (مطفأ افتراضيًا) + دقائق اختياري + datetime-local موعد الظهور */
  const [formShowResult, setFormShowResult] = useState(false)
  const [formTimeLimit, setFormTimeLimit] = useState('')
  const [formScheduledAt, setFormScheduledAt] = useState('')
  const fileRef = useRef<HTMLInputElement>(null)
  const answerKeyRef = useRef<HTMLInputElement>(null)
  const thumbnailRef = useRef<HTMLInputElement>(null)

  const loadExams = async () => {
    setLoading(true)
    try {
      // (2026-و25 نقل 25-b1) adminId معانا — الأدمن بيشوف الامتحانات المجدولة المستقبلية ببادج
      const res = await fetch('/api/exams?pageSize=100' + (adminId ? '&adminId=' + encodeURIComponent(adminId) : ''))
      if (!res.ok) {
        try { const errData = await res.json(); toast.error('خطأ في تحميل الامتحانات: ' + (errData.error || ''), { duration: 8000 }) } catch { toast.error('خطأ في السيرفر', { duration: 8000 }) }
      } else {
        const data = await res.json()
        setExams(data.exams || [])
      }
    } catch (err: any) { toast.error('خطأ: ' + (err.message || ''), { duration: 8000 }) }
    setLoading(false)
  }

  useEffect(() => { loadExams() }, [])

  const loadExamResults = async (examId: string) => {
    if (!examId) { setResults([]); setNotTaken([]); return }
    try {
      const res = await fetch(`/api/exam-results?examId=${examId}`)
      const data = await res.json()
      setResults(data.results || [])
      setNotTaken(data.notTaken || [])
    } catch { toast.error('خطأ في تحميل النتائج') }
  }

  const handleExamSelect = (examId: string) => {
    setSelectedExam(examId)
    loadExamResults(examId)
  }

  const handleAddExam = async () => {
    if (!formTitle.trim() || !formGrade) { toast.error('أدخل العنوان واختر الصف'); return }
    setSubmitting(true)
    try {
      // Use local variables to avoid React state batching issues
      let localFilePath = formFilePath || ''
      let localFileType = formFileType || ''
      let localAnswerKeyPath = answerKeyPath || ''
      let localAnswerKeyType = answerKeyType || ''
      let localThumbnailPath = thumbnailPath || ''

      // Upload question paper (URL fallback or file upload)
      if (!localFilePath && (formFile || formFileUrl.trim())) {
        if (formFileUrl.trim()) {
          localFilePath = formFileUrl.trim()
          localFileType = ''
          setFormFilePath(localFilePath)
          setFormFileType('')
        } else if (formFile) {
          setUploading(true)
          setUploadStatusMsg('جاري رفع نموذج الأسئلة...')
          try {
            const upData = await chunkedUpload(formFile, 'exams', undefined, (msg) => setUploadStatusMsg(msg))
            localFilePath = upData.filePath
            localFileType = upData.fileType
            setFormFilePath(upData.filePath)
            setFormFileType(upData.fileType)
          } catch (err: any) {
            toast.error(err.message || 'فشل رفع نموذج الأسئلة')
            setUploading(false); setUploadStatusMsg(''); setSubmitting(false); return
          }
          setUploading(false)
        }
      }
      // Upload answer key (URL fallback or file upload)
      if (!localAnswerKeyPath && (answerKeyFile || answerKeyUrl.trim())) {
        if (answerKeyUrl.trim()) {
          localAnswerKeyPath = answerKeyUrl.trim()
          localAnswerKeyType = ''
          setAnswerKeyPath(localAnswerKeyPath)
          setAnswerKeyType('')
        } else if (answerKeyFile) {
          setUploadingAnswerKey(true)
          setUploadStatusMsg('جاري رفع نموذج الإجابة...')
          try {
            const upData = await chunkedUpload(answerKeyFile, 'exams', undefined, (msg) => setUploadStatusMsg(msg))
            localAnswerKeyPath = upData.filePath
            localAnswerKeyType = upData.fileType
            setAnswerKeyPath(upData.filePath)
            setAnswerKeyType(upData.fileType)
          } catch (err: any) {
            toast.error(err.message || 'فشل رفع نموذج الإجابة')
            setUploadingAnswerKey(false); setUploadStatusMsg(''); setSubmitting(false); return
          }
          setUploadingAnswerKey(false)
        }
      }
      // Upload thumbnail (URL fallback or file upload)
      if (!localThumbnailPath && (thumbnailFile || thumbnailUrl.trim())) {
        if (thumbnailUrl.trim()) {
          localThumbnailPath = thumbnailUrl.trim()
          setThumbnailPath(localThumbnailPath)
        } else if (thumbnailFile) {
          setUploading(true)
          setUploadStatusMsg('جاري رفع الصورة المصغرة...')
          try {
            const upData = await chunkedUpload(thumbnailFile, 'exams', undefined, (msg) => setUploadStatusMsg(msg))
            localThumbnailPath = upData.filePath
            setThumbnailPath(upData.filePath)
          } catch (err: any) {
            toast.error(err.message || 'فشل رفع الصورة المصغرة')
            setUploading(false); setUploadStatusMsg(''); setSubmitting(false); return
          }
          setUploading(false)
        }
      }
      setUploadStatusMsg('')
      const body: Record<string, string> = { title: formTitle, grade: formGrade, content: formContent }
      if (localFilePath) { body.filePath = localFilePath; body.fileType = localFileType }
      if (localAnswerKeyPath) { body.answerKeyPath = localAnswerKeyPath; body.answerKeyType = localAnswerKeyType }
      if (localThumbnailPath) { body.thumbnail = localThumbnailPath }
      if (formQuestions.length > 0) { body.questions = JSON.stringify(formQuestions); body.passScore = String(formPassScore) }
      // نماذج الامتحان — مع طريقة التوزيع (عشوائي أو نموذج واحد ثابت للكل)
      if (examModels.length > 0) {
        body.models = JSON.stringify(examModels)
        body.modelMode = modelMode
        if (modelMode === 'fixed') { body.fixedModel = fixedModelName || examModels[0].name }
      }
      // (2026-و25 نقل 25-b1) إعدادات الامتحان الجديدة تتبعت مع الحفظ
      if (formShowResult) body.showResult = 'true'
      if (formTimeLimit && Number(formTimeLimit) > 0) body.timeLimitMin = String(Number(formTimeLimit))
      if (formScheduledAt) body.scheduledAt = new Date(formScheduledAt).toISOString()
      const res = await fetch('/api/exams', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) })
      if (res.ok) {
        toast.success('تم إضافة الامتحان'); setShowForm(false); setFormTitle(''); setFormContent(''); setFormGrade(''); setFormFile(null); setFormFilePath(''); setFormFileType(''); setFormFileUrl(''); setFormQuestions([]); setFormPassScore(50); setAnswerKeyFile(null); setAnswerKeyPath(''); setAnswerKeyType(''); setAnswerKeyUrl(''); setThumbnailFile(null); setThumbnailPath(''); setThumbnailUrl(''); setExamModels([]); setFormShowResult(false); setFormTimeLimit(''); setFormScheduledAt(''); loadExams()
      } else { try { const d = await res.json(); toast.error(d.error || 'خطأ', { duration: 8000 }) } catch { toast.error('خطأ في السيرفر - حاول تاني', { duration: 8000 }) } }
    } catch (err: any) { toast.error('خطأ في الاتصال: ' + (err.message || ''), { duration: 8000 }) }
    setSubmitting(false)
  }

  const handleDeleteExam = async (id: string) => {
    try { await fetch(`/api/exams/${id}`, { method: 'DELETE' }); toast.success('تم حذف الامتحان'); loadExams(); if (selectedExam === id) { setSelectedExam(''); setResults([]); setNotTaken([]) } } catch { toast.error('خطأ') }
  }
  /* استخراج نموذج جديد للامتحان (نماذج عشوائية — طلب المستر):
     نفس ملف الأسئلة المختار + نموذج الإجابة → رفع الملف + استخراج أسئلته
     → بيتضاف كنموذج مستقل (مفصول عن الباقي) وبعدين بنفضي الملف عشان
     المستر يختار ملف النموذج اللي بعده */
  const handleAIExtractModel = async () => {
    if (modelExtracting) return
    if (!formFile && !formFileUrl.trim()) { toast.error('ارفع ملف النموذج الأول أو حط رابط'); return }
    setModelExtracting(true)
    var savedName = ''
    try {
      var path = ''
      var type = ''
      if (formFile) {
        setUploading(true)
        setUploadStatusMsg('جاري رفع ملف النموذج...')
        const upData = await chunkedUpload(formFile, 'exams', undefined, (msg) => setUploadStatusMsg(msg))
        path = upData.filePath
        type = upData.fileType
        setUploading(false)
      } else if (formFileUrl.trim()) {
        path = formFileUrl.trim()
      }
      setUploadStatusMsg('جاري استخراج أسئلة النموذج بالذكاء الاصطناعي...')
      var fd = new FormData()
      if (formFile) { fd.append('file', formFile) }
      else if (formFileUrl.trim()) { fd.append('fileUrl', formFileUrl.trim()) }
      if (answerKeyFile) { fd.append('answerFile', answerKeyFile) }
      else if (answerKeyUrl.trim()) { fd.append('answerUrl', answerKeyUrl.trim()) }
      fd.append('type', 'exam')
      fd.append('grade', formGrade)
      var ctrl = new AbortController()
      var tmr = setTimeout(function () { ctrl.abort() }, 180000)
      var res = await fetch('/api/ai-extract', { method: 'POST', body: fd, signal: ctrl.signal })
      clearTimeout(tmr)
      var data = await res.json()
      if (res.ok && data.extracted && data.extracted.questions && data.extracted.questions.length > 0) {
        var extracted = data.extracted.questions.map(function (q: any) {
          if (isWritingQuestion(q)) {
            return { q: q.question || '', options: [] as string[], correct: -1, points: q.points || 5, type: 'writing', modelAnswer: q.modelAnswer || '', acceptedAnswers: q.acceptedAnswers || [] }
          }
          return { q: q.question || '', options: (q.options || ['','','','']).slice(0, 8), correct: q.correct || 0, points: q.points || 1, type: 'mcq', modelAnswer: q.modelAnswer || '' }
        })
        setExamModels(function (prev) {
          var letters = ['أ', 'ب', 'ج', 'د', 'هـ', 'و', 'ز', 'ح']
          var nm = 'النموذج ' + (letters[prev.length] || String(prev.length + 1))
          savedName = nm
          return prev.concat([{ name: nm, filePath: path, fileType: type, questions: extracted }])
        })
        /* نفضي الملف عشان النموذج اللي بعده يكون ملف مختلف */
        setFormFile(null); setFormFileUrl(''); setFormFilePath(''); setFormFileType('')
        if (fileRef.current) fileRef.current.value = ''
      } else { toast.error(data.error || 'لم يتم استخراج أسئلة — تأكد من وجود GEMINI_API_KEY في الإعدادات') }
    } catch (err: any) {
      if (err && err.name === 'AbortError') { toast.error('انتهت مهلة الاستخراج - حاول مرة أخرى') }
      else { toast.error('خطأ: ' + (err.message || '')) }
    }
    setUploading(false)
    setModelExtracting(false)
    setUploadStatusMsg('')
    if (savedName) toast.success('تم إضافة ' + savedName + ' — كل طالب هيشوف نموذج واحد بس عشوائي')
  }


  const avgScore = results.length > 0 ? (results.reduce((sum, r) => sum + r.score, 0) / results.length).toFixed(1) : '—'

  return (
    <Card>
      <CardHeader className="pb-3">
        <div className="flex flex-col sm:flex-row items-start sm:items-center justify-between gap-3">
          <CardTitle className="text-lg flex items-center gap-2"><Trophy className="h-5 w-5 text-primary" />تتبع الامتحانات</CardTitle>
          <Button size="sm" onClick={() => { setShowForm(!showForm); if (!showForm) { setExamModels([]); setModelMode('random'); setFixedModelName(''); setFormShowResult(false); setFormTimeLimit(''); setFormScheduledAt('') } }}><Plus className="h-4 w-4 ml-1" />إضافة امتحان</Button>
        </div>
      </CardHeader>
      <CardContent className="space-y-4">
        {showForm && (
          <div className="p-4 rounded-lg border bg-muted/30 space-y-3">
            <h4 className="font-semibold text-sm">إضافة امتحان جديد</h4>
            <div className="grid gap-3 sm:grid-cols-2">
              <div className="space-y-1.5"><Label className="text-xs">الصف</Label>
                <select value={formGrade} onChange={(e) => setFormGrade(e.target.value)} className="w-full h-9 rounded-md border border-input bg-transparent px-3 text-sm">
                  <option value="">اختر الصف</option>{gradesList.map((g) => <option key={g.ar} value={g.ar}>{(g.emoji ? g.emoji + ' ' : '') + g.ar}</option>)}
                </select>
              </div>
              <div className="space-y-1.5"><Label className="text-xs">العنوان</Label>
                <Input value={formTitle} onChange={(e) => setFormTitle(e.target.value)} placeholder="عنوان الامتحان" /></div>
            </div>
            <div className="space-y-1.5"><Label className="text-xs">المحتوى</Label>
              <Textarea value={formContent} onChange={(e) => setFormContent(e.target.value)} rows={3} /></div>
            <div className="space-y-1.5">
              <Label className="text-xs">نموذج الأسئلة (رفع ملف أو رابط) - يعرض للطلاب</Label>
              <div className="flex items-center gap-2">
                <input ref={fileRef} type="file" accept=".pdf,.doc,.docx,image/*" className="hidden" onChange={(e) => { setFormFile(e.target.files?.[0] || null); setFormFilePath(''); setFormFileUrl('') }} />
                <Button type="button" variant="outline" size="sm" onClick={() => fileRef.current?.click()}><Upload className="h-4 w-4 ml-1" />{formFile ? formFile.name : 'رفع ملف'}</Button>
                {formFile && <span className="text-xs text-muted-foreground">{(formFile.size / 1024 / 1024).toFixed(1)} MB</span>}
                {uploading && <Loader2 className="h-4 w-4 animate-spin text-primary" />}
              </div>
              <div className="flex items-center gap-2">
                <span className="text-[10px] text-muted-foreground shrink-0">أو رابط:</span>
                <Input placeholder="https://..." value={formFileUrl} onChange={(e) => { setFormFileUrl(e.target.value); if (e.target.value.trim()) { setFormFile(null); setFormFilePath('') } }} dir="ltr" className="h-8 text-xs" />
              </div>
            </div>
            <div className="space-y-1.5">
              <Label className="text-xs">نموذج الإجابة (رفع ملف أو رابط) - للتصحيح</Label>
              <div className="flex items-center gap-2">
                <input ref={answerKeyRef} type="file" accept=".pdf,.doc,.docx,image/*" className="hidden" onChange={(e) => { setAnswerKeyFile(e.target.files?.[0] || null); setAnswerKeyPath(''); setAnswerKeyUrl('') }} />
                <Button type="button" variant="outline" size="sm" onClick={() => answerKeyRef.current?.click()}><FileDown className="h-4 w-4 ml-1" />{answerKeyFile ? answerKeyFile.name : 'رفع ملف'}</Button>
                {answerKeyFile && <span className="text-xs text-muted-foreground">{(answerKeyFile.size / 1024 / 1024).toFixed(1)} MB</span>}
                {uploadingAnswerKey && <Loader2 className="h-4 w-4 animate-spin text-amber-500" />}
              </div>
              <div className="flex items-center gap-2">
                <span className="text-[10px] text-muted-foreground shrink-0">أو رابط:</span>
                <Input placeholder="https://..." value={answerKeyUrl} onChange={(e) => { setAnswerKeyUrl(e.target.value); if (e.target.value.trim()) { setAnswerKeyFile(null); setAnswerKeyPath('') } }} dir="ltr" className="h-8 text-xs" />
              </div>
            </div>
            <div className="space-y-1.5">
              <Label className="text-xs">صورة مصغرة (اختياري - رفع أو رابط)</Label>
              <div className="flex items-center gap-3">
                <input ref={thumbnailRef} type="file" accept="image/*" className="hidden" onChange={(e) => { setThumbnailFile(e.target.files?.[0] || null); setThumbnailPath(''); setThumbnailUrl('') }} />
                <Button type="button" variant="outline" size="sm" onClick={() => thumbnailRef.current?.click()}><PictureInPicture2 className="h-4 w-4 ml-1" />{thumbnailFile ? thumbnailFile.name : 'رفع صورة'}</Button>
                {thumbnailPath && <div className="w-12 h-8 rounded border overflow-hidden relative"><Image src={thumbnailPath} alt="thumb" fill className="object-cover" sizes="48px" unoptimized /></div>}
              </div>
              <div className="flex items-center gap-2">
                <span className="text-[10px] text-muted-foreground shrink-0">أو رابط:</span>
                <Input placeholder="https://..." value={thumbnailUrl} onChange={(e) => { setThumbnailUrl(e.target.value); if (e.target.value.trim()) { setThumbnailFile(null); setThumbnailPath('') } }} dir="ltr" className="h-8 text-xs" />
              </div>
            </div>
            {uploadStatusMsg && <p className="text-xs text-primary animate-pulse">{uploadStatusMsg}</p>}

            {/* MCQ Question Builder */}
            <div className="space-y-2">
              <div className="flex items-center justify-between">
                <Label className="text-xs">أسئلة الامتحان (اختياري + مقالي)</Label>
                <Button type="button" variant="ghost" size="sm" onClick={() => setShowQBuilder(!showQBuilder)}>
                  {showQBuilder ? 'إخفاء' : '+ إضافة أسئلة'}
                </Button>
              </div>
              {showQBuilder && (
                <div className="space-y-3 p-3 rounded-lg border bg-card">
                  <div className="flex items-center gap-3">
                    <Label className="text-xs shrink-0">درجة النجاح</Label>
                    <Input type="number" value={formPassScore} onChange={(e) => setFormPassScore(Number(e.target.value))} className="w-20 h-8 text-sm" min={0} max={100} />
                    <span className="text-xs text-muted-foreground">/ 100</span>
                    <span className="text-xs text-muted-foreground mr-auto">{formQuestions.length} سؤال | {formQuestions.reduce((s, q) => s + q.points, 0)} درجة</span>
                  </div>
                  {formQuestions.map((q, qi) => {
                    var qIsWriting = q.type === 'writing' || (!q.options || q.options.length === 0)
                    return (
                    <div key={qi} className={"p-3 rounded-lg border space-y-2 " + (qIsWriting ? 'bg-amber-500/5 border-amber-500/30' : 'bg-muted/30')}>
                      <div className="flex items-start gap-2">
                        <span className="text-xs font-bold text-primary mt-1.5">{qi + 1}</span>
                        <Input value={q.q} onChange={(e) => { const n = [...formQuestions]; n[qi] = { ...n[qi], q: e.target.value }; setFormQuestions(n) }} placeholder="نص السؤال" className="text-sm" />
                        <Button variant="ghost" size="sm" className="h-7 shrink-0 text-[10px] px-1.5" onClick={() => { const n = [...formQuestions]; if (qIsWriting) { n[qi] = { ...n[qi], type: 'mcq', options: ['', '', '', ''], correct: 0 } } else { n[qi] = { ...n[qi], type: 'writing', options: [], modelAnswer: '' } } setFormQuestions(n) }}>{qIsWriting ? 'اختياري' : 'مقالي'}</Button>
                        <Button variant="ghost" size="icon" className="h-7 w-7 shrink-0 text-destructive" onClick={() => setFormQuestions(formQuestions.filter((_, i) => i !== qi))}><Trash2 className="h-3.5 w-3.5" /></Button>
                      </div>
                      {/* المعاينة الحية — زي ما الطالب هيشوف بالظبط (كسور وأسوس مُنسّقة) */}
                      <div className="mr-6">
                        <QuestionPreview question={q.q} options={qIsWriting ? undefined : q.options} correct={qIsWriting ? undefined : q.correct} modelAnswer={q.modelAnswer} />
                      </div>
                      {qIsWriting ? (
                        <div className="mr-6 space-y-2">
                          <textarea
                            value={q.modelAnswer || ''}
                            onChange={(e) => { const n = [...formQuestions]; n[qi] = { ...n[qi], modelAnswer: e.target.value }; setFormQuestions(n) }}
                            placeholder="الإجابة النموذجية (التصحيح الذكي هيفهم معنى إجابة الطالب مش الحرف)..."
                            rows={3}
                            dir="auto"
                            className="w-full p-2 rounded-lg border border-input bg-background text-xs min-h-[60px]"
                          />
                          <Label className="text-xs flex items-center gap-1">الدرجة: <Input type="number" value={q.points} onChange={(e) => { const n = [...formQuestions]; n[qi] = { ...n[qi], points: Number(e.target.value) || 0 }; setFormQuestions(n) }} className="w-14 h-7 text-xs" min={1} /></Label>
                        </div>
                      ) : (
                        <>
                          {q.options.map((opt, oi) => (
                            <div key={oi} className="flex items-center gap-2 mr-6">
                              <button type="button" className={`w-5 h-5 rounded-full border-2 flex items-center justify-center text-[10px] transition-colors ${q.correct === oi ? 'border-primary bg-primary text-primary-foreground' : 'border-muted-foreground/30'}`}
                                onClick={() => { const n = [...formQuestions]; n[qi] = { ...n[qi], correct: oi }; setFormQuestions(n) }}>{["أ","ب","ت","ث"][oi]}</button>
                              <Input value={opt} onChange={(e) => { const n = [...formQuestions]; const newOpts = [...n[qi].options]; newOpts[oi] = e.target.value; n[qi] = { ...n[qi], options: newOpts }; setFormQuestions(n) }} placeholder={"الخيار " + ["أ","ب","ت","ث"][oi]} className="h-8 text-sm" />
                            </div>
                          ))}
                          <div className="flex gap-2 mr-6">
                            {q.options.length < 6 && <Button variant="ghost" size="sm" className="h-7 text-xs" onClick={() => { const n = [...formQuestions]; n[qi] = { ...n[qi], options: [...n[qi].options, ''] }; setFormQuestions(n) }}>+ خيار</Button>}
                            <Label className="text-xs mr-auto flex items-center gap-1">الدرجة: <Input type="number" value={q.points} onChange={(e) => { const n = [...formQuestions]; n[qi] = { ...n[qi], points: Number(e.target.value) || 0 }; setFormQuestions(n) }} className="w-14 h-7 text-xs" min={1} /></Label>
                          </div>
                        </>
                      )}
                    </div>
                    )
                  })}
                  <div className="flex gap-2">
                    <Button variant="outline" size="sm" className="flex-1" onClick={() => setFormQuestions([...formQuestions, { q: '', options: ['', '', '', ''], correct: 0, points: Math.max(1, Math.floor(100 / (formQuestions.length + 1))) }])}><Plus className="h-4 w-4 ml-1" />إضافة سؤال اختياري</Button>
                    <Button variant="outline" size="sm" className="flex-1 border-amber-500/50 text-amber-600 hover:bg-amber-500/10" onClick={() => setFormQuestions([...formQuestions, { q: '', options: [], correct: -1, points: 5, type: 'writing', modelAnswer: '' }])}><Plus className="h-4 w-4 ml-1" />إضافة سؤال مقالي</Button>
                  </div>
                </div>
              )}
            </div>

            {/* ===== (2026-و25 نقل 25-b1) إعدادات الامتحان عند الإنشاء ===== */}
            <div className="space-y-2.5 p-3 rounded-lg border border-blue-400/40 bg-blue-500/5">
              <div className="flex items-center gap-2">
                <Settings className="h-3.5 w-3.5 text-blue-500" />
                <Label className="text-sm font-semibold text-blue-600 dark:text-blue-400">إعدادات الامتحان</Label>
              </div>
              <div className="flex items-center justify-between gap-2">
                <div className="min-w-0">
                  <p className="text-[11px] font-semibold">إظهار الإجابات للطالب بعد التسليم</p>
                  <p className="text-[9px] text-muted-foreground">{formShowResult ? 'الطالب هيشوف درجة الاختياري وتفاصيل كل سؤال فورًا بعد التسليم' : 'مطفأ — النتيجة هتفضل عند المستر بس (افتراضي)'}</p>
                </div>
                <Switch checked={formShowResult} onCheckedChange={function (v) { setFormShowResult(v) }} />
              </div>
              <div className="grid gap-2 sm:grid-cols-2">
                <div className="space-y-1">
                  <Label className="text-[10px]">مدة الامتحان بالدقائق (اختياري)</Label>
                  <Input type="number" min={0} placeholder="بلا وقت" value={formTimeLimit} onChange={function (e) { setFormTimeLimit(e.target.value) }} className="h-8 text-xs" dir="ltr" />
                </div>
                <div className="space-y-1">
                  <Label className="text-[10px]">موعد ظهور الامتحان للطلاب (اختياري)</Label>
                  <div className="flex items-center gap-1.5">
                    <Input type="datetime-local" value={formScheduledAt} onChange={function (e) { setFormScheduledAt(e.target.value) }} className="h-8 text-xs" dir="ltr" />
                    {formScheduledAt && (
                      <Button type="button" variant="ghost" size="sm" className="h-8 px-1.5 text-destructive shrink-0" onClick={function () { setFormScheduledAt('') }}><X className="h-3.5 w-3.5" /></Button>
                    )}
                  </div>
                  {formScheduledAt && (
                    <p className="text-[9px] text-blue-600 dark:text-blue-400">مجدول — يظهر {formatEgyptian(formScheduledAt)}</p>
                  )}
                </div>
              </div>
            </div>

            {/* ===== النماذج العشوائية للامتحان (طلب المستر) ===== */}
            <div className="space-y-3 p-3 rounded-lg border border-dashed border-purple-400/50 bg-purple-500/5">
              <div className="flex items-center justify-between gap-2">
                <div>
                  <Label className="text-sm font-semibold text-purple-600 dark:text-purple-400">نماذج عشوائية للامتحان</Label>
                  <p className="text-[10px] text-muted-foreground mt-0.5">ارفع ملف النموذج فوق واعمل استخراج — كل نموذج بيتضاف مفصول لوحده، والطالب هيشوف نموذج واحد بس عشوائي (مرة أ ومرة ب)</p>
                </div>
                <Button type="button" size="sm" variant="outline" className="h-7 text-xs border-purple-500/50 text-purple-600 hover:bg-purple-500/10 shrink-0" onClick={handleAIExtractModel} disabled={modelExtracting || uploading || (!formFile && !formFileUrl.trim())}>
                  {modelExtracting ? <Loader2 className="h-3 w-3 ml-1 animate-spin" /> : <Sparkles className="h-3 w-3 ml-1" />}
                  استخراج نموذج جديد
                </Button>
              </div>
              {examModels.length === 0 ? (
                <p className="text-[11px] text-muted-foreground text-center py-1.5">مفيش نماذج لسه — لو ضفت نموذجين أو أكتر تقدر تختار العشوائية أو نموذج واحد ثابت</p>
              ) : (
                <div className="space-y-1.5">
                  {examModels.map((m, mi) => (
                    <div key={mi} className="flex items-center justify-between gap-2 p-2 rounded-lg border bg-background">
                      <div className="flex items-center gap-2 min-w-0">
                        <Badge className="bg-purple-500 text-white text-[10px] shrink-0">{m.name}</Badge>
                        <span className="text-[11px] text-muted-foreground truncate">{m.questions.length} سؤال {m.filePath ? '• الملف مرفوع ✓' : ''}</span>
                      </div>
                      <Button type="button" variant="ghost" size="icon" className="h-6 w-6 p-0 text-destructive shrink-0" onClick={() => { setExamModels(examModels.filter((_, i) => i !== mi)); if (fixedModelName === m.name) setFixedModelName('') }}><Trash2 className="h-3 w-3" /></Button>
                    </div>
                  ))}
                  {/* (2026-و) طريقة التوزيع: عشوائي أو نموذج واحد ثابت للكل */}
                  <div className="flex flex-wrap items-center gap-2 pt-1">
                    <span className="text-[11px] font-semibold shrink-0">طريقة التوزيع:</span>
                    <select value={modelMode} onChange={(e) => { setModelMode(e.target.value as 'random' | 'fixed'); if (e.target.value === 'random') setFixedModelName('') }} className="h-7 rounded-md border border-input bg-transparent px-2 text-[11px]">
                      <option value="random">🎲 عشوائي — كل طالب نموذج مختلف</option>
                      <option value="fixed">📌 نموذج واحد ثابت للكل</option>
                    </select>
                    {modelMode === 'fixed' && (
                      <select value={fixedModelName} onChange={(e) => setFixedModelName(e.target.value)} className="h-7 rounded-md border border-purple-500/50 bg-transparent px-2 text-[11px] text-purple-600 dark:text-purple-400">
                        <option value="">اختر النموذج الثابت…</option>
                        {examModels.map((m) => <option key={m.name} value={m.name}>{m.name}</option>)}
                      </select>
                    )}
                  </div>
                  <p className="text-[10px] text-purple-600 dark:text-purple-400 font-medium">
                    {modelMode === 'fixed'
                      ? '📌 كل الطلاب هيشوفوا ' + (fixedModelName || examModels[0].name) + ' بس (نموذج واحد ثابت للكل)'
                      : '✅ الامتحان هيبقى عشوائي: ' + examModels.length + ' نماذج — كل طالب هياخد واحد بس منهم'}
                  </p>
                </div>
              )}
            </div>

            <div className="flex gap-2">
              <Button size="sm" onClick={handleAddExam} disabled={submitting || uploading || uploadingAnswerKey}>{submitting || uploading || uploadingAnswerKey ? <Loader2 className="h-4 w-4 animate-spin" /> : 'حفظ'}</Button>
              <Button size="sm" variant="outline" onClick={() => setShowForm(false)}>إلغاء</Button>
            </div>
          </div>
        )}

        {loading ? (
          /* 2026-و24-c — skeleton بنفس شكل القايمة بدل السبينر (عرض تحميل بس) */
          <div className="grid gap-4 lg:grid-cols-3" aria-hidden="true">
            <div className="space-y-2 lg:col-span-1">
              {[0, 1, 2, 3, 4, 5].map(function (i) { return <Skeleton key={i} className="h-[68px] w-full" /> })}
            </div>
            <div className="space-y-3 lg:col-span-2">
              <Skeleton className="h-12 w-full" />
              <Skeleton className="h-16 w-full" />
              <Skeleton className="h-16 w-full" />
              <Skeleton className="h-16 w-full" />
            </div>
          </div>
        ) : (
          <div className="grid gap-4 lg:grid-cols-3">
            <div className="space-y-2 max-h-[500px] overflow-y-auto custom-scrollbar lg:col-span-1">
              <p className="text-xs font-medium text-muted-foreground mb-2">اختر امتحان لعرض النتائج</p>
              {exams.length === 0 ? <p className="text-xs text-muted-foreground text-center py-6">لا توجد امتحانات</p> : exams.map((exam) => (
                <div key={exam.id} className={`p-3 rounded-lg border cursor-pointer transition-colors hover:bg-muted/50 ${selectedExam === exam.id ? 'border-primary bg-primary/5' : 'bg-card'}`}
                  onClick={() => handleExamSelect(exam.id)}>
                  <div className="flex items-center justify-between gap-2">
                    <div className="min-w-0">
                      <p className="font-medium text-sm truncate">{exam.title}</p>
                      <p className="text-[10px] text-muted-foreground">{exam.grade}</p>
                      <div className="flex gap-1 mt-1 flex-wrap">
                        {(exam as any).thumbnail && <Badge variant="outline" className="text-[9px] border-purple-500/40 text-purple-600">صورة</Badge>}
                        {(exam as any).filePath && <Badge variant="outline" className="text-[9px] border-primary/40 text-primary">أسئلة</Badge>}
                        {(exam as any).answerKeyPath && <Badge variant="outline" className="text-[9px] border-amber-500/40 text-amber-600">إجابة</Badge>}
                        {(exam as any).questions && (exam as any).questions !== '' && <Badge variant="outline" className="text-[9px] border-emerald-500/40 text-emerald-600">MCQ</Badge>}
                        {(exam as any).models && ((exam as any).modelMode === 'fixed'
                          ? <Badge className="text-[9px] bg-amber-500 text-white">📌 نموذج ثابت</Badge>
                          : <Badge className="text-[9px] bg-purple-500 text-white">نماذج عشوائية</Badge>)}
                        {/* (2026-و25 نقل 25-b1) بادجات الإعدادات: إجابات ظاهرة / مؤقت / مجدول */}
                        {(exam as any).showResult ? <Badge className="text-[9px] bg-emerald-500 text-white">إجابات ظاهرة</Badge> : null}
                        {Number((exam as any).timeLimitMin) > 0 ? <Badge variant="outline" className="text-[9px] border-orange-500/40 text-orange-600">⏱ {(exam as any).timeLimitMin} د</Badge> : null}
                        {isScheduledFuture((exam as any).scheduledAt) ? <Badge className="text-[9px] bg-blue-500 text-white">مجدول — يظهر {formatEgyptian((exam as any).scheduledAt)}</Badge> : null}
                        {/* (2026-و26) بادج الاستهداف */}
                        {parseTargetStudentIds((exam as any).targetStudentIds).length > 0 && <Badge className="text-[9px] bg-teal-600 text-white">👥 موجه لـ {parseTargetStudentIds((exam as any).targetStudentIds).length} طالب</Badge>}
                      </div>
                    </div>
                    <Button size="icon" variant="ghost" className="h-7 w-7 text-muted-foreground hover:text-destructive shrink-0"
                      onClick={(e) => { e.stopPropagation(); handleDeleteExam(exam.id) }}><Trash2 className="h-3.5 w-3.5" /></Button>
                  </div>
                  {/* (2026-و25 نقل 25-b1) صف الإعدادات المضغوط — سوتش + دقائق + موعد */}
                  <ExamSettingsRow exam={exam} adminId={adminId} onDone={loadExams} />
                </div>
              ))}
            </div>
            <div className="lg:col-span-2 space-y-4">
              {!selectedExam ? (
                <div className="flex flex-col items-center justify-center py-16 text-center">
                  <FileText className="h-10 w-10 text-muted-foreground/30 mb-3" />
                  <p className="text-sm text-muted-foreground">اختر امتحان من القائمة لعرض النتائج</p>
                </div>
              ) : (
                <>
                  <div className="flex items-center gap-4 flex-wrap">
                    <div className="text-center px-4 py-2 rounded-lg bg-primary/10"><p className="text-lg font-bold text-primary">{results.length}</p><p className="text-[10px] text-muted-foreground">قدموا</p></div>
                    <div className="text-center px-4 py-2 rounded-lg bg-emerald-500/10"><p className="text-lg font-bold text-emerald-600 dark:text-emerald-400">{avgScore}</p><p className="text-[10px] text-muted-foreground">متوسط الدرجات</p></div>
                    <div className="text-center px-4 py-2 rounded-lg bg-red-500/10"><p className="text-lg font-bold text-red-600 dark:text-red-400">{notTaken.length}</p><p className="text-[10px] text-muted-foreground">لم يقدموا بعد</p></div>
                    {/* (2026-و24-c) زرار إعادة تصحيح كل تسليمات الامتحان بالذكاء الاصطناعي — على دفعات لحد ما تخلص */}
                    <RegradeAllButton
                      apiPath="/api/exams/regrade-all"
                      idKey="examId"
                      id={selectedExam}
                      onDone={function () { if (selectedExam) loadExamResults(selectedExam) }}
                    />
                  </div>
                  {results.length > 0 && (
                    <div className="space-y-2">
                      <p className="text-xs font-medium text-muted-foreground">الطلاب الذين قدموا الامتحان</p>
                      <div className="max-h-[200px] overflow-y-auto custom-scrollbar space-y-1">
                        {results.map((r) => (
                          <div key={r.id} className="flex items-center justify-between p-2 rounded-lg border bg-card text-sm">
                            <div className="min-w-0"><span className="font-medium">{r.student?.name || '—'}</span> <span className="text-[10px] text-muted-foreground" dir="ltr">{r.student?.phone || ''}</span></div>
                            <div className="flex items-center gap-2">
                              {(function () {
                                /* (2026-و22) بادج حكم الذكاء الاصطناعي لأسئلة الطالب المقالية —
                                   «بيتصحح…» المعلق / درجة مؤقتة راجعها / صح / غلط — بدل ما
                                   المستر يفتح كل نتيجة يعرف إيه اللي محتاج مراجعته */
                                var vb = writingVerdictBadgeForStudent((r as any).writingAnswers)
                                return vb ? (
                                  <span className={`shrink-0 text-[9px] font-bold px-1.5 py-0.5 rounded-full ${vb.cls}`}>{vb.text}</span>
                                ) : null
                              })()}
                              <span className={`font-bold ${r.score >= 50 ? 'text-emerald-600 dark:text-emerald-400' : 'text-red-600 dark:text-red-400'}`}>{r.score}/{r.maxScore}</span>
                              <span className="text-[10px] text-muted-foreground">{new Date(r.submittedAt).toLocaleDateString('ar-EG')}</span>
                              {/* (2026-و24-c) زرار فردي: إعادة تصحيح النتيجة دي بالذكاء الاصطناعي */}
                              <RegradeOneButton
                                kind="exam"
                                resultId={r.id}
                                onDone={function () { if (selectedExam) loadExamResults(selectedExam) }}
                              />
                            </div>
                          </div>
                        ))}
                      </div>
                    </div>
                  )}
                  {notTaken.length > 0 && (
                    <div className="space-y-2">
                      <p className="text-xs font-medium text-red-500">لم يقدموا الامتحان بعد</p>
                      <div className="max-h-[200px] overflow-y-auto custom-scrollbar space-y-1">
                        {notTaken.map((s) => (
                          <div key={s.id} className="flex items-center justify-between p-2 rounded-lg border border-red-200 dark:border-red-900/30 bg-red-50/50 dark:bg-red-900/10 text-sm">
                            <div><span className="font-medium">{s.name}</span> <span className="text-[10px] text-muted-foreground" dir="ltr">{s.phone}</span></div>
                            <UserX className="h-4 w-4 text-red-400" />
                          </div>
                        ))}
                      </div>
                    </div>
                  )}
                </>
              )}
            </div>
          </div>
        )}
      </CardContent>
    </Card>
  )
}

/* ========== GALLERY MANAGER ========== */
function GalleryManager() {
  var [images, setImages] = useState<GalleryImage[]>([])
  var [loading, setLoading] = useState(true)
  var [showForm, setShowForm] = useState(false)
  var [uploading, setUploading] = useState(false)
  var [saving, setSaving] = useState(false)
  var fileRef = useRef<HTMLInputElement>(null)
  var [imgUrl, setImgUrl] = useState('')
  var [imgOrder, setImgOrder] = useState('0')
  var [vidUrl, setVidUrl] = useState('')
  var [vidThumb, setVidThumb] = useState('')
  var [vidOrder, setVidOrder] = useState('0')

  var loadGallery = async function() {
    setLoading(true)
    try {
      var res = await fetch('/api/gallery')
      var data = await res.json()
      setImages(data.images || [])
    } catch { toast.error('خطأ في تحميل المعرض') }
    setLoading(false)
  }

  /* (و45) صورة مصغرة أوتوماتيكية للفيديو — يوتيوب من i.ytimg.com */
  var getYtThumb = function (url: string) {
    var yt = url.match(/(?:youtu\.be\/|youtube\.com\/(?:watch\?v=|embed\/|v\/|shorts\/|live\/))([\w-]{11})/)
    return yt ? 'https://i.ytimg.com/vi/' + yt[1] + '/hqdefault.jpg' : ''
  }

  useEffect(function() { loadGallery() }, [])

  var resetAll = function() {
    setImgUrl(''); setImgOrder('0')
    setVidUrl(''); setVidThumb(''); setVidOrder('0')
    setUploading(false); setSaving(false)
  }

  var handleImgUpload = async function(file: File) {
    setUploading(true)
    try {
      var upData = await chunkedUpload(file, 'gallery')
      await fetch('/api/gallery', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          title: file.name,
          filePath: upData.filePath,
          type: 'image',
          sortOrder: parseInt(imgOrder) || 0
        })
      })
      toast.success('تم رفع الصورة بنجاح')
      resetAll(); loadGallery()
    } catch (err: any) { toast.error(err.message || 'خطأ في رفع الصورة') }
    setUploading(false)
  }

  var handleImgLink = async function() {
    if (!imgUrl.trim()) { toast.error('الرجاء إدخال رابط الصورة'); return }
    setSaving(true)
    try {
      var res = await fetch('/api/gallery', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          title: 'صورة',
          filePath: imgUrl.trim(),
          type: 'image',
          sortOrder: parseInt(imgOrder) || 0
        })
      })
      if (res.ok) {
        toast.success('تم إضافة الصورة بنجاح')
        setImgUrl(''); loadGallery()
      } else { toast.error('خطأ في الإضافة') }
    } catch { toast.error('خطأ في الاتصال') }
    setSaving(false)
  }

  var handleVidAdd = async function() {
    if (!vidUrl.trim()) { toast.error('الرجاء إدخال رابط الفيديو'); return }
    setSaving(true)
    try {
      var body: any = {
        title: 'فيديو',
        videoUrl: vidUrl.trim(),
        type: 'video',
        sortOrder: parseInt(vidOrder) || 0
      }
      /* (و45) الصورة المصغرة: رابط يدوي ← أوتوماتيك من اليوتيوب (والسيرفر كمان بيتعامل مع الحالتين) */
      if (vidThumb.trim()) { body.thumbnail = vidThumb.trim() }
      var res = await fetch('/api/gallery', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(body)
      })
      if (res.ok) {
        toast.success('تم إضافة الفيديو بنجاح')
        setVidUrl(''); setVidThumb(''); loadGallery()
      } else {
        var gErr = ''
        try { var gData = await res.json(); gErr = String(gData.error || '') } catch { gErr = 'كود ' + res.status }
        toast.error('الفيديو ما اتضافش: ' + gErr)
      }
    } catch { toast.error('خطأ في الاتصال') }
    setSaving(false)
  }

  var handleDelete = async function(id: string) {
    try {
      await fetch('/api/gallery/' + id, { method: 'DELETE' })
      toast.success('تم الحذف')
      loadGallery()
    } catch { toast.error('خطأ') }
  }

  var getVideoThumb = function(url: string) {
    /* (و45) كل صيغ اليوتيوب زي الصفحة العامة */
    var yt = url.match(/(?:youtu\.be\/|youtube\.com\/(?:watch\?v=|embed\/|v\/|shorts\/|live\/))([\w-]{11})/)
    if (yt) return 'https://img.youtube.com/vi/' + yt[1] + '/mqdefault.jpg'
    return ''
  }

  return (
    <Card>
      <CardHeader className="pb-3">
        <div className="flex flex-col sm:flex-row items-start sm:items-center justify-between gap-3">
          <CardTitle className="text-lg flex items-center gap-2">
            <Camera className="h-5 w-5 text-primary" />
            المعرض | Gallery
          </CardTitle>
          <Button size="sm" onClick={function() { setShowForm(!showForm) }}>
            {showForm ? <X className="h-4 w-4 ml-1" /> : <Plus className="h-4 w-4 ml-1" />}
            {showForm ? 'إغلاق' : 'إضافة'}
          </Button>
        </div>
      </CardHeader>

      <CardContent className="space-y-6">
        {/* ===== ADD FORMS ===== */}
        {showForm && (
          <div className="space-y-4 p-4 rounded-xl border bg-muted/30">
            {/* === صورة === */}
            <div className="space-y-3 p-4 rounded-lg border bg-card">
              <h3 className="font-semibold text-sm flex items-center gap-2">
                <ImagePlus className="h-4 w-4 text-emerald-600" />
                إضافة صورة
              </h3>

              {/* رفع ملف */}
              <div className="space-y-1">
                <Label className="text-xs text-muted-foreground">رفع صورة من الجهاز</Label>
                <input ref={fileRef} type="file" accept="image/*" className="hidden" onChange={function(e) { var f = e.target.files?.[0]; if (f) handleImgUpload(f); e.target.value = '' }} />
                <Button variant="outline" size="sm" className="border-dashed w-full" onClick={function() { fileRef.current?.click() }} disabled={uploading}>
                  {uploading ? <Loader2 className="h-4 w-4 animate-spin ml-2" /> : <Upload className="h-4 w-4 ml-2" />}
                  {uploading ? 'جاري الرفع...' : 'اختر صورة للرفع'}
                </Button>
              </div>

              {/* فاصل */}
              <div className="flex items-center gap-3">
                <div className="flex-grow h-px bg-border" />
                <span className="text-[11px] text-muted-foreground">أو</span>
                <div className="flex-grow h-px bg-border" />
              </div>

              {/* لينك صورة + ترتيب */}
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                <div className="space-y-1 sm:col-span-2">
                  <Label className="text-xs text-muted-foreground">رابط الصورة</Label>
                  <Input placeholder="https://example.com/image.jpg" value={imgUrl} onChange={function(e) { setImgUrl(e.target.value) }} dir="ltr" />
                </div>
                <div className="space-y-1">
                  <Label className="text-xs text-muted-foreground">الترتيب</Label>
                  <Input type="number" placeholder="0" value={imgOrder} onChange={function(e) { setImgOrder(e.target.value) }} />
                </div>
              </div>

              <Button size="sm" onClick={handleImgLink} disabled={saving || !imgUrl.trim()}>
                {saving ? <Loader2 className="h-4 w-4 animate-spin ml-1" /> : <Plus className="h-4 w-4 ml-1" />}
                إضافة الصورة بالرابط
              </Button>
            </div>

            {/* === فيديو === */}
            <div className="space-y-3 p-4 rounded-lg border bg-card">
              <h3 className="font-semibold text-sm flex items-center gap-2">
                <PlayCircle className="h-4 w-4 text-blue-600" />
                إضافة فيديو
              </h3>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div className="space-y-1">
                  <Label className="text-xs text-muted-foreground">رابط الفيديو</Label>
                  <Input placeholder="https://youtube.com/watch?v=..." value={vidUrl} onChange={function(e) { setVidUrl(e.target.value) }} dir="ltr" />
                </div>
                <div className="space-y-1">
                  <Label className="text-xs text-muted-foreground">رابط صورة مصغرة (اختياري — أوتوماتيك من اليوتيوب لو سبتها فاضية)</Label>
                  <Input placeholder="https://example.com/thumb.jpg" value={vidThumb} onChange={function(e) { setVidThumb(e.target.value) }} dir="ltr" />
                  {vidUrl.trim() && !vidThumb.trim() && getYtThumb(vidUrl) && (
                    <div className="flex items-center gap-2 mt-1">
                      {/* eslint-disable-next-line @next/next/no-img-element */}
                      <img src={getYtThumb(vidUrl)} alt="الصورة المصغرة الأوتوماتيكية" className="h-12 w-20 object-cover rounded border border-border bg-white" />
                      <p className="text-[10px] text-muted-foreground">هتتحط أوتوماتيك من اليوتيوب لو مكتتبتش حاجة</p>
                    </div>
                  )}
                </div>
              </div>

              <div className="space-y-1 w-full sm:w-1/3">
                <Label className="text-xs text-muted-foreground">الترتيب</Label>
                <Input type="number" placeholder="0" value={vidOrder} onChange={function(e) { setVidOrder(e.target.value) }} />
                <p className="text-[10px] text-muted-foreground">كلما كان الرقم أصغر، كلما ظهر أولاً</p>
              </div>

              <Button size="sm" variant="outline" onClick={handleVidAdd} disabled={saving || !vidUrl.trim()}>
                {saving ? <Loader2 className="h-4 w-4 animate-spin ml-1" /> : <Plus className="h-4 w-4 ml-1" />}
                إضافة الفيديو
              </Button>
            </div>
          </div>
        )}

        {/* ===== GALLERY GRID ===== */}
        {loading ? (
          <div className="flex justify-center py-10">
            <Loader2 className="h-6 w-6 animate-spin text-primary" />
          </div>
        ) : images.length === 0 ? (
          <div className="flex flex-col items-center justify-center py-16 text-center">
            <Camera className="h-10 w-10 text-muted-foreground/30 mb-3" />
            <p className="text-sm text-muted-foreground">لا توجد صور أو فيديوهات بعد. اضغط &quot;إضافة&quot; للبدء!</p>
          </div>
        ) : (
          <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 gap-3 max-h-[500px] overflow-y-auto custom-scrollbar">
            {images.map(function(img) {
              var isVideo = img.type === 'video'
              var thumb = isVideo ? ((img as any).thumbnail || getVideoThumb(img.videoUrl) || img.filePath || '') : img.filePath
              var src = isVideo ? thumb : img.filePath
              return (
                <div key={img.id} className="relative group rounded-lg overflow-hidden border bg-card aspect-square">
                  {src ? (
                    <Image src={src} alt={img.title} fill className="object-cover" sizes="200px" unoptimized />
                  ) : (
                    <div className="w-full h-full flex items-center justify-center bg-muted">
                      <PlayCircle className="h-8 w-8 text-muted-foreground/30" />
                    </div>
                  )}
                  {isVideo && (
                    <div className="absolute inset-0 flex items-center justify-center pointer-events-none">
                      <div className="w-10 h-10 rounded-full bg-black/60 flex items-center justify-center">
                        <PlayCircle className="h-5 w-5 text-white" />
                      </div>
                    </div>
                  )}
                  <div className="absolute top-2 right-2 opacity-0 group-hover:opacity-100 transition-opacity">
                    <Badge variant="secondary" className="bg-black/50 text-white border-0 text-[10px] backdrop-blur-sm">
                      {isVideo ? 'فيديو' : 'صورة'}
                    </Badge>
                  </div>
                  <div className="absolute bottom-2 left-2 opacity-0 group-hover:opacity-100 transition-opacity">
                    <Badge variant="secondary" className="bg-black/50 text-white border-0 text-[10px] backdrop-blur-sm">
                      ترتيب: {img.sortOrder}
                    </Badge>
                  </div>
                  <div className="absolute inset-0 bg-black/50 opacity-0 group-hover:opacity-100 transition-opacity flex items-center justify-center">
                    <Button size="icon" variant="destructive" className="h-8 w-8" onClick={function() { handleDelete(img.id) }}>
                      <Trash2 className="h-4 w-4" />
                    </Button>
                  </div>
                </div>
              )
            })}
          </div>
        )}
      </CardContent>
    </Card>
  )
}

/* ========== MY STUDENTS PANEL (طلابي) ========== */
interface StudentAnalytics {
  id: string; name: string; phone: string; grade: string
  loginCount: number; lastLogin: string | null; createdAt: string
  watchedVideos: number; completedVideos: number; totalVideos: number
  avgWatchPercent: number
  examsTaken: number; examsPassed: number; totalExams: number
  avgExamScore: number; hwTaken: number; avgHwScore: number; activityScore: number
}

function MyStudentsPanel() {
  const gradesList = useGradesList()
  const [grade, setGrade] = useState('')
  const [students, setStudents] = useState<StudentAnalytics[]>([])
  const [summary, setSummary] = useState<any>(null)
  const [loading, setLoading] = useState(false)
  const [selectedStudent, setSelectedStudent] = useState<StudentAnalytics | null>(null)
  const [detail, setDetail] = useState<any>(null)
  const [loadingDetail, setLoadingDetail] = useState(false)
  /* 2026-و23 — خانة بحث الطلاب بالاسم أو الرقم — فلترة فورية من غير شبكة */
  const [search, setSearch] = useState('')
  const filteredStudents = search.trim()
    ? students.filter(function (s) {
        var q = search.trim().toLowerCase()
        return (s.name || '').toLowerCase().indexOf(q) !== -1 || (s.phone || '').indexOf(q) !== -1
      })
    : students

  const loadData = async () => {
    if (!grade) { setStudents([]); setSummary(null); return }
    setLoading(true)
    try {
      const res = await fetch(`/api/students/analytics?grade=${encodeURIComponent(grade)}`)
      const data = await res.json()
      setStudents(data.students || [])
      setSummary(data.gradeSummary)
    } catch { toast.error('خطأ في تحميل البيانات') }
    setLoading(false)
  }

  useEffect(() => { loadData() }, [grade])

  const loadDetail = async (studentId: string) => {
    setSelectedStudent(students.find(s => s.id === studentId) || null)
    setLoadingDetail(true)
    try {
      const res = await fetch(`/api/students/${studentId}/progress`)
      const data = await res.json()
      setDetail(data)
    } catch { toast.error('خطأ في تحميل التفاصيل') }
    setLoadingDetail(false)
  }

  const getActivityColor = (score: number) => {
    if (score >= 70) return 'text-emerald-600 dark:text-emerald-400'
    if (score >= 40) return 'text-amber-600 dark:text-amber-400'
    return 'text-rose-400'
  }

  const getActivityBg = (score: number) => {
    if (score >= 70) return 'bg-emerald-500/10'
    if (score >= 40) return 'bg-amber-500/10'
    return 'bg-red-500/10'
  }

  return (
    <div className="space-y-4">
      <Card>
        <CardHeader className="pb-3">
          <div className="flex flex-col sm:flex-row items-start sm:items-center justify-between gap-3">
            <CardTitle className="text-lg flex items-center gap-2"><BarChart3 className="h-5 w-5 text-primary" />طلابي | My Students</CardTitle>
            <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-2">
              <div className="relative">
                <Search className="absolute right-3 top-1/2 -translate-y-1/2 h-4 w-4 text-muted-foreground pointer-events-none" />
                <input
                  type="text"
                  value={search}
                  onChange={(e) => setSearch(e.target.value)}
                  placeholder="🔍 ابحث باسم الطالب أو رقمه..."
                  className="h-9 rounded-md border border-input bg-transparent pl-3 pr-9 text-sm min-w-[220px]"
                  aria-label="ابحث عن طالب بالاسم أو رقم الهاتف"
                />
              </div>
              <select value={grade} onChange={(e) => setGrade(e.target.value)} className="h-9 rounded-md border border-input bg-transparent px-3 text-sm min-w-[200px]">
                <option value="">اختر الصف لعرض التحليلات</option>
                {gradesList.map((g) => <option key={g.ar} value={g.ar}>{(g.emoji ? g.emoji + ' ' : '') + g.ar}</option>)}
              </select>
            </div>
          </div>
        </CardHeader>
        <CardContent>
          {!grade ? (
            <div className="flex flex-col items-center justify-center py-16 text-center">
              <BarChart3 className="h-10 w-10 text-muted-foreground/30 mb-3" />
              <p className="text-sm text-muted-foreground">اختر صفًا دراسيًا لعرض تحليلات الطلاب</p>
            </div>
          ) : loading ? (
            /* 2026-و24-c — skeleton شكل جدول الطلاب (6 صفوف) بدل السبينر — عرض تحميل بس */
            <div className="space-y-2" aria-hidden="true">
              <div className="grid grid-cols-6 gap-2 py-1">
                {[0, 1, 2, 3, 4, 5].map(function (i) { return <Skeleton key={'h' + i} className="h-3 w-full" /> })}
              </div>
              {[0, 1, 2, 3, 4, 5].map(function (i) { return <Skeleton key={i} className="h-10 w-full" /> })}
            </div>
          ) : students.length === 0 ? (
            <div className="flex flex-col items-center justify-center py-16 text-center">
              <Users className="h-10 w-10 text-muted-foreground/30 mb-3" />
              <p className="text-sm text-muted-foreground">لا يوجد طلاب مفعلون في هذا الصف</p>
            </div>
          ) : filteredStudents.length === 0 ? (
            <div className="flex flex-col items-center justify-center py-16 text-center">
              <Search className="h-10 w-10 text-muted-foreground/30 mb-3" />
              <p className="text-sm font-medium">مفيش طالب بالاسم أو الرقم «{search}»</p>
              <p className="text-xs text-muted-foreground mt-1">جرب جزء من الاسم أو الرقم</p>
            </div>
          ) : (
            <>
              {/* Grade Summary Cards */}
              {summary && (
                <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 mb-6">
                  <div className="text-center p-3 rounded-lg bg-primary/10"><p className="text-xl font-bold text-primary">{summary.totalStudents}</p><p className="text-[10px] text-muted-foreground">طلاب مفعلون</p></div>
                  <div className="text-center p-3 rounded-lg bg-emerald-500/10"><p className="text-xl font-bold text-emerald-600 dark:text-emerald-400">{summary.avgWatchPercent}%</p><p className="text-[10px] text-muted-foreground">متوسط المشاهدة</p></div>
                  <div className="text-center p-3 rounded-lg bg-amber-500/10"><p className="text-xl font-bold text-amber-600 dark:text-amber-400">{summary.avgExamScore}</p><p className="text-[10px] text-muted-foreground">متوسط الدرجات</p></div>
                  <div className="text-center p-3 rounded-lg bg-purple-500/10"><p className="text-xl font-bold text-purple-600 dark:text-purple-400">{summary.avgActivity}%</p><p className="text-[10px] text-muted-foreground">متوسط النشاط</p></div>
                </div>
              )}

              {/* Student Analytics Table */}
              <div className="overflow-x-auto">
                <table className="w-full text-sm">
                  <thead><tr className="border-b text-xs text-muted-foreground">
                    <th className="text-right py-2 px-2 font-medium">الطالب</th>
                    <th className="text-center py-2 px-1 font-medium">المشاهدة</th>
                    <th className="text-center py-2 px-1 font-medium">الامتحانات</th>
                    <th className="text-center py-2 px-1 font-medium">الدرجة</th>
                    <th className="text-center py-2 px-1 font-medium">الواجبات</th>
                    <th className="text-center py-2 px-1 font-medium">النشاط</th>
                    <th className="text-center py-2 px-1 font-medium">آخر دخول</th>
                    <th className="text-center py-2 px-1 font-medium">تفاصيل</th>
                  </tr></thead>
                  <tbody>
                    {filteredStudents.map((s) => (
                      <tr key={s.id} className="border-b hover:bg-muted/30 transition-colors cursor-pointer" onClick={() => loadDetail(s.id)}>
                        <td className="py-2.5 px-2">
                          <p className="font-medium text-xs truncate max-w-[150px]">{s.name}</p>
                          <p className="text-[10px] text-muted-foreground" dir="ltr">{s.phone}</p>
                        </td>
                        <td className="text-center py-2 px-1">
                          <div className={`text-xs font-bold ${s.avgWatchPercent >= 70 ? 'text-emerald-600' : s.avgWatchPercent >= 40 ? 'text-amber-600' : 'text-rose-400'}`}>{s.avgWatchPercent}%</div>
                          <p className="text-[9px] text-muted-foreground">{s.watchedVideos}/{s.totalVideos}</p>
                        </td>
                        <td className="text-center py-2 px-1">
                          <div className="text-xs font-medium">{s.examsTaken}/{s.totalExams}</div>
                          <p className={`text-[9px] ${s.examsPassed === s.examsTaken && s.examsTaken > 0 ? 'text-emerald-600' : 'text-muted-foreground'}`}>{s.examsPassed} شاطر</p>
                        </td>
                        <td className="text-center py-2 px-1">
                          <span className={`text-xs font-bold ${s.avgExamScore >= 50 ? 'text-teal-600' : s.avgExamScore > 0 ? 'text-rose-400' : 'text-muted-foreground'}`}>{s.avgExamScore || '—'}</span>
                        </td>
                        <td className="text-center py-2 px-1">
                          <div className="text-xs font-medium">{(s as any).hwTaken || 0}</div>
                          <p className="text-[9px] text-muted-foreground">{(s as any).avgHwScore || '—'}%</p>
                        </td>
                        <td className="text-center py-2 px-1">
                          <div className={`inline-flex items-center justify-center w-10 h-10 rounded-full text-xs font-bold ${getActivityColor(s.activityScore)} ${getActivityBg(s.activityScore)}`}>{s.activityScore}</div>
                        </td>
                        <td className="text-center py-2 px-1">
                          <span className="text-[10px] text-muted-foreground">{s.lastLogin ? new Date(s.lastLogin).toLocaleDateString('ar-EG') : 'لم يسجل'}</span>
                        </td>
                        <td className="text-center py-2 px-1">
                          <Button size="icon" variant="ghost" className="h-7 w-7" onClick={(e) => { e.stopPropagation(); loadDetail(s.id) }}><Eye className="h-3.5 w-3.5" /></Button>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </>
          )}
        </CardContent>
      </Card>

      {/* Student Detail Panel */}
      {selectedStudent && (
        <Card>
          <CardHeader className="pb-3">
            <div className="flex items-center justify-between">
              <CardTitle className="text-sm">تحليلات: {selectedStudent.name}</CardTitle>
              <Button size="sm" variant="ghost" onClick={() => { setSelectedStudent(null); setDetail(null) }}><X className="h-4 w-4" /></Button>
            </div>
          </CardHeader>
          <CardContent>
            {loadingDetail ? (
              <div className="flex justify-center py-8"><Loader2 className="h-6 w-6 animate-spin text-primary" /></div>
            ) : detail ? (
              <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
                <div className="text-center p-3 rounded-lg border"><p className="text-lg font-bold text-primary">{detail.summary?.totalVideosWatched || 0}</p><p className="text-[10px] text-muted-foreground">فيديوهات شاهدها</p></div>
                <div className="text-center p-3 rounded-lg border"><p className="text-lg font-bold text-emerald-600 dark:text-emerald-400">{detail.summary?.avgWatchPercent || 0}%</p><p className="text-[10px] text-muted-foreground">متوسط المشاهدة</p></div>
                <div className="text-center p-3 rounded-lg border"><p className="text-lg font-bold text-amber-600 dark:text-amber-400">{detail.summary?.avgExamScore || 0}</p><p className="text-[10px] text-muted-foreground">متوسط الدرجات</p></div>
                <div className="text-center p-3 rounded-lg border"><p className="text-lg font-bold text-violet-500 dark:text-violet-400">{detail.summary?.examsPassed || 0}/{detail.summary?.totalExamsTaken || 0}</p><p className="text-[10px] text-muted-foreground">شاطر/قدم</p></div>
                <div className="text-center p-3 rounded-lg border"><p className="text-lg font-bold text-sky-600 dark:text-sky-400">{detail.summary?.avgHwScore || 0}%</p><p className="text-[10px] text-muted-foreground">متوسط الواجبات</p></div>

                {/* Video Progress Detail */}
                {detail.videoProgress && detail.videoProgress.length > 0 && (
                  <div className="sm:col-span-2">
                    <h4 className="text-xs font-semibold mb-2 flex items-center gap-1"><Video className="h-3.5 w-3.5" />تقدم الفيديوهات</h4>
                    <div className="space-y-1.5 max-h-[200px] overflow-y-auto custom-scrollbar">
                      {detail.videoProgress.slice(0, 10).map((vp: any) => (
                        <div key={vp.id} className="flex items-center gap-2 p-1.5 rounded border bg-card">
                          <div className="min-w-0 flex-1">
                            <p className="text-[11px] font-medium truncate">{vp.videoTitle}</p>
                          </div>
                          <div className="shrink-0" style={{ minWidth: '50px' }}>
                            <span className={`text-[11px] font-bold ${vp.percent >= 90 ? 'text-emerald-600' : vp.percent >= 50 ? 'text-amber-600' : 'text-rose-400'}`}>{vp.percent}%</span>
                          </div>
                          <div className="h-1.5 w-16 bg-muted rounded-full shrink-0"><div className={`h-full rounded-full ${vp.percent >= 90 ? 'bg-emerald-500' : vp.percent >= 50 ? 'bg-amber-500' : 'bg-red-500'}`} style={{ width: `${vp.percent}%` }} /></div>
                        </div>
                      ))}
                    </div>
                  </div>
                )}

                {/* Exam Results Detail */}
                {detail.examResults && detail.examResults.length > 0 && (
                  <div className="sm:col-span-2">
                    <h4 className="text-xs font-semibold mb-2 flex items-center gap-1"><Trophy className="h-3.5 w-3.5 text-amber-500" />نتائج الامتحانات</h4>
                    <div className="space-y-1.5 max-h-[200px] overflow-y-auto custom-scrollbar">
                      {detail.examResults.map((er: any) => (
                        <div key={er.id} className="flex items-center justify-between p-1.5 rounded border bg-card">
                          <p className="text-[11px] font-medium truncate max-w-[200px]">{er.examTitle}</p>
                          <div className="flex items-center gap-2">
                            <span className={`text-xs font-bold ${er.passed ? 'text-emerald-600' : 'text-rose-400'}`}>{er.score}/{er.maxScore}</span>
                            <Badge variant={er.passed ? 'default' : 'destructive'} className="text-[9px] h-5">{er.passed ? 'شاطر' : 'عايز مراجعة على الدروس'}</Badge>
                            {/* (2026-و24-c) زرار فردي: إعادة تصحيح النتيجة دي بالذكاء الاصطناعي */}
                            <RegradeOneButton
                              kind="exam"
                              resultId={er.id}
                              onDone={function () { if (selectedStudent && selectedStudent.id) loadDetail(selectedStudent.id) }}
                            />
                          </div>
                        </div>
                      ))}
                    </div>
                  </div>
                )}

                {/* Homework Results Detail */}
                {detail.homeworkResults && detail.homeworkResults.length > 0 && (
                  <div className="sm:col-span-2">
                    <h4 className="text-xs font-semibold mb-2 flex items-center gap-1"><ClipboardList className="h-3.5 w-3.5 text-sky-500" />نتائج الواجبات</h4>
                    <div className="space-y-1.5 max-h-[200px] overflow-y-auto custom-scrollbar">
                      {detail.homeworkResults.map((hr: any) => (
                        <div key={hr.id} className="flex items-center justify-between p-1.5 rounded-lg border bg-card">
                          <p className="text-[11px] font-medium truncate max-w-[200px]">{hr.homeworkTitle}</p>
                          <div className="flex items-center gap-2">
                            <span className={`text-xs font-bold ${hr.passed ? 'text-teal-600' : 'text-amber-600'}`}>{hr.score}/{hr.maxScore}</span>
                            <Badge variant={hr.passed ? 'default' : 'secondary'} className="text-[9px] h-5">{hr.resultMessage}</Badge>
                            {/* (2026-و24-c) زرار فردي: إعادة تصحيح النتيجة دي بالذكاء الاصطناعي */}
                            <RegradeOneButton
                              kind="homework"
                              resultId={hr.id}
                              onDone={function () { if (selectedStudent && selectedStudent.id) loadDetail(selectedStudent.id) }}
                            />
                          </div>
                        </div>
                      ))}
                    </div>
                  </div>
                )}
              </div>
            ) : (
              <p className="text-center text-muted-foreground py-6 text-sm">مفيش بيانات</p>
            )}
          </CardContent>
        </Card>
      )}
    </div>
  )
}

/* ========== CONTENT MANAGER (for Homework & Announcements) ========== */
interface CMProps<T extends { id: string; grade: string; createdAt: string }> {
  title: string; apiPath: string; itemName: string
  fields: Record<string, { label: string; type: 'text' | 'textarea'; placeholder?: string }>
  renderTitle: (item: T) => string; renderSubtitle: (item: T) => string
  supportFileUpload?: boolean; fileCategory?: string; acceptedTypes?: string
  supportAnswerKey?: boolean; supportThumbnail?: boolean; supportMCQ?: boolean
  /* (2026-و24-c) لو متحددة: كل صف بياخد زرار «🔁 تصحيح الكل» — إعادة تصحيح كل
     التسليمات المخزنة للعنصر ده (واجب) بالذكاء الاصطناعي على دفعات */
  regradeAllKind?: 'homework' | 'exam'
  onRefresh: () => void
}

function ContentManager<T extends { id: string; grade: string; createdAt: string }>({ title, apiPath, itemName, fields, renderTitle, renderSubtitle, supportFileUpload, fileCategory, acceptedTypes, supportAnswerKey, supportThumbnail, supportMCQ, regradeAllKind, onRefresh }: CMProps<T>) {
  const gradesList = useGradesList()
  const currentAdmin = useAppStore(function (s) { return s.currentAdmin })
  const adminId = currentAdmin?.id || ''
  const isHomeworkManager = apiPath === '/api/homework'
  const [items, setItems] = useState<T[]>([])
  const [loading, setLoading] = useState(true)
  const [showForm, setShowForm] = useState(false)
  const [formGrade, setFormGrade] = useState('')
  const [formValues, setFormValues] = useState<Record<string, string>>({})
  const [mcqQuestions, setMcqQuestions] = useState<Array<any>>([])
  const [formFile, setFormFile] = useState<File | null>(null)
  const [formFilePath, setFormFilePath] = useState('')
  const [formFileUrl, setFormFileUrl] = useState('')
  const [answerKeyFile, setAnswerKeyFile] = useState<File | null>(null)
  const [answerKeyPath, setAnswerKeyPath] = useState('')
  const [answerKeyUrl, setAnswerKeyUrl] = useState('')
  const [thumbnailFile, setThumbnailFile] = useState<File | null>(null)
  const [thumbnailPath, setThumbnailPath] = useState('')
  const [thumbnailUrl, setThumbnailUrl] = useState('')
  const [submitting, setSubmitting] = useState(false)
  const [uploading, setUploading] = useState(false)
  const [uploadMsg, setUploadMsg] = useState('')
  const [aiExtracting, setAiExtracting] = useState(false)
  const [filterGrade, setFilterGrade] = useState('')
  /* (2026-و25 نقل 25-b1) جدولة ظهور الواجب: في الإضافة + محرر موعد لكل عنصر */
  const [formScheduledAt, setFormScheduledAt] = useState('')
  const [schedEditId, setSchedEditId] = useState<string | null>(null)
  /* (ر2 — طلب المستر) تغيير اسم الواجب بعد النشر */
  const [nameEditId, setNameEditId] = useState<string | null>(null)
  const [nameEditVal, setNameEditVal] = useState('')
  const [nameSaving, setNameSaving] = useState(false)
  const [schedValue, setSchedValue] = useState('')
  const [schedBusy, setSchedBusy] = useState(false)
  /* (2026-و26) استهداف الطلاب للواجب — زي الفيديوهات بالظبط */
  const [targetEditId, setTargetEditId] = useState<string | null>(null)
  /* (2026-و29) منتقي المجموعات للواجبات */
  const [groupEditId, setGroupEditId] = useState<string | null>(null)
  const fileRef = useRef<HTMLInputElement>(null)
  const answerKeyRef = useRef<HTMLInputElement>(null)
  const thumbnailRef = useRef<HTMLInputElement>(null)

  const loadItems = async (showLoader = true) => {
    if (showLoader) setLoading(true)
    try {
      const params = new URLSearchParams({ pageSize: '100' })
      if (filterGrade) params.set('grade', filterGrade)
      // (2026-و25 نقل 25-b1) adminId — الأدمن بيشوف المجدول المستقبلي ببادج
      if (isHomeworkManager && adminId) params.set('adminId', adminId)
      const res = await fetch(`${apiPath}?${params}`)
      if (!res.ok) {
        try { const errData = await res.json(); toast.error('خطأ في تحميل: ' + (errData.error || ''), { description: apiPath, duration: 8000 }) } catch { toast.error('خطأ في السيرفر', { description: apiPath, duration: 8000 }) }
      } else {
        const data = await res.json()
        setItems(data[itemName] || [])
      }
    } catch (err: any) { toast.error('خطأ في تحميل البيانات: ' + (err.message || ''), { description: apiPath, duration: 6000 }) }
    setLoading(false)
  }

  useEffect(() => { loadItems() }, [apiPath, itemName, filterGrade])

  const handleFileUpload = async (localPath: { val: string }, localType: { val: string }): Promise<boolean> => {
    // URL fallback: if URL is provided, use it directly instead of uploading
    if (formFileUrl.trim()) {
      localPath.val = formFileUrl.trim()
      localType.val = ''
      setFormFilePath(localPath.val)
      return true
    }
    if (!formFile || !fileCategory) return true
    setUploading(true)
    setUploadMsg('جاري رفع نموذج الأسئلة...')
    try {
      const data = await chunkedUpload(formFile, fileCategory, undefined, (msg) => setUploadMsg(msg))
      localPath.val = data.filePath
      localType.val = data.fileType
      setFormFilePath(data.filePath)
      return true
    } catch (err: any) {
      toast.error(err.message || 'خطأ في رفع الملف')
      return false
    } finally {
      setUploading(false)
      setUploadMsg('')
    }
  }

  const handleAnswerKeyUpload = async (localPath: { val: string }, localType: { val: string }): Promise<boolean> => {
    // URL fallback
    if (answerKeyUrl.trim()) {
      localPath.val = answerKeyUrl.trim()
      localType.val = ''
      setAnswerKeyPath(localPath.val)
      return true
    }
    if (!answerKeyFile || !fileCategory) return true
    setUploading(true)
    setUploadMsg('جاري رفع نموذج الإجابة...')
    try {
      const data = await chunkedUpload(answerKeyFile, fileCategory, undefined, (msg) => setUploadMsg(msg))
      localPath.val = data.filePath
      localType.val = data.fileType
      setAnswerKeyPath(data.filePath)
      return true
    } catch (err: any) {
      toast.error(err.message || 'خطأ في رفع نموذج الإجابة')
      return false
    } finally {
      setUploading(false)
      setUploadMsg('')
    }
  }

  const handleThumbnailUpload = async (localPath: { val: string }): Promise<boolean> => {
    // URL fallback
    if (thumbnailUrl.trim()) {
      localPath.val = thumbnailUrl.trim()
      setThumbnailPath(localPath.val)
      return true
    }
    if (!thumbnailFile || !fileCategory) return true
    setUploading(true)
    setUploadMsg('جاري رفع الصورة المصغرة...')
    try {
      const data = await chunkedUpload(thumbnailFile, fileCategory, undefined, (msg) => setUploadMsg(msg))
      localPath.val = data.filePath
      setThumbnailPath(data.filePath)
      return true
    } catch (err: any) {
      toast.error(err.message || 'خطأ في رفع الصورة المصغرة')
      return false
    } finally {
      setUploading(false)
      setUploadMsg('')
    }
  }

  const handleAIExtract = async () => {
    if (aiExtracting) return
    setAiExtracting(true)
    setUploadMsg('جاري استخراج الأسئلة بالذكاء الاصطناعي...')
    try {
      var fd = new FormData()
      if (formFile) { fd.append('file', formFile) }
      else if (formFileUrl.trim()) { fd.append('fileUrl', formFileUrl.trim()) }
      else { toast.error('ارفع ملف الأسئلة أولاً أو حط رابط'); setAiExtracting(false); setUploadMsg(''); return }
      var ctrl = new AbortController()
      var tmr = setTimeout(function() { ctrl.abort() }, 60000)
      var res = await fetch('/api/ai/extract-questions', { method: 'POST', body: fd, signal: ctrl.signal })
      clearTimeout(tmr)
      var data = await res.json()
      var rawQuestions = (data.questions || (data.extracted && data.extracted.questions) || [])
      if (res.ok && rawQuestions.length > 0) {
        var extracted = rawQuestions.map(function(q: any) {
          /* (و45) تصنيف موحّد: سؤال له اختيارات (نص أو صور/رسومات) = اختياري دايمًا */
          var isWriting = isWritingQuestion(q)
          if (isWriting) {
            return { type: 'writing', question: q.question || '', options: [], correct: -1, points: q.points || 5, modelAnswer: q.modelAnswer || '' }
          }
          return { type: 'mcq', question: q.question || '', options: (q.options || ['','','','']).slice(0, 8), correct: q.correct || 0, points: q.points || 1 }
        })
        setMcqQuestions(extracted)
        var wCount = extracted.filter(function(q: any) { return q.type === 'writing' }).length
        var okMsg = 'تم استخراج ' + extracted.length + ' سؤال بنجاح!'
        if (wCount > 0) okMsg += ' (منهم ' + wCount + ' مقالي)'
        toast.success(okMsg)
      } else { toast.error(data.error || 'لم يتم استخراج أسئلة') }
    } catch (err: any) {
      if (err && err.name === 'AbortError') { toast.error('انتهت مهلة الاستخراج') }
      else { toast.error('خطأ: ' + (err.message || '')) }
    }
    setAiExtracting(false)
    setUploadMsg('')
  }

  const handleSubmit = async () => {
    const titleVal = formValues['title']
    if (!titleVal?.trim()) { toast.error('أدخل العنوان'); return }
    if (!formGrade) { toast.error('اختر الصف'); return }
    setSubmitting(true)
    try {
      // Use local refs to avoid React state batching issues
      const filePathRef = { val: formFilePath || '' }
      const fileTypeRef = { val: formFile?.type || '' }
      const answerKeyPathRef = { val: answerKeyPath || '' }
      const answerKeyTypeRef = { val: '' }
      const thumbnailPathRef = { val: thumbnailPath || '' }

      // Upload question paper
      if (supportFileUpload && !filePathRef.val && (formFile || formFileUrl.trim())) {
        const ok = await handleFileUpload(filePathRef, fileTypeRef)
        if (!ok) { setSubmitting(false); return }
      }
      // Upload answer key
      if (supportAnswerKey && !answerKeyPathRef.val && (answerKeyFile || answerKeyUrl.trim())) {
        const ok = await handleAnswerKeyUpload(answerKeyPathRef, answerKeyTypeRef)
        if (!ok) { setSubmitting(false); return }
      }
      // Upload thumbnail
      if (supportThumbnail && !thumbnailPathRef.val && (thumbnailFile || thumbnailUrl.trim())) {
        const ok = await handleThumbnailUpload(thumbnailPathRef)
        if (!ok) { setSubmitting(false); return }
      }
      const body: Record<string, string> = { ...formValues, grade: formGrade }
      if (filePathRef.val) { body.filePath = filePathRef.val; body.fileType = fileTypeRef.val }
      if (answerKeyPathRef.val) { body.answerKeyPath = answerKeyPathRef.val; body.answerKeyType = answerKeyTypeRef.val }
      if (thumbnailPathRef.val) { body.thumbnail = thumbnailPathRef.val }
      if (supportMCQ && mcqQuestions.length > 0) { body.questions = JSON.stringify(mcqQuestions) }
      // (2026-و25 نقل 25-b1) موعد ظهور الواجب
      if (isHomeworkManager && formScheduledAt) body.scheduledAt = new Date(formScheduledAt).toISOString()
      const res = await fetch(apiPath, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) })
      if (res.ok) {
        toast.success('تم الإضافة بنجاح'); setShowForm(false); setFormValues({}); setFormGrade(''); setFormFile(null); setFormFilePath(''); setFormFileUrl(''); setAnswerKeyFile(null); setAnswerKeyPath(''); setAnswerKeyUrl(''); setThumbnailFile(null); setThumbnailPath(''); setThumbnailUrl(''); setMcqQuestions([]); loadItems(false); onRefresh()
      } else { try { const d = await res.json(); toast.error(d.error || 'خطأ', { duration: 8000 }) } catch { toast.error('خطأ في السيرفر - حاول تاني', { duration: 8000 }) } }
    } catch (err: any) { toast.error('خطأ في الاتصال: ' + (err.message || ''), { duration: 8000 }) }
    setSubmitting(false)
  }

  const handleDelete = async (id: string) => {
    try { await fetch(`${apiPath}/${id}`, { method: 'DELETE' }); toast.success('تم الحذف'); loadItems(false); onRefresh() } catch { toast.error('خطأ') }
  }

  /* (2026-و25 نقل 25-b1) حفظ/إلغاء موعد ظهور واجب موجود — PATCH /api/homework/[id] */
  const patchSchedule = async (id: string, value: string | null) => {
    setSchedBusy(true)
    try {
      const res = await fetch(`${apiPath}/${id}`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ adminId, scheduledAt: value }),
      })
      if (res.ok) {
        toast.success(value ? 'الواجب هيظهر للطلاب في الموعد المحدد' : 'اتلغت الجدولة — الواجب ظاهر للطلاب فورًا')
        setSchedEditId(null); setSchedValue('')
        loadItems(false)
      } else {
        var d: any = {}
        try { d = await res.json() } catch {}
        toast.error(d.error || 'فشل حفظ الموعد')
      }
    } catch { toast.error('خطأ في الاتصال') }
    setSchedBusy(false)
  }

  /* (ر2 — طلب المستر) PATCH تغيير اسم الواجب — نفس تحقق الأدمن */
  const patchHwTitle = async function (id: string, title: string) {
    setNameSaving(true)
    try {
      var res = await fetch(`${apiPath}/${id}`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ adminId, title }),
      })
      if (res.ok) {
        toast.success('تم تغيير اسم الواجب إلى «' + title + '»')
        setNameEditId(null); setNameEditVal('')
        loadItems(false)
      } else {
        var dT: any = {}
        try { dT = await res.json() } catch {}
        toast.error(dT.error || 'خطأ في تغيير الاسم')
      }
    } catch { toast.error('خطأ في الاتصال') }
    setNameSaving(false)
  }

  return (
    <Card>
      <CardHeader className="pb-3">
        <div className="flex flex-col sm:flex-row items-start sm:items-center justify-between gap-3">
          <CardTitle className="text-lg">{title}</CardTitle>
          <div className="flex gap-2 items-center flex-wrap">
            <select value={filterGrade} onChange={(e) => setFilterGrade(e.target.value)} className="h-9 rounded-md border border-input bg-transparent px-3 text-sm">
              <option value="">كل الصفوف</option>
              {gradesList.map((g) => <option key={g.ar} value={g.ar}>{(g.emoji ? g.emoji + ' ' : '') + g.ar}</option>)}
            </select>
            <Button size="sm" onClick={() => setShowForm(!showForm)}><Plus className="h-4 w-4 ml-1" />إضافة</Button>
          </div>
        </div>
      </CardHeader>
      <CardContent className="space-y-4">
        {showForm && (
          <div className="p-4 rounded-lg border bg-muted/30 space-y-3">
            <h4 className="font-semibold text-sm">إضافة جديد</h4>
            <div className="space-y-1.5">
              <Label className="text-xs">الصف الدراسي</Label>
              <select value={formGrade} onChange={(e) => setFormGrade(e.target.value)} className="w-full h-9 rounded-md border border-input bg-transparent px-3 text-sm">
                <option value="">اختر الصف</option>{gradesList.map((g) => <option key={g.ar} value={g.ar}>{(g.emoji ? g.emoji + ' ' : '') + g.ar}</option>)}
              </select>
            </div>
            {Object.entries(fields).map(([key, field]) => (
              <div key={key} className="space-y-1.5">
                <Label className="text-xs">{field.label}</Label>
                {field.type === 'textarea' ? (
                  <Textarea placeholder={field.placeholder} value={formValues[key] || ''} onChange={(e) => setFormValues({ ...formValues, [key]: e.target.value })} rows={4} />
                ) : (
                  <Input placeholder={field.placeholder} value={formValues[key] || ''} onChange={(e) => setFormValues({ ...formValues, [key]: e.target.value })} dir={key === 'url' ? 'ltr' : 'rtl'} />
                )}
              </div>
            ))}
            {/* (2026-و25 نقل 25-b1) موعد ظهور الواجب في الإضافة */}
            {isHomeworkManager && (
              <div className="space-y-1.5 p-2.5 rounded-lg border border-blue-400/40 bg-blue-500/5">
                <Label className="text-xs flex items-center gap-1.5"><CalendarClock className="h-3.5 w-3.5 text-blue-500" />موعد ظهور الواجب للطلاب (اختياري — فاضي = يظهر فورًا)</Label>
                <div className="flex items-center gap-1.5">
                  <Input type="datetime-local" value={formScheduledAt} onChange={(e) => setFormScheduledAt(e.target.value)} className="h-8 text-xs" dir="ltr" />
                  {formScheduledAt && (
                    <Button type="button" variant="ghost" size="sm" className="h-8 px-1.5 text-destructive shrink-0" onClick={() => setFormScheduledAt('')}><X className="h-3.5 w-3.5" /></Button>
                  )}
                </div>
                {formScheduledAt && <p className="text-[9px] text-blue-600 dark:text-blue-400">مجدول — يظهر {formatEgyptian(formScheduledAt)}</p>}
              </div>
            )}
            {supportFileUpload && (
              <div className="space-y-1.5">
                <Label className="text-xs">نموذج الأسئلة (رفع ملف أو رابط)</Label>
                <div className="flex items-center gap-2">
                  <input ref={fileRef} type="file" accept={acceptedTypes} className="hidden" onChange={(e) => { setFormFile(e.target.files?.[0] || null); setFormFilePath(''); setFormFileUrl('') }} />
                  <Button type="button" variant="outline" size="sm" onClick={() => fileRef.current?.click()}><Upload className="h-4 w-4 ml-1" />{formFile ? formFile.name : 'رفع ملف'}</Button>
                  {formFile && <span className="text-xs text-muted-foreground">{(formFile.size / 1024 / 1024).toFixed(1)} MB</span>}
                  {uploading && <Loader2 className="h-4 w-4 animate-spin text-primary" />}
                </div>
                <div className="flex items-center gap-2">
                  <span className="text-[10px] text-muted-foreground shrink-0">أو رابط:</span>
                  <Input placeholder="https://..." value={formFileUrl} onChange={(e) => { setFormFileUrl(e.target.value); if (e.target.value.trim()) { setFormFile(null); setFormFilePath('') } }} dir="ltr" className="h-8 text-xs" />
                </div>
              </div>
            )}
            {supportAnswerKey && (
              <div className="space-y-1.5">
                <Label className="text-xs">نموذج الإجابة (رفع ملف أو رابط)</Label>
                <div className="flex items-center gap-2">
                  <input ref={answerKeyRef} type="file" accept={acceptedTypes} className="hidden" onChange={(e) => { setAnswerKeyFile(e.target.files?.[0] || null); setAnswerKeyPath(''); setAnswerKeyUrl('') }} />
                  <Button type="button" variant="outline" size="sm" onClick={() => answerKeyRef.current?.click()}><FileDown className="h-4 w-4 ml-1" />{answerKeyFile ? answerKeyFile.name : 'رفع ملف'}</Button>
                  {answerKeyFile && <span className="text-xs text-muted-foreground">{(answerKeyFile.size / 1024 / 1024).toFixed(1)} MB</span>}
                </div>
                <div className="flex items-center gap-2">
                  <span className="text-[10px] text-muted-foreground shrink-0">أو رابط:</span>
                  <Input placeholder="https://..." value={answerKeyUrl} onChange={(e) => { setAnswerKeyUrl(e.target.value); if (e.target.value.trim()) { setAnswerKeyFile(null); setAnswerKeyPath('') } }} dir="ltr" className="h-8 text-xs" />
                </div>
              </div>
            )}
            {supportThumbnail && (
              <div className="space-y-1.5">
                <Label className="text-xs">صورة مصغرة (اختياري - رفع أو رابط)</Label>
                <div className="flex items-center gap-3">
                  <input ref={thumbnailRef} type="file" accept="image/*" className="hidden" onChange={(e) => { setThumbnailFile(e.target.files?.[0] || null); setThumbnailPath(''); setThumbnailUrl('') }} />
                  <Button type="button" variant="outline" size="sm" onClick={() => thumbnailRef.current?.click()}><PictureInPicture2 className="h-4 w-4 ml-1" />{thumbnailFile ? thumbnailFile.name : 'رفع صورة'}</Button>
                  {thumbnailFile && <span className="text-xs text-muted-foreground">{(thumbnailFile.size / 1024).toFixed(0)} KB</span>}
                  {thumbnailPath && <div className="w-12 h-8 rounded border overflow-hidden relative"><Image src={thumbnailPath} alt="thumb" fill className="object-cover" sizes="48px" unoptimized /></div>}
                </div>
                <div className="flex items-center gap-2">
                  <span className="text-[10px] text-muted-foreground shrink-0">أو رابط:</span>
                  <Input placeholder="https://..." value={thumbnailUrl} onChange={(e) => { setThumbnailUrl(e.target.value); if (e.target.value.trim()) { setThumbnailFile(null); setThumbnailPath('') } }} dir="ltr" className="h-8 text-xs" />
                </div>
              </div>
            )}
            {supportMCQ && (
              <div className="space-y-3 p-3 rounded-lg border border-primary/30 bg-primary/5">
                <div className="flex items-center justify-between">
                  <Label className="text-sm font-semibold text-primary">أسئلة الواجب/الامتحان (اختياري + مقالي)</Label>
                  <div className="flex gap-1">
                    <Button type="button" size="sm" variant="outline" className="h-7 text-xs" onClick={function() {
                      setMcqQuestions([...mcqQuestions, { type: 'mcq', question: '', options: ['', '', '', ''], correct: 0, points: 1 }])
                    }}><Plus className="h-3 w-3 ml-1" />إضافة سؤال اختياري</Button>
                    <Button type="button" size="sm" variant="outline" className="h-7 text-xs border-amber-500/50 text-amber-600 hover:bg-amber-500/10" onClick={function() {
                      setMcqQuestions([...mcqQuestions, { type: 'writing', question: '', options: [], correct: -1, points: 5, modelAnswer: '' }])
                    }}><Plus className="h-3 w-3 ml-1" />إضافة سؤال مقالي</Button>
                    <Button type="button" size="sm" variant="outline" className="h-7 text-xs border-purple-500/50 text-purple-600 hover:bg-purple-500/10" onClick={handleAIExtract} disabled={aiExtracting || (!formFile && !formFileUrl.trim())}>
                      {aiExtracting ? <Loader2 className="h-3 w-3 ml-1 animate-spin" /> : <Sparkles className="h-3 w-3 ml-1" />}
                      استخراج بالذكاء الاصطناعي
                    </Button>
                  </div>
                </div>
                {mcqQuestions.length === 0 && <p className="text-[11px] text-muted-foreground text-center py-2">اضغط "إضافة سؤال" لإضافة أسئلة متعددة</p>}
                {mcqQuestions.map(function(q, qi) {
                  var qType = q.type === 'writing' || (!q.options || q.options.length === 0) ? 'writing' : 'mcq'
                  return (
                    <div key={qi} className={"space-y-2 p-3 rounded-lg border bg-background " + (qType === 'writing' ? 'border-amber-500/30' : '')}>
                      <div className="flex items-center justify-between">
                        <div className="flex items-center gap-2">
                          <span className="text-xs font-medium">سؤال {qi + 1}</span>
                          <Badge variant="outline" className={"text-[9px] " + (qType === 'mcq' ? 'border-blue-500/40 text-blue-600' : 'border-amber-500/40 text-amber-600')}>{qType === 'mcq' ? 'اختياري' : 'مقالي'}</Badge>
                        </div>
                        <div className="flex items-center gap-1">
                          <Button type="button" size="sm" variant="ghost" className="h-6 text-[10px] px-1.5" onClick={function() { var updated = [...mcqQuestions]; if (qType === 'writing') { updated[qi] = { ...updated[qi], type: 'mcq', options: ['', '', '', ''], correct: 0, points: 1 } } else { updated[qi] = { ...updated[qi], type: 'writing', options: [], correct: -1, points: 5 } } setMcqQuestions(updated) }}>{qType === 'mcq' ? 'حوّله مقالي' : 'حوّله اختياري'}</Button>
                          <Button type="button" size="sm" variant="ghost" className="h-6 w-6 p-0 text-destructive" onClick={function() { setMcqQuestions(mcqQuestions.filter(function(_, i) { return i !== qi })) }}><X className="h-3 w-3" /></Button>
                        </div>
                      </div>
                      <Input placeholder="اكتب السؤال هنا..." value={q.question} onChange={function(e) { var updated = [...mcqQuestions]; updated[qi] = { ...updated[qi], question: e.target.value }; setMcqQuestions(updated) }} className="text-sm" />
                      {/* المعاينة الحية — زي ما الطالب هيشوف بالظبط (كسور وأسوس مُنسّقة) */}
                      <QuestionPreview question={q.question} options={qType === 'writing' ? undefined : q.options} correct={qType === 'writing' ? undefined : q.correct} modelAnswer={q.modelAnswer} />
                      {qType === 'writing' ? (
                        <div className="space-y-2">
                          <textarea
                            value={q.modelAnswer || ''}
                            onChange={function(e) { var updated = [...mcqQuestions]; updated[qi] = { ...updated[qi], modelAnswer: e.target.value }; setMcqQuestions(updated) }}
                            placeholder="الإجابة النموذجية (التصحيح الذكي هيصحح على أساسها ويفهم معنى إجابة الطالب)..."
                            rows={3}
                            dir="auto"
                            className="w-full p-2 rounded-lg border border-input bg-background text-xs min-h-[60px]"
                          />
                          <div className="flex items-center gap-2">
                            <span className="text-[10px] text-muted-foreground">درجة السؤال:</span>
                            <Input type="number" min={1} max={100} value={q.points || 5} onChange={function(e) { var updated = [...mcqQuestions]; updated[qi] = { ...updated[qi], points: parseInt(e.target.value) || 5 }; setMcqQuestions(updated) }} className="h-7 w-20 text-xs" />
                          </div>
                        </div>
                      ) : (
                        <>
                          <div className="grid grid-cols-2 gap-2">
                            {q.options.map(function(opt: string, oi: number) {
                              return (
                                <div key={oi} className="flex items-center gap-1.5">
                                  <input type="radio" name={"q" + qi} checked={q.correct === oi} onChange={function() { var updated = [...mcqQuestions]; updated[qi] = { ...updated[qi], correct: oi }; setMcqQuestions(updated) }} className="accent-primary" />
                                  <Input placeholder={"اختيار " + (oi + 1)} value={opt} onChange={function(e) { var updated = [...mcqQuestions]; var newOpts = [...updated[qi].options]; newOpts[oi] = e.target.value; updated[qi] = { ...updated[qi], options: newOpts }; setMcqQuestions(updated) }} className="h-8 text-xs" />
                                </div>
                              )
                            })}
                          </div>
                          <p className="text-[10px] text-muted-foreground">اختر الإجابة الصحيحة بجانب الاختيار</p>
                        </>
                      )}
                    </div>
                  )
                })}
              </div>
            )}
            {uploadMsg && <p className="text-xs text-primary animate-pulse">{uploadMsg}</p>}
            <div className="flex gap-2">
              <Button size="sm" onClick={handleSubmit} disabled={submitting || uploading}>{submitting || uploading ? <Loader2 className="h-4 w-4 animate-spin" /> : 'حفظ'}</Button>
              <Button size="sm" variant="outline" onClick={() => { setShowForm(false); setFormValues({}); setFormFile(null); setFormFilePath(''); setFormFileUrl(''); setAnswerKeyFile(null); setAnswerKeyPath(''); setAnswerKeyUrl(''); setThumbnailFile(null); setThumbnailPath(''); setThumbnailUrl(''); setMcqQuestions([]); setUploadMsg('') }}>إلغاء</Button>
            </div>
          </div>
        )}
        {loading ? (
          /* 2026-و24-c — skeleton قايمة العناصر بدل السبينر (عرض تحميل بس) */
          <div className="space-y-3" aria-hidden="true">
            {[0, 1, 2, 3, 4, 5].map(function (i) { return <Skeleton key={i} className="h-[64px] w-full" /> })}
          </div>
        ) : items.length === 0 ? (
          <p className="text-center text-muted-foreground py-10 text-sm">لا توجد عناصر</p>
        ) : (
          <div className="space-y-3 max-h-[500px] overflow-y-auto custom-scrollbar">
            {items.map((item: any) => (
              <div key={item.id} className="flex flex-col sm:flex-row items-start sm:items-center justify-between gap-2 p-3 rounded-lg border bg-card">
                <div className="space-y-1 min-w-0 flex-1">
                  <p className="font-semibold text-sm">{renderTitle(item)}</p>
                  <p className="text-xs text-muted-foreground truncate max-w-md">{renderSubtitle(item)}</p>
                  <div className="flex items-center gap-2 flex-wrap">
                    <Badge variant="secondary" className="text-[10px]">{item.grade}</Badge>
                    {(item as any).thumbnail && <Badge variant="outline" className="text-[10px] border-purple-500/40 text-purple-600">صورة</Badge>}
                    {item.filePath && <Badge variant="outline" className="text-[10px] border-primary/40 text-primary">أسئلة</Badge>}
                    {item.answerKeyPath && <Badge variant="outline" className="text-[10px] border-amber-500/40 text-amber-600">إجابة</Badge>}
                    {(item as any).questions && <Badge variant="outline" className="text-[10px] border-emerald-500/40 text-emerald-600">أسئلة</Badge>}
                    {/* (2026-و25 نقل 25-b1) بادج الواجب المجدول */}
                    {isHomeworkManager && isScheduledFuture((item as any).scheduledAt) && <Badge className="text-[10px] bg-blue-500 text-white">مجدول — يظهر {formatEgyptian((item as any).scheduledAt)}</Badge>}
                    {/* (2026-و26) بادج الاستهداف — الواجب موجه لطلاب محددين */}
                    {isHomeworkManager && parseTargetStudentIds((item as any).targetStudentIds).length > 0 && (
                      <Badge className="text-[10px] bg-teal-600 text-white" title={'موجه لـ ' + parseTargetStudentIds((item as any).targetStudentIds).length + ' طالب بس'}>👥 موجه لـ {parseTargetStudentIds((item as any).targetStudentIds).length} طالب</Badge>
                    )}
                    <span className="text-[10px] text-muted-foreground">{new Date(item.createdAt).toLocaleDateString('ar-EG')}</span>
                  </div>
                </div>
                <div className="flex items-center gap-1.5 shrink-0">
                  {/* (2026-و25 نقل 25-b1) زرار تعديل موعد الظهور */}
                  {isHomeworkManager && (
                    <Button size="icon" variant="ghost" className="h-8 w-8 text-muted-foreground hover:text-primary shrink-0" title="موعد الظهور"
                      onClick={() => { if (schedEditId === item.id) { setSchedEditId(null) } else { setSchedEditId(item.id); setSchedValue(toLocalInputValue((item as any).scheduledAt)) } }}>
                      <CalendarClock className="h-4 w-4" />
                    </Button>
                  )}
                  {/* (ر2 — طلب المستر) زرار تغيير اسم الواجب */}
                  {isHomeworkManager && (
                    <Button size="icon" variant="ghost" className="h-8 w-8 text-muted-foreground hover:text-primary shrink-0" title="تغيير اسم الواجب"
                      onClick={() => { if (nameEditId === item.id) { setNameEditId(null); setNameEditVal('') } else { setNameEditId(item.id); setNameEditVal(item.title || '') } }}>
                      📝
                    </Button>
                  )}
                  {/* (2026-و26) زرار استهداف الطلاب — مين يشوف الواجب (زي الفيديوهات) */}
                  {isHomeworkManager && (
                    <Button size="icon" variant="ghost"
                      className={'h-8 w-8 shrink-0 ' + (parseTargetStudentIds((item as any).targetStudentIds).length > 0 ? 'text-teal-600' : 'text-muted-foreground')}
                      title="تحديد الطلاب اللي يشوفوا الواجب ده"
                      onClick={function () { setTargetEditId(targetEditId === item.id ? null : item.id) }}>
                      👥
                    </Button>
                  )}
                  {regradeAllKind && (
                    <RegradeAllButton
                      apiPath={'/api/' + (regradeAllKind === 'homework' ? 'homework' : 'exams') + '/regrade-all'}
                      idKey={regradeAllKind === 'homework' ? 'homeworkId' : 'examId'}
                      id={item.id}
                      label="تصحيح الكل"
                      title="إعادة تصحيح كل تسليمات الطلاب للعنصر ده بالذكاء الاصطناعي — على دفعات لحد ما تخلص"
                      onDone={function () { if (onRefresh) onRefresh() }}
                    />
                  )}
                  {/* (2026-و29) زرار استهداف المجموعات للواجب — نفس النمط */}
                  {isHomeworkManager && (
                    <Button size="icon" variant="ghost"
                      className={'h-8 w-8 shrink-0 ' + (parseTargetStudentIds((item as any).targetGroupIds).length > 0 ? 'text-indigo-600 dark:text-indigo-400' : 'text-muted-foreground')}
                      title="تحديد المجموعات اللي تشوف الواجب ده"
                      onClick={function () { setGroupEditId(groupEditId === item.id ? null : item.id) }}>
                      🧑‍🤝‍🧑
                    </Button>                  )}
                  <Button size="icon" variant="ghost" className="h-8 w-8 text-muted-foreground hover:text-destructive shrink-0" onClick={() => handleDelete(item.id)}><Trash2 className="h-4 w-4" /></Button>
                </div>
                {/* (2026-و26) منتقي الطلاب المستهدفين للواجب */}
                {isHomeworkManager && targetEditId === item.id && (
                  <StudentTargetPicker
                    open={true}
                    onOpenChange={function (o) { if (!o) setTargetEditId(null) }}
                    apiPath="/api/homework"
                    itemId={item.id}
                    initialIds={parseTargetStudentIds((item as any).targetStudentIds)}
                    itemTitle={renderTitle(item)}
                    adminId={adminId}
                    onSaved={function () { loadItems(false); if (onRefresh) onRefresh() }}
                  />
                )}
                {/* (2026-و29) منتقي المجموعات المستهدفة للواجب */}
                {isHomeworkManager && groupEditId === item.id && (
                  <GroupTargetPicker
                    open={true}
                    onOpenChange={function (o) { if (!o) setGroupEditId(null) }}
                    apiPath="/api/homework"
                    itemId={item.id}
                    initialIds={parseTargetStudentIds((item as any).targetGroupIds)}
                    itemTitle={renderTitle(item)}
                    adminId={adminId}
                    onSaved={function () { loadItems(false); if (onRefresh) onRefresh() }}
                  />
                )}
                {/* (2026-و25 نقل 25-b1) محرر الموعد المضغوط تحت العنصر */}                {isHomeworkManager && schedEditId === item.id && (
                  <div className="w-full pt-2 mt-1 border-t border-dashed flex flex-wrap items-center gap-1.5">
                    <Input type="datetime-local" value={schedValue} onChange={(e) => setSchedValue(e.target.value)} className="h-7 w-[185px] text-[11px]" dir="ltr" />
                    <Button type="button" size="sm" variant="outline" className="h-7 text-[10px] px-2" disabled={schedBusy || !schedValue} onClick={() => patchSchedule(item.id, new Date(schedValue).toISOString())}>حفظ الموعد</Button>
                    {isScheduledFuture((item as any).scheduledAt) && (
                      <Button type="button" size="sm" variant="ghost" className="h-7 text-[10px] px-2 text-destructive" disabled={schedBusy} onClick={() => patchSchedule(item.id, null)}>إلغاء الجدولة</Button>
                    )}
                  </div>
                )}
                {/* (ر2 — طلب المستر) محرر تغيير اسم الواجب المضغوط */}
                {isHomeworkManager && nameEditId === item.id && (
                  <div className="w-full pt-2 mt-1 border-t border-dashed flex flex-wrap items-center gap-1.5">
                    <span className="text-[10px] font-medium shrink-0">الاسم الجديد:</span>
                    <Input value={nameEditVal} onChange={(e) => setNameEditVal(e.target.value)}
                      placeholder={renderTitle(item)}
                      className="h-7 w-[220px] text-[11px]" />
                    <Button type="button" size="sm" variant="outline" className="h-7 text-[10px] px-2"
                      disabled={nameSaving || !nameEditVal.trim()}
                      onClick={() => patchHwTitle(item.id, nameEditVal.trim())}>
                      حفظ الاسم
                    </Button>
                    <Button type="button" size="sm" variant="ghost" className="h-7 text-[10px] px-2"
                      disabled={nameSaving}
                      onClick={() => { setNameEditId(null); setNameEditVal('') }}>
                      إلغاء
                    </Button>
                  </div>
                )}
              </div>
            ))}
          </div>
        )}
      </CardContent>
    </Card>
  )
}

/* ========== AI EXTRACTION PANEL ========== */
   /* ============================================================
   REPLACE the entire AIExtractionPanel function in AdminDashboard.tsx
   (find "function AIExtractionPanel" and replace until its closing "}")
   with the code below.
   ============================================================ */

function AIExtractionPanel({ onRefresh }: { onRefresh: () => void }) {
  const gradesList = useGradesList()
  const [step, setStep] = useState<1 | 2 | 3>(1)
  const [extractType, setExtractType] = useState<'exam' | 'homework'>('exam')
  const [grade, setGrade] = useState('')
  const [title, setTitle] = useState('')
  const [file, setFile] = useState<File | null>(null)
  const [fileUrl, setFileUrl] = useState('')
  const [youtubeUrl, setYoutubeUrl] = useState('')
  const [numQuestions, setNumQuestions] = useState(10)
  const [extracting, setExtracting] = useState(false)
  const [saving, setSaving] = useState(false)
  const [extractedQuestions, setExtractedQuestions] = useState<Array<any>>([])
  const [statusMsg, setStatusMsg] = useState('')
  /* (و47) حل الأسئلة بالذكاء الاصطناعي من صفحة الأدمن — طلب المستر:
     «ضايف ملف مش محلول → الذكاء الاصطناعي يحله وأنا أقدر أغير في الحل
     عشان يظهر للطلبة + يشوف الرسمة الصحيحة في الاختيارات ويحط عليها» */
  const [aiSolving, setAiSolving] = useState(false)
  const fileRef = useRef<HTMLInputElement>(null)
  /* (و43) inputs مخفية لرفع الرسمات يدويًا في شاشة المراجعة — مفتاحها فهرس السؤال (و_oi للاختيارات) */
  const figureInputRefs = useRef<Record<string, HTMLInputElement | null>>({})
  /* (2026-و25 نقل 25-b1) إعدادات الامتحان عند الاستخراج — سوتش إظهار الإجابات
     (مطفأ افتراضيًا) + دقائق اختياري + datetime-local موعد الظهور */
  const [exShowResult, setExShowResult] = useState(false)
  const [exTimeLimit, setExTimeLimit] = useState('')
  const [exScheduledAt, setExScheduledAt] = useState('')
  /* (2026-و40) تكييف القائد: مفيش مود-سوتشر 3 أزرار هنا — خطوة المصدر بتاعة القائد
     ملف+يوتيوب في نفس اللوحة؛ وضع الكتاب بيتبدل بمفتاح srcMode (ملف = الشكل الحالي زي ما هو) */
  const [srcMode, setSrcMode] = useState<'file' | 'book'>('file')
  /* (2026-و40) وضع الكتاب — استخراج من صفحات محددة في كتاب كبير (طلب المستر:
     بفتح كتاب كبير، أحدد صفحات، يجيب كل الأسئلة أو أهم N سؤال بالترتيب) */
  const [bookFile, setBookFile] = useState<File | null>(null)
  const [bookNumPages, setBookNumPages] = useState(0)
  const [bookFrom, setBookFrom] = useState(1)
  const [bookTo, setBookTo] = useState(1)
  const [bookMode, setBookMode] = useState<'all' | 'top'>('all')
  const [bookCount, setBookCount] = useState(10)
  const [bookName, setBookName] = useState('')
  const [bookPdfLoading, setBookPdfLoading] = useState(false)
  const bookDocRef = useRef<any>(null)
  const bookFileRef = useRef<HTMLInputElement>(null)
  /* (2026-و40-w) أكتر من ملف ورا بعض: زرار «أضف ملف تاني» في شاشة المراجعة
     يرجّع لخطوة اختيار المصدر — والأسئلة الجديدة بتتنضاف تحت الحالية
     (ممنوع الاستبدال) مع srcName «الملف الثاني/الثالث/…» على الدفعة الجديدة */
  const [appendingFile, setAppendingFile] = useState(false)
  const [fileBatchCount, setFileBatchCount] = useState(0)
  /* (2026-و44) الكتب المحفوظة في وضع الكتاب — طلب المستر: «الكتاب المضاف باللينك
     يبقى ثابت في كل مرة — علامة/سهم، لو دوست عليه تظهر صفحات الكتاب» */
  const [savedBooks, setSavedBooks] = useState<any[]>([])
  const [savedBooksLoading, setSavedBooksLoading] = useState(false)
  const [showSavedBooks, setShowSavedBooks] = useState(false)
  /* (و45) وضع الكتاب بلينك: «أو ضع رابط PDF» — بيتحمل من خلال /api/books/proxy */
  const [bookUrl, setBookUrl] = useState('')
  const [bookLinkLoading, setBookLinkLoading] = useState(false)
  /* (2026-و106) فلتر المرحلة في وضع الكتاب — «أختار المرحلة تظهر لي كتبها» */
  const [bookGradeFilter, setBookGradeFilter] = useState('')
  var filteredSavedBooks = useMemo(function () {
    if (!bookGradeFilter) return savedBooks
    var needle = bookGradeFilter.replace(/\s+/g, '')
    return savedBooks.filter(function (b: any) {
      var g = String(b.grade || '').replace(/\s+/g, '')
      return g && (g === needle || g.indexOf(needle) !== -1 || needle.indexOf(g) !== -1)
    })
  }, [savedBooks, bookGradeFilter])
  /* (و48) مصدر القص الأخير — بنحتفظ بيه عشان زرار «✂️ عدّل القص» في
     شاشة المراجعة يقدر يفتح صفحة الأصل ويحرّك المربع بإيده */
  const lastCropSourceRef = useRef<{ file?: File | null; doc?: any | null }>({})
  /* (و50) ملف المصدر متخزن على السيرفر (Media) — القائد مفيش عليه روت رندر
     سيرفري فبيفضل فاضي — المحرر بيتعامل مع الفاضي زي ما هو بدون كسر */
  const sourceMediaRef = useRef<string>('')
  /* (و52) محرر القص اليدوي — الهدف المفتوح دلوقتي (سؤال أو اختيار) */
  const [cropEdit, setCropEdit] = useState<FigureCropTarget | null>(null)
  /* (ز43) تنظيف رموز الاستخراج — حرف الـ N وبقايا \n \a \b + تفكيك الاختيارات المدموجة
     — ضغطة واحدة بتنضف كل الواجبات والامتحانات ونماذجها المتخزنة */
  const currentAdmin = useAppStore(function (s) { return s.currentAdmin })
  const adminId = (currentAdmin && currentAdmin.id) || ''
  const [cleanupBusy, setCleanupBusy] = useState(false)
  var runCleanupGarbage = async function () {
    if (cleanupBusy) return
    if (!adminId) { toast.error('مفيش جلسة أدمن — سجل دخول تاني', { duration: 8000 }); return }
    setCleanupBusy(true)
    try {
      var resC = await fetch('/api/cleanup-extraction', {
        method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ adminId: adminId }),
      })
      var dC = await resC.json()
      if (!resC.ok) { toast.error(dC.error || 'فشل التنظيف — جرب تاني', { duration: 8000 }); return }
      if (dC.fixed > 0) {
        toast.success('اتنضفت ' + dC.fixed + ' سجل (اتفحص ' + dC.scanned + ') ✓ — واجبات: ' + dC.homeworks + ' • امتحانات: ' + dC.exams + ' • نماذج: ' + dC.models + ' — حرف الـ N وكل الرموز الغريبة اتشالوا والاختيارات المدموجة اتفككت', { duration: 12000 })
      } else {
        toast.success('كل الأسئلة نضيفة أصلًا — مفيش رموز غريبة في ' + dC.scanned + ' سجل ✓', { duration: 8000 })
      }
      onRefresh()
    } catch (e) {
      toast.error('فشل التنظيف — جرب تاني', { duration: 8000 })
    }
    setCleanupBusy(false)
  }

  /* (و52) تطبيق نتيجة محرر القص اليدوي — الرسمة الجديدة تتكتب في السؤال فورًا */
  var applyFigureCrop = function (t: FigureCropTarget, url: string, bbox: { x: number; y: number; w: number; h: number }, page: number) {
    setExtractedQuestions(function (prev: any[]) {
      return prev.map(function (q: any, i: number) {
        if (i !== t.qi || !q) return q
        if (t.kind === 'q') {
          return Object.assign({}, q, { figure: Object.assign({}, q.figure || {}, { url: url, bbox: bbox, page: page }) })
        }
        var ofs = Array.isArray(q.optionFigures) ? q.optionFigures.slice() : []
        while (ofs.length <= t.oi) ofs.push(null)
        ofs[t.oi] = Object.assign({}, ofs[t.oi] || {}, { url: url, bbox: bbox, page: page })
        return Object.assign({}, q, { optionFigures: ofs })
      })
    })
    setCropEdit(null)
    toast.success('الرسمة اتقصّت من الصفحة الأصلية واتحفظت ✓')
  }

  var resetAll = function() {
    setStep(1); setExtractType('exam'); setGrade(''); setTitle('')
    setFile(null); setFileUrl(''); setYoutubeUrl(''); setNumQuestions(10)
    setExtractedQuestions([]); setStatusMsg('')
    setExShowResult(false); setExTimeLimit(''); setExScheduledAt('')
    sourceMediaRef.current = ''
    lastCropSourceRef.current = {}
    /* (2026-و40) تصفير وضع الكتاب */
    setSrcMode('file')
    setBookFile(null); setBookNumPages(0); setBookFrom(1); setBookTo(1)
    setBookMode('all'); setBookCount(10); setBookName(''); bookDocRef.current = null
    /* (2026-و40-w) تصفير وضع أكتر من ملف */
    setAppendingFile(false); setFileBatchCount(0)
  }

  var isYouTube = function(url) {
    if (!url) return false
    return /(?:youtu\.be\/|youtube\.com\/(?:watch\?v=|embed\/|v\/|shorts\/|live\/|))([\w-]{11})/.test(url)
  }

  var canProceedStep1 = extractType && grade.trim() && title.trim()
  /* (2026-و40) جاهزية وضع الكتاب: ملف مفتوح + نطاق صالح (≤30 صفحة) */
  var bookPagesSelected = bookNumPages > 0 ? (bookTo - bookFrom + 1) : 0
  var canExtractBook = !!bookFile && bookNumPages > 0 && bookFrom >= 1 && bookTo >= bookFrom && bookTo <= bookNumPages && bookPagesSelected <= 30
  var canExtract = srcMode === 'book' ? canExtractBook : (file || fileUrl.trim() || (youtubeUrl.trim() && isYouTube(youtubeUrl)))
  var isYTMode = srcMode !== 'book' && youtubeUrl.trim() && isYouTube(youtubeUrl)

  /* (2026-و40-w) تسمية الملفات بالترتيب: الأول/الثاني/الثالث… */
  var fileOrdinalLabel = function (n: number): string {
    var ordinals = ['', 'الملف الأول', 'الملف الثاني', 'الملف الثالث', 'الملف الرابع', 'الملف الخامس', 'الملف السادس', 'الملف السابع', 'الملف الثامن', 'الملف التاسع', 'الملف العاشر', 'الملف الحادي عشر', 'الملف الثاني عشر']
    return (n >= 1 && n < ordinals.length) ? ordinals[n] : ('الملف ' + n)
  }

  /* (2026-و40-w) نقطة نهاية الاستخراج المشتركة (الملف/يوتيوب/الكتاب):
     1) قص رسومات الأسئلة (figure.bbox من غير url) من مصدر الصفحات + رفعها
        مع توست «جهز الرسومات X من Y…» — قبل شاشة المراجعة عشان url
        يتخزن مع الحفظ من غير خطوة إضافية
     2) لو بنضيف ملف تاني → دمج تحت الحالية (ممنوع الاستبدال) + srcName ترتيبي
     3) لو أول ملف → استبدال عادي من غير srcName (سؤال بمصدر واحد بيتعرض «صفحة N» بس) */
  var finishExtraction = async function (newQs: any[], cropSource: { file?: File | null; doc?: any | null }) {
    try {
      /* (و44) قص رسومات السؤال أوتوماتيك — (و45) رسومات الاختيارات اتشالت من العدّاد
         والإلزام بالكامل بطلب المستر: مش مطلوب رفع صورة للسؤال ولا للختيار —
         القص أوتوماتيك بس لما ينفع، ومن غير أي تنبيه أو منع */
      var needCrop = 0
      newQs.forEach(function (q: any) {
        if (!q) return
        if (q.figure && q.figure.bbox && !q.figure.url) needCrop++
      })
      /* (و48/و52) توثيق مصدر القص — منه زرار ✂️ عدّل القص بيرندر صفحة الأصل */
      lastCropSourceRef.current = {
        file: (cropSource && cropSource.file) || null,
        doc: (cropSource && cropSource.doc) || null,
      }
      if (needCrop > 0) {
        setStatusMsg('جهز الرسومات 0 من ' + needCrop + '…')
        await ensureFigureUrls(newQs, cropSource || {}, function (done: number, total: number) {
          setStatusMsg('جهز الرسومات ' + done + ' من ' + total + '…')
        })
        setStatusMsg('')
      }
    } catch (eCrop: any) {
      /* فشل القص مش بيوقف الاستخراج — bbox هيفضل والواجهة تعرض placeholder */
      setStatusMsg('')
    }
    if (appendingFile) {
      var batchName = fileOrdinalLabel(Math.max(1, fileBatchCount + 1))
      var tagged = newQs.map(function (q: any) { return Object.assign({}, q, { srcName: batchName }) })
      var existing = extractedQuestions.map(function (q: any) {
        if (q && q.srcName && String(q.srcName).trim()) return q
        return Object.assign({}, q, { srcName: fileOrdinalLabel(1) })
      })
      setExtractedQuestions(existing.concat(tagged))
      setFileBatchCount(fileBatchCount + 1)
      setAppendingFile(false)
      toast.success('تمت إضافة ' + tagged.length + ' سؤال من ' + batchName + ' — نزلوا تحت الأسئلة الحالية')
    } else {
      setExtractedQuestions(newQs)
      setFileBatchCount(1)
    }
    setStep(3)
  }

  /* (2026-و40-w) زرار «أضف ملف تاني»: يرجّع لخطوة اختيار المصدر بنفس الأوضاع
     مع الحفاظ على الأسئلة المستخرجة زي ما هي */
  var startAppendFile = function () {
    setAppendingFile(true)
    setFile(null); setFileUrl(''); 
    setBookFile(null); setBookNumPages(0); setBookFrom(1); setBookTo(1); bookDocRef.current = null
    setStatusMsg('اختار الملف التاني وابعت استخراج — أسئلته هتتنزّل تحت الحالية (' + extractedQuestions.length + ' سؤال)')
    setStep(2)
  }

  var renderStep1 = function() {
    return (
      <div className="space-y-4">
        <div className="text-center py-4">
          <Sparkles className="h-10 w-10 text-purple-500 mx-auto mb-3" />
          <h3 className="text-lg font-bold">استخراج الأسئلة بالذكاء الاصطناعي</h3>
          <p className="text-sm text-muted-foreground mt-1">ارفع ملف أو حط رابط يوتيوب واستخرج الأسئلة تلقائي</p>
        </div>
        <div className="grid grid-cols-2 gap-3">
          <button type="button" onClick={function() { setExtractType('exam') }} className={"p-4 rounded-xl border-2 text-center transition-all " + (extractType === 'exam' ? 'border-primary bg-primary/5 shadow-md' : 'border-muted hover:border-primary/30')}>
            <FileText className={"h-8 w-8 mx-auto mb-2 " + (extractType === 'exam' ? 'text-primary' : 'text-muted-foreground')} />
            <p className={"font-bold text-sm " + (extractType === 'exam' ? 'text-primary' : '')}>امتحان</p>
          </button>
          <button type="button" onClick={function() { setExtractType('homework') }} className={"p-4 rounded-xl border-2 text-center transition-all " + (extractType === 'homework' ? 'border-primary bg-primary/5 shadow-md' : 'border-muted hover:border-primary/30')}>
            <ClipboardList className={"h-8 w-8 mx-auto mb-2 " + (extractType === 'homework' ? 'text-primary' : 'text-muted-foreground')} />
            <p className={"font-bold text-sm " + (extractType === 'homework' ? 'text-primary' : '')}>واجب</p>
          </button>
        </div>
        <div className="space-y-1.5">
          <Label className="text-xs font-medium">الصف *</Label>
          <select value={grade} onChange={function(e) { setGrade(e.target.value) }} className="w-full h-10 rounded-lg border border-input bg-transparent px-3 text-sm">
            <option value="">اختار الصف</option>
            {gradesList.map(function(g) { return <option key={g.ar} value={g.ar}>{(g.emoji ? g.emoji + ' ' : '') + g.ar}</option> })}
          </select>
        </div>
        <div className="space-y-1.5">
          <Label className="text-xs font-medium">العنوان *</Label>
          <Input value={title} onChange={function(e) { setTitle(e.target.value) }} placeholder={extractType === 'exam' ? 'مثلاً: امتحان الوحدة الأولى' : 'مثلاً: واجب الحضارات'} />
        </div>
        <Button className="w-full" onClick={function() { if (canProceedStep1) setStep(2) }} disabled={!canProceedStep1}>التالي - رفع الملف</Button>
      </div>
    )
  }

  var handleExtract = async function() {
    if (!canExtract || extracting) return
    setExtracting(true)

    // YouTube mode -> calls /api/ai-extract-youtube
    if (isYTMode) {
      setStatusMsg('بيحلل الفيديو بالذكاء الاصطناعي... ممكن ياخد 1-2 دقيقة')
      try {
        var ctrl = new AbortController()
        var tmr = setTimeout(function() { ctrl.abort() }, 180000)
        var res = await fetch('/api/ai-extract-youtube', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ youtubeUrl: youtubeUrl.trim(), numQuestions: numQuestions, type: extractType }),
          signal: ctrl.signal
        })
        clearTimeout(tmr)
        var data = await res.json()
        if (res.ok && data.extracted && data.extracted.questions && data.extracted.questions.length > 0) {
          var extracted = data.extracted.questions.map(function(q: any) {
            return { question: q.question || '', options: (q.options || ['-','-','-','-']).slice(0, 8), correct: q.correct || 0 }
          })
          setStatusMsg('')
          /* (2026-و40-w) قص الرسومات + دمج أكتر من ملف عبر النقطة المشتركة */
          await finishExtraction(extracted, {})
          toast.success('تم استخراج ' + extracted.length + ' سؤال من الفيديو!')
        } else {
          toast.error(data.error || 'مفيش أسئلة اتعملت استخراج')
          setStatusMsg('')
        }
      } catch (err: any) {
        if (err && err.name === 'AbortError') { toast.error('انتهى الوقت - حاول تاني') }
        else { toast.error('خطأ: ' + (err.message || '')) }
        setStatusMsg('')
      }
      setExtracting(false)
      return
    }

    // File / URL mode -> calls /api/ai-extract
    /* (و43) ملفات PDF الكبيرة (>3.5MB) بتتعالج كلاينت-سايد زي وضع الكتاب بالظبط:
       الرفع الخام بـ FormData بيفشل على Vercel فوق 4.5MB (body limit) والملفات
       الكبيرة بطيئة — فبنصّور الصفحات هنا (openPdf + renderPageToJpeg) وبنستخرج
       على دفعات عبر /api/ai-extract-pages، والملفات الصغيرة والصور بتفضل على
       المسار الخام زي ما هو (عشان مطابقة ملف الإجابات تفضل شغالة) */
    if (file && (file.type === 'application/pdf' || /\.pdf$/i.test(file.name || '')) && file.size > 3.5 * 1024 * 1024) {
      try {
        var openedBig = await openPdf(file)
        var docBig = openedBig.doc
        var totalPagesBig = Math.min(openedBig.numPages, 60)
        var CHUNK_BIG = 5
        var chunksBig = Math.ceil(totalPagesBig / CHUNK_BIG)
        var collectedBig: any[] = []
        var seenKeysBig: any = {}
        for (var cB = 0; cB < chunksBig; cB++) {
          var cFromB = 1 + cB * CHUNK_BIG
          var cToB = Math.min(totalPagesBig, cFromB + CHUNK_BIG - 1)
          setStatusMsg('بيقرأ صفحات الملف ' + cFromB + '–' + cToB + '… (' + (cB + 1) + '/' + chunksBig + ')')
          var pagesBig: any[] = []
          for (var pnB = cFromB; pnB <= cToB; pnB++) {
            var imgB = await renderPageToJpeg(docBig, pnB, 1400, 0.72)
            pagesBig.push({ n: pnB, image: imgB })
          }
          var extractedBig: any = null
          for (var attB = 0; attB < 2 && !extractedBig; attB++) {
            try {
              var ctrlB2 = new AbortController()
              var tmrB2 = setTimeout(function() { ctrlB2.abort() }, 180000)
              var resB2 = await fetch('/api/ai-extract-pages', {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({ pages: pagesBig, mode: 'all', bookTitle: title.trim() }),
                signal: ctrlB2.signal,
              })
              clearTimeout(tmrB2)
              var dataB2 = await resB2.json()
              if (resB2.ok && dataB2.extracted) extractedBig = dataB2.extracted
            } catch (eB2: any) {
              if (eB2 && eB2.name === 'AbortError') throw eB2
            }
            if (!extractedBig && attB === 0) await new Promise(function (r) { setTimeout(r, 1200) })
          }
          if (!extractedBig) continue
          var qsBig = extractedBig.questions || []
          for (var qiB = 0; qiB < qsBig.length; qiB++) {
            var keyBig = bookQuestionKey(qsBig[qiB])
            if (keyBig && seenKeysBig[keyBig]) continue
            if (keyBig) seenKeysBig[keyBig] = true
            collectedBig.push(qsBig[qiB])
          }
        }
        if (collectedBig.length === 0) {
          toast.error('مقدرتش أستخرج أسئلة من الملف — جرب ملف تاني أو استخدم وضع «كتاب — صفحات محددة»')
          setStatusMsg('')
          setExtracting(false)
          return
        }
        setStatusMsg('')
        /* (و43) قص الرسومات من مستند الملف + دمج أكتر من ملف عبر النقطة المشتركة */
        await finishExtraction(collectedBig, { doc: docBig })
        var okMsgBig = (appendingFile ? 'تمت إضافة ' : 'تم استخراج ') + collectedBig.length + (appendingFile ? ' سؤال من الملف الجديد!' : ' سؤال من الملف!')
        toast.success(okMsgBig)
      } catch (errBig: any) {
        if (errBig && errBig.name === 'AbortError') { toast.error('انتهت مهلة الاستخراج - حاول مرة أخرى') }
        else { toast.error('خطأ: ' + (errBig.message || '')) }
        setStatusMsg('')
      }
      setExtracting(false)
      return
    }
    setStatusMsg('بيستخرج الأسئلة بالذكاء الاصطناعي... استنى شوية')
    try {
      var fd = new FormData()
      if (file) { fd.append('file', file) }
      else if (fileUrl.trim()) { fd.append('fileUrl', fileUrl.trim()) }
      fd.append('type', extractType)
      fd.append('grade', grade)
      var ctrl = new AbortController()
      var tmr = setTimeout(function() { ctrl.abort() }, 120000)
      var res = await fetch('/api/ai-extract', { method: 'POST', body: fd, signal: ctrl.signal })
      clearTimeout(tmr)
      var data = await res.json()
      if (res.ok && data.extracted && data.extracted.questions && data.extracted.questions.length > 0) {
        var extracted = data.extracted.questions.map(function(q: any) {
          /* (و45) تصنيف موحّد: سؤال له اختيارات (نص أو صور/رسومات) = اختياري دايمًا */
          var isWriting = isWritingQuestion(q)
          /* (2026-و40-w) حقول ورقة العمل بتعد pass-through (الجدول/الرسمة/صفحة المصدر)
             (ز43) مع علامة تقطيع الرسمة العريضة لرسومات اختيارات */
          var wsFields: any = {}
          ;['sourcePage', 'srcName', 'table', 'figure', 'optionFigures', '_figureSplitPending'].forEach(function (k: string) {
            if (q[k] !== undefined && q[k] !== null) wsFields[k] = q[k]
          })
          if (isWriting) {
            return Object.assign({ type: 'writing', question: q.question || '', options: [], correct: -1, points: q.points || 5, modelAnswer: q.modelAnswer || '' }, wsFields)
          }
          /* (ز43) سقف 8 اختيارات بدل 4 — كتب بتيجي بـ 5 و7 اختيارات */
          return Object.assign({ type: 'mcq', question: q.question || '', options: (q.options || ['-','-','-','-']).slice(0, 8), correct: q.correct || 0, points: q.points || 1 }, wsFields)
        })
        var wCount = extracted.filter(function(q: any) { return q.type === 'writing' }).length
        setStatusMsg('')
        /* (2026-و40-w) قص الرسومات من ملف المصدر + دمج أكتر من ملف عبر النقطة المشتركة */
        await finishExtraction(extracted, { file: file || null })
        var msg = 'تم استخراج ' + extracted.length + ' سؤال!'
        if (wCount > 0) msg += ' (منهم ' + wCount + ' مقالي)'
        toast.success(msg)
      } else {
        toast.error(data.error || 'مفيش أسئلة اتعملت استخراج')
        setStatusMsg('')
      }
    } catch (err: any) {
      if (err && err.name === 'AbortError') { toast.error('انتهى الوقت - حاول تاني') }
      else { toast.error('خطأ: ' + (err.message || '')) }
      setStatusMsg('')
    }
    setExtracting(false)
  }

  /* ===== (2026-و40) وضع الكتاب ===== */
  var handleBookFile = async function(f: File | null) {
    setBookFile(f); bookDocRef.current = null; setBookNumPages(0); setBookFrom(1); setBookTo(1)
    if (!f) return
    setBookPdfLoading(true)
    try {
      var opened = await openPdf(f)
      bookDocRef.current = opened.doc
      setBookNumPages(opened.numPages)
      toast.success('اتفتح الكتاب — عدد الصفحات: ' + opened.numPages)
    } catch (e: any) {
      toast.error('مقدرتش أفتح ملف الـ PDF: ' + (e.message || ''))
    }
    setBookPdfLoading(false)
  }

  /* (و45 بطلب المستر) وضع الكتاب بلينك: «أو ضع رابط PDF» — التحميل بيتم من
     خلال /api/books/proxy (نفس بروكسي الكتب: حماية SSRF + سقف 250MB + حل CORS)
     والملف بيتحول File وبيفتح في نفس pipeline وضع الكتاب بالظبط (openPdf).
     الملف المحلي لو موجود بياخد الأسبقية — واللينك مكتوب في bookUrl زي ما هو. */
  var openBookFromLink = async function () {
    var link = bookUrl.trim()
    if (!link || bookLinkLoading) return
    if (!/^https?:\/\//i.test(link)) { toast.error('الرابط لازم يبدأ بـ http أو https'); return }
    if (bookFile) { toast.error('فيه ملف محلي مختار — الملف بياخد الأسبقية. امسحه الأول لو عايز تفتح الرابط'); return }
    setBookLinkLoading(true)
    try {
      var res = await fetch('/api/books/proxy?url=' + encodeURIComponent(link), { cache: 'no-store' })
      if (!res.ok) {
        var je: any = null
        try { je = await res.json() } catch (e) {}
        throw new Error((je && je.error) || 'مقدرتش أجيب الملف من الرابط (كود ' + res.status + ') — اتأكد إن الرابط شغال ومباشر')
      }
      var blob = await res.blob()
      if (blob.size === 0) throw new Error('الملف اللي جاي من الرابط فاضي — اتأكد إن الرابط بيوصل للملف مباشرة')
      var file = new File([blob], 'book-' + Date.now() + '.pdf', { type: 'application/pdf' })
      setBookFile(file); bookDocRef.current = null; setBookNumPages(0); setBookFrom(1); setBookTo(1)
      var opened = await openPdf(file)
      bookDocRef.current = opened.doc
      setBookNumPages(opened.numPages)
      setBookName(''); setTitle(function (t: string) { return t || 'كتاب من رابط' })
      setBookFrom(1); setBookTo(Math.min(opened.numPages, 30))
      toast.success('اتفتح الكتاب من الرابط — عدد الصفحات: ' + opened.numPages + ' — حدد الصفحات واضغط استخراج')
    } catch (e: any) {
      toast.error('الرابط ما اتنفذش: ' + (e && e.message ? e.message : 'حصلت مشكلة'))
    }
    setBookLinkLoading(false)
  }

  /* مفتاح منع التكرار: نص السؤال مطبّع (فراغات/ترقيم/طول 120) */
  var bookQuestionKey = function(q: any) {
    return String((q && (q.question || q.q)) || '').toLowerCase().replace(/\s+/g, ' ').replace(/[^\u0600-\u06FFa-z0-9]/g, '').substring(0, 120)
  }

  /* (و45) دالة isGraphicalLike اتنشلت — كانت بتشغّل تحذير «السؤال ده محتاج رسم»
     اللي المستر طلب إلغاءه خالص (كان بينبّه غلط على أسئلة مش محتاجة رسمة) */

  /* (و43) رفع رسمة السؤال يدويًا من شاشة المراجعة: chunkedUpload → /api/files/<id>
     → figure.url — الرسمة بتظهر للطالب زي الملف بالظبط */
  var handleFigureUpload = async function (qi: number, f: File | null) {
    if (!f) return
    try {
      var up = await chunkedUpload(f, 'exam-figures')
      if (up && up.filePath && /^\/api\/files\//.test(up.filePath)) {
        var p = up.filePath
        setExtractedQuestions(function (prev: any[]) {
          return prev.map(function (qq: any, ii: number) {
            if (ii !== qi) return qq
            return Object.assign({}, qq, { figure: Object.assign({}, qq.figure, { url: p }) })
          })
        })
        toast.success('اترفعت الرسمة — هتظهر للطالب زي الملف')
      } else {
        toast.error('فشل رفع الرسمة — جرب تاني')
      }
    } catch (e) {
      toast.error('فشل رفع الرسمة — جرب تاني')
    }
  }

  /* (و43) إزالة رسمة مرفوعة يدويًا — بيشيل url بس (لو فيه bbox بيفضل والواجهة تعرض placeholder) */
  var removeFigure = function (qi: number) {
    setExtractedQuestions(extractedQuestions.map(function (qq: any, ii: number) {
      if (ii !== qi) return qq
      var fig: any = Object.assign({}, qq.figure)
      delete fig.url
      var hasRest = Object.keys(fig).some(function (k) { return fig[k] !== undefined && fig[k] !== null })
      return Object.assign({}, qq, { figure: hasRest ? fig : undefined })
    }))
  }

  /* (و43) رفع صورة لاختيار (اختيار هو صورة في الملف الأصلي): optionFigures مصفوفة
     متوازية مع options — optionFigures[i] = { url } للخيار i وnull للباقي */
  var handleOptionFigureUpload = async function (qi: number, oi: number, f: File | null) {
    if (!f) return
    try {
      var up = await chunkedUpload(f, 'exam-figures')
      if (up && up.filePath && /^\/api\/files\//.test(up.filePath)) {
        var p = up.filePath
        setExtractedQuestions(function (prev: any[]) {
          return prev.map(function (qq: any, ii: number) {
            if (ii !== qi) return qq
            var arr: any[] = Array.isArray(qq.optionFigures) ? qq.optionFigures.slice() : []
            while (arr.length < 4) arr.push(null)
            arr[oi] = { url: p }
            return Object.assign({}, qq, { optionFigures: arr })
          })
        })
        toast.success('اترفعت صورة الاختيار — هتظهر جنب الاختيار للطالب')
      } else {
        toast.error('فشل رفع صورة الاختيار — جرب تاني')
      }
    } catch (e) {
      toast.error('فشل رفع صورة الاختيار — جرب تاني')
    }
  }

  /* (و43) إزالة صورة اختيار — بنحط null مكانها عشان الاتساق مع options يفضل سليم */
  var removeOptionFigure = function (qi: number, oi: number) {
    setExtractedQuestions(extractedQuestions.map(function (qq: any, ii: number) {
      if (ii !== qi) return qq
      var arr: any[] = Array.isArray(qq.optionFigures) ? qq.optionFigures.slice() : []
      while (arr.length < 4) arr.push(null)
      arr[oi] = null
      return Object.assign({}, qq, { optionFigures: arr })
    }))
  }

  var handleExtractBook = async function() {
    if (!canExtractBook || extracting) return
    var doc = bookDocRef.current
    if (!doc) { toast.error('افتح ملف الكتاب الأول'); return }
    var from = bookFrom, to = bookTo
    var total = to - from + 1
    var CHUNK = 5
    var chunks = Math.ceil(total / CHUNK)
    setExtracting(true)
    try {
      var collected: any[] = []
      var seenKeys: any = {}
      var skippedChunks = 0
      for (var c = 0; c < chunks; c++) {
        var cFrom = from + c * CHUNK
        var cTo = Math.min(to, cFrom + CHUNK - 1)
        setStatusMsg('جاري قراءة الصفحات ' + cFrom + '–' + cTo + '… (' + (c + 1) + '/' + chunks + ')')
        var pages: any[] = []
        for (var pn = cFrom; pn <= cTo; pn++) {
          var img = await renderPageToJpeg(doc, pn, 1400, 0.72)
          pages.push({ n: pn, image: img })
        }
        var extractedChunk: any = null
        for (var attempt = 0; attempt < 2 && !extractedChunk; attempt++) {
          try {
            var ctrlB = new AbortController()
            var tmrB = setTimeout(function() { ctrlB.abort() }, 180000)
            var resB = await fetch('/api/ai-extract-pages', {
              method: 'POST',
              headers: { 'Content-Type': 'application/json' },
              body: JSON.stringify({ pages: pages, mode: 'all', bookTitle: bookName.trim() }),
              signal: ctrlB.signal,
            })
            clearTimeout(tmrB)
            var dataB = await resB.json()
            if (resB.ok && dataB.extracted) extractedChunk = dataB.extracted
          } catch (eB: any) {
            if (eB && eB.name === 'AbortError') throw eB
          }
          if (!extractedChunk && attempt === 0) await new Promise(function (r) { setTimeout(r, 1200) })
        }
        if (!extractedChunk) { skippedChunks++; continue }
        var qs = extractedChunk.questions || []
        for (var qi = 0; qi < qs.length; qi++) {
          var key = bookQuestionKey(qs[qi])
          if (key && seenKeys[key]) continue
          if (key) seenKeys[key] = true
          collected.push(qs[qi])
        }
      }
      /* أهم N سؤال: اختيار عابر للدفعات — نداء نص-only واحد على نفس المسار */
      if (bookMode === 'top' && collected.length > bookCount) {
        setStatusMsg('جاري اختيار أهم ' + bookCount + ' سؤال…')
        var picked: any[] | null = null
        try {
          var ctrlS = new AbortController()
          var tmrS = setTimeout(function() { ctrlS.abort() }, 180000)
          var resS = await fetch('/api/ai-extract-pages', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ selectTop: { questions: collected, count: bookCount } }),
            signal: ctrlS.signal,
          })
          clearTimeout(tmrS)
          var dataS = await resS.json()
          if (resS.ok && dataS.extracted && Array.isArray(dataS.extracted.questions) && dataS.extracted.questions.length > 0) picked = dataS.extracted.questions
        } catch (eS: any) {
          if (eS && eS.name === 'AbortError') throw eS
        }
        collected = picked || collected.slice(0, bookCount)
      }
      if (collected.length === 0) {
        toast.error('مقدرتش أستخرج أسئلة من الصفحات دي — جرب نطاق تاني أو تأكد إن الصفحات فيها أسئلة مطبوعة واضحة')
        setStatusMsg('')
        setExtracting(false)
        return
      }
      if (!title.trim() && !appendingFile) setTitle(bookName.trim() || ('كتاب — صفحات ' + from + '–' + to))
      setStatusMsg('')
      /* (2026-و40-w) قص الرسومات من مستند الكتاب المفتوح + دمج أكتر من ملف */
      await finishExtraction(collected, { doc: doc })
      var okMsg = (appendingFile ? 'تمت إضافة ' : 'تم استخراج ') + collected.length + (appendingFile ? ' سؤال من الملف الجديد!' : ' سؤال من صفحات الكتاب!')
      if (skippedChunks > 0) okMsg += ' (فشلت ' + skippedChunks + ' دفعة صفحات — جرب نطاقها تاني)'
      toast.success(okMsg)
    } catch (err: any) {
      if (err && err.name === 'AbortError') { toast.error('انتهت مهلة الاستخراج - حاول مرة أخرى') }
      else { toast.error('خطأ: ' + (err.message || '')) }
      setStatusMsg('')
    }
    setExtracting(false)
  }

  /* (2026-و44) قايمة الكتب المحفوظة (من تاب الكتب والملازم — ملف أو لينك خارجي)
     اللينك الخارجي بيمر من /api/books/proxy (pdf.js مش بيوصل للينكات بسبب CORS) */
  var loadSavedBooks = async function () {
    setSavedBooksLoading(true)
    try {
      var r = await fetch('/api/books', { cache: 'no-store' })
      var j = await r.json()
      setSavedBooks(j.books || [])
    } catch (e) { /* صامت */ }
    setSavedBooksLoading(false)
  }
  var openSavedBook = async function (b: any) {
    if (bookPdfLoading) return
    setBookPdfLoading(true)
    try {
      var blob: Blob | null = null
      if (b.sourceUrl) {
        var res = await fetch('/api/books/proxy?url=' + encodeURIComponent(b.sourceUrl), { cache: 'no-store' })
        if (!res.ok) {
          var je: any = null
          try { je = await res.json() } catch (e) {}
          throw new Error((je && je.error) || 'مقدرتش أجيب الكتاب من اللينك — اتأكد إن اللينك شغال')
        }
        blob = await res.blob()
      } else if (b.filePath) {
        var res2 = await fetch(b.filePath, { cache: 'no-store' })
        if (!res2.ok) throw new Error('مقدرتش أجيب ملف الكتاب')
        blob = await res2.blob()
      } else {
        throw new Error('الكتاب ده من غير ملف ولا لينك')
      }
      var file = new File([blob], (b.title || 'book') + '.pdf', { type: 'application/pdf' })
      setBookFile(file)
      setBookName(b.title || '')
      var opened = await openPdf(file)
      bookDocRef.current = opened.doc
      setBookNumPages(opened.numPages)
      setBookFrom(1)
      setBookTo(Math.min(opened.numPages, 30))
      toast.success('اتفتح «' + (b.title || 'الكتاب') + '» — ' + opened.numPages + ' صفحة — حدد الصفحات واضغط استخراج من الصفحات')
      setShowSavedBooks(false)
    } catch (e: any) {
      toast.error(e && e.message ? e.message : 'حصلت مشكلة في فتح الكتاب')
    }
    setBookPdfLoading(false)
  }

  var renderStep2 = function() {
    return (
      <div className="space-y-4">
        <div className="flex items-center gap-3 mb-2">
          <button type="button" onClick={function() { setStep(1) }} className="text-sm text-muted-foreground hover:text-foreground flex items-center gap-1"><X className="h-4 w-4" /> رجوع</button>
          <div className="flex items-center gap-2 flex-1">
            <Badge variant="outline" className={"text-xs " + (extractType === 'exam' ? 'border-blue-500/50 text-blue-600' : 'border-emerald-500/50 text-emerald-600')}>{extractType === 'exam' ? 'امتحان' : 'واجب'}</Badge>
            <span className="text-sm font-medium truncate">{title}</span>
            <Badge variant="secondary" className="text-xs">{grade}</Badge>
          </div>
        </div>

        {/* (2026-و40-w) بانر وضع الإضافة: بنستخرج من ملف تاني والأسئلة هتتنضاف تحت الحالية */}
        {appendingFile && (
          <div className="p-2.5 rounded-lg border border-dashed border-primary/40 bg-primary/5 text-[11px] font-semibold text-primary">
            ➕ بنضيف ملف تاني — الأسئلة الحالية ({extractedQuestions.length}) محفوظة، والجديدة هتتنزّل تحتها في آخر القايمة
          </div>
        )}

        {/* (2026-و40) سوتشر المصدر: ملف/رابط/يوتيوب (الشكل الحالي زي ما هو) | 📚 كتاب — صفحات محددة */}
        <div className="flex gap-2 p-1 rounded-lg bg-muted">
          <button type="button" onClick={function() { setSrcMode('file') }} className={"flex-1 flex items-center justify-center gap-1.5 py-2 rounded-md text-sm font-medium transition-all " + (srcMode === 'file' ? 'bg-card shadow-sm text-foreground' : 'text-muted-foreground hover:text-foreground')}>
            <Upload className="h-4 w-4" /> ملف / يوتيوب
          </button>
          <button type="button" onClick={function() { setSrcMode('book') }} className={"flex-1 flex items-center justify-center gap-1.5 py-2 rounded-md text-sm font-medium transition-all " + (srcMode === 'book' ? 'bg-card shadow-sm text-foreground' : 'text-muted-foreground hover:text-foreground')}>
            <BookOpen className="h-4 w-4" /> كتاب
          </button>
        </div>

        {/* (ز43) تنظيف رموز الاستخراج — حرف الـ N وبقايا escapes + تفكيك الاختيارات المدموجة */}
        <button
          type="button"
          onClick={runCleanupGarbage}
          disabled={cleanupBusy}
          className="w-full flex items-center justify-center gap-2 py-2.5 rounded-lg border border-rose-300 bg-rose-50 dark:bg-rose-950/30 dark:border-rose-800 text-rose-800 dark:text-rose-200 text-xs font-medium hover:bg-rose-100 dark:hover:bg-rose-900/40 transition-colors disabled:opacity-60"
        >
          {cleanupBusy ? <Loader2 className="h-4 w-4 animate-spin" /> : <span>🧹</span>}
          {cleanupBusy ? 'بيينضف…' : 'تنظيف رموز الاستخراج — حرف الـ N والرموز الغريبة + تفكيك الاختيارات المدموجة (ضغطة واحدة على كل الواجبات والامتحانات)'}
        </button>

        {srcMode === 'file' && (
        <>
        <div className="p-4 rounded-xl border-2 border-dashed border-primary/30 bg-primary/5 space-y-3">
          <div className="text-center">
            <Upload className="h-8 w-8 text-primary mx-auto mb-2" />
            <p className="text-sm font-medium">ارفع ملف الامتحان/الواجب أو صورة</p>
            <p className="text-[10px] text-muted-foreground">PDF، صورة، أو أي ملف فيه أسئلة</p>
          </div>
          <div className="flex items-center gap-2">
            <input ref={fileRef} type="file" accept=".pdf,.doc,.docx,image/*" className="hidden" onChange={function(e) { setFile(e.target.files?.[0] || null); setFileUrl('') }} />
            <Button type="button" variant="outline" onClick={function() { fileRef.current?.click() }} className="flex-1"><Upload className="h-4 w-4 ml-2" />{file ? file.name : 'اختار ملف من الجهاز'}</Button>
          </div>
          {file && <p className="text-xs text-muted-foreground text-center">{(file.size / 1024 / 1024).toFixed(1)} MB</p>}
          <div className="flex items-center gap-3"><div className="flex-grow h-px bg-border" /><span className="text-[11px] text-muted-foreground">أو</span><div className="flex-grow h-px bg-border" /></div>
          <div className="space-y-1.5">
            <Label className="text-xs">أو حط رابط الملف</Label>
            <Input placeholder="https://example.com/exam.pdf" value={fileUrl} onChange={function(e) { setFileUrl(e.target.value); if (e.target.value.trim()) { setFile(null) } }} dir="ltr" />
          </div>
        </div>

        <div className="flex items-center gap-3"><div className="flex-grow h-px bg-border" /><span className="text-[11px] text-muted-foreground">أو استخرج من فيديو</span><div className="flex-grow h-px bg-border" /></div>
        <div className={"p-4 rounded-xl border-2 space-y-3 transition-all " + (isYTMode ? 'border-red-500/50 bg-red-500/5' : 'border-dashed border-muted-foreground/30 bg-muted/30')}>
          <div className="flex items-center gap-2">
            <div className={"w-8 h-8 rounded-lg flex items-center justify-center " + (isYTMode ? 'bg-red-500/10' : 'bg-muted')}>
              <svg className={"h-5 w-5 " + (isYTMode ? 'text-red-500' : 'text-muted-foreground')} viewBox="0 0 24 24" fill="currentColor"><path d="M23.498 6.186a3.016 3.016 0 0 0-2.122-2.136C19.505 3.545 12 3.545 12 3.545s-7.505 0-9.377.505A3.017 3.017 0 0 0 .502 6.186C0 8.07 0 12 0 12s0 3.93.502 5.814a3.016 3.016 0 0 0 2.122 2.136c1.871.505 9.376.505 9.376.505s7.505 0 9.377-.505a3.015 3.015 0 0 0 2.122-2.136C24 15.93 24 12 24 12s0-3.93-.502-5.814zM9.545 15.568V8.432L15.818 12l-6.273 3.568z"/></svg>
            </div>
            <div className="flex-1 min-w-0">
              <p className={"text-sm font-medium " + (isYTMode ? 'text-red-500' : '')}>استخراج من فيديو يوتيوب</p>
              <p className="text-[10px] text-muted-foreground">الذكاء الاصطناعي هيشوف الفيديو ويطلع أسئلة</p>
            </div>
          </div>
          <Input
            placeholder="https://www.youtube.com/watch?v=..."
            value={youtubeUrl}
            onChange={function(e) { setYoutubeUrl(e.target.value); if (e.target.value.trim() && isYouTube(e.target.value)) { setFile(null); setFileUrl('') } }}
            dir="ltr"
            className={"text-sm " + (isYTMode ? 'border-red-500/50 focus-visible:ring-red-500/30' : '')}
          />
          {isYTMode && (
            <div className="space-y-3">
              <div className="space-y-1.5">
                <Label className="text-xs font-medium">عدد الأسئلة</Label>
                <div className="flex gap-2">
                  {[5, 10, 15, 20, 30].map(function(n) {
                    return (
                      <button key={n} type="button" onClick={function() { setNumQuestions(n) }} className={"flex-1 py-2 rounded-lg text-sm font-medium transition-all border " + (numQuestions === n ? 'border-red-500 bg-red-500/10 text-red-600' : 'border-muted hover:border-red-500/30')}>{n}</button>
                    )
                  })}
                </div>
              </div>
            </div>
          )}
        </div>
        </>
        )}

        {srcMode === 'book' && (
          /* ===== (2026-و40) وضع الكتاب — صفحات محددة من كتاب PDF كبير ===== */
          <div className="p-4 rounded-xl border-2 border-dashed border-sky-400/40 bg-sky-50 dark:bg-sky-950/20 space-y-3">
            <div className="text-center">
              <BookOpen className="h-8 w-8 text-sky-500 mx-auto mb-2" />
              <p className="text-sm font-medium">📚 كتاب — صفحات محددة</p>
              <p className="text-[10px] text-muted-foreground">افتح كتاب PDF كبير وحدد الصفحات — المنصة تقراها صفحة صفحة وتستخرج الأسئلة بترتيب الكتاب</p>
            </div>
            <div className="flex items-center gap-2">
              <input ref={bookFileRef} type="file" accept=".pdf" className="hidden" onChange={function(e) { handleBookFile(e.target.files?.[0] || null) }} />
              <Button type="button" variant="outline" onClick={function() { bookFileRef.current?.click() }} className="flex-1 border-sky-400/40 text-sky-700 dark:text-sky-400">
                {bookPdfLoading ? <Loader2 className="h-4 w-4 ml-2 animate-spin" /> : <BookOpen className="h-4 w-4 ml-2" />}
                {bookFile ? bookFile.name : 'اختر ملف الكتاب (PDF)'}
              </Button>
            </div>
            {/* (و45 بطلب المستر) الاستخراج بملف أو لينك — في وضع الكتاب كمان:
               لو الكتاب على لينك (Drive أو أي موقع) حط اللينك وهيتحمل من خلال
               بروكسي المنصة (بيحل CORS) ويفتح زي الملف بالظبط — الملف لو متحط
               بياخد الأسبقية. الملف الصغير الأسرع، واللينك أحسن للكتب الكبيرة */}
            <div className="space-y-1.5">
              <div className="flex items-center gap-3"><div className="flex-grow h-px bg-sky-200" /><span className="text-[11px] text-muted-foreground">أو ضع رابط PDF</span><div className="flex-grow h-px bg-sky-200" /></div>
              <div className="flex items-center gap-2">
                <Input placeholder="https://drive.google.com/… أو https://example.com/book.pdf" value={bookUrl} onChange={function(e) { setBookUrl(e.target.value) }} dir="ltr" className="flex-1" />
                <Button type="button" variant="outline" onClick={openBookFromLink} disabled={bookLinkLoading || !bookUrl.trim()} className="border-sky-400/40 text-sky-700 dark:text-sky-400 shrink-0">
                  {bookLinkLoading ? <Loader2 className="h-4 w-4 ml-2 animate-spin" /> : <LinkIcon className="h-4 w-4 ml-2" />}
                  افتح الرابط
                </Button>
              </div>
              <p className="text-[10px] text-muted-foreground">لو حطيت ملف ورابط، الملف هو اللي هيفتح. اللينك بيتحمل عن طريق المنصة (حماية + بلا مشاكل CORS) — مستحسن للكتب الكبيرة على Drive</p>
            </div>
            {/* (2026-و44) الكتب المحفوظة — سهم يفتح قايمة الكتب المضافة من تاب
               «الكتب والملازم» (ملف أو لينك) — دوست على الكتاب يفتح وتحدد صفحاته
               (2026-و106) ١ — اختيار المرحلة الأول: كتب المرحلة بتتصفي على طول */}
            <div className="space-y-1.5">
              <div className="space-y-1">
                <Label className="text-xs font-bold text-sky-700 dark:text-sky-300">١) اختار مرحلة الكتاب</Label>
                <select value={bookGradeFilter} onChange={function(e) { setBookGradeFilter(e.target.value); if (e.target.value && savedBooks.length === 0 && !savedBooksLoading) loadSavedBooks(); if (e.target.value) setShowSavedBooks(true) }} className="w-full h-9 rounded-md border border-sky-300/60 bg-transparent px-3 text-sm">
                  <option value="">كل الكتب — أو اختار مرحلة تتصفي بيها</option>
                  {gradesList.map(function (g) { return <option key={g.ar} value={g.ar}>{(g.emoji ? g.emoji + ' ' : '') + g.ar}</option> })}
                </select>
              </div>
              <button type="button" onClick={function () { var next = !showSavedBooks; setShowSavedBooks(next); if (next && savedBooks.length === 0 && !savedBooksLoading) loadSavedBooks() }} className="w-full flex items-center justify-between rounded-md border border-sky-300/60 bg-white/70 dark:bg-transparent px-3 py-2 text-sm font-bold text-sky-700 dark:text-sky-300 hover:bg-sky-100/60 dark:hover:bg-sky-900/30 transition-colors cursor-pointer">
                <span>٢) الكتب المحفوظة {bookGradeFilter ? (filteredSavedBooks.length + ' من ' + savedBooks.length + ' — ' + bookGradeFilter) : (savedBooks.length > 0 ? '(' + savedBooks.length + ')' : '')} — دوس على الكتاب يفتح على طول</span>
                <ChevronDown className={'h-4 w-4 transition-transform' + (showSavedBooks ? ' rotate-180' : '')} />
              </button>
              {showSavedBooks && (
                <div className="max-h-60 overflow-y-auto custom-scrollbar rounded-md border border-border">
                  {savedBooksLoading ? (
                    <div className="flex items-center justify-center py-4"><Loader2 className="h-4 w-4 animate-spin text-muted-foreground" /></div>
                  ) : filteredSavedBooks.length === 0 ? (
                    <p className="text-xs text-muted-foreground text-center py-4 px-3">{bookGradeFilter ? 'مفيش كتب محفوظة للمرحلة دي — غير الفلتر أو ضيف كتب من تاب «الكتب والملازم»' : 'مفيش كتب محفوظة — ضيف الكتب من تاب «الكتب والملازم» بالملف أو باللينك وهتلاقيها هنا ثابتة'}</p>
                  ) : filteredSavedBooks.map(function (b: any) {
                    var srcLabel = b.sourceUrl ? '🔗 لينك خارجي' : (b.filePath ? '📄 ملف محفوظ' : '')
                    return (
                      <button key={b.id} type="button" onClick={function () { openSavedBook(b) }} className="w-full text-right px-3 py-2 border-b border-border/50 last:border-0 hover:bg-muted/60 transition-colors cursor-pointer">
                        <p className="text-xs font-bold truncate">📕 {b.title}</p>
                        <p className="text-[10px] text-muted-foreground">{srcLabel}{b.grade ? ' — ' + b.grade : ''}</p>
                      </button>
                    )
                  })}
                </div>
              )}
            </div>
            {/* (ز42) شارة الكتاب المفتوح — تأكيد واضح: الاستخراج هينزل من الكتاب ده بالظبط */}
            {bookFile && bookNumPages > 0 && (
              <div className="flex items-start gap-2 p-2.5 rounded-lg border border-emerald-400/50 bg-emerald-500/10">
                <span className="text-lg leading-none mt-0.5">📕</span>
                <div className="min-w-0 flex-1">
                  <p className="text-xs font-bold text-emerald-700 dark:text-emerald-400 truncate">الكتاب المفتوح: {bookName || bookFile.name} ✓</p>
                  <p className="text-[10px] text-emerald-700/80 dark:text-emerald-400/80 mt-0.5">ده المصدر اللي هيطلع منه الاستخراج — الصفحات هتتوخذ من الكتاب ده بالظبط ({bookNumPages} صفحة). عايز كتاب تاني؟ اختاره من «الكتب المحفوظة» فوق أو ارفع ملف جديد.</p>
                </div>
              </div>
            )}
            {bookFile && <p className="text-xs text-muted-foreground text-center">{(bookFile.size / 1024 / 1024).toFixed(1)} MB</p>}
            {bookNumPages > 0 && <p className="text-xs text-center font-medium text-sky-600 dark:text-sky-400">عدد صفحات الكتاب: {bookNumPages}</p>}
            <div className="grid grid-cols-2 gap-2">
              <div className="space-y-1">
                <Label className="text-xs">من صفحة</Label>
                <Input type="number" min={1} max={bookNumPages || undefined} value={bookFrom} onChange={function(e) { var v = parseInt(e.target.value) || 1; setBookFrom(v); if (bookTo < v) setBookTo(v) }} />
              </div>
              <div className="space-y-1">
                <Label className="text-xs">إلى صفحة</Label>
                <Input type="number" min={1} max={bookNumPages || undefined} value={bookTo} onChange={function(e) { setBookTo(parseInt(e.target.value) || 1) }} />
              </div>
            </div>
            {bookNumPages > 0 && (bookFrom < 1 || bookTo > bookNumPages || bookTo < bookFrom) && (
              <p className="text-[11px] text-red-500">النطاق غير صحيح — الصفحات من 1 إلى {bookNumPages}</p>
            )}
            {bookPagesSelected > 30 && (
              <p className="text-[11px] text-amber-600 dark:text-amber-400 bg-amber-100 dark:bg-amber-900/30 p-2 rounded-md">اخترت {bookPagesSelected} صفحة — دي كتير. اشتغل على مراحل (مثلاً 1–30 وبعدين 31–60) عشان الذاكرة والوقت.</p>
            )}
            <div className="flex gap-2 flex-wrap">
              <label className={"flex items-center gap-1.5 text-sm cursor-pointer p-2 rounded-md border " + (bookMode === 'all' ? 'border-primary bg-primary/5' : 'border-border')}>
                <input type="radio" name="bookMode" checked={bookMode === 'all'} onChange={function() { setBookMode('all') }} />
                كل الأسئلة في الصفحات
              </label>
              <label className={"flex items-center gap-1.5 text-sm cursor-pointer p-2 rounded-md border " + (bookMode === 'top' ? 'border-primary bg-primary/5' : 'border-border')}>
                <input type="radio" name="bookMode" checked={bookMode === 'top'} onChange={function() { setBookMode('top') }} />
                أهم
                <Input type="number" min={1} max={100} value={bookCount} onClick={function(e) { e.stopPropagation() }} onChange={function(e) { setBookCount(Math.max(1, parseInt(e.target.value) || 10)) }} className="h-7 w-16 text-xs" />
                سؤال
              </label>
            </div>
            <div className="space-y-1.5">
              <Label className="text-xs">اسم الكتاب (اختياري — بيتخزن كعنوان)</Label>
              <Input placeholder="مثال: مذكرة الفصل الأول — الباب التاني" value={bookName} onChange={function(e) { setBookName(e.target.value) }} />
            </div>
          </div>
        )}

        {statusMsg && <div className="flex items-center gap-2 p-3 rounded-lg bg-purple-500/10 text-purple-600 dark:text-purple-400"><Loader2 className="h-4 w-4 animate-spin" /><p className="text-sm">{statusMsg}</p></div>}
        <Button className="w-full" size="lg" onClick={function() { if (srcMode === 'book') handleExtractBook(); else handleExtract() }} disabled={!canExtract || extracting}>
          {extracting ? <Loader2 className="h-5 w-5 ml-2 animate-spin" /> : srcMode === 'book' ? <BookOpen className="h-5 w-5 ml-2" /> : (isYTMode ? <PlayCircle className="h-5 w-5 ml-2" /> : <Sparkles className="h-5 w-5 ml-2" />)}
          {extracting ? 'جاري الاستخراج...' : (srcMode === 'book' ? 'استخراج من الصفحات' : (isYTMode ? 'استخراج أسئلة من الفيديو' : 'استخراج الأسئلة'))}
        </Button>
      </div>
    )
  }

  var updateQuestion = function(qi: number, field: string, value: any) {
    var updated = extractedQuestions.map(function(q, i) {
      if (i !== qi) return q
      if (field === 'question') return Object.assign({}, q, { question: value })
      if (field === 'correct') return Object.assign({}, q, { correct: value })
      if (field === 'modelAnswer') return Object.assign({}, q, { modelAnswer: value })
      if (field === 'points') return Object.assign({}, q, { points: value })
      if (field === 'toggleType') {
        if (q.type === 'writing') return Object.assign({}, q, { type: 'mcq', options: ['-','-','-','-'], correct: 0, points: 1 })
        return Object.assign({}, q, { type: 'writing', options: [], correct: -1, points: 5 })
      }
      if (field.startsWith('option_')) {
        var oi = parseInt(field.split('_')[1])
        var newOpts = q.options.slice(); newOpts[oi] = value
        return Object.assign({}, q, { options: newOpts })
      }
      return q
    })
    setExtractedQuestions(updated)
  }

  var deleteQuestion = function(qi: number) { setExtractedQuestions(extractedQuestions.filter(function(_, i) { return i !== qi })) }
  var addQuestion = function() { setExtractedQuestions(extractedQuestions.concat([{ type: 'mcq', question: '', options: ['-','-','-','-'], correct: 0, points: 1 }])) }
  var addWritingQuestion = function() { setExtractedQuestions(extractedQuestions.concat([{ type: 'writing', question: '', options: [], correct: -1, points: 5, modelAnswer: '' }])) }

  /* ============================================================
   * (و47) الحل بالذكاء الاصطناعي — زرار في شاشة المراجعة:
   *  بيبعت الأسئلة دفعات (3 سؤال في كل طلب) على /api/ai/solve-questions،
   *  والسيرفر بيقرا رسومات الأسئلة والاختيارات من Media ويبص عليها بعينه:
   *   • اختيارات نصية → يحدد الإجابة الصحيحة
   *   • اختيارات رسومات → يشوف الرسمة الصحيحة ويحط عليها (correct)
   *   • مقالي → يكتب حل بسيط خطوة بخطوة يفهمه الطالب
   *  والأستاذ يعدل أي حل من نفس الشاشة قبل الحفظ.
   * ============================================================ */
  var aiSolveAll = async function () {
    if (aiSolving || extractedQuestions.length === 0) return
    setAiSolving(true)
    var total = extractedQuestions.length
    var solvedCount = 0, failCount = 0
    try {
      var BATCH = 3
      for (var start = 0; start < total; start += BATCH) {
        var endSlice = Math.min(total, start + BATCH)
        setStatusMsg('الذكاء الاصطناعي بيحل… ' + (start + 1) + '–' + endSlice + ' من ' + total + ' سؤال')
        var payload = extractedQuestions.slice(start, endSlice).map(function (q: any, bi: number) {
          var isWriting = q.type === 'writing' || q.type === 'essay'
          return {
            i: start + bi,
            type: isWriting ? 'writing' : 'mcq',
            question: String(q.question || q.q || ''),
            options: Array.isArray(q.options) ? q.options : [],
            figureUrl: q.figure && q.figure.url ? String(q.figure.url) : '',
            optionFigureUrls: Array.isArray(q.optionFigures) ? q.optionFigures.map(function (ofg: any) { return ofg && ofg.url ? String(ofg.url) : '' }) : [],
          }
        })
        var okBatch = false
        for (var attempt = 0; attempt < 2 && !okBatch; attempt++) {
          try {
            var ctrl = new AbortController()
            var tmr = setTimeout(function () { ctrl.abort() }, 200000)
            var res = await fetch('/api/ai/solve-questions', {
              method: 'POST',
              headers: { 'Content-Type': 'application/json' },
              body: JSON.stringify({ questions: payload }),
              signal: ctrl.signal,
            })
            clearTimeout(tmr)
            var data = await res.json()
            if (res.ok && data && Array.isArray(data.solved) && data.solved.length > 0) {
              var solvedMap: any = {}
              data.solved.forEach(function (s: any) { if (s && s.i >= 0) solvedMap[s.i] = s })
              setExtractedQuestions(function (prev) {
                return prev.map(function (q: any, idx: number) {
                  var s = solvedMap[idx]
                  if (!s) return q
                  var upd: any = Object.assign({}, q)
                  var isW = q.type === 'writing' || q.type === 'essay'
                  if (!isW) {
                    var c = parseInt(String(s.correct), 10)
                    var optCount = Array.isArray(q.options) && q.options.length > 0 ? q.options.length : (Array.isArray(q.optionFigures) ? q.optionFigures.filter(Boolean).length : 0)
                    if (isFinite(c) && c >= 0 && (optCount <= 0 || c < optCount)) upd.correct = c
                  }
                  var ma = String(s.modelAnswer || '').trim()
                  if (ma) upd.modelAnswer = ma
                  return upd
                })
              })
              solvedCount += Object.keys(solvedMap).length
              okBatch = true
            } else if (res.ok) {
              okBatch = true /* الرد فاضي — نعدي على الباتش ده من غير فشل */
            }
          } catch (eB: any) {
            if (eB && eB.name === 'AbortError') throw eB
          }
          if (!okBatch && attempt === 0) await new Promise(function (r) { setTimeout(r, 1500) })
        }
        if (!okBatch) failCount += endSlice - start
      }
      setStatusMsg('')
      if (solvedCount > 0) {
        var msg = 'الذكاء الاصطناعي حل ' + solvedCount + ' سؤال ✅ — راجع الحلول وعدّل أي حاجة قبل الحفظ'
        if (failCount > 0) msg += ' — (' + failCount + ' سؤال معملش حل، جرب دوس الحل تاني)'
        toast.success(msg)
      } else {
        toast.error('مقدرتش أحل الأسئلة — جرب تاني')
      }
    } catch (err: any) {
      setStatusMsg('')
      if (err && err.name === 'AbortError') toast.error('انتهت مهلة الحل — جرب تاني')
      else toast.error('خطأ في الحل: ' + (err.message || ''))
    }
    setAiSolving(false)
  }

  var handleSave = async function() {
    if (extractedQuestions.length === 0) { toast.error('مفيش أسئلة عشان تحفظ'); return }
    setSaving(true); setStatusMsg('بيحفظ في الداتابيز...')
    try {
      var fd = new FormData()
      fd.append('type', extractType); fd.append('grade', grade); fd.append('title', title)
      fd.append('questions', JSON.stringify(extractedQuestions))
      // (2026-و25 نقل 25-b1) إعدادات الامتحان تتبعت مع الحفظ (مسار الحفظ بتاع القائد)
      if (extractType === 'exam') {
        if (exShowResult) fd.append('showResult', 'true')
        if (exTimeLimit && Number(exTimeLimit) > 0) fd.append('timeLimitMin', String(Number(exTimeLimit)))
      }
      if (exScheduledAt) fd.append('scheduledAt', new Date(exScheduledAt).toISOString())
      // Save endpoint: /api/ai-extract-questions
      var res = await fetch('/api/ai-extract-questions', { method: 'POST', body: fd })
      var data = await res.json()
      if (res.ok && data.success) { toast.success(data.message || 'تم الحفظ بنجاح!'); onRefresh(); resetAll() }
      else { toast.error(data.error || 'حصلت مشكلة في الحفظ') }
    } catch (err: any) { toast.error('مشكلة في الاتصال: ' + (err.message || '')) }
    setSaving(false); setStatusMsg('')
  }

  var renderStep3 = function() {
    return (
      <div className="space-y-4">
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-2">
            <button type="button" onClick={function() { setStep(2) }} className="text-sm text-muted-foreground hover:text-foreground flex items-center gap-1"><X className="h-4 w-4" /> رجوع</button>
            <Badge variant="outline" className={"text-xs " + (extractType === 'exam' ? 'border-blue-500/50 text-blue-600' : 'border-emerald-500/50 text-emerald-600')}>{extractType === 'exam' ? 'امتحان' : 'واجب'}</Badge>
            <span className="text-sm font-medium truncate">{title}</span>
            <Badge variant="secondary" className="text-xs">{grade}</Badge>
          </div>
          <Badge className="bg-purple-500/10 text-purple-600 dark:text-purple-400 border-0">{extractedQuestions.length} سؤال</Badge>
        </div>
        <p className="text-xs text-muted-foreground">راجع الأسئلة قبل ما تحفظ. للاختياري: دوس على الدايرة جناب الإجابة الصح. للمقالي: اكتب الإجابة النموذجية والتصحيح الذكي هيفهم إجابات الطلبة بالمعنى.</p>
        {/* (2026-و40-w) زرار بارز في أعلى المراجعة: استخراج من ملف تاني — الأسئلة الجديدة بتتنضاف تحت الحالية (ممنوع الاستبدال) */}
        {extractedQuestions.length > 0 && (
          <button
            type="button"
            onClick={startAppendFile}
            className="w-full flex items-center justify-center gap-2 p-3 rounded-xl border-2 border-dashed border-primary/50 bg-primary/5 text-primary font-bold text-sm hover:bg-primary/10 transition-colors"
          >
            ➕ أضف ملف تاني — أسئلته هتتنزّل تحت الحالية
          </button>
        )}
        {statusMsg && <div className="flex items-center gap-2 p-3 rounded-lg bg-purple-500/10 text-purple-600 dark:text-purple-400"><Loader2 className="h-4 w-4 animate-spin" /><p className="text-sm">{statusMsg}</p></div>}

        <div className="flex gap-2">
          <Button variant="outline" size="sm" onClick={addQuestion} className="gap-1"><Plus className="h-4 w-4" />أضف سؤال اختياري</Button>
          <Button variant="outline" size="sm" onClick={addWritingQuestion} className="gap-1 border-amber-500/50 text-amber-600 hover:bg-amber-500/10"><Plus className="h-4 w-4" />أضف سؤال مقالي</Button>
        </div>

        {/* ===== (2026-و25 نقل 25-b1) إعدادات الامتحان — خطوة المراجعة قبل الحفظ ===== */}
        <div className="space-y-2.5 p-3 rounded-lg border border-blue-400/40 bg-blue-500/5">
          <div className="flex items-center gap-2">
            <Settings className="h-3.5 w-3.5 text-blue-500" />
            <Label className="text-sm font-semibold text-blue-600 dark:text-blue-400">إعدادات {extractType === 'exam' ? 'الامتحان' : 'الواجب'}</Label>
          </div>
          {extractType === 'exam' && (
            <div className="flex items-center justify-between gap-2">
              <div className="min-w-0">
                <p className="text-[11px] font-semibold">إظهار الإجابات للطالب بعد التسليم</p>
                <p className="text-[9px] text-muted-foreground">{exShowResult ? 'الطالب هيشوف درجة الاختياري وتفاصيل كل سؤال فورًا بعد التسليم' : 'مطفأ — النتيجة هتفضل عند المستر بس (افتراضي)'}</p>
              </div>
              <Switch checked={exShowResult} onCheckedChange={function (v) { setExShowResult(v) }} />
            </div>
          )}
          <div className="grid gap-2 sm:grid-cols-2">
            {extractType === 'exam' && (
              <div className="space-y-1">
                <Label className="text-[10px]">مدة الامتحان بالدقائق (اختياري)</Label>
                <Input type="number" min={0} placeholder="بلا وقت" value={exTimeLimit} onChange={function (e) { setExTimeLimit(e.target.value) }} className="h-8 text-xs" dir="ltr" />
              </div>
            )}
            <div className="space-y-1">
              <Label className="text-[10px]">موعد ظهور {extractType === 'exam' ? 'الامتحان' : 'الواجب'} للطلاب (اختياري — فاضي = يظهر فورًا)</Label>
              <div className="flex items-center gap-1.5">
                <Input type="datetime-local" value={exScheduledAt} onChange={function (e) { setExScheduledAt(e.target.value) }} className="h-8 text-xs" dir="ltr" />
                {exScheduledAt && (
                  <Button type="button" variant="ghost" size="sm" className="h-8 px-1.5 text-destructive shrink-0" onClick={function () { setExScheduledAt('') }}><X className="h-3.5 w-3.5" /></Button>
                )}
              </div>
              {exScheduledAt && (
                <p className="text-[9px] text-blue-600 dark:text-blue-400">مجدول — يظهر {formatEgyptian(exScheduledAt)}</p>
              )}
            </div>
          </div>
        </div>

        <div className="space-y-3 max-h-[500px] overflow-y-auto custom-scrollbar">
          {extractedQuestions.map(function(q, qi) {
            var qType = isWritingQuestion(q) ? 'writing' : 'mcq' /* (و45) اختيارات صور = اختياري */
            /* (2026-و40-w) فاصل خفيف بين مجموعات الملفات (srcName بيتبدل) */
            var prevSrc = qi > 0 ? String(extractedQuestions[qi - 1].srcName || '') : ''
            var curSrc = String(q.srcName || '')
            var showFileDivider = qi > 0 && prevSrc !== curSrc
            var hasTablePreview = !!(q.table && Array.isArray(q.table.rows) && q.table.rows.length > 0)
            var hasFigurePreview = !!(q.figure && q.figure.bbox)
            /* (و43) بعد الرفع اليدوي (url من غير bbox) نفس الصف بتعرض الصورة + زرار الإزالة
               لأن معاينة الرسمة العادية بتشتغل بـ bbox بس
               (و45) تحذير «السؤال ده فيه رسمة» اتلغى خالص بطلب المستر */
            var hasManualFigureUrl = !!(q.figure && q.figure.url)
            return (
              <Fragment key={qi}>
                {showFileDivider && (
                  <div className="flex items-center gap-2 pt-1">
                    <span className="h-px flex-1 bg-primary/20" />
                    <span className="text-[10px] font-bold text-primary/70">{curSrc || ('الملف ' + (fileBatchCount))}</span>
                    <span className="h-px flex-1 bg-primary/20" />
                  </div>
                )}
              <div className={"p-3 rounded-lg border bg-card space-y-2 " + (qType === 'writing' ? 'border-amber-500/30' : '')}>
                <div className="flex items-center justify-between">
                  <div className="flex items-center gap-2 flex-wrap">
                    <span className="text-xs font-bold text-primary">س{qi + 1}</span>
                    <Badge variant="outline" className={"text-[9px] " + (qType === 'mcq' ? 'border-blue-500/40 text-blue-600' : 'border-amber-500/40 text-amber-600')}>{qType === 'mcq' ? 'اختياري' : 'مقالي'}</Badge>
                    {/* (2026-و40-w) بادج ورقة العمل: فيها جدول / فيها رسمة + صفحة المصدر */}
                    {hasTablePreview && <Badge variant="outline" className="text-[9px] border-sky-500/40 text-sky-600">📋 فيها جدول</Badge>}
                    {hasFigurePreview && <Badge variant="outline" className="text-[9px] border-violet-500/40 text-violet-600">📐 فيها رسمة</Badge>}
                    {typeof q.sourcePage === 'number' && q.sourcePage > 0 && (
                      <Badge variant="outline" className="text-[9px] border-amber-500/40 text-amber-600">صفحة {q.sourcePage}{curSrc ? ' — ' + curSrc : ''}</Badge>
                    )}
                  </div>
                  <div className="flex items-center gap-1">
                    <Button type="button" variant="ghost" size="sm" className="h-6 text-[10px] px-1.5" onClick={function() { updateQuestion(qi, 'toggleType', null) }}>{qType === 'mcq' ? 'حوّله مقالي' : 'حوّله اختياري'}</Button>
                    <Button type="button" variant="ghost" size="sm" className="h-6 w-6 p-0 text-destructive" onClick={function() { deleteQuestion(qi) }}><Trash2 className="h-3 w-3" /></Button>
                  </div>
                </div>
                <Input value={q.question} onChange={function(e) { updateQuestion(qi, 'question', e.target.value) }} placeholder="نص السؤال..." className="text-sm" />
                {/* (2026-و40-w) معاينة الجدول (الخانات المظللة الطالب يكتبها) + الرسمة المقصوصة */}
                {hasTablePreview && (
                  <div className="p-2 rounded-md bg-sky-500/5 border border-sky-500/20">
                    <p className="text-[9px] font-semibold text-muted-foreground mb-1">📋 معاينة الجدول — الخانات المظللة الطالب يكتبها:</p>
                    <WorksheetTableReadonly table={q.table} />
                  </div>
                )}
                {hasFigurePreview && (
                  <div className="p-2 rounded-md bg-violet-500/5 border border-violet-500/20">
                    <div className="flex items-center justify-between gap-2">
                      <p className="text-[9px] font-semibold text-muted-foreground mb-1">📐 رسمة السؤال:</p>
                      {/* (و52/ز42) محرر قص يدوي — أي قص أوتوماتيك طلع ناقص/متلخبط يتظبط بإيد المستر في ثواني */}
                      <button type="button" onClick={function() { setCropEdit({ qi: qi, kind: 'q', oi: -1, page: parseInt(String((q.figure && q.figure.page) || q.sourcePage || 1), 10) || 1, bbox: (q.figure && q.figure.bbox) || null }) }} className="text-[9px] font-bold text-violet-600 dark:text-violet-400 hover:underline">✂️ عدّل القص</button>
                    </div>
                    <WorksheetFigure figure={q.figure} />
                  </div>
                )}
                {/* (و45 بطلب المستر) تحذير «السؤال ده محتاج رسم» اتلغى خالص —
                   كان بينبّه غلط على أسئلة مش محتاجة رسمة. القص أوتوماتيك شغال،
                   وزرار 📷 لرفع رسمة السؤال يدويًا لسه موجود اختياريًا — وصورة
                   الرسمة المرفوعة يدويًا لسه بتتعرض مع زرار الإزالة */}
                {hasManualFigureUrl && !(q.figure && q.figure.bbox) && (
                  <div className="flex items-center gap-2 flex-wrap p-2 rounded-md border border-border text-[11px]">
                    {/* eslint-disable-next-line @next/next/no-img-element */}
                    <img src={q.figure.url} alt="رسمة السؤال" className="max-h-16 rounded border bg-white object-contain" onError={function (e) { var t = e.currentTarget as HTMLImageElement; t.style.display = 'none' }} />
                    <button type="button" className="font-bold px-2 py-1 rounded-md border border-destructive/40 text-destructive hover:bg-destructive/10" onClick={function () { removeFigure(qi) }}>✕ إزالة</button>
                  </div>
                )}
                {!q.figure && (
                  <label className="inline-flex items-center gap-1 cursor-pointer text-[11px] text-muted-foreground hover:text-foreground transition-colors w-fit">
                    📷 رفع رسمة للسؤال (اختياري)
                    <input ref={function (el) { figureInputRefs.current['q' + qi] = el }} type="file" accept="image/*" hidden onChange={function (e) { var f = e.target.files && e.target.files[0]; e.target.value = ''; handleFigureUpload(qi, f || null) }} />
                  </label>
                )}
                {/* المعاينة الحية — زي ما الطالب هيشوف بالظبط (كسور وأسوس مُنسّقة) */}
                <QuestionPreview question={q.question} options={qType === 'writing' ? undefined : q.options} correct={qType === 'writing' ? undefined : q.correct} modelAnswer={q.modelAnswer} />
                {qType === 'writing' ? (
                  <div className="space-y-2">
                    <textarea
                      value={q.modelAnswer || ''}
                      onChange={function(e) { updateQuestion(qi, 'modelAnswer', e.target.value) }}
                      placeholder="الإجابة النموذجية (التصحيح الذكي هيصحح على أساسها ويفهم معنى الإجابة مش الحرف)..."
                      rows={3}
                      dir="auto"
                      className="w-full p-2 rounded-lg border border-input bg-background text-xs min-h-[60px]"
                    />
                    <div className="flex items-center gap-2">
                      <Label className="text-[10px] text-muted-foreground">درجة السؤال:</Label>
                      <Input type="number" min={1} max={100} value={q.points || 5} onChange={function(e) { updateQuestion(qi, 'points', parseInt(e.target.value) || 5) }} className="h-7 w-20 text-xs" />
                    </div>
                  </div>
                ) : (
                  <div className="grid grid-cols-2 gap-2">
                    {q.options.map(function(opt: string, oi: number) {
                      /* (و43) صورة الاختيار: optionFigures[i] = { url } — مصفوفة متوازية مع options
                         (و45 بطلب المستر) مفيش أي تنبيه أو إلزام لصور الاختيارات —
                         زرار 📷 بقى أداة اختيارية بس: مفيش كهرماني ولا نبض ولا تحذير */
                      var optFigUrl = (q.optionFigures && q.optionFigures[oi] && q.optionFigures[oi].url) || ''
                      return (
                        <div key={oi} className="space-y-1">
                          <div className="flex items-center gap-1.5">
                            <button type="button" className={"w-5 h-5 rounded-full border-2 flex items-center justify-center text-[10px] transition-colors shrink-0 " + (q.correct === oi ? 'border-primary bg-primary text-primary-foreground' : 'border-muted-foreground/30 hover:border-primary/50')} onClick={function() { updateQuestion(qi, 'correct', oi) }}>{["أ","ب","ت","ث"][oi]}</button>
                            <Input value={opt} onChange={function(e) { updateQuestion(qi, 'option_' + oi, e.target.value) }} placeholder={"الخيار " + (oi + 1)} className="h-8 text-xs" />
                            {/* (و43) رفع صورة للاختيار — أداة اختيارية بالكامل (و45) */}
                            <input ref={function (el) { figureInputRefs.current['q' + qi + '_' + oi] = el }} type="file" accept="image/*" className="hidden" onChange={function (e) { var f = e.target.files && e.target.files[0]; e.target.value = ''; handleOptionFigureUpload(qi, oi, f || null) }} />
                            <button type="button" title="رفع صورة للاختيار (اختياري)" className="text-[11px] leading-none px-1 py-1 rounded border border-border shrink-0 transition-colors hover:bg-muted" onClick={function () { var el = figureInputRefs.current['q' + qi + '_' + oi]; if (el) el.click() }}>📷</button>
                            {/* (و52/ز42) ✂️ تعديل قص رسمة الاختيار — لما القص الأوتوماتيك يطلع ناقص أو متلخبط */}
                            {q.optionFigures && q.optionFigures[oi] && (q.optionFigures[oi].bbox || q.optionFigures[oi].url) && (
                              <button type="button" title="تعديل قص رسمة الاختيار" onClick={function () { setCropEdit({ qi: qi, kind: 'of', oi: oi, page: parseInt(String((q.optionFigures[oi] && q.optionFigures[oi].page) || q.sourcePage || 1), 10) || 1, bbox: (q.optionFigures[oi] && q.optionFigures[oi].bbox) || null }) }} className="text-[11px] leading-none px-1 py-1 rounded border border-violet-400/50 text-violet-600 dark:text-violet-400 shrink-0 transition-colors hover:bg-violet-500/10">✂️</button>
                            )}
                          </div>
                          {optFigUrl && (
                            <div className="flex items-center gap-1">
                              {/* eslint-disable-next-line @next/next/no-img-element */}
                              <img src={optFigUrl} alt={"صورة الاختيار " + (oi + 1)} className="max-h-16 rounded border bg-white object-contain" onError={function (e) { var t = e.currentTarget as HTMLImageElement; t.style.display = 'none' }} />
                              <button type="button" title="إزالة صورة الاختيار" className="text-[10px] text-destructive shrink-0" onClick={function () { removeOptionFigure(qi, oi) }}>✕</button>
                            </div>
                          )}
                        </div>
                      )
                    })}
                  </div>
                )}
              </div>
              </Fragment>
            )
          })}
        </div>

        <div className="flex gap-2">
          <Button variant="outline" size="sm" onClick={addQuestion} className="gap-1"><Plus className="h-4 w-4" />أضف سؤال اختياري</Button>
          <Button variant="outline" size="sm" onClick={addWritingQuestion} className="gap-1 border-amber-500/50 text-amber-600 hover:bg-amber-500/10"><Plus className="h-4 w-4" />أضف سؤال مقالي</Button>
        </div>

        <div className="flex gap-2 pt-2">
          {/* (و47) الحل بالذكاء الاصطناعي — قبل الحفظ: بيحل كل الأسئلة (اختيارات/رسومات/مقالي)
             والأستاذ يعدل في الحل من الشاشة دي قبل ما يحفظ للطلبة */}
          <Button
            variant="outline"
            className="border-violet-500/60 text-violet-600 dark:text-violet-400 hover:bg-violet-500/10"
            onClick={aiSolveAll}
            disabled={aiSolving || saving || extractedQuestions.length === 0}
            title="الذكاء الاصطناعي يحل كل الأسئلة: يحدد إجابة الاختيارات (ويشوف رسومات الاختيارات بعينه ويحط على الصحيحة) ويكتب حل بسيط للمقالي — وبعد كده تعدل براحتك"
          >
            {aiSolving ? <Loader2 className="h-4 w-4 ml-1 animate-spin" /> : <Sparkles className="h-4 w-4 ml-1" />}
            {aiSolving ? 'بيحل…' : 'حل بالذكاء الاصطناعي'}
          </Button>
          <Button className="flex-1" onClick={handleSave} disabled={saving || extractedQuestions.length === 0}>
            {saving ? <Loader2 className="h-4 w-4 ml-1 animate-spin" /> : <Save className="h-4 w-4 ml-1" />}
            {saving ? 'بيحفظ...' : 'حفظ في الداتابيز'}
          </Button>
          <Button variant="outline" onClick={resetAll}>إلغاء</Button>
        </div>
        <p className="text-[10px] text-muted-foreground mt-1">
          {aiSolving
            ? 'الذكاء الاصطناعي بيحل الأسئلة دفعة دفعة — سيبه يخلص ثم راجع الحلول'
            : '💡 ملف مش محلول؟ دوس «حل بالذكاء الاصطناعي» — يحل كل الأسئلة ويحدد رسمة الاختيار الصحيحة، وبعدين عدّل أي حل قبل الحفظ'}
        </p>
      </div>
    )
  }

  return (
    <Card>
      <CardHeader className="pb-3">
        <CardTitle className="text-lg flex items-center gap-2"><Sparkles className="h-5 w-5 text-purple-500" />استخراج الأسئلة بالذكاء الاصطناعي</CardTitle>
      </CardHeader>
      <CardContent>
        <div className="flex items-center justify-center gap-2 mb-6">
          {[1, 2, 3].map(function(s) {
            var isActive = step === s
            var isDone = step > s
            return (
              <div key={s} className="flex items-center gap-2">
                <div className={"w-8 h-8 rounded-full flex items-center justify-center text-xs font-bold transition-colors " + (isDone ? 'bg-emerald-500 text-white' : isActive ? 'bg-primary text-primary-foreground' : 'bg-muted text-muted-foreground')}>{isDone ? <Check className="h-4 w-4" /> : s}</div>
                {s < 3 && <div className={"w-12 h-0.5 " + (isDone ? 'bg-emerald-500' : 'bg-muted')} />}
              </div>
            )
          })}
        </div>
        <div className="flex justify-center gap-6 mb-4 text-[10px] text-muted-foreground">
          <span className={step >= 1 ? 'text-primary font-medium' : ''}>النوع والبيانات</span>
          <span className={step >= 2 ? 'text-primary font-medium' : ''}>رفع واستخراج</span>
          <span className={step >= 3 ? 'text-primary font-medium' : ''}>مراجعة وحفظ</span>
        </div>
        {step === 1 && renderStep1()}
        {step === 2 && renderStep2()}
        {step === 3 && renderStep3()}
        {/* (و52/ز42) محرر قص الرسمات اليدوي — يشتغل من مصدر القص الأخير (المستند المفتوح أو الملف الأصلي) */}
        {cropEdit && (
          <FigureCropEditor
            target={cropEdit}
            source={{ file: (lastCropSourceRef.current && lastCropSourceRef.current.file) || null, doc: (lastCropSourceRef.current && lastCropSourceRef.current.doc) || null }}
            sourceMediaId={sourceMediaRef.current || ''}
            onSaved={function (url, bbox, page) { applyFigureCrop(cropEdit, url, bbox, page) }}
            onClose={function () { setCropEdit(null) }}
          />
        )}
      </CardContent>
    </Card>
  )
}
  
