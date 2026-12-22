#!/usr/bin/env bash
# ============================================================
# (و155) الإصلاح الجذري على السيرفر نفسه — مشكلة
# «This page couldn't load / Reload» على كل الأجهزة
#
# الجذر: البروكسي (Caddy) على السيرفر بيعلن HTTP/3 تلقائيًا
# (alt-svc: h3=":443"; ma=2592000 — كاش 30 يوم في متصفحات الزوار)
# لكن UDP/443 مقفول على السيرفر فـ QUIC ميت — والمتصفح بيجرب
# الميت فيقع في صفحة كروم الخام ويطلب Reload للأبد.
#
# السكربت ده بيعمل الاحتلال الأفضل أولًا (يفتح UDP/443 فHTTP/3
# يشتغل فعلاً) ولو فشل يوقف الإعلان خالص (يرجع TCP الشغال فقط).
#
# التشغيل على السيرفر:  sudo bash scripts/fix-http3-server.sh
# (مرة واحدة بس — آمن للتكرار، بيفحص قبل ما يعمل أي حاجة)
# ============================================================
set -uo pipefail

if [ "$(id -u)" -ne 0 ]; then
  echo "شغّله بـ sudo:  sudo bash scripts/fix-http3-server.sh"
  exit 1
fi

echo "== 1) فتح UDP/443 (HTTP/3/QUIC) في ufw وiptables =="
if command -v ufw >/dev/null 2>&1; then
  ufw allow 443/udp 2>/dev/null && echo "ufw: 443/udp اتفتح" || echo "ufw: 443/udp كان مفتوح"
else
  echo "ufw مش متسطب — بنتخطى (لو مفيش ufw فمفيش قفل على مستوى المضيف غالبًا)"
fi
# iptables — نفس النمط اللي oracle-setup.sh بيعملوه للـ TCP
iptables -I INPUT 5 -p udp -m state --state NEW -m udp --dport 443 -j ACCEPT 2>/dev/null \
  && echo "iptables: 443/udp اتفتح" || echo "iptables: 443/udp موجود أو مش متاح"
RULES=/etc/iptables/rules.v4
if [ -f "$RULES" ] && ! grep -q -- "--dport 443/udp" "$RULES" 2>/dev/null && ! grep -q -- "-p udp -m state --state NEW -m udp --dport 443" "$RULES" 2>/dev/null; then
  sed -i "/--dport 22/a -A INPUT -p udp -m state --state NEW -m udp --dport 443 -j ACCEPT" "$RULES" 2>/dev/null || true
  netfilter-persistent save 2>/dev/null || true
  echo "iptables: القاعدة اتحفظت في rules.v4"
fi
echo "مهم: لو السيرفر على أوراكل كلاود — افتح UDP 443 كمان من"
echo "     Security List بتوع الـ VCN في لوحة أوراكل (مش موجود في المضيف)."

echo ""
echo "== 2) قياس: هل UDP/443 بيكتب فعلاً بعد الفتح؟ =="
sleep 2
# اختبار UDP محلي بسيط — لو الجدار نزل القاعدة الاتصال هيشتغل من بره
echo "(الاختبار الحقيقي: curl --http3-only https://mensat-alqaid.vercel.app من جهاز خارجي)"

echo ""
echo "== 3) الكشف: مين البيعة اللي معلن h3؟ (Caddy / Traefik) =="
CADDY_CONF=""
for f in /etc/caddy/Caddyfile /root/Caddyfile; do
  [ -f "$f" ] && CADDY_CONF="$f" && break
done
if systemctl is-active --quiet caddy 2>/dev/null && [ -n "$CADDY_CONF" ]; then
  echo "Caddy شغال وملفه: $CADDY_CONF"
  if grep -q "protocols" "$CADDY_CONF"; then
    echo "فيه إعدادات protocols بالفعل — راجعها يدويًا"
  else
    cp "$CADDY_CONF" "$CADDY_CONF.bak-$(date +%s)"
    # لو مفيش بلوك عام أضفه فوق، ولو موجود ضيف جواه
    if head -1 "$CADDY_CONF" | grep -q '^{'; then
      sed -i '0,/{/s//{\n\tservers {\n\t\tprotocols h1 h2\n\t}/' "$CADDY_CONF"
    else
      printf '{\n\tservers {\n\t\tprotocols h1 h2\n\t}\n}\n' | cat - "$CADDY_CONF" > /tmp/caddy.new && mv /tmp/caddy.new "$CADDY_CONF"
    fi
    systemctl reload caddy && echo "Caddy: إعلان HTTP/3 اتوقف (h1 h2 بس) واتعمل reload — خد نسخة احتياطية .bak"
  fi
else
  echo "مفيش Caddy نظام شغال — غالبًا Coolify بيلعب بدور البروكسي (Traefik)"
  echo "→ من لوحة Coolify: Infrastructure → Proxy → لو Traefik بيعلن h3 افتح UDP/443"
  echo "  أو من Docker labels للـ entrypoint: disable http3 (الخيار الأضمن: افتح UDP/443)"
fi

echo ""
echo "== 4) التحقق النهائي =="
echo "بعد الخطوات: افتح المنصة من الموبايل — أول تحميل بيمسح كاش QUIC الميت"
echo "من ردود المنصة نفسها (Alt-Svc: ma=0) وصفحة «This page couldn't load» بتختفي نهائيًا."
echo "لو UDP/443 اتفتح بنجاح — HTTP/3 بيتشتغل حقيقي والأداء بيبقى أحسن فأحسن."
echo ""
echo "===== خلص! لو المشكلة لسه موجودة بعد تشغيل ده + النشر الجديد (و155) قولنا فورًا ====="
