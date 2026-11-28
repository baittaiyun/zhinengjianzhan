<script setup lang="ts">
import { computed, onMounted, ref, watch } from 'vue'
import type { LocalEnvItem, NeedPanelState, PanelColumn, PanelPage } from '../../../electron/preload/api'
import iconBaota from '@/assets/env/baota.ico'
import iconFlyenv from '@/assets/env/flyenv.ico'
import iconPhpStudy from '@/assets/env/phpstudy.ico'
import {
  ANALYTICS_OPTIONS,
  CMS_SCAFFOLDS,
  CSS_SCAFFOLDS,
  GEO_OPTIONS,
  LOCAL_ENV_OPTIONS,
  SEO_OPTIONS,
  defaultGeoChecks,
  defaultSeoChecks,
  type AnalyticsId,
  type CmsScaffoldId,
  type CssScaffoldId,
  type LocalEnvId
} from '@/components/build/need-scaffolds'
import IndustrySelect from '@/components/build/IndustrySelect.vue'
import NeedSpecDialog, { type SpecDesign } from '@/components/build/NeedSpecDialog.vue'
import { buildColumnPlan } from '@/components/build/need-spec-plan'
import { VISUAL_STYLES } from '@/components/build/visual-styles'

const ENV_ICONS: Record<LocalEnvId, string> = {
  phpstudy: iconPhpStudy,
  'bt-win': iconBaota,
  flyenv: iconFlyenv
}

const emit = defineEmits<{ confirm: [] }>()

type ColumnNode = { id: string; name: string; children: ColumnNode[]; flat?: boolean }

const brand = ref('')
const industry = ref('')
const columns = ref<ColumnNode[]>([{ id: 'home', name: '首页', children: [], flat: true }])
const pages = ref<PanelPage[]>([])
let columnSeq = 1
const styleId = ref('')
const localEnvId = ref<LocalEnvId | ''>('')
const detectedEnvs = ref<LocalEnvItem[]>([])
const envDetecting = ref(true)
const cmsId = ref<CmsScaffoldId>('fastadmin')
const cssFramework = ref<CssScaffoldId>('bootstrap')
const analyticsId = ref<AnalyticsId>('cloudflare')
const analyticsToken = ref('')
const seoChecks = ref(defaultSeoChecks())
const geoChecks = ref(defaultGeoChecks())
const slogan = ref('')
const notes = ref('')
const must = ref<string[]>([])
const mustNot = ref<string[]>([])
function dropMust(i: number) {
  must.value = must.value.filter((_, j) => j !== i)
}
function dropMustNot(i: number) {
  mustNot.value = mustNot.value.filter((_, j) => j !== i)
}
const protoChanges = ref('')
const devChanges = ref('')
const confirmedSpec = ref<NeedPanelState['confirmedSpec']>(null)
const needBaseline = ref<NeedPanelState['needBaseline']>(null)
const protoSpec = ref<NeedPanelState['protoSpec']>(null)
const devSpec = ref<NeedPanelState['devSpec']>(null)
const audience = ref<'' | 'b' | 'c' | 'both'>('')
const reference = ref('')
const wechat = ref('')
const wechatQr = ref('')
const wechatMode = ref<NeedPanelState['wechatMode']>('')
const phone = ref('')
const address = ref('')
const hours = ref('')
const email = ref('')
const icp = ref('')
const logo = ref('')
const logoSrc = ref('')
const logoInput = ref<HTMLInputElement | null>(null)
const logoNote = ref('')
const qrSrc = ref('')
const qrInput = ref<HTMLInputElement | null>(null)
const qrNote = ref('')
const toneColors = ref<{ label: string; color: string }[]>([])
const hint = ref('')

const styles = VISUAL_STYLES
const designBriefs: Record<string, SpecDesign> = Object.fromEntries(
  VISUAL_STYLES.map((item) => [item.id, { lines: item.lines, colors: item.colors }])
)

function addColumn(parent: ColumnNode[], level: 1 | 2 | 3) {
  const label = level === 1 ? '新一级栏目' : level === 2 ? '新二级栏目' : '新三级栏目'
  parent.push({ id: `col-${columnSeq++}`, name: label, children: [] })
  hint.value = ''
}

function removeColumn(parent: ColumnNode[], id: string) {
  const index = parent.findIndex((item) => item.id === id)
  if (index >= 0) parent.splice(index, 1)
}

const pickedL1 = ref('')
const pickedL2 = ref('')
const activeL1 = computed(() => columns.value.find((item) => item.id === pickedL1.value) || null)
const activeL2 = computed(() => activeL1.value?.children.find((item) => item.id === pickedL2.value) || null)

function selectL1(id: string) {
  if (pickedL1.value === id) return
  pickedL1.value = id
  pickedL2.value = ''
}

function selectL2(id: string) {
  pickedL2.value = id
}

function renameColumn(item: ColumnNode, event: Event) {
  const input = event.target as HTMLInputElement
  const name = input.value.trim()
  if (!name) {
    input.value = item.name
    return
  }
  item.name = name
}

function removeL1(id: string) {
  removeColumn(columns.value, id)
  if (pickedL1.value === id) {
    pickedL1.value = ''
    pickedL2.value = ''
  }
}

function removeL2(id: string) {
  if (!activeL1.value) return
  removeColumn(activeL1.value.children, id)
  if (pickedL2.value === id) pickedL2.value = ''
}

function removeL3(id: string) {
  if (!activeL2.value) return
  removeColumn(activeL2.value.children, id)
}

function pickCms(id: CmsScaffoldId, enabled: boolean) {
  if (!enabled) {
    hint.value = 'stub：该建站系统尚未接入，v1 请选 FastAdmin'
    return
  }
  cmsId.value = id
  hint.value = ''
}

function toggleGroup(
  target: 'seo' | 'geo',
  checked: boolean
) {
  const options = target === 'seo' ? SEO_OPTIONS : GEO_OPTIONS
  const store = target === 'seo' ? seoChecks : geoChecks
  for (const opt of options) store.value[opt.id] = checked
}

function groupAllChecked(options: typeof SEO_OPTIONS, store: Record<string, boolean>) {
  return options.every((o) => store[o.id])
}

const activeAnalytics = computed(() => ANALYTICS_OPTIONS.find((a) => a.id === analyticsId.value))
const specOpen = ref(false)

function filled(value: string) {
  const text = value.trim()
  return text || '未填写'
}

function pickedLabels(options: { id: string; label: string }[], store: Record<string, boolean>) {
  const names = options.filter((item) => store[item.id]).map((item) => item.label)
  return names.length ? names.join('、') : '未勾选'
}

function treeFrom(nodes: PanelColumn[] | undefined, prefix = 'col'): ColumnNode[] {
  return (nodes || []).map((node, index) => ({
    id: `${prefix}-${index}`,
    name: node.name,
    flat: prefix === 'col' && !(node.children || []).length,
    children: treeFrom(node.children || [], `${prefix}-${index}`)
  }))
}

function treeTo(nodes: ColumnNode[]): PanelColumn[] {
  return nodes.map((node) => ({ name: node.name, children: treeTo(node.children) }))
}

function snapshot(): NeedPanelState {
  return {
    brand: brand.value,
    industry: industry.value,
    styleId: styleId.value,
    slogan: slogan.value,
    notes: notes.value,
    must: [...must.value],
    mustNot: [...mustNot.value],
    protoChanges: protoChanges.value,
    devChanges: devChanges.value,
    confirmedSpec: confirmedSpec.value,
    needBaseline: needBaseline.value,
    protoSpec: protoSpec.value,
    devSpec: devSpec.value,
    audience: audience.value,
    reference: reference.value,
    columns: treeTo(columns.value),
    colors: toneColors.value,
    pages: pages.value,
    wechat: wechat.value,
    wechatQr: wechatQr.value,
    wechatMode: wechatMode.value,
    phone: phone.value,
    address: address.value,
    hours: hours.value,
    email: email.value,
    icp: icp.value,
    logo: logo.value,
    scaffold: {
      cms: cmsId.value,
      css: cssFramework.value,
      analytics: analyticsId.value,
      analyticsToken: analyticsToken.value,
      seo: { ...seoChecks.value },
      geo: { ...geoChecks.value }
    }
  }
}

let panelReady = false
let applying = 0
let loadedSnap = ''

function applyState(state: NeedPanelState) {
  applying += 1
  panelReady = false
  brand.value = state.brand || ''
  industry.value = state.industry || ''
  styleId.value = state.styleId || ''
  slogan.value = state.slogan || ''
  notes.value = state.notes || ''
  must.value = [...(state.must || [])]
  mustNot.value = [...(state.mustNot || [])]
  protoChanges.value = state.protoChanges || ''
  devChanges.value = state.devChanges || ''
  confirmedSpec.value = state.confirmedSpec || null
  needBaseline.value = state.needBaseline || null
  protoSpec.value = state.protoSpec || null
  devSpec.value = state.devSpec || null
  audience.value = state.audience || ''
  reference.value = state.reference || ''
  toneColors.value = state.colors || []
  pages.value = state.pages || []
  wechat.value = state.wechat || ''
  const prevQr = wechatQr.value
  wechatQr.value = state.wechatQr || ''
  if (wechatQr.value !== prevQr) void refreshQrSrc()
  wechatMode.value = state.wechatMode || ''
  phone.value = state.phone || ''
  address.value = state.address || ''
  hours.value = state.hours || ''
  email.value = state.email || ''
  icp.value = state.icp || ''
  const prevLogo = logo.value
  logo.value = state.logo || ''
  if (logo.value !== prevLogo) void refreshLogoSrc()
  const sc = state.scaffold
  if (sc) {
    if (CMS_SCAFFOLDS.some((item) => item.id === sc.cms && item.enabled)) cmsId.value = sc.cms as CmsScaffoldId
    if (CSS_SCAFFOLDS.some((item) => item.id === sc.css)) cssFramework.value = sc.css as CssScaffoldId
    if (ANALYTICS_OPTIONS.some((item) => item.id === sc.analytics)) analyticsId.value = sc.analytics as AnalyticsId
    analyticsToken.value = sc.analyticsToken || ''
    seoChecks.value = { ...defaultSeoChecks(), ...(sc.seo || {}) }
    geoChecks.value = { ...defaultGeoChecks(), ...(sc.geo || {}) }
  }
  if (state.columns?.length) columns.value = treeFrom(state.columns)
  else columns.value = [{ id: 'home', name: '首页', children: [], flat: true }]
  panelReady = true
  window.setTimeout(() => {
    applying = Math.max(0, applying - 1)
    if (applying === 0) loadedSnap = JSON.stringify(snapshot())
  }, 0)
}

async function persistPanel(force = false) {
  if (!panelReady || applying > 0) return
  const text = JSON.stringify(snapshot())
  if (!force && text === loadedSnap) return
  loadedSnap = text
  try {
    await window.electronAPI.build.savePanel(JSON.parse(text) as NeedPanelState)
  } catch (error) {
    console.warn('[need] 右侧保存失败', error instanceof Error ? error.message : error)
  }
}

function pickQr() {
  qrNote.value = ''
  qrInput.value?.click()
}

function useQr() {
  if (wechatQr.value && qrSrc.value) wechatMode.value = 'client'
  else pickQr()
}

async function refreshQrSrc() {
  const qr = await window.electronAPI.build.wechatQr()
  qrSrc.value = qr.ok ? qr.data : ''
}

async function refreshLogoSrc() {
  if (!logo.value) {
    logoSrc.value = ''
    return
  }
  const res = await window.electronAPI.build.logo()
  logoSrc.value = res.ok ? res.data : ''
}

function pickLogo() {
  logoNote.value = ''
  logoInput.value?.click()
}

function onLogoFile(event: Event) {
  const input = event.target as HTMLInputElement
  const file = input.files?.[0]
  input.value = ''
  if (!file) return
  const reader = new FileReader()
  reader.onload = async () => {
    const res = await window.electronAPI.build.saveLogo(String(reader.result || ''))
    if (!res.ok) {
      logoNote.value = res.message || 'Logo 没存上，请再试一次。'
      return
    }
    logo.value = res.data.panel.logo || ''
    logoSrc.value = res.data.src
  }
  reader.readAsDataURL(file)
}

function removeLogo() {
  logo.value = ''
  logoSrc.value = ''
}

function readQrFile(file: File) {
  qrNote.value = ''
  if (!/^image\/(png|jpeg)$/.test(file.type)) {
    qrNote.value = '二维码只收 png 或 jpg 图片'
    return
  }
  const reader = new FileReader()
  reader.onload = async () => {
    const res = await window.electronAPI.build.saveWechatQr(String(reader.result || ''))
    if (!res.ok) {
      qrNote.value = res.message
      return
    }
    wechatQr.value = res.data.panel.wechatQr
    wechatMode.value = 'client'
    qrSrc.value = res.data.src
  }
  reader.readAsDataURL(file)
}

function onQrFile(event: Event) {
  const input = event.target as HTMLInputElement
  const file = input.files?.[0]
  input.value = ''
  if (file) readQrFile(file)
}

function pasteQr(event: ClipboardEvent) {
  const item = Array.from(event.clipboardData?.items || []).find((row) => row.kind === 'file' && row.type.startsWith('image/'))
  const file = item?.getAsFile()
  if (!file) return
  event.preventDefault()
  readQrFile(file)
}

async function pickTone(swatch: { label: string; color: string }, event: Event) {
  const color = (event.target as HTMLInputElement).value
  const saved = await window.electronAPI.build.updateSelectedSwatch({ label: swatch.label, color })
  if (saved.ok) applyState(saved.data)
}

async function confirmNeed() {
  const missing: string[] = []
  if (!brand.value.trim()) missing.push('品牌或公司名')
  if (!industry.value.trim()) missing.push('业务和行业')
  if (!columns.value.some((item) => item.name.trim() && item.name.trim() !== '首页')) missing.push('栏目')
  if (!pages.value.length) missing.push('各页怎么排')
  if (!styleId.value) missing.push('视觉方向')
  if (missing.length) {
    hint.value = `还差：${missing.join('、')}。在对话里说一句，或在右侧直接填。`
    return
  }
  hint.value = ''
  // 点确认时把右侧（含脚手架默认值）整份存一次，没动过的选项也落档
  await persistPanel(true)
  emit('confirm')
}

function envDetectItem(id: LocalEnvId): LocalEnvItem | undefined {
  return detectedEnvs.value.find((item) => item.id === id)
}

function envDetectLabel(id: LocalEnvId): string {
  if (envDetecting.value) return '检测中'
  const item = envDetectItem(id)
  if (item?.running) return '运行中'
  if (item?.installed) return '已开通'
  return '未检测到'
}

function applyDetectedEnv(items: LocalEnvItem[], selectedId: LocalEnvItem['id'] | null) {
  detectedEnvs.value = items
  const selected = selectedId && items.some((item) => item.id === selectedId && item.installed)
    ? selectedId
    : null
  const running = items.find((item) => item.running)?.id
  const installed = items.filter((item) => item.installed)
  localEnvId.value = (selected || running || (installed.length === 1 ? installed[0].id : '')) as LocalEnvId | ''
}

onMounted(async () => {
  const panelRes = await window.electronAPI.build.panel()
  applyState(panelRes.data)
  const qr = await window.electronAPI.build.wechatQr()
  if (qr.ok) qrSrc.value = qr.data
  // 环境探测不挡面板渲染，单独跑完再更新状态
  try {
    const envRes = await window.electronAPI.localenv.detect({ force: false })
    if (envRes.ok) applyDetectedEnv(envRes.data.items, envRes.data.selectedId)
  } finally {
    envDetecting.value = false
  }
})

watch([brand, industry, styleId, slogan, notes, must, mustNot, protoChanges, devChanges, confirmedSpec, needBaseline, protoSpec, devSpec, audience, reference, columns, toneColors, pages, wechat, wechatQr, wechatMode, phone, address, hours, email, icp, logo, cmsId, cssFramework, analyticsId, analyticsToken, seoChecks, geoChecks], () => { void persistPanel() }, { deep: true })

defineExpose({ applyState })

const specLead = computed(() => {
  const styleName = styles.find((item) => item.id === styleId.value)?.name || '未选择'
  const audienceName = audience.value === 'c' ? 'To C' : audience.value === 'both' ? 'To B 和 To C' : audience.value === 'b' ? 'To B' : '未选择'
  return [
    `品牌名称：${filled(brand.value)}`,
    `所属行业：${filled(industry.value)}`,
    `一句话定位：${filled(slogan.value)}`,
    `目标客户：${audienceName}`,
    `参考网站：${filled(reference.value)}`,
    `联系电话：${filled(phone.value)}`,
    `公司地址：${filled(address.value)}`,
    `视觉风格：${styleName}`
  ].join('\n')
})

const specPlan = computed(() => buildColumnPlan(columns.value, pages.value))

const specDesign = computed(() => {
  const brief = designBriefs[styleId.value]
  if (!brief) return { lines: ['视觉风格还没选定。'], colors: toneColors.value }
  const lines = [...brief.lines]
  const site = reference.value.trim()
  if (site) lines.push(`参考站 ${site} 只对照气质，不照搬页面。`)
  return { lines, colors: toneColors.value }
})

const specTail = computed(() => {
  const envName = LOCAL_ENV_OPTIONS.find((item) => item.id === localEnvId.value)?.name || '未选择'
  const cmsName = CMS_SCAFFOLDS.find((item) => item.id === cmsId.value)?.name || '未选择'
  const cssName = CSS_SCAFFOLDS.find((item) => item.id === cssFramework.value)?.name || '未选择'
  const analyticsName = ANALYTICS_OPTIONS.find((item) => item.id === analyticsId.value)?.name || '未选择'
  const analyticsIdLine = analyticsId.value === 'none' ? '不接入' : filled(analyticsToken.value)
  return [
    '技术脚手架',
    `使用环境：${envName}`,
    `建站系统：${cmsName}`,
    `CSS 框架：${cssName}`,
    `站点统计：${analyticsName}`,
    `统计 ID：${analyticsIdLine}`,
    '',
    `SEO 优化：${pickedLabels(SEO_OPTIONS, seoChecks.value)}`,
    `GEO 优化：${pickedLabels(GEO_OPTIONS, geoChecks.value)}`
  ].join('\n')
})

</script>

<template>
  <div class="need-page">
    <div class="scroll thin-scroll">
      <div class="cards">
        <section class="block basic">
          <h3>基础信息</h3>
          <div class="fld">
            <label>品牌名称</label>
            <input v-model="brand" class="input" />
          </div>
          <div class="fld">
            <label>所属行业</label>
            <IndustrySelect v-model="industry" />
          </div>
        </section>

        <section class="block cols">
          <h3>栏目清单</h3>
          <div class="band">
            <div class="pills">
              <span v-for="item in columns" :key="item.id" class="pill" :class="{ on: pickedL1 === item.id, flat: item.flat }">
                <input
                  class="pill-name"
                  :value="item.name"
                  aria-label="栏目名称"
                  @focus="selectL1(item.id)"
                  @change="renameColumn(item, $event)"
                  @keydown.enter.prevent="($event.target as HTMLInputElement).blur()"
                />
                <button type="button" class="pill-x" title="删除栏目" @click="removeL1(item.id)">×</button>
              </span>
              <button type="button" class="pill add" title="添加一级栏目" @click="addColumn(columns, 1)">+</button>
            </div>
          </div>
          <div v-if="activeL1 && !activeL1.flat" class="band">
            <p class="band-label">{{ activeL1.name }} 的二级</p>
            <div class="pills">
              <span v-for="item in activeL1.children" :key="item.id" class="pill" :class="{ on: pickedL2 === item.id }">
                <input
                  class="pill-name"
                  :value="item.name"
                  aria-label="二级栏目名称"
                  @focus="selectL2(item.id)"
                  @change="renameColumn(item, $event)"
                  @keydown.enter.prevent="($event.target as HTMLInputElement).blur()"
                />
                <button type="button" class="pill-x" title="删除栏目" @click="removeL2(item.id)">×</button>
              </span>
              <button type="button" class="pill add" title="添加二级栏目" @click="addColumn(activeL1.children, 2)">+</button>
            </div>
          </div>
          <div v-if="activeL2" class="band">
            <p class="band-label">{{ activeL2.name }} 的三级</p>
            <div class="pills">
              <span v-for="item in activeL2.children" :key="item.id" class="pill quiet">
                <input
                  class="pill-name"
                  :value="item.name"
                  aria-label="三级栏目名称"
                  @change="renameColumn(item, $event)"
                  @keydown.enter.prevent="($event.target as HTMLInputElement).blur()"
                />
                <button type="button" class="pill-x" title="删除栏目" @click="removeL3(item.id)">×</button>
              </span>
              <button type="button" class="pill add" title="添加三级栏目" @click="addColumn(activeL2.children, 3)">+</button>
            </div>
          </div>
        </section>

        <section class="block pages-block">
          <h3>各页设计</h3>
          <p v-if="!pages.length" class="pages-empty">栏目和种类点头后，由经理写出各页板块，点头再写入。</p>
          <div v-else class="page-briefs">
            <article v-for="page in pages" :key="page.name" class="page-brief">
              <p class="page-brief-name">
                {{ page.name }}
                <em v-if="page.kind">{{ page.kind }}</em>
              </p>
              <p class="page-brief-text">{{ page.brief }}</p>
            </article>
          </div>
        </section>

        <section class="block style-block">
          <h3 class="style-heading">
            视觉风格
            <span v-if="styleId">{{ styles.find((item) => item.id === styleId)?.name }}</span>
          </h3>
          <div v-if="toneColors.length && !styleId" class="styles">
            <div class="style-item on">
              <span class="thumb has-colors">
                <label v-for="color in toneColors.slice(0, 3)" :key="color.label" class="thumb-swatch">
                  <input
                    class="thumb-color"
                    type="color"
                    :value="color.color"
                    :aria-label="color.label"
                    @change="pickTone(color, $event)"
                  />
                  <em>{{ color.label === '主色' ? '主题色' : color.label }}</em>
                </label>
              </span>
            </div>
          </div>
          <div v-if="styleId" class="styles">
            <div
              v-for="st in styles.filter((item) => item.id === styleId)"
              :key="st.id"
              class="style-item"
              :class="[st.cls, { on: true }]"
            >
              <span class="thumb" :class="{ 'has-colors': toneColors.length }">
                <label
                  v-for="color in toneColors.slice(0, 3)"
                  :key="color.label"
                  class="thumb-swatch"
                  :title="`${color.label}：${color.color}`"
                >
                  <input
                    class="thumb-color"
                    type="color"
                    :value="color.color"
                    :aria-label="color.label"
                    @change="pickTone(color, $event)"
                  />
                  <em>{{ color.label === '主色' ? '主题色' : color.label }}</em>
                </label>
              </span>
            </div>
          </div>
        </section>

        <section class="block extra">
          <h3>补充信息 <em>选填</em></h3>
          <div class="fld">
            <label>一句话定位</label>
            <input v-model="slogan" class="input" placeholder="例如：让企业上云更简单" />
          </div>
          <div class="fld">
            <label>明确要的 <em class="wish-sub">原型必须画上</em></label>
            <ul v-if="must.length" class="wish-list">
              <li v-for="(item, i) in must" :key="'m' + i"><span>{{ item }}</span><button type="button" class="wish-del" title="删掉这一条" @click="dropMust(i)">×</button></li>
            </ul>
            <p v-else class="wish-empty">还没有，对话里说要什么会记到这里</p>
          </div>
          <div class="fld">
            <label>明确不要的 <em class="wish-sub">原型哪一页都不许出现</em></label>
            <ul v-if="mustNot.length" class="wish-list">
              <li v-for="(item, i) in mustNot" :key="'n' + i"><span>{{ item }}</span><button type="button" class="wish-del" title="删掉这一条" @click="dropMustNot(i)">×</button></li>
            </ul>
            <p v-else class="wish-empty">还没有，对话里说不要什么会记到这里</p>
          </div>
          <div class="fld">
            <label>其他备注</label>
            <textarea v-model="notes" class="input" rows="3" placeholder="其他取舍" />
          </div>
          <div class="fld wx-fld" tabindex="0" @paste="pasteQr">
            <label>微信客服</label>
            <div class="seg seg-3">
              <button type="button" :class="{ on: wechatMode === 'client' }" @click="useQr">上传二维码</button>
              <button type="button" :class="{ on: wechatMode === 'placeholder' }" @click="wechatMode = 'placeholder'">没有，用占位</button>
              <button type="button" :class="{ on: wechatMode === 'none' }" @click="wechatMode = 'none'">不要微信</button>
            </div>
            <div v-if="wechatMode === 'client' || wechatMode === 'placeholder'" class="wx-row">
              <img v-if="wechatMode === 'client' && qrSrc" :src="qrSrc" class="wx-qr" alt="微信二维码" />
              <button v-if="wechatMode === 'client' && qrSrc" type="button" class="wx-change" @click="pickQr">换一张</button>
              <input v-model="wechat" class="input" placeholder="微信号（选填）" />
            </div>
            <p class="wx-tip">截图后点这一块，按 Ctrl+V 也能粘贴二维码</p>
            <p v-if="qrNote" class="wx-note">{{ qrNote }}</p>
            <input ref="qrInput" type="file" accept="image/png,image/jpeg" hidden @change="onQrFile" />
          </div>
          <div class="fld">
            <label>联系方式 <em class="wish-sub">页脚和关于我们页会用</em></label>
            <div class="contact-grid">
              <input v-model="phone" class="input" placeholder="电话" />
              <input v-model="email" class="input" placeholder="邮箱（不要就留空）" />
              <input v-model="address" class="input" placeholder="地址" />
              <input v-model="hours" class="input" placeholder="工作时间，如 周一到周五 9:00–17:00" />
              <input v-model="icp" class="input" placeholder="备案号（还没下来就留空）" />
            </div>
          </div>
          <div class="fld">
            <label>Logo</label>
            <div class="logo-row">
              <img v-if="logoSrc" :src="logoSrc" class="logo-img" alt="Logo" />
              <span v-else class="logo-empty">还没传，先用文字标占位</span>
              <button type="button" class="wx-change" @click="pickLogo">{{ logoSrc ? '换一张' : '上传 Logo' }}</button>
              <button v-if="logoSrc" type="button" class="wx-change" @click="removeLogo">去掉</button>
            </div>
            <p v-if="logoNote" class="wx-note">{{ logoNote }}</p>
            <input ref="logoInput" type="file" accept="image/png,image/jpeg" hidden @change="onLogoFile" />
          </div>
          <div class="fld">
            <label>目标客户</label>
            <div class="seg seg-3">
              <button type="button" :class="{ on: audience === 'b' }" @click="audience = 'b'">To B</button>
              <button type="button" :class="{ on: audience === 'c' }" @click="audience = 'c'">To C</button>
              <button type="button" :class="{ on: audience === 'both' }" @click="audience = 'both'">To B 和 To C</button>
            </div>
          </div>
          <div class="fld">
            <label>参考网站</label>
            <input
              class="input reference-disabled"
              value=""
              placeholder="功能暂未开放"
              disabled
            />
          </div>
        </section>

        <section class="block scaffold-block">
          <div class="scaffold-head">
            <h3>技术脚手架</h3>
            <p class="scaffold-sub">左侧选建站系统与 CSS；右侧勾选 SEO / GEO，开发阶段 AI 会按选项落代码。</p>
          </div>

          <div class="scaffold-body">
            <div class="scaffold-main">
              <div class="scaffold-group">
                <label>使用环境 <em class="group-hint">自动检测 · 可在「本地环境」重新检测或切换</em></label>
                <div class="env-grid">
                  <button
                    v-for="env in LOCAL_ENV_OPTIONS"
                    :key="env.id"
                    type="button"
                    class="env-item"
                    :class="{ on: localEnvId === env.id, unavailable: !envDetectItem(env.id)?.installed }"
                    disabled
                  >
                    <span class="env-logo-wrap">
                      <img :src="ENV_ICONS[env.id]" :alt="env.name" class="env-logo" draggable="false" />
                    </span>
                    <span class="env-text">
                      <span class="env-name">{{ env.name }}</span>
                      <span class="env-desc">{{ env.desc }}</span>
                    </span>
                    <span class="env-tag" :class="{ muted: localEnvId !== env.id }">
                      {{ envDetectLabel(env.id) }}
                    </span>
                  </button>
                </div>
              </div>

              <div class="scaffold-group">
                <label>建站系统</label>
                <div class="cms-grid">
                  <button
                    v-for="cms in CMS_SCAFFOLDS"
                    :key="cms.id"
                    type="button"
                    class="cms-item"
                    :class="{ on: cmsId === cms.id, disabled: !cms.enabled }"
                    @click="pickCms(cms.id, cms.enabled)"
                  >
                    <span class="cms-name">{{ cms.name }}</span>
                    <span class="cms-desc">{{ cms.desc }}</span>
                    <span v-if="!cms.enabled" class="cms-tag">即将支持</span>
                    <span v-else-if="cmsId === cms.id" class="cms-tag on">已选</span>
                  </button>
                </div>
              </div>

              <div class="scaffold-group">
                <label>CSS 框架</label>
                <div class="fw-grid">
                  <button
                    v-for="fw in CSS_SCAFFOLDS"
                    :key="fw.id"
                    type="button"
                    class="fw-item"
                    :class="[fw.cls, { on: cssFramework === fw.id }]"
                    @click="cssFramework = fw.id"
                  >
                    <span class="fw-thumb" />
                    <span class="fw-name">{{ fw.name }}</span>
                    <span class="fw-desc">{{ fw.desc }}</span>
                  </button>
                </div>
              </div>

              <div class="scaffold-group">
                <label>站点统计 <em class="group-hint">免费方案 · 开发时预埋代码，ID 可上线前再填</em></label>
                <div class="analytics-grid">
                  <button
                    v-for="opt in ANALYTICS_OPTIONS"
                    :key="opt.id"
                    type="button"
                    class="analytics-item"
                    :class="[opt.cls, { on: analyticsId === opt.id }]"
                    @click="analyticsId = opt.id"
                  >
                    <span class="analytics-thumb" />
                    <span class="analytics-name">{{ opt.name }}</span>
                    <span class="analytics-desc">{{ opt.desc }}</span>
                  </button>
                </div>
                <div v-if="analyticsId !== 'none' && activeAnalytics?.idPlaceholder" class="fld analytics-id">
                  <label>统计 ID</label>
                  <input
                    v-model="analyticsToken"
                    class="input"
                    :placeholder="activeAnalytics.idPlaceholder"
                  />
                  <p class="field-hint">可先留空，确认需求后去对应平台注册并回填。</p>
                </div>
              </div>
            </div>

            <aside class="scaffold-side">
              <h4>优化设计</h4>
              <p class="side-note">勾选后写入需求 brief，原型与开发均须考虑。</p>

              <div class="opt-group">
                <label class="opt-head">
                  <input
                    type="checkbox"
                    :checked="groupAllChecked(SEO_OPTIONS, seoChecks)"
                    @change="toggleGroup('seo', ($event.target as HTMLInputElement).checked)"
                  />
                  <span>SEO 优化</span>
                </label>
                <label v-for="opt in SEO_OPTIONS" :key="opt.id" class="opt-item">
                  <input v-model="seoChecks[opt.id]" type="checkbox" />
                  <span class="opt-text">
                    <strong>{{ opt.label }}</strong>
                    <em>{{ opt.desc }}</em>
                  </span>
                </label>
              </div>

              <div class="opt-group">
                <label class="opt-head">
                  <input
                    type="checkbox"
                    :checked="groupAllChecked(GEO_OPTIONS, geoChecks)"
                    @change="toggleGroup('geo', ($event.target as HTMLInputElement).checked)"
                  />
                  <span>GEO 优化</span>
                </label>
                <label v-for="opt in GEO_OPTIONS" :key="opt.id" class="opt-item">
                  <input v-model="geoChecks[opt.id]" type="checkbox" />
                  <span class="opt-text">
                    <strong>{{ opt.label }}</strong>
                    <em>{{ opt.desc }}</em>
                  </span>
                </label>
              </div>
            </aside>
          </div>
        </section>
      </div>
    </div>

    <footer class="foot">
      <p v-if="hint" class="hint">{{ hint }}</p>
      <p v-else class="foot-note">确认后进入原型。对话会按这份需求来画。</p>
      <div class="foot-actions">
        <button type="button" class="btn btn-default spec-btn" @click="specOpen = true">文本需求</button>
        <button type="button" class="btn btn-primary confirm" @click="confirmNeed">
          确认需求，AI 开始画原型
        </button>
      </div>
    </footer>
    <NeedSpecDialog
      :open="specOpen"
      :lead="specLead"
      :columns="columns"
      :plan="specPlan"
      :pages="pages"
      :design="specDesign"
      :tail="specTail"
      @close="specOpen = false"
    />
  </div>
</template>

<style scoped>
.need-page{flex:1;display:flex;flex-direction:column;min-height:0;}
.scroll{flex:1;min-height:0;overflow:auto;padding:20px 24px 12px;}
.cards{display:grid;grid-template-columns:1fr 1fr;gap:12px;align-items:start;}
.block{min-width:0;background:#fff;border:1px solid var(--line);border-radius:10px;padding:14px 16px;}
.block h3{font-size:13px;font-weight:700;margin-bottom:10px;}
.block h3 em{font-style:normal;font-size:11px;color:var(--muted);font-weight:500;margin-left:4px;}
.fld{margin-bottom:10px;}
.fld:last-child{margin-bottom:0;}
.fld label{display:block;font-size:11px;color:var(--muted);margin-bottom:5px;}
.wx-row{display:flex;align-items:center;gap:8px;margin-top:8px;}
.wx-qr{width:48px;height:48px;object-fit:contain;border:1px solid var(--line,#e5e7eb);border-radius:6px;flex:none;}
.wx-change{flex:none;border:0;background:none;color:var(--brand);font-size:12px;cursor:pointer;padding:0;}
.wx-fld{outline:none;border-radius:6px;}
.wx-fld:focus-within{box-shadow:0 0 0 2px rgba(23,71,255,.18);}
.wx-tip{margin:6px 0 0;font-size:11px;color:var(--muted);}
.wx-note{margin:6px 0 0;font-size:12px;color:#dc2626;}
.wish-list{list-style:none;margin:0;padding:0;display:flex;flex-wrap:wrap;gap:6px;}
.wish-list li{display:inline-flex;align-items:center;gap:2px;padding:3px 4px 3px 10px;border:1px solid var(--line,#e5e7eb);border-radius:999px;font-size:12px;}
.wish-del{border:0;background:none;color:var(--muted);cursor:pointer;font-size:14px;line-height:1;padding:0 4px;}
.wish-del:hover{color:#dc2626;}
.wish-empty{margin:0;font-size:12px;color:var(--muted);}
.wish-sub{font-style:normal;font-weight:400;font-size:11px;color:var(--muted);margin-left:4px;}
.reference-disabled{cursor:not-allowed;background:#F4F5F7;color:var(--muted);}
.band + .band{margin-top:10px;}
.band-label{margin:0 0 6px;font-size:11px;color:var(--muted);}
.pills{display:flex;flex-wrap:wrap;gap:6px;min-width:0;}
.pill{
  display:inline-flex;align-items:center;max-width:100%;
  border:1px solid #D8E5FC;background:var(--brand-soft);border-radius:999px;
}
.pill.on{background:var(--brand);border-color:var(--brand);}
.pill.flat{background:#fff;border-color:var(--line);}
.pill.flat .pill-name{color:var(--text);}
.pill.flat.on{background:#F4F7FB;border-color:#CBD5E1;}
.pill.flat.on .pill-name,.pill.flat.on .pill-x{color:var(--text);}
.pill.quiet{background:#F4F7FB;border-color:#E6ECF5;}
.pill-name{
  border:none;background:transparent;padding:4px 2px 4px 10px;font-family:inherit;
  font-size:12px;color:var(--brand-deep);width:7.2em;max-width:140px;min-width:0;outline:none;
}
.pill.on .pill-name{color:#fff;caret-color:#fff;}
.pill.quiet .pill-name{color:var(--sub);padding-right:2px;}
.pill-x{
  border:none;background:transparent;width:22px;height:22px;padding:0;cursor:pointer;font-family:inherit;
  font-size:13px;line-height:22px;color:var(--brand);
}
.pill.on .pill-x{color:#fff;}
.pill.quiet .pill-x{color:#94A3B8;}
.pill-x:hover{color:#B91C1C;}
.pill.on .pill-x:hover{color:#FEE2E2;}
.pill.add{
  width:26px;height:26px;padding:0;border-style:dashed;background:#fff;color:var(--brand);
  font-size:16px;line-height:24px;cursor:pointer;font-family:inherit;justify-content:center;
}
.pill.add:hover{background:var(--brand-soft);}
.styles{display:grid;grid-template-columns:1fr;gap:8px;}
.style-item{
  width:100%;border:0;border-radius:0;padding:0;background:transparent;cursor:default;
  font-family:inherit;text-align:left;
}
.style-item.on{border:0;box-shadow:none;}
.thumb{display:block;height:44px;border-radius:6px;margin-bottom:5px;overflow:hidden;}
.thumb.has-colors{display:flex;height:58px;gap:14px;background:none;overflow:visible;}
.thumb-swatch{flex:1;min-width:0;display:flex;flex-direction:column;gap:3px;}
.thumb-color{
  display:block;width:100%;flex:1;min-height:36px;padding:0;border:none;border-radius:5px;
  background:transparent;cursor:pointer;
}
.thumb-color::-webkit-color-swatch-wrapper{padding:0;}
.thumb-color::-webkit-color-swatch{border:none;border-radius:5px;}
.thumb-swatch em{font-size:9px;line-height:1.2;font-style:normal;text-align:center;color:var(--muted);white-space:nowrap;}
.s-blue .thumb{background:linear-gradient(135deg,var(--brand-soft),var(--brand));}
.s-dark .thumb{background:linear-gradient(135deg,#1E293B,#0F172A);}
.s-gray .thumb{background:linear-gradient(135deg,#F3F4F6,#9CA3AF);}
.s-vivid .thumb{background:linear-gradient(135deg,#34D399,#F97316);}
.style-item .thumb.has-colors{background:none;}
.style-heading{display:flex;align-items:center;gap:8px;}
.style-heading span{font-size:11px;color:var(--brand-deep);font-weight:600;}
.seg{display:flex;gap:8px;}
.seg button{
  flex:1;border:1px solid var(--line);background:#fff;border-radius:8px;padding:8px;
  font-size:12px;cursor:pointer;font-family:inherit;color:var(--sub);white-space:nowrap;
}
.seg-3 button{font-size:11px;padding:8px 6px;}
.seg button.on{border-color:var(--brand);background:var(--brand-soft);color:var(--brand-deep);font-weight:600;}
.hint{margin-top:10px;font-size:11px;color:var(--brand-deep);}
.foot{
  flex:0 0 auto;border-top:1px solid var(--line);background:#fff;padding:12px 24px 16px;
}
.foot-note{font-size:11px;color:var(--muted);text-align:center;margin-bottom:10px;}
.foot-actions{display:flex;gap:10px;align-items:stretch;}
.spec-btn{flex:0 0 auto;padding:11px 16px;font-size:14px;font-weight:600;}
.confirm{flex:1;justify-content:center;padding:11px;font-size:14px;font-weight:600;}

.pages-block{grid-column:1 / -1;}
.pages-empty{margin:0;font-size:12px;line-height:1.6;color:var(--muted);}
.page-briefs{display:flex;flex-direction:column;gap:12px;}
.page-brief{margin:0;}
.page-brief-name{margin:0 0 4px;font-size:13px;font-weight:700;color:var(--text);}
.page-brief-name em{margin-left:8px;font-style:normal;font-size:11px;font-weight:600;color:var(--brand-deep);}
.page-brief-text{margin:0;font-size:12px;line-height:1.65;color:var(--sub);}
.scaffold-block{grid-column:1 / -1;padding:16px 18px;}
.scaffold-head{margin-bottom:14px;}
.scaffold-sub{font-size:11px;color:var(--muted);margin-top:4px;line-height:1.5;}
.scaffold-body{
  display:grid;grid-template-columns:minmax(0,1fr) minmax(248px,300px);gap:14px;align-items:start;
}
.scaffold-main{
  border:1px solid var(--line2);border-radius:10px;padding:14px;background:#FAFBFD;
}
.scaffold-side{
  border:1px solid #D8E5FC;border-radius:10px;padding:14px;background:linear-gradient(180deg,#F8FBFF 0%,#fff 100%);
}
.scaffold-side h4{font-size:13px;font-weight:700;margin-bottom:4px;}
.side-note{font-size:11px;color:var(--muted);line-height:1.45;margin-bottom:12px;}
.scaffold-group{margin-bottom:14px;}
.scaffold-group:last-child{margin-bottom:0;}
.scaffold-main .scaffold-group label{
  display:block;font-size:11px;color:var(--muted);margin-bottom:8px;font-weight:600;
}
.scaffold-main .scaffold-group label .group-hint{
  font-style:normal;font-weight:500;color:var(--muted);margin-left:6px;
}
.env-grid{display:grid;grid-template-columns:repeat(3,1fr);gap:8px;}
.env-item{
  border:2px solid var(--line);border-radius:10px;padding:10px 12px;background:#fff;
  cursor:pointer;font-family:inherit;text-align:left;position:relative;
  display:flex;align-items:center;gap:10px;min-height:64px;
}
.env-item:disabled{opacity:1;cursor:default;}
.env-item.unavailable{background:#FAFAFB;}
.env-item.unavailable .env-logo-wrap,.env-item.unavailable .env-text{opacity:.5;}
.env-item.on{border-color:var(--brand);background:var(--brand-soft);box-shadow:0 0 0 3px rgba(46,107,230,.08);}
.env-logo-wrap{
  width:36px;height:36px;flex:0 0 36px;border-radius:8px;border:1px solid var(--line2);
  display:flex;align-items:center;justify-content:center;background:#fff;overflow:hidden;
}
.env-logo{width:28px;height:28px;object-fit:contain;display:block;}
.env-text{flex:1;min-width:0;}
.env-name{display:block;font-size:12px;font-weight:700;color:var(--text);margin-bottom:2px;}
.env-desc{display:block;font-size:10px;color:var(--muted);line-height:1.35;}
.env-item.on .env-name{color:var(--brand-deep);}
.env-tag{
  position:absolute;top:8px;right:8px;font-size:10px;padding:1px 6px;border-radius:999px;
  background:var(--brand);color:#fff;
}
.env-tag.muted{background:#ECEFF4;color:var(--muted);}

.cms-grid{display:grid;grid-template-columns:repeat(2,1fr);gap:8px;}
.cms-item{
  border:2px solid var(--line);border-radius:10px;padding:10px 12px;background:#fff;
  cursor:pointer;font-family:inherit;text-align:left;position:relative;min-height:72px;
}
.cms-item.on{border-color:var(--brand);background:var(--brand-soft);box-shadow:0 0 0 3px rgba(46,107,230,.08);}
.cms-item.disabled{opacity:.55;cursor:not-allowed;}
.cms-name{display:block;font-size:13px;font-weight:700;color:var(--text);margin-bottom:2px;}
.cms-desc{display:block;font-size:11px;color:var(--muted);line-height:1.4;}
.cms-tag{
  position:absolute;top:8px;right:8px;font-size:10px;padding:1px 6px;border-radius:999px;
  background:#F1F3F8;color:var(--muted);
}
.cms-tag.on{background:var(--brand);color:#fff;}
.cms-item.on .cms-name{color:var(--brand-deep);}

.fw-grid{display:grid;grid-template-columns:repeat(3,1fr);gap:8px;}
.fw-item{
  border:2px solid var(--line);border-radius:8px;padding:8px;background:#fff;
  cursor:pointer;font-family:inherit;text-align:left;
}
.fw-item.on{border-color:var(--brand);box-shadow:0 0 0 3px rgba(46,107,230,.1);}
.fw-thumb{display:block;height:36px;border-radius:6px;margin-bottom:6px;}
.c-bootstrap .fw-thumb{background:linear-gradient(135deg,#563D7C,#7952B3);}
.c-bulma .fw-thumb{background:linear-gradient(135deg,#00D1B2,#485FC7);}
.c-tailwind .fw-thumb{background:linear-gradient(135deg,#38BDF8,#0EA5E9);}
.fw-name{display:block;font-size:12px;font-weight:600;color:var(--sub);}
.fw-desc{display:block;font-size:10px;color:var(--muted);margin-top:2px;line-height:1.35;}
.fw-item.on .fw-name{color:var(--brand-deep);}

.analytics-grid{display:grid;grid-template-columns:repeat(3,1fr);gap:8px;}
.analytics-item{
  border:2px solid var(--line);border-radius:8px;padding:8px;background:#fff;
  cursor:pointer;font-family:inherit;text-align:left;
}
.analytics-item.on{border-color:var(--brand);box-shadow:0 0 0 3px rgba(46,107,230,.1);}
.analytics-thumb{display:block;height:32px;border-radius:6px;margin-bottom:6px;}
.a-none .analytics-thumb{background:linear-gradient(135deg,#F1F3F8,#E2E8F0);}
.a-cf .analytics-thumb{background:linear-gradient(135deg,#F6821F,#F38020);}
.a-umami .analytics-thumb{background:linear-gradient(135deg,#111827,#2563EB);}
.a-baidu .analytics-thumb{background:linear-gradient(135deg,#2932E1,#4E6EF2);}
.a-ga .analytics-thumb{background:linear-gradient(135deg,#E37400,#F9AB00);}
.analytics-name{display:block;font-size:12px;font-weight:600;color:var(--sub);}
.analytics-desc{display:block;font-size:10px;color:var(--muted);margin-top:2px;line-height:1.35;}
.analytics-item.on .analytics-name{color:var(--brand-deep);}
.analytics-id{margin-top:10px;margin-bottom:0;}
.field-hint{font-size:10px;color:var(--muted);margin-top:5px;line-height:1.4;}

.opt-group{margin-bottom:14px;padding-bottom:14px;border-bottom:1px solid #E8EEF8;}
.opt-group:last-child{margin-bottom:0;padding-bottom:0;border-bottom:none;}
.opt-head{
  display:flex;align-items:center;gap:8px;margin-bottom:8px;cursor:pointer;
  font-size:12px;font-weight:700;color:var(--brand-deep);
}
.opt-head input,.opt-item input{width:15px;height:15px;accent-color:var(--brand);flex:0 0 15px;margin:0;}
.opt-item{
  display:flex;align-items:flex-start;gap:8px;padding:6px 0 6px 4px;cursor:pointer;
}
.opt-text{display:flex;flex-direction:column;gap:1px;min-width:0;}
.opt-text strong{font-size:12px;font-weight:600;color:var(--text);}
.opt-text em{font-style:normal;font-size:10px;color:var(--muted);line-height:1.4;}

@media (max-width:1100px){
  .cards{grid-template-columns:1fr;}
  .scaffold-body{grid-template-columns:1fr;}
  .cms-grid{grid-template-columns:repeat(2,1fr);}
  .analytics-grid{grid-template-columns:repeat(2,1fr);}
  .env-grid{grid-template-columns:1fr;}
}
.contact-grid{display:grid;grid-template-columns:1fr 1fr;gap:6px;}
.contact-grid .input:nth-child(3),.contact-grid .input:nth-child(4){grid-column:1 / -1;}
.logo-row{display:flex;align-items:center;gap:8px;}
.logo-img{height:36px;max-width:140px;object-fit:contain;background:#fff;border:1px solid #E5E7EB;border-radius:6px;padding:2px 4px;}
.logo-empty{flex:1;font-size:12px;color:var(--muted);}
</style>
