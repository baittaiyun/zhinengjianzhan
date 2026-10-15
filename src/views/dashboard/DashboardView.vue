<script setup lang="ts">
import { computed, ref, watch } from 'vue'
import { useRouter } from 'vue-router'
import { createSite, getSiteQuota } from '@/api/sites'
import { getDashboard } from '@/api/dashboard'
import type { SiteQuota } from '../../../electron/preload/api'
import SiteQuotaChip from '@/components/sites/SiteQuotaChip.vue'
import ExpireCountdown from '@/components/dashboard/ExpireCountdown.vue'
import { useSessionStore } from '@/stores/session'
import DashboardLineChart, { type LineSeries } from '@/components/dashboard/DashboardLineChart.vue'
import {
  emptyDashboard,
  formatToken,
  type DashboardStats,
  type TokenUsage
} from '@/views/dashboard/dashboard-stats'
import { dashboardGreet, dashboardMotivation } from '@/views/dashboard/dashboard-greeting'

function usagePercent(used: number, total: number): number {
  if (total <= 0) return 0
  return Math.min(100, Math.round((used / total) * 100))
}

const router = useRouter()
const session = useSessionStore()
const quota = ref<SiteQuota>({ used: 0, limit: 0, reached: false, plan: '未开通' })
const createHint = ref('')
const stats = ref<DashboardStats>(emptyDashboard())

async function loadDash() {
  const [snap, nextQuota] = await Promise.all([getDashboard(), getSiteQuota()])
  stats.value = snap
  quota.value = nextQuota
}

watch(() => session.user?.phone || '', () => {
  void loadDash()
}, { immediate: true })

async function startBuild() {
  if (quota.value.reached) {
    createHint.value = `${quota.value.plan}最多 ${quota.value.limit} 个站点，请升级套餐或删除不用的站。`
    return
  }
  try {
    const site = await createSite()
    await router.push({ path: '/build', query: { site: site.id } })
  } catch (error) {
    createHint.value = error instanceof Error ? error.message : '新建失败'
    quota.value = await getSiteQuota()
  }
}
const trends = computed(() => stats.value.trends)

const TOKEN_COLORS: Record<TokenUsage['id'], string> = {
  need: '#8B5CF6',
  design: '#0EA5E9',
  dev: '#2E6BE6',
  image: '#D97706'
}

/** 主图只展示合计，分模型明细见下方卡片 + sparkline */
const tokenTrendSeries = computed(() => [
  { id: 'total', label: '日消耗合计', color: '#2E6BE6', values: trends.value.tokenTotal }
])
const siteTrendSeries = computed(() => [
  { id: 'online', label: '线上', color: '#16A34A', values: trends.value.sitesOnline },
  { id: 'local', label: '本地', color: '#2E6BE6', values: trends.value.sitesLocal }
])
const opsTrendSeries = computed(() => [
  { id: 'servers', label: '服务器在线', color: '#16A34A', values: trends.value.serversOnline },
  { id: 'tasks', label: 'AI 任务', color: '#6366F1', values: trends.value.aiTasks }
])

function tokenTrendValues(id: TokenUsage['id']) {
  if (id === 'need') return trends.value.tokenNeed
  if (id === 'design') return trends.value.tokenDesign
  if (id === 'dev') return trends.value.tokenDev
  return trends.value.tokenImage
}

function formatTrendValue(value: number, series: LineSeries) {
  if (series.id === 'image') return `${value} 张`
  if (series.id === 'tasks') return `${value} 次`
  if (series.id === 'servers' || series.id === 'online' || series.id === 'local') return `${value} 个`
  if (series.id === 'total') return formatToken(value)
  return formatToken(value)
}

const userName = computed(() => session.user?.name || '小白')
const greet = computed(() => dashboardGreet())
const motivation = computed(() => dashboardMotivation())

const planBadge = computed(() => {
  const plan = stats.value.account.plan.trim()
  if (plan === '体验') return { text: '体验中', cls: 'b-info' }
  if (plan === '体验已结束') return { text: '已结束', cls: 'b-gray' }
  if (!plan || plan === '未开通') return { text: '未开通', cls: 'b-gray' }
  return { text: '生效中', cls: 'b-info' }
})

const envClass = computed(() => {
  if (stats.value.localEnv.status === 'ready') return 'ok'
  if (stats.value.localEnv.status === 'partial') return 'warn'
  return 'bad'
})

const serverSub = computed(() => {
  const row = stats.value.servers
  if (row.regions > 0) return `${row.offline} 台离线 · ${row.regions} 区`
  return `${row.offline} 台离线`
})

const kpis = computed(() => [
  { k: '线上站点', v: String(stats.value.sites.online), sub: stats.value.sites.onlineDelta, tag: '已发布', tagCls: 'ok' },
  {
    k: '我的站点',
    v: String(quota.value.used),
    suffix: quota.value.plan === '未开通' ? '/—' : quota.value.limit === null ? '' : `/${quota.value.limit}`,
    sub: quota.value.plan === '体验已结束'
      ? '体验时间已结束'
      : quota.value.plan === '体验'
        ? '体验期内可用'
        : quota.value.plan === '未开通'
          ? '还没有套餐'
          : quota.value.reached
        ? '已达套餐上限'
        : quota.value.limit === null
          ? '套餐不限站点'
          : `还可再建 ${quota.value.limit - quota.value.used} 个`,
    tag: quota.value.reached ? '已满' : '配额',
    tagCls: quota.value.reached ? 'warn' : 'brand',
    to: '/sites'
  },
  {
    k: '服务器',
    v: `${stats.value.servers.online}`,
    sub: serverSub.value,
    tag: '宝塔 MCP',
    tagCls: 'muted',
    suffix: `/${stats.value.servers.total}`
  },
  {
    k: '本月模型消耗',
    v: formatToken(stats.value.tokenMonthTotal),
    sub: `今日 ${stats.value.aiTasksToday} 次任务`,
    tag: '合计token',
    tagCls: 'muted'
  }
])
</script>

<template>
  <div class="dash-page">
    <div class="dash-body thin-scroll">
    <header class="page-head">
      <div>
        <h3>{{ greet }}，{{ userName }}</h3>
        <p class="muted motivation">{{ motivation }}</p>
      </div>
    </header>

    <section class="panel account">
      <div class="account-meta">
        <div class="acc-item">
          <span class="lbl">账号套餐</span>
          <div class="acc-row">
            <strong>{{ stats.account.plan }}</strong>
            <span class="badge" :class="planBadge.cls">{{ planBadge.text }}</span>
          </div>
        </div>
        <div class="acc-item acc-expire">
          <ExpireCountdown :expire="stats.account.expireAt" @ended="loadDash" />
        </div>
        <div class="acc-item">
          <span class="lbl">本月上线额度</span>
          <strong v-if="stats.account.deployQuota.total > 0">
            {{ stats.account.deployQuota.total - stats.account.deployQuota.used }}
            <em>/ {{ stats.account.deployQuota.total }}</em>
          </strong>
          <strong v-else>暂无</strong>
        </div>
        <button type="button" class="btn btn-default btn-sm" @click="router.push('/plans')">续费 / 升级</button>
      </div>
      <div class="account-create-wrap">
        <SiteQuotaChip :quota="quota" />
        <button
          type="button"
          class="btn btn-primary account-create"
          data-tour="dash-create"
          :disabled="quota.reached"
          @click="startBuild"
        >
          {{ quota.plan === '体验已结束' ? '体验已结束' : quota.reached ? '已达上限' : '+ 开始 AI 建站' }}
        </button>
        <p v-if="createHint" class="create-hint">
          {{ createHint }}
          <button v-if="quota.reached" type="button" class="hint-link" @click="router.push('/plans')">去升级</button>
        </p>
      </div>
    </section>

    <div v-if="stats.activeTask" class="ai-live banner">
      <span class="pulse" />
      <span>
        AI 正在{{ stats.activeTask.phase }}「{{ stats.activeTask.site }}」·
        {{ stats.activeTask.detail }} · 进度 {{ stats.activeTask.progress }}%
      </span>
    </div>

    <div class="kpi-row">
      <article
        v-for="item in kpis"
        :key="item.k"
        class="panel kpi"
        :class="{ link: Boolean(item.to) }"
        @click="item.to ? router.push(item.to) : undefined"
      >
        <div class="kpi-top">
          <span class="kpi-k">{{ item.k }}</span>
          <span class="kpi-tag" :class="item.tagCls">{{ item.tag }}</span>
        </div>
        <div class="kpi-v">
          {{ item.v }}<em v-if="item.suffix">{{ item.suffix }}</em>
        </div>
        <p class="kpi-sub">{{ item.sub }}</p>
      </article>
    </div>

    <section class="panel analytics">
      <div class="panel-head">
        <div>
          <h4>用量与趋势</h4>
          <p class="muted">近 14 天 · 悬停看数值 · 点图例切换系列</p>
        </div>
        <button type="button" class="link-btn" @click="router.push('/models')">模型 Key 配置</button>
      </div>

      <div class="chart-row">
        <div class="chart-box">
          <span class="chart-label">模型消耗（日）</span>
          <DashboardLineChart
            :labels="trends.labels"
            :series="tokenTrendSeries"
            :height="148"
            :fill="true"
            :format-value="formatTrendValue"
          />
        </div>
        <div class="chart-box">
          <span class="chart-label">站点数量</span>
          <DashboardLineChart
            :labels="trends.labels"
            :series="siteTrendSeries"
            :height="148"
            curve="step"
            :format-value="formatTrendValue"
          />
        </div>
        <div class="chart-box">
          <span class="chart-label">服务器 & AI 任务</span>
          <DashboardLineChart
            :labels="trends.labels"
            :series="opsTrendSeries"
            :height="148"
            dual-axis
            :format-value="formatTrendValue"
          />
        </div>
      </div>

      <div class="panel-divider" />

      <div class="token-usage">
        <div v-for="row in stats.tokens" :key="row.id" class="usage-item">
          <div class="usage-head">
            <div>
              <strong>{{ row.label }}</strong>
              <em>{{ row.model }}</em>
              <em v-if="row.detail" class="usage-detail">{{ row.detail }}</em>
            </div>
            <span class="usage-val">
              本月 {{ row.unit === '张' ? row.used : formatToken(row.used) }} {{ row.unit }}
            </span>
          </div>
          <div class="usage-foot">
            <span class="key-tag" :class="row.keyConfigured ? 'ok' : 'miss'">
              {{ row.keyConfigured ? 'Key 已配置' : '未配置 Key' }}
            </span>
            <DashboardLineChart
              :labels="trends.labels"
              :series="[{ id: row.id, label: row.label, color: TOKEN_COLORS[row.id], values: tokenTrendValues(row.id) }]"
              :height="28"
              compact
              :show-legend="false"
              :show-grid="false"
              :fill="false"
            />
          </div>
        </div>
      </div>
    </section>

    <div class="detail-row">
      <section class="panel detail">
        <div class="panel-head">
          <h4>环境与服务器</h4>
          <div class="head-links">
            <button type="button" class="link-btn" @click="router.push('/localenv')">本地环境</button>
            <button type="button" class="link-btn" @click="router.push('/servers')">服务器</button>
          </div>
        </div>
        <div class="env-body" :class="envClass">
          <span class="env-dot" aria-hidden="true" />
          <div>
            <strong>{{ stats.localEnv.statusLabel }}</strong>
            <p>{{ stats.localEnv.primary }}</p>
            <p class="muted">{{ stats.localEnv.detail }}</p>
          </div>
        </div>
        <p class="env-time">检测 {{ stats.localEnv.checkedAt }}</p>
        <dl class="stat-grid">
          <div><dt>已接入</dt><dd>{{ stats.servers.total }}</dd></div>
          <div><dt>连接正常</dt><dd class="ok">{{ stats.servers.online }}</dd></div>
          <div><dt>连接异常</dt><dd class="warn">{{ stats.servers.offline }}</dd></div>
          <div><dt>在线率</dt><dd>{{ usagePercent(stats.servers.online, stats.servers.total) }}%</dd></div>
        </dl>
      </section>

      <section class="panel detail">
        <div class="panel-head">
          <h4>站点清单</h4>
          <button type="button" class="link-btn" @click="router.push('/sites')">全部站点</button>
        </div>
        <div class="site-nums">
          <div class="num online"><b>{{ stats.sites.online }}</b><span>线上</span></div>
          <div class="num local"><b>{{ stats.sites.local }}</b><span>本地</span></div>
        </div>
        <ul class="site-list">
          <li v-if="!stats.siteRows.length" class="empty">还没有站点</li>
          <li v-for="row in stats.siteRows" :key="row.id">
            <span>{{ row.name }}</span>
            <span class="badge" :class="row.badgeCls">{{ row.badge }}</span>
          </li>
        </ul>
      </section>
    </div>
    </div>
  </div>
</template>

<style scoped>
.dash-page{
  flex:1;min-height:0;display:flex;flex-direction:column;
  background:#F4F7FC;
}
.dash-body{
  flex:1;min-height:0;overflow:auto;
  padding:20px 24px 24px;
}
.page-head{margin-bottom:14px;padding-right:138px;}
.page-head h3{font-size:18px;font-weight:800;margin-bottom:3px;}
.page-head .muted{font-size:12px;}
.page-head .motivation{color:var(--sub);line-height:1.55;max-width:520px;}

.panel{
  background:#fff;border:1px solid var(--line);border-radius:12px;
  box-shadow:0 1px 2px rgba(15,23,42,.04);
}
.panel-head{
  display:flex;align-items:flex-start;justify-content:space-between;gap:12px;
  margin-bottom:14px;
}
.panel-head h4{font-size:14px;font-weight:800;margin:0 0 2px;}
.panel-head .muted{font-size:11px;margin:0;}
.head-links{display:flex;gap:12px;}
.link-btn{
  border:none;background:none;padding:0;font-size:12px;font-weight:600;color:var(--brand-deep);
  cursor:pointer;font-family:inherit;
}
.link-btn:hover{text-decoration:underline;}
.panel-divider{height:1px;background:var(--line2);margin:16px 0;}

.account{
  display:flex;align-items:center;gap:16px;
  padding:12px 16px;margin-bottom:12px;
}
.account-meta{
  display:flex;align-items:flex-end;flex-wrap:wrap;gap:14px 28px;flex:1;min-width:0;
}
.account-meta > .btn{align-self:flex-end;margin-bottom:1px;}
.account-create-wrap{
  margin-left:auto;display:flex;flex-direction:column;align-items:flex-end;gap:6px;flex:0 0 auto;
}
.account-create{
  border-radius:12px;padding:10px 18px;font-weight:600;white-space:nowrap;
  box-shadow:0 2px 10px rgba(46,107,230,.18);
}
.account-create:disabled{opacity:.55;cursor:not-allowed;box-shadow:none;}
.create-hint{margin:0;font-size:12px;line-height:1.45;color:var(--warn);text-align:right;max-width:280px;}
.hint-link{
  margin-left:6px;border:none;background:transparent;color:var(--brand-deep);
  font:inherit;font-weight:600;cursor:pointer;padding:0;
}
.acc-item{display:flex;flex-direction:column;justify-content:flex-end;min-height:40px;}
.acc-item .lbl{display:block;font-size:11px;color:var(--muted);margin-bottom:2px;line-height:1.2;}
.acc-item strong{font-size:15px;font-weight:700;line-height:22px;}
.acc-item em{font-style:normal;font-size:12px;color:var(--muted);font-weight:500;}
.acc-row{display:flex;align-items:center;gap:8px;height:22px;}

.banner{margin-bottom:12px;}

.kpi-row{
  display:grid;grid-template-columns:repeat(4,minmax(0,1fr));gap:10px;margin-bottom:12px;
}
.kpi{padding:12px 14px;}
.kpi.link{cursor:pointer;}
.kpi.link:hover{border-color:var(--brand-border);}
.kpi-tag.warn{color:var(--warn);background:var(--warn-soft);}
.kpi-top{display:flex;align-items:center;justify-content:space-between;gap:6px;margin-bottom:6px;}
.kpi-k{font-size:11px;color:var(--muted);font-weight:600;}
.kpi-tag{font-size:10px;font-weight:700;padding:2px 7px;border-radius:999px;}
.kpi-tag.ok{color:var(--ok);background:var(--ok-soft);}
.kpi-tag.brand{color:var(--brand-deep);background:var(--brand-soft);}
.kpi-tag.muted{color:var(--muted);background:#EEF1F6;}
.kpi-v{font-size:26px;font-weight:800;line-height:1;color:var(--text);}
.kpi-v em{font-style:normal;font-size:13px;color:var(--muted);font-weight:600;}
.kpi-sub{margin-top:5px;font-size:11px;color:var(--muted);}

.analytics{padding:16px 18px;margin-bottom:12px;}

.chart-row{display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:12px;}
.chart-box{
  padding:10px 12px;border-radius:10px;background:#FAFBFD;border:1px solid var(--line2);
}
.chart-label{display:block;font-size:11px;font-weight:700;color:var(--sub);margin-bottom:6px;}

.token-usage{display:grid;grid-template-columns:repeat(4,minmax(0,1fr));gap:10px;}
.usage-item{padding:10px 12px;border-radius:10px;background:#FAFBFD;border:1px solid var(--line2);}
.usage-head{display:flex;align-items:flex-start;justify-content:space-between;gap:8px;margin-bottom:8px;}
.usage-head strong{display:block;font-size:12px;font-weight:700;}
.usage-head em{font-style:normal;font-size:10px;color:var(--muted);}
.usage-head em.usage-detail{display:block;margin-top:2px;}
.usage-val{font-size:12px;font-weight:700;white-space:nowrap;color:var(--text);}
.usage-foot{
  display:flex;align-items:center;justify-content:space-between;gap:8px;
}
.key-tag{font-size:10px;font-weight:600;padding:2px 7px;border-radius:999px;}
.key-tag.ok{color:var(--ok);background:var(--ok-soft);}
.key-tag.miss{color:var(--warn);background:var(--warn-soft);}
.usage-foot :deep(.line-chart.compact){max-width:88px;margin-top:0;}

.detail-row{display:grid;grid-template-columns:1fr 1fr;gap:10px;}
.detail{padding:14px 16px;}

.env-body{
  display:flex;gap:10px;padding:10px 12px;border-radius:10px;margin-bottom:6px;border:1px solid var(--line2);
}
.env-body.ok{background:var(--ok-soft);border-color:#BBF7D0;}
.env-body.warn{background:var(--warn-soft);border-color:#FDE68A;}
.env-body.bad{background:#FEE2E2;border-color:#FECACA;}
.env-dot{flex:0 0 8px;width:8px;height:8px;border-radius:50%;margin-top:5px;background:var(--warn);}
.env-body.ok .env-dot{background:var(--ok);}
.env-body.bad .env-dot{background:#DC2626;}
.env-body strong{display:block;font-size:13px;margin-bottom:3px;}
.env-body p{font-size:12px;line-height:1.45;color:var(--sub);margin:0;}
.env-body .muted{font-size:11px;color:var(--muted);margin-top:3px;}
.env-time{font-size:10px;color:var(--muted);margin-bottom:12px;}

.stat-grid{display:grid;grid-template-columns:repeat(4,minmax(0,1fr));gap:8px;}
.stat-grid div{padding:8px 10px;border-radius:8px;background:#FAFBFD;border:1px solid var(--line2);}
.stat-grid dt{font-size:10px;color:var(--muted);margin-bottom:2px;}
.stat-grid dd{font-size:15px;font-weight:800;color:var(--text);}
.stat-grid dd.ok{color:var(--ok);}
.stat-grid dd.warn{color:var(--warn);}

.site-nums{display:grid;grid-template-columns:1fr 1fr;gap:8px;margin-bottom:10px;}
.num{padding:10px;border-radius:10px;text-align:center;border:1px solid var(--line2);}
.num.online{background:#F0FDF4;}
.num.local{background:#EFF6FF;}
.num b{display:block;font-size:22px;font-weight:800;line-height:1;}
.num.online b{color:var(--ok);}
.num.local b{color:var(--brand-deep);}
.num span{font-size:11px;color:var(--muted);margin-top:3px;display:block;}
.site-list{list-style:none;display:flex;flex-direction:column;gap:6px;}
.site-list li{
  display:flex;align-items:center;justify-content:space-between;gap:8px;
  font-size:12px;padding:8px 10px;border-radius:8px;background:#FAFBFD;border:1px solid var(--line2);
}
.site-list li.empty{justify-content:center;color:var(--muted);}

@media (max-width:1200px){
  .kpi-row,.chart-row,.token-usage{grid-template-columns:repeat(2,minmax(0,1fr));}
  .detail-row{grid-template-columns:1fr;}
  .stat-grid{grid-template-columns:repeat(2,minmax(0,1fr));}
}
@media (max-width:720px){
  .kpi-row,.chart-row,.token-usage,.stat-grid{grid-template-columns:1fr;}
  .account{flex-direction:column;align-items:stretch;padding-right:16px;}
  .account-create{margin-left:0;margin-right:0;width:100%;justify-content:center;}
}
</style>
