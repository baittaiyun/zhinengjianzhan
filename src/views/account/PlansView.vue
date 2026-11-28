<script setup lang="ts">
import { computed, onMounted, onUnmounted, ref } from 'vue'
import QRCode from 'qrcode'
import { useSessionStore } from '@/stores/session'
import type { ModelSupply } from '../../../electron/preload/api'

type LivePlan = {
  id: number
  name: string
  price: string | number
  days: number
  siteLimit: number | null
  intro?: string
}

const session = useSessionStore()
const hint = ref('')
const qr = ref('')
const mode = ref('offline')
const plans = ref<LivePlan[]>([])
const kefuQr = ref('')
const kefuOpen = ref(false)
const expireAt = computed(() => session.user?.expire || '—')

type Pack = ModelSupply['packs'][number]
const supply = ref<ModelSupply | null>(null)
const packQr = ref('')
const packHint = ref('')
const packBusy = ref(false)
const platform = computed(() => supply.value?.mode === 'platform')
const balanceText = computed(() => {
  const s = supply.value
  if (!s) return ''
  return s.unit === 'token' ? `${s.balanceToken.toLocaleString()} Token` : `${s.balance} 元`
})

function packGot(pack: Pack): string {
  const s = supply.value
  return s?.unit === 'token' ? `${Math.round(Number(pack.credit) * s.tokenPerYuan).toLocaleString()} Token` : `${pack.credit} 元`
}

function packGift(pack: Pack): string {
  const gift = Math.round((Number(pack.credit) - Number(pack.price)) * 100) / 100
  return gift > 0 ? gift.toFixed(2) : ''
}

async function loadSupply() {
  const res = await window.electronAPI.model.supply()
  if (res.ok) supply.value = res.data
}

async function onBuyPack(pack: Pack) {
  if (mode.value !== 'wechat') {
    packQr.value = ''
    packHint.value = `「${pack.name}」走线下充值。付款后由管理员在后台给你加上余额。`
    return
  }
  packBusy.value = true
  packQr.value = ''
  packHint.value = ''
  const res = await window.electronAPI.model.recharge(pack.id)
  packBusy.value = false
  if (!res.ok) {
    packHint.value = res.message
    return
  }
  if (!res.data.code_url) {
    packHint.value = '下单没有拿到付款码，请联系客服'
    return
  }
  packQr.value = await QRCode.toDataURL(res.data.code_url, { margin: 1, width: 220 })
  packHint.value = `请用微信扫码支付「${pack.name}」，付完点「刷新余额」。`
}

function isCurrent(plan: LivePlan): boolean {
  return plan.name === (session.user?.plan || '')
}

function siteText(plan: LivePlan): string {
  return plan.siteLimit == null ? '不限' : String(plan.siteLimit)
}

const offSupply = window.electronAPI.model.onSupply((payload) => {
  supply.value = payload.supply
})
onUnmounted(offSupply)

onMounted(async () => {
  void loadSupply()
  void session.refreshPlan()
  const res = await window.electronAPI.auth.plans()
  if (!res.ok) {
    hint.value = res.message
    return
  }
  mode.value = res.data.mode
  plans.value = res.data.plans || []
  kefuQr.value = String(res.data.kefu_qr || '')
  if (mode.value !== 'wechat') {
    hint.value = '当前是线下开通。选好套餐后，付款由管理员在后台给你加上。'
  }
})

async function onSelectPlan(plan: LivePlan) {
  qr.value = ''
  if (isCurrent(plan)) {
    hint.value = `你当前已是「${plan.name}」`
    return
  }
  const res = await window.electronAPI.auth.buy(plan.id)
  if (!res.ok) {
    hint.value = res.message
    return
  }
  if (res.data.mode !== 'wechat' || !res.data.code_url) {
    hint.value = `「${plan.name}」走线下开通。付款后由管理员在后台给你加上。`
    return
  }
  qr.value = await QRCode.toDataURL(res.data.code_url, { margin: 1, width: 220 })
  hint.value = `请用微信扫码支付「${plan.name}」。付完后重新打开软件即可看到新套餐。`
}
</script>

<template>
  <div class="page">
    <div class="page-body thin-scroll">
      <div class="page-inner">
        <div class="page-gap" aria-hidden="true" />

        <div class="summary-row">
          <div class="summary-card">
            <span class="k">当前套餐</span>
            <strong>{{ session.user?.plan || '未开通' }}</strong>
          </div>
          <div class="summary-card">
            <span class="k">到期时间</span>
            <strong>{{ expireAt }}</strong>
          </div>
          <div class="summary-card wide">
            <div class="summary-copy">
              <span class="k">说明</span>
              <strong class="summary-desc">{{ platform ? 'AI 用量从模型余额里扣，余额用完 AI 会暂停，可在下方「充值包」充值' : 'Token 由你在各模型商自行购买，建站智脑只统计消耗' }}</strong>
            </div>
            <button type="button" class="kefu-btn" @click="kefuOpen = true">联系客服</button>
          </div>
        </div>

        <p v-if="hint" class="ai-live hint">{{ hint }}</p>

        <img v-if="qr" class="pay-qr" :src="qr" alt="微信支付二维码">

        <h3 v-if="platform" class="sec-title">会员套餐</h3>
        <div class="plan-grid">
          <article
            v-for="plan in plans"
            :key="plan.id"
            class="card plan-card"
            :class="{ current: isCurrent(plan) }"
          >
            <div class="plan-head">
              <h4 class="plan-name">{{ plan.name }}</h4>
              <span v-if="isCurrent(plan)" class="badge b-info">当前</span>
            </div>

            <div class="plan-price">
              <strong>{{ plan.price }}</strong>
              <span class="price-note">元 / {{ plan.days > 0 ? plan.days + ' 天' : '不限时长' }}</span>
            </div>

            <ul class="plan-meta">
              <li><span>站点上限</span><em>{{ siteText(plan) }}</em></li>
            </ul>

            <ul v-if="plan.intro" class="plan-features">
              <li>{{ plan.intro }}</li>
            </ul>

            <button
              type="button"
              class="btn plan-act"
              :class="isCurrent(plan) ? 'btn-default' : 'btn-primary'"
              :disabled="isCurrent(plan)"
              @click="onSelectPlan(plan)"
            >
              {{ isCurrent(plan) ? '当前套餐' : (mode === 'wechat' ? '微信支付' : '线下开通') }}
            </button>
          </article>
        </div>

        <section v-if="platform" class="pack-section">
          <div class="pack-head">
            <h3 class="sec-title">充值包</h3>
            <div class="pack-bal">
              <span>模型余额</span>
              <strong>{{ balanceText }}</strong>
              <button type="button" class="kefu-btn" :disabled="packBusy" @click="loadSupply">刷新余额</button>
            </div>
          </div>
          <p v-if="packHint" class="ai-live hint">{{ packHint }}</p>
          <p v-else-if="mode !== 'wechat'" class="ai-live hint">当前是线下充值。选好充值包后，付款由管理员在后台给你加上余额。</p>
          <img v-if="packQr" class="pay-qr" :src="packQr" alt="微信支付二维码">
          <div v-if="supply?.packs.length" class="plan-grid">
            <article v-for="pack in supply.packs" :key="pack.id" class="card plan-card pack-card">
              <div class="plan-head">
                <h4 class="plan-name">{{ pack.name }}</h4>
                <span v-if="packGift(pack)" class="badge b-info">送 {{ packGift(pack) }} 元</span>
              </div>
              <div class="plan-price">
                <strong>{{ pack.price }}</strong>
                <span class="price-note">元</span>
              </div>
              <ul class="plan-meta">
                <li><span>到账</span><em>{{ packGot(pack) }}</em></li>
              </ul>
              <button type="button" class="btn btn-primary plan-act" :disabled="packBusy" @click="onBuyPack(pack)">{{ mode === 'wechat' ? '微信支付' : '线下充值' }}</button>
            </article>
          </div>
          <p v-else class="pack-empty">服务商还没上架充值包</p>
        </section>
      </div>
    </div>
    <div v-if="kefuOpen" class="kefu-mask" @click.self="kefuOpen = false">
      <div class="kefu-dialog" role="dialog" aria-modal="true" aria-label="联系客服">
        <header>
          <h4>联系客服</h4>
          <button type="button" aria-label="关闭" @click="kefuOpen = false">×</button>
        </header>
        <img v-if="kefuQr" :src="kefuQr" alt="客服二维码">
        <p v-else>客服二维码还没上传</p>
      </div>
    </div>
  </div>
</template>

<style scoped>
.page{
  position:relative;height:100%;min-height:0;display:flex;flex-direction:column;
  padding:8px 0 0;box-sizing:border-box;background:#F7F9FC;
}
.page-body{flex:1;min-height:0;overflow:auto;}
.page-inner{padding:0 28px 28px;}
.page-gap{height:8px;margin:0 0 16px;padding-right:138px;}

.summary-row{
  display:grid;grid-template-columns:140px 180px minmax(0,1fr);gap:12px;margin-bottom:16px;
}
.summary-card{
  display:flex;flex-direction:column;justify-content:center;
  background:#fff;border:1px solid var(--line);border-radius:12px;padding:12px 14px;min-height:68px;
}
.summary-card.wide{
  min-width:0;flex-direction:row;align-items:center;justify-content:space-between;gap:16px;
}
.summary-copy{min-width:0;}
.kefu-btn{
  flex:none;height:32px;padding:0 14px;border:1px solid var(--line);border-radius:8px;
  background:#fff;color:var(--text);font-size:13px;cursor:pointer;
}
.kefu-btn:hover{border-color:var(--brand);color:var(--brand);}
.kefu-mask{
  position:fixed;inset:0;z-index:40;display:flex;align-items:center;justify-content:center;
  background:rgba(16,18,24,.46);
}
.kefu-dialog{
  width:min(320px,calc(100% - 48px));padding:18px 18px 22px;border-radius:16px;background:#fff;
  text-align:center;box-shadow:0 18px 50px rgba(16,18,24,.18);
}
.kefu-dialog header{display:flex;align-items:center;justify-content:space-between;margin-bottom:14px;}
.kefu-dialog h4{margin:0;font-size:16px;}
.kefu-dialog header button{
  width:28px;height:28px;border:0;border-radius:8px;background:transparent;font-size:20px;cursor:pointer;color:var(--muted);
}
.kefu-dialog img{width:200px;height:200px;object-fit:contain;}
.kefu-dialog p{margin:12px 0 8px;color:var(--muted);font-size:14px;}
.summary-card .k{display:block;font-size:11px;color:var(--muted);margin-bottom:4px;}
.summary-card > strong{font-size:15px;font-weight:700;color:var(--text);}
.summary-desc{font-size:13px;font-weight:500;line-height:1.5;}

.hint{margin-bottom:14px;}
.pay-qr{
  display:block;width:220px;height:220px;margin:0 0 14px;padding:8px;
  background:#fff;border:1px solid var(--line);border-radius:12px;
}

.plan-grid{
  display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:16px;
}
.plan-card{
  display:flex;flex-direction:column;padding:20px 18px 16px;min-height:360px;
}
.plan-card.current{
  border:2px solid var(--brand);
  box-shadow:0 8px 24px rgba(46,107,230,.08);
}
.plan-card.featured{border-color:#BFD3FA;}
.plan-head{
  display:flex;align-items:center;justify-content:space-between;gap:8px;margin-bottom:12px;
}
.plan-name{margin:0;font-size:17px;font-weight:700;}
.plan-price{margin-bottom:14px;}
.plan-price strong{font-size:28px;font-weight:800;color:var(--text);}
.price-note{margin-left:4px;font-size:13px;color:var(--muted);}
.plan-meta{
  list-style:none;margin:0 0 14px;padding:0;border-top:1px solid var(--line2);border-bottom:1px solid var(--line2);
}
.plan-meta li{
  display:flex;justify-content:space-between;gap:10px;padding:9px 0;font-size:13px;color:var(--sub);
}
.plan-meta em{font-style:normal;font-weight:600;color:var(--text);}
.plan-features{
  flex:1;margin:0 0 16px;padding-left:18px;color:var(--sub);font-size:13px;line-height:1.85;
}
.plan-act{width:100%;justify-content:center;margin-top:auto;}
.sec-title{margin:0 0 12px;font-size:15px;font-weight:700;color:var(--text);}
.pack-section{margin-top:28px;}
.pack-head{display:flex;align-items:center;justify-content:space-between;gap:12px;margin-bottom:12px;}
.pack-head .sec-title{margin:0;}
.pack-bal{display:flex;align-items:center;gap:10px;font-size:13px;color:var(--muted);}
.pack-bal strong{font-size:18px;color:var(--text);}
.pack-card{min-height:0;}
.pack-empty{margin:0;color:var(--muted);font-size:13px;}

@media (max-width:1100px){
  .page-gap{padding-right:0;}
  .summary-row{grid-template-columns:1fr;}
  .plan-grid{grid-template-columns:1fr;}
}
</style>
