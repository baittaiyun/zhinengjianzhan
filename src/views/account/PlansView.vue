<script setup lang="ts">
import { computed, ref } from 'vue'
import { useSessionStore } from '@/stores/session'
import { PLAN_CATALOG, planNameToTier, type PlanTier } from '@/views/account/plan-catalog'

const session = useSessionStore()
const hint = ref('')

const currentTier = computed<PlanTier>(() => planNameToTier(session.user?.plan || '专业版'))
const expireAt = computed(() => session.user?.expire || '—')

function tierRank(tier: PlanTier): number {
  if (tier === 'flagship') return 3
  if (tier === 'pro') return 2
  return 1
}

function actionLabel(tier: PlanTier): string {
  if (tier === currentTier.value) return '当前套餐'
  if (tierRank(tier) > tierRank(currentTier.value)) return '升级套餐'
  return '降级联系客服'
}

function isCurrent(tier: PlanTier): boolean {
  return tier === currentTier.value
}

function onSelectPlan(tier: PlanTier) {
  const plan = PLAN_CATALOG.find((p) => p.id === tier)
  if (!plan) return
  if (isCurrent(tier)) {
    hint.value = `你当前已是「${plan.name}」`
    return
  }
  hint.value = `stub：将引导购买「${plan.name}」（${plan.price}${plan.priceNote}），未接支付与运营后台`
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
            <strong>{{ session.user?.plan || '专业版' }}</strong>
          </div>
          <div class="summary-card">
            <span class="k">到期时间</span>
            <strong>{{ expireAt }}</strong>
          </div>
          <div class="summary-card wide">
            <span class="k">说明</span>
            <strong class="summary-desc">Token 由你在各模型商自行购买，建站智脑只统计消耗</strong>
          </div>
        </div>

        <p v-if="hint" class="ai-live hint">{{ hint }}</p>

        <div class="plan-grid">
          <article
            v-for="plan in PLAN_CATALOG"
            :key="plan.id"
            class="card plan-card"
            :class="{ current: isCurrent(plan.id), featured: plan.highlight && !isCurrent(plan.id) }"
          >
            <div class="plan-head">
              <h4 class="plan-name">{{ plan.name }}</h4>
              <span v-if="isCurrent(plan.id)" class="badge b-info">当前</span>
              <span v-else-if="plan.highlight" class="badge b-ok">推荐</span>
            </div>

            <div class="plan-price">
              <strong>{{ plan.price }}</strong>
              <span class="price-note">{{ plan.priceNote }}</span>
            </div>

            <ul class="plan-meta">
              <li><span>站点上限</span><em>{{ plan.siteLimit }}</em></li>
              <li><span>上线额度</span><em>{{ plan.deployLimit }}</em></li>
            </ul>

            <ul class="plan-features">
              <li v-for="feat in plan.features" :key="feat">{{ feat }}</li>
            </ul>

            <button
              type="button"
              class="btn plan-act"
              :class="isCurrent(plan.id) ? 'btn-default' : 'btn-primary'"
              :disabled="isCurrent(plan.id)"
              @click="onSelectPlan(plan.id)"
            >
              {{ actionLabel(plan.id) }}
            </button>
          </article>
        </div>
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
.summary-card.wide{min-width:0;}
.summary-card .k{display:block;font-size:11px;color:var(--muted);margin-bottom:4px;}
.summary-card > strong{font-size:15px;font-weight:700;color:var(--text);}
.summary-desc{font-size:13px;font-weight:500;line-height:1.5;}

.hint{margin-bottom:14px;}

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

@media (max-width:1100px){
  .page-gap{padding-right:0;}
  .summary-row{grid-template-columns:1fr;}
  .plan-grid{grid-template-columns:1fr;}
}
</style>
