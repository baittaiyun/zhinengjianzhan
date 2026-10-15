<script setup lang="ts">
import { computed, onBeforeUnmount, onMounted, ref } from 'vue'
import { useRouter } from 'vue-router'
import { openExternal } from '@/api/shell'
import { listServers } from '@/api/server'
import { checkDeploy, listDeploys, onDeployProgress, runDeploy } from '@/api/deploy'
import { filterDeployServers, type DeployServer } from '@/components/build/deploy-servers'
import type { DeployCheck, DeployLast, DeployResult, DeployStep } from '../../../electron/preload/api'

type DeployPhase = 'config' | 'running'

const router = useRouter()
const emit = defineEmits<{ 'switch-site': [] }>()
const servers = ref<DeployServer[]>([])

const phase = ref<DeployPhase>('config')
const selectedServerId = ref('')
const domain = ref('')
const serverQuery = ref('')
const checking = ref(false)
const check = ref<DeployCheck | null>(null)
const checkError = ref('')
const running = ref(false)
const deployError = ref('')
const result = ref<DeployResult | null>(null)
const steps = ref<DeployStep[]>([])
const history = ref<DeployLast[]>([])
const showPass = ref(false)
let offProgress: (() => void) | null = null

const selectedServer = computed(() => servers.value.find((s) => s.id === selectedServerId.value))
const lastHere = computed(() => history.value.find((h) => h.serverId === selectedServerId.value))
const filteredServers = computed(() => filterDeployServers(serverQuery.value, servers.value))
const serverTotal = computed(() => servers.value.length)
const canStart = computed(() =>
  Boolean(selectedServer.value?.status === 'ok' && domain.value.trim() && check.value?.ok && !checking.value && !running.value)
)

const target = computed(() => ({
  server: selectedServer.value?.name ?? '未选择',
  domain: domain.value.trim() || '—',
  php: 'PHP 7.4'
}))

const doneCount = computed(() => steps.value.filter((s) => s.state === 'done' || s.state === 'warn').length)
const progress = computed(() => (steps.value.length ? Math.round((doneCount.value / steps.value.length) * 100) : 0))
const currentStep = computed(() => steps.value.find((s) => s.state === 'now'))
const siteUrl = computed(() => result.value?.siteUrl || `https://${target.value.domain}`)
const adminUrl = computed(() => result.value?.adminUrl || '')

function openUrl(url: string) {
  void openExternal(url)
}

function fmtTime(iso: string) {
  const d = new Date(iso)
  return Number.isNaN(d.getTime()) ? iso : d.toLocaleString('zh-CN', { hour12: false })
}

async function loadHistory() {
  try {
    history.value = await listDeploys()
  } catch {
    history.value = []
  }
  if (!domain.value.trim() && lastHere.value) domain.value = lastHere.value.domain
}

function goServers() {
  router.push('/servers')
}

async function runCheck() {
  if (!selectedServer.value || selectedServer.value.status !== 'ok') return
  checking.value = true
  check.value = null
  checkError.value = ''
  try {
    check.value = await checkDeploy(selectedServerId.value)
  } catch (error) {
    checkError.value = error instanceof Error ? error.message : String(error)
  } finally {
    checking.value = false
  }
}

function pickServer(id: string) {
  const srv = servers.value.find((row) => row.id === id)
  if (!srv || srv.status !== 'ok') return
  selectedServerId.value = id
  if (lastHere.value) domain.value = lastHere.value.domain
  void runCheck()
}

async function startDeploy() {
  if (!canStart.value) return
  phase.value = 'running'
  running.value = true
  deployError.value = ''
  result.value = null
  steps.value = []
  offProgress?.()
  offProgress = onDeployProgress((list) => {
    steps.value = list
  })
  try {
    result.value = await runDeploy(selectedServerId.value, domain.value)
  } catch (error) {
    deployError.value = error instanceof Error ? error.message : String(error)
  } finally {
    running.value = false
    void loadHistory()
  }
}

function backToConfig() {
  if (running.value) return
  phase.value = 'config'
  void runCheck()
}

onMounted(async () => {
  try {
    servers.value = await listServers()
    const firstOk = servers.value.find((row) => row.status === 'ok')
    selectedServerId.value = firstOk?.id ?? servers.value[0]?.id ?? ''
    await loadHistory()
    const last = lastHere.value
    if (last?.steps.length) {
      steps.value = last.steps
      result.value = { siteUrl: last.siteUrl, adminUrl: last.adminUrl, first: false, warnings: last.warnings }
      phase.value = 'running'
      return
    }
    void runCheck()
  } catch {
    servers.value = []
  }
})

onBeforeUnmount(() => offProgress?.())
</script>

<template>
  <div class="deploy-page">
    <div class="scroll thin-scroll">
      <div class="page-head">
        <button type="button" class="link-btn head-switch" @click="emit('switch-site')">切换站点</button>
        <h2>上线部署</h2>
        <p class="sub">
          {{
            phase === 'config'
              ? '选择目标服务器和域名，确认后开始通过宝塔 MCP 发布。'
              : 'AI 正在通过宝塔 MCP 把站点发布到服务器，你只需等待进度完成。'
          }}
        </p>
      </div>

      <div v-if="phase === 'config'" class="config-wrap">
        <section v-if="lastHere" class="block live-card">
          <div class="block-head">
            <h3>已上线</h3>
            <span class="live-time">上次上线 {{ fmtTime(lastHere.at) }}</span>
          </div>
          <dl class="live-kv">
            <div><dt>前台</dt><dd><a :href="lastHere.siteUrl" class="url" @click.prevent="openUrl(lastHere.siteUrl)">{{ lastHere.siteUrl }}</a></dd></div>
            <div v-if="lastHere.adminUrl"><dt>后台</dt><dd><a :href="lastHere.adminUrl" class="url" @click.prevent="openUrl(lastHere.adminUrl)">{{ lastHere.adminUrl }}</a></dd></div>
            <div v-if="lastHere.adminUser"><dt>账号</dt><dd>{{ lastHere.adminUser }}</dd></div>
            <div v-if="lastHere.adminPass">
              <dt>密码</dt>
              <dd>
                {{ showPass ? lastHere.adminPass : '••••••••' }}
                <button type="button" class="link-btn" @click="showPass = !showPass">{{ showPass ? '隐藏' : '显示' }}</button>
              </dd>
            </div>
          </dl>
        </section>

        <div class="config-grid">
          <section class="block config-main">
            <div class="block-head">
              <h3>目标服务器</h3>
              <button type="button" class="link-btn" @click="goServers">+ 管理服务器</button>
            </div>
            <div v-if="selectedServer" class="server-selected">
              <span class="srv-ic sm" aria-hidden="true">
                <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
                  <rect x="2" y="3" width="20" height="7" rx="1" /><rect x="2" y="14" width="20" height="7" rx="1" />
                </svg>
              </span>
              <span class="sel-body">
                <strong>{{ selectedServer.name }}</strong>
                <em>{{ selectedServer.host }}</em>
              </span>
              <span class="badge" :class="selectedServer.status === 'ok' ? 'b-ok' : 'b-gray'">
                {{ selectedServer.statusLabel }}
              </span>
            </div>

            <label class="server-search">
              <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" aria-hidden="true">
                <circle cx="11" cy="11" r="7" /><path d="M20 20l-3-3" />
              </svg>
              <input
                v-model="serverQuery"
                class="search-input"
                placeholder="搜索服务器名称、地区或 IP…"
              />
              <button v-if="serverQuery" type="button" class="search-clear" @click="serverQuery = ''">×</button>
            </label>

            <div class="server-scroll thin-scroll">
              <p v-if="!filteredServers.length" class="server-empty">没有匹配的服务器</p>
              <button
                v-for="srv in filteredServers"
                :key="srv.id"
                type="button"
                class="server-row"
                :class="{ on: selectedServerId === srv.id, offline: srv.status !== 'ok' }"
                @click="pickServer(srv.id)"
              >
                <span class="row-name">{{ srv.name }}</span>
                <span class="row-host">{{ srv.host.replace(/^https?:\/\//, '') }}</span>
                <span class="badge sm" :class="srv.status === 'ok' ? 'b-ok' : 'b-gray'">{{ srv.statusLabel }}</span>
              </button>
            </div>
            <p class="server-meta">
              共 {{ serverTotal }} 台
              <template v-if="serverQuery.trim()"> · 匹配 {{ filteredServers.length }} 台</template>
            </p>

            <label class="fld domain-fld">
              <span class="lbl">绑定域名</span>
              <div class="domain-row">
                <span class="domain-prefix">https://</span>
                <input v-model="domain" class="input domain-input" placeholder="www.example.com" />
              </div>
              <p class="fld-hint">域名需已解析到所选服务器，上线后将自动申请 SSL</p>
            </label>
          </section>

          <aside class="side config-side">
            <section class="block summary">
              <h3>发布摘要</h3>
              <dl class="kv">
                <div><dt>服务器</dt><dd>{{ selectedServer?.name ?? '—' }}</dd></div>
                <div><dt>域名</dt><dd>{{ domain.trim() || '—' }}</dd></div>
                <div><dt>运行环境</dt><dd>PHP 7.4</dd></div>
              </dl>
            </section>

            <section class="block checklist">
              <h3>上线前自检</h3>
              <p v-if="checking" class="fld-hint">正在检查宝塔权限和服务器环境…</p>
              <p v-else-if="checkError" class="fld-hint err">{{ checkError }}</p>
              <template v-else-if="check">
                <p v-if="check.ok" class="fld-hint">权限和环境都齐了，可以上线</p>
                <ul v-else class="check-list bad">
                  <li v-for="m in check.missing" :key="m">缺少权限：{{ m }}</li>
                  <li v-for="n in check.notes" :key="n">{{ n }}</li>
                </ul>
              </template>
              <button type="button" class="link-btn" :disabled="checking || !selectedServer" @click="runCheck">重新自检</button>
            </section>

            <section class="block checklist">
              <h3>上线将自动完成</h3>
              <ul class="check-list">
                <li>创建网站并绑定 PHP</li>
                <li>打包站点文件和数据库并上传</li>
                <li>解压、导入数据、设置 www 权限</li>
                <li>配置伪静态与运行目录</li>
                <li>申请 SSL 并绑定域名</li>
              </ul>
            </section>
          </aside>
        </div>

        <footer class="config-foot">
          <p class="foot-tip">服务器在左侧栏「服务器」接入 · 需已连接宝塔 MCP</p>
          <div class="foot-actions">
            <button type="button" class="btn btn-primary deploy-go" :disabled="!canStart" @click="startDeploy">
              开始上线
            </button>
          </div>
        </footer>
      </div>

      <template v-else>
        <section class="overview card">
          <div class="overview-top">
            <div>
              <div class="overview-label">当前进度</div>
              <div class="overview-value">
                <strong>{{ doneCount }}</strong>
                <span>/ {{ steps.length }} 步</span>
                <em>{{ progress }}%</em>
              </div>
            </div>
            <div class="overview-meta">
              <span>{{ target.server }}</span>
              <span>{{ target.domain }}</span>
            </div>
          </div>
          <div class="progress-track" aria-hidden="true">
            <div class="progress-fill" :style="{ width: `${progress}%` }" />
          </div>
          <p v-if="currentStep" class="overview-hint">
            正在执行：<strong>{{ currentStep.label }}</strong>
          </p>
        </section>

        <div class="main-grid">
          <section class="block timeline">
            <h3>部署步骤</h3>
            <ol class="steps">
              <li v-for="(step, index) in steps" :key="step.id" class="step" :class="step.state">
                <div class="rail">
                  <span class="dot" aria-hidden="true">
                    <svg v-if="step.state === 'done'" viewBox="0 0 16 16" width="14" height="14">
                      <path fill="currentColor" d="M6.5 11.2 3.3 8l1.4-1.4 1.8 1.8 4.8-4.8L12.7 4z" />
                    </svg>
                    <span v-else-if="step.state === 'now'" class="spin" />
                  </span>
                  <span v-if="index < steps.length - 1" class="line" />
                </div>
                <div class="body">
                  <div class="row">
                    <strong>{{ step.label }}</strong>
                    <span v-if="step.state === 'done'" class="badge b-ok">完成</span>
                    <span v-else-if="step.state === 'now'" class="badge b-info">进行中</span>
                    <span v-else-if="step.state === 'warn'" class="badge b-warn">需留意</span>
                    <span v-else-if="step.state === 'fail'" class="badge b-err">失败</span>
                    <span v-else class="badge b-gray">等待</span>
                  </div>
                  <p class="detail">{{ step.detail }}</p>
                </div>
              </li>
            </ol>
          </section>

          <aside class="side">
            <section class="block info">
              <h3>部署目标</h3>
              <dl class="kv">
                <div><dt>服务器</dt><dd>{{ target.server }}</dd></div>
                <div><dt>域名</dt><dd>{{ target.domain }}</dd></div>
                <div><dt>运行环境</dt><dd>{{ target.php }}</dd></div>
              </dl>
            </section>

            <section class="block access" :class="{ pending: progress < 100 }">
              <h3>上线后访问</h3>
              <div class="url-row">
                <span class="url-label">前台</span>
                <a :href="siteUrl" class="url" @click.prevent="openUrl(siteUrl)">{{ siteUrl }}</a>
              </div>
              <div class="url-row">
                <span class="url-label">后台</span>
                <a v-if="adminUrl" :href="adminUrl" class="url" @click.prevent="openUrl(adminUrl)">{{ adminUrl }}</a>
                <span v-else class="url muted-link">上线完成后显示</span>
              </div>
              <p class="access-note">
                {{ result ? '站点已上线，可直接打开' : running ? '上线完成后即可访问' : '上线没有完成' }}
              </p>
              <div class="actions">
                <button type="button" class="btn btn-primary btn-sm" :disabled="!result" @click="openUrl(siteUrl)">
                  打开网站
                </button>
                <button type="button" class="btn btn-default btn-sm" :disabled="running" @click="backToConfig">
                  返回修改
                </button>
              </div>
            </section>
          </aside>
        </div>
      </template>
    </div>

    <footer v-if="phase !== 'config'" class="foot">
      <p v-if="deployError" class="foot-note err">上线失败：{{ deployError }}</p>
      <p v-else-if="result?.warnings.length" class="foot-note">{{ result.warnings.join('；') }}</p>
      <p v-else class="foot-note">{{ running ? '正在通过宝塔 MCP 逐步执行，请不要关闭建站智脑' : '上线完成' }}</p>
    </footer>
  </div>
</template>

<style scoped>
.deploy-page{flex:1;display:flex;flex-direction:column;min-height:0;}
.scroll{
  flex:1;min-height:0;overflow:auto;padding:20px 24px 12px;
  display:flex;flex-direction:column;
}
.scroll > *{width:100%;max-width:1180px;margin-left:auto;margin-right:auto;}
.page-head{flex:0 0 auto;margin-bottom:16px;position:relative;}
.head-switch{position:absolute;right:0;top:2px;}
.live-card{padding:14px 18px;margin-bottom:12px;}
.live-card .block-head h3{margin:0;}
.live-time{font-size:12px;color:var(--muted);}
.live-kv{display:flex;flex-wrap:wrap;gap:10px 36px;}
.live-kv > div{flex:0 0 auto;max-width:100%;}
.live-kv dt{font-size:11px;color:var(--muted);margin-bottom:3px;}
.live-kv dd{margin:0;font-size:13px;font-weight:600;color:var(--text);white-space:nowrap;}
.live-kv .url{word-break:normal;white-space:nowrap;}
.page-head h2{font-size:17px;font-weight:800;margin-bottom:4px;}
.sub{font-size:12px;color:var(--sub);}

.config-wrap{
  flex:1;display:flex;flex-direction:column;min-height:0;
}
.config-grid{
  flex:1;min-height:0;display:grid;
  grid-template-columns:minmax(0,1.2fr) minmax(240px,.8fr);gap:12px;align-items:start;
}
.config-main{padding:16px 18px;}
.block-head{display:flex;align-items:center;justify-content:space-between;gap:10px;margin-bottom:12px;}
.block-head h3,.summary h3,.checklist h3{font-size:13px;font-weight:700;margin:0 0 12px;}
.link-btn{
  border:none;background:none;padding:0;font-size:12px;font-weight:600;color:var(--brand-deep);
  cursor:pointer;font-family:inherit;
}
.link-btn:hover{text-decoration:underline;}

.server-selected{
  display:flex;align-items:center;gap:10px;margin-bottom:10px;padding:10px 12px;
  border:1px solid var(--brand-border);border-radius:10px;background:linear-gradient(180deg,#F8FBFF 0%,#fff 100%);
}
.srv-ic{
  flex:0 0 auto;width:34px;height:34px;border-radius:9px;background:var(--brand-soft);
  color:var(--brand-deep);display:flex;align-items:center;justify-content:center;
}
.srv-ic.sm{width:30px;height:30px;border-radius:8px;}
.sel-body{flex:1;min-width:0;display:flex;flex-direction:column;gap:1px;}
.sel-body strong{font-size:13px;font-weight:700;color:var(--text);}
.sel-body em{font-style:normal;font-size:11px;color:var(--muted);overflow:hidden;text-overflow:ellipsis;white-space:nowrap;}

.server-search{
  display:flex;align-items:center;gap:6px;height:36px;padding:0 10px;margin-bottom:8px;
  border:1px solid var(--line);border-radius:8px;background:#FAFBFD;
}
.server-search:focus-within{border-color:var(--brand);background:#fff;box-shadow:0 0 0 3px rgba(46,107,230,.08);}
.server-search svg{width:14px;height:14px;color:var(--muted);flex:0 0 14px;}
.search-input{
  flex:1;min-width:0;border:none;background:transparent;font-size:12px;font-family:inherit;
}
.search-input:focus{outline:none;}
.search-clear{
  border:none;background:none;color:var(--muted);font-size:16px;line-height:1;cursor:pointer;padding:0 2px;
}

.server-scroll{
  max-height:240px;overflow:auto;border:1px solid var(--line);border-radius:8px;background:#fff;
}
.server-row{
  display:grid;grid-template-columns:minmax(0,1.1fr) minmax(0,1fr) auto;gap:8px;align-items:center;
  width:100%;padding:8px 12px;border:none;border-bottom:1px solid var(--line2);
  background:transparent;text-align:left;cursor:pointer;font-family:inherit;
}
.server-row:last-child{border-bottom:none;}
.server-row:hover{background:#F8FAFD;}
.server-row.on{background:var(--brand-soft);}
.server-row.offline{opacity:.5;cursor:not-allowed;}
.row-name{font-size:12px;font-weight:600;color:var(--text);overflow:hidden;text-overflow:ellipsis;white-space:nowrap;}
.row-host{font-size:11px;color:var(--muted);font-family:Consolas,Menlo,monospace;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;}
.badge.sm{font-size:10px;padding:1px 6px;}
.server-empty{padding:20px 12px;font-size:12px;color:var(--muted);text-align:center;}
.server-meta{margin:6px 0 16px;font-size:11px;color:var(--muted);}

.fld{display:flex;flex-direction:column;gap:6px;}
.lbl{font-size:11px;color:var(--muted);font-weight:600;}
.fld-hint{font-size:11px;color:var(--muted);line-height:1.45;}
.domain-row{
  display:flex;align-items:center;height:38px;border:1px solid var(--line);border-radius:8px;
  background:#fff;overflow:hidden;
}
.domain-row:focus-within{border-color:var(--brand);box-shadow:0 0 0 3px rgba(46,107,230,.1);}
.domain-prefix{
  flex:0 0 auto;padding:0 0 0 12px;font-size:12px;color:var(--muted);font-family:Consolas,Menlo,monospace;
}
.domain-input{
  flex:1;min-width:0;height:100%;border:none;padding:0 10px 0 4px;
  font-size:13px;font-family:Consolas,Menlo,monospace;background:transparent;
}
.domain-input:focus{outline:none;}

.config-side{display:flex;flex-direction:column;gap:12px;}
.check-list{list-style:none;display:flex;flex-direction:column;gap:8px;}
.check-list li{
  position:relative;padding-left:18px;font-size:12px;color:var(--sub);line-height:1.45;
}
.check-list li::before{
  content:'';position:absolute;left:0;top:6px;width:8px;height:8px;border-radius:50%;
  background:var(--ok-soft);border:2px solid var(--ok);
}

.config-foot{
  flex:0 0 auto;display:flex;align-items:center;justify-content:space-between;gap:16px;
  margin-top:14px;padding:12px 16px;border:1px solid var(--line);border-radius:10px;background:#fff;
}
.foot-tip{flex:1;min-width:0;font-size:11px;color:var(--muted);line-height:1.45;}
.foot-actions{display:flex;align-items:center;gap:12px;flex:0 0 auto;}
.ghost-link{
  border:none;background:none;padding:0;font-size:12px;color:var(--muted);cursor:pointer;font-family:inherit;
}
.ghost-link:hover{color:var(--brand-deep);}
.deploy-go{min-width:120px;padding:8px 20px;font-size:13px;}

.overview{padding:16px 18px;margin-bottom:14px;background:linear-gradient(180deg,#fff 0%,#F8FBFF 100%);}
.overview-top{display:flex;align-items:flex-start;justify-content:space-between;gap:16px;margin-bottom:12px;}
.overview-label{font-size:11px;color:var(--muted);margin-bottom:4px;}
.overview-value{display:flex;align-items:baseline;gap:6px;}
.overview-value strong{font-size:28px;line-height:1;color:var(--brand-deep);}
.overview-value span{font-size:13px;color:var(--sub);}
.overview-value em{
  margin-left:8px;font-style:normal;font-size:12px;font-weight:700;
  color:var(--brand-deep);background:var(--brand-soft);padding:2px 8px;border-radius:999px;
}
.overview-meta{display:flex;flex-direction:column;align-items:flex-end;gap:4px;font-size:12px;color:var(--sub);}
.progress-track{height:8px;border-radius:999px;background:#E8EEF8;overflow:hidden;}
.progress-fill{
  height:100%;border-radius:inherit;
  background:linear-gradient(90deg,var(--brand),var(--brand-light));
  transition:width .35s ease;
}
.overview-hint{margin-top:10px;font-size:12px;color:var(--sub);}
.overview-hint strong{color:var(--text);font-weight:600;}

.main-grid{display:grid;grid-template-columns:minmax(0,1.15fr) minmax(260px,.85fr);gap:12px;align-items:start;}
.block{background:#fff;border:1px solid var(--line);border-radius:10px;padding:14px 16px;}
.block h3{font-size:13px;font-weight:700;margin-bottom:12px;}

.steps{list-style:none;display:flex;flex-direction:column;gap:0;}
.step{display:flex;gap:12px;min-height:62px;}
.rail{display:flex;flex-direction:column;align-items:center;width:22px;flex:0 0 22px;padding-top:2px;}
.dot{
  width:22px;height:22px;border-radius:50%;display:flex;align-items:center;justify-content:center;
  background:#ECEFF5;color:#fff;flex:0 0 22px;
}
.step.done .dot{background:var(--ok);}
.step.now .dot{background:var(--brand);box-shadow:0 0 0 4px rgba(46,107,230,.15);}
.step.wait .dot{background:#ECEFF5;border:2px solid #D5DCE8;}
.line{flex:1;width:2px;background:#E3E8F0;margin:4px 0;min-height:18px;}
.step.done .line{background:#C6E9D4;}
.step.now .line{background:linear-gradient(180deg,var(--brand) 0%,#E3E8F0 100%);}

.spin{
  width:10px;height:10px;border:2px solid rgba(255,255,255,.35);border-top-color:#fff;
  border-radius:50%;animation:spin .8s linear infinite;
}
@keyframes spin{to{transform:rotate(360deg);}}

.body{flex:1;min-width:0;padding-bottom:14px;border-bottom:1px solid var(--line2);}
.step:last-child .body{border-bottom:none;padding-bottom:0;}
.row{display:flex;align-items:center;gap:8px;flex-wrap:wrap;margin-bottom:3px;}
.row strong{font-size:13px;font-weight:600;}
.detail{font-size:11px;color:var(--muted);line-height:1.5;}
.step.wait{opacity:.72;}
.step.now .row strong{color:var(--brand-deep);}

.kv{display:grid;gap:10px;}
.kv div{display:grid;grid-template-columns:72px 1fr;gap:8px;align-items:center;}
.kv dt{font-size:11px;color:var(--muted);}
.kv dd{font-size:13px;font-weight:600;color:var(--text);}

.side{display:flex;flex-direction:column;gap:12px;}
.url-row{display:grid;grid-template-columns:40px 1fr;gap:8px;align-items:center;margin-bottom:8px;}
.url-label{font-size:11px;color:var(--muted);}
.url{
  font-size:13px;font-weight:600;color:var(--brand-deep);text-decoration:none;
  word-break:break-all;
}
.url:hover{text-decoration:underline;}
.muted-link{color:var(--sub);pointer-events:none;}
.access-note{font-size:11px;color:var(--muted);margin:4px 0 12px;line-height:1.5;}
.actions{display:flex;gap:8px;flex-wrap:wrap;}
.actions .btn:disabled{opacity:.45;cursor:not-allowed;}
.access.pending .url{color:var(--sub);}

.foot{
  flex:0 0 auto;border-top:1px solid var(--line);background:#fff;padding:12px 24px 16px;
}
.foot-note{font-size:11px;color:var(--muted);text-align:center;}

@media (max-width:1100px){
  .config-grid,.main-grid{grid-template-columns:1fr;}
  .overview-top{flex-direction:column;}
  .overview-meta{align-items:flex-start;}
  .config-foot{flex-direction:column;align-items:stretch;}
  .foot-actions{justify-content:flex-end;}
}
.badge.b-warn{background:#fff4e0;color:#b26a00;}
.badge.b-err{background:#fdecea;color:#c62828;}
.err{color:#c62828;}
.check-list.bad li{color:#c62828;}
.check-list.bad li::before{background:#fdecea;border-color:#c62828;}
</style>
