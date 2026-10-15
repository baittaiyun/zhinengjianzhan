<script setup lang="ts">
import { computed, onMounted, onUnmounted, ref, watch } from 'vue'
import DevCodeEditor from '@/components/build/DevCodeEditor.vue'
import ProtoDesigningAnim from '@/components/build/ProtoDesigningAnim.vue'
import LiveStatusText from '@/components/build/LiveStatusText.vue'
import DevPrepare from '@/components/build/DevPrepare.vue'
import NeedChangeDialog from '@/components/build/NeedChangeDialog.vue'
import type { LocalSiteStatus, NeedPanelState } from '../../../electron/preload/api'
import { openExternal } from '@/api/shell'
import { readWorkspaceFile } from '@/api/workspace'
import { localSiteStatus } from '@/api/localSite'
import { useDevFileSave } from '@/composables/useDevFileSave'
import {
  DEV_FILE_CODE,
  DEV_FILE_META,
  DEV_TREE,
  type DevFileId,
  type DevTreeNode
} from './dev-files'

const props = defineProps<{ writing?: boolean; focusPath?: string; note?: string; devDone?: boolean }>()
const statusLine = computed(() => props.note || '开发中')
const emit = defineEmits<{ confirm: []; developed: [done: boolean]; 'continue-dev': [] }>()

const envReady = ref(false)
const siteStatus = ref<LocalSiteStatus | null>(null)
const realPath = ref('')
const realContent = ref('')
const realLang = ref('PHP')

const {
  fileContents,
  saveError,
  saving,
  isDirty,
  initFiles,
  saveFile,
  scheduleAutoSave,
  flushAutoSave,
  dispose: disposeSave
} = useDevFileSave()

const activeFile = ref<DevFileId>('content-php')
const changeOpen = ref(false)
const needPanel = ref<NeedPanelState | null>(null)
const openTabs = ref<DevFileId[]>(['content-php'])
const treeQuery = ref('')
const searchRef = ref<HTMLInputElement | null>(null)

const openDirs = ref<Set<string>>(new Set())

const activeMeta = computed(() => DEV_FILE_META[activeFile.value])
const activeContent = computed({
  get: () => fileContents.value[activeFile.value],
  set: (v: string) => {
    fileContents.value[activeFile.value] = v
    scheduleAutoSave(activeFile.value)
  }
})

async function openChange() {
  const res = await window.electronAPI.build.panel()
  if (res.ok) needPanel.value = res.data
  changeOpen.value = true
}

async function loadSite() {
  try {
    siteStatus.value = await localSiteStatus()
    emit('developed', Boolean(siteStatus.value?.developed))
  } catch (err) {
    siteStatus.value = {
      ready: false,
      hasSource: false,
      installed: false,
      name: '',
      host: '',
      root: '',
      frontUrl: '',
      adminUrl: '',
      adminUser: '',
      adminPass: '',
      developed: false,
      envName: '',
      note: '',
      files: []
    }
    saveError.value = err instanceof Error ? err.message : '读取站点失败'
  }
}

function langOf(rel: string) {
  const ext = rel.split('.').pop()?.toLowerCase()
  if (ext === 'html' || ext === 'htm') return 'HTML'
  if (ext === 'css') return 'CSS'
  if (ext === 'sql') return 'SQL'
  if (ext === 'json') return 'JSON'
  return 'PHP'
}

async function openReal(rel: string) {
  if (!rel) return
  realPath.value = rel
  realLang.value = langOf(rel)
  const res = await readWorkspaceFile(rel)
  realContent.value = res.ok ? res.data.content : ''
}

watch(
  () => props.focusPath,
  (rel) => {
    if (!rel) return
    void loadSite().then(() => openReal(rel))
  },
  { immediate: true }
)

watch(
  () => props.writing,
  (now, prev) => {
    if (prev && !now) void loadSite()
  }
)

onMounted(() => {
  void initFiles()
  void loadSite()
  void window.electronAPI.build.panel().then((res) => {
    if (res.ok) needPanel.value = res.data
  })
})

onUnmounted(() => {
  disposeSave()
})

watch(activeFile, (next, prev) => {
  if (prev && prev !== next) flushAutoSave(prev)
})

const realFiles = computed(() => siteStatus.value?.files || [])
const filteredFiles = computed(() => {
  const q = treeQuery.value.trim().toLowerCase()
  if (!q) return realFiles.value
  return realFiles.value.filter((rel) => rel.toLowerCase().includes(q))
})

type RealRow = { type: 'dir' | 'file'; label: string; rel: string; depth: number; key: string }

type DirBucket = { dirs: Map<string, DirBucket>; files: string[] }

function bucketOf(files: string[]): DirBucket {
  const root: DirBucket = { dirs: new Map(), files: [] }
  for (const rel of files) {
    const dirOnly = rel.endsWith('/')
    const parts = rel.replace(/\/$/, '').split('/')
    let node = root
    const last = dirOnly ? parts.length : parts.length - 1
    for (let i = 0; i < last; i += 1) {
      const name = parts[i]
      let next = node.dirs.get(name)
      if (!next) {
        next = { dirs: new Map(), files: [] }
        node.dirs.set(name, next)
      }
      node = next
    }
    if (!dirOnly) node.files.push(parts[parts.length - 1] || rel)
  }
  return root
}

function flattenBucket(node: DirBucket, prefix: string, depth: number, q: string): RealRow[] {
  const out: RealRow[] = []
  const dirNames = [...node.dirs.keys()].sort((a, b) => a.localeCompare(b, 'zh'))
  for (const name of dirNames) {
    const key = prefix ? `${prefix}/${name}` : name
    const child = node.dirs.get(name)
    if (!child) continue
    const nested = flattenBucket(child, key, depth + 1, q)
    const named = !q || name.toLowerCase().includes(q)
    if (q && !named && !nested.length) continue
    out.push({ type: 'dir', label: name, rel: key, depth, key })
    if (q || openDirs.value.has(key)) out.push(...nested)
  }
  const files = [...node.files].sort((a, b) => a.localeCompare(b, 'zh'))
  for (const name of files) {
    const rel = prefix ? `${prefix}/${name}` : name
    if (q && !rel.toLowerCase().includes(q)) continue
    out.push({ type: 'file', label: name, rel, depth, key: rel })
  }
  return out
}

const realRows = computed(() => flattenBucket(bucketOf(realFiles.value), '', 0, treeQuery.value.trim().toLowerCase()))

function openTopDirs(files: string[]) {
  if (openDirs.value.size || !files.length) return
  const next = new Set<string>()
  for (const rel of files) {
    const top = rel.replace(/\/$/, '').split('/')[0]
    if (top && (rel.includes('/') || rel.endsWith('/'))) next.add(top)
  }
  if (next.size) openDirs.value = next
}

watch(realFiles, (files) => openTopDirs(files), { immediate: true })
const hasSource = computed(() => Boolean(siteStatus.value?.hasSource))
const installed = computed(() => Boolean(siteStatus.value?.installed))
const dock = computed(() => ({
  host: siteStatus.value?.host || '',
  frontUrl: siteStatus.value?.frontUrl || '',
  adminUrl: siteStatus.value?.adminUrl || '',
  adminUser: siteStatus.value?.adminUser || '',
  adminPass: siteStatus.value?.adminPass || ''
}))

function dirKey(node: DevTreeNode, parentPath: string) {
  return `${parentPath}${node.label}`
}

function toggleDir(key: string) {
  const next = new Set(openDirs.value)
  if (next.has(key)) next.delete(key)
  else next.add(key)
  openDirs.value = next
}

type FileMatch = {
  id: DevFileId
  pathMatch: boolean
  contentMatch: boolean
  snippet: string
}

function fileMatch(id: DevFileId, q: string): FileMatch | null {
  const meta = DEV_FILE_META[id]
  const name = meta.path.split('/').pop() || ''
  const pathMatch = meta.path.toLowerCase().includes(q) || name.toLowerCase().includes(q)
  const raw = fileContents.value[id]
  const lower = raw.toLowerCase()
  const hit = lower.indexOf(q)
  const contentMatch = hit >= 0
  if (!pathMatch && !contentMatch) return null

  let snippet = ''
  if (contentMatch) {
    const start = Math.max(0, hit - 18)
    const end = Math.min(raw.length, hit + q.length + 36)
    snippet = raw.slice(start, end).replace(/\s+/g, ' ').trim()
    if (start > 0) snippet = `…${snippet}`
    if (end < raw.length) snippet = `${snippet}…`
  }
  return { id, pathMatch, contentMatch, snippet }
}

function flatten(nodes: DevTreeNode[], parentPath = ''): { node: DevTreeNode; key: string }[] {
  const out: { node: DevTreeNode; key: string }[] = []
  for (const node of nodes) {
    const key = dirKey(node, parentPath)
    out.push({ node, key })
    if (node.type === 'dir' && node.children && openDirs.value.has(key)) {
      out.push(...flatten(node.children, key))
    }
  }
  return out
}

const normalizedQuery = computed(() => treeQuery.value.trim().toLowerCase())

const flatTree = computed(() => flatten(DEV_TREE))

const searchFiles = computed(() => {
  const q = normalizedQuery.value
  if (!q) return [] as FileMatch[]
  return (Object.keys(DEV_FILE_CODE) as DevFileId[])
    .map((id) => fileMatch(id, q))
    .filter((m): m is FileMatch => m !== null)
})

const searchResultCount = computed(() => searchFiles.value.length)

function openFile(id: DevFileId) {
  activeFile.value = id
  if (!openTabs.value.includes(id)) openTabs.value.push(id)
}

function closeTab(id: DevFileId) {
  if (openTabs.value.length <= 1) return
  flushAutoSave(id)
  const idx = openTabs.value.indexOf(id)
  if (idx < 0) return
  openTabs.value.splice(idx, 1)
  if (activeFile.value === id) {
    activeFile.value = openTabs.value[Math.max(0, idx - 1)]
  }
}

async function manualSave() {
  await saveFile(activeFile.value, true)
}

function tabShortName(id: DevFileId) {
  const path = DEV_FILE_META[id].path
  return path.split('/').pop() || path
}

function fileKind(name: string): 'php' | 'html' | 'css' | 'sql' | 'file' {
  if (name.endsWith('.php')) return 'php'
  if (name.endsWith('.html')) return 'html'
  if (name.endsWith('.css')) return 'css'
  if (name.endsWith('.sql')) return 'sql'
  return 'file'
}

function onSearchKeydown(ev: KeyboardEvent) {
  if (ev.key === 'Escape') {
    treeQuery.value = ''
    searchRef.value?.blur()
  }
  if (ev.key === 'Enter') {
    const first = searchFiles.value[0]?.id
    if (first) openFile(first)
  }
}

function matchTag(row: FileMatch) {
  if (row.pathMatch && row.contentMatch) return '路径+内容'
  if (row.contentMatch) return '内容'
  return '路径'
}

const localSite = dock

function openUrl(url: string) {
  void openExternal(url)
}

async function copyText(text: string) {
  try {
    await navigator.clipboard.writeText(text)
  } catch {
    /* stub：无 clipboard 权限时忽略 */
  }
}
</script>

<template>
  <div class="dev">
    <header v-if="!envReady" class="dev-head">
      <span class="ai-live head-status"><span class="pulse" />开发前准备</span>
      <span class="head-sub">先确认本地环境</span>
    </header>
    <header v-else class="dev-head">
      <span class="ai-live head-status"><span class="pulse" /><LiveStatusText v-if="writing" :text="statusLine" /><template v-else-if="hasSource && installed">源码已在站点里</template></span>
      <span class="head-sub">{{ localSite.host && hasSource && installed ? `${localSite.host} · 文件来自这个站点目录` : '' }}</span>
    </header>

    <DevPrepare v-if="!envReady" @ready="envReady = true" />

    <div v-else class="dev-body">
      <aside class="tree">
        <div class="tree-head">
          <div class="tree-head-row">
            <span class="tree-title">项目文件</span>
            <span class="tree-count">{{ realFiles.length ? `${realFiles.length} 个` : '0 个' }}</span>
          </div>
          <label class="tree-search">
            <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" aria-hidden="true"><circle cx="11" cy="11" r="7"/><path d="M20 20l-3-3"/></svg>
            <input
              ref="searchRef"
              v-model="treeQuery"
              class="search-input"
              placeholder="搜索文件名 / 路径 / 文件内容…"
              @keydown="onSearchKeydown"
            />
            <button v-if="treeQuery" type="button" class="search-clear" title="清空" @click="treeQuery = ''">×</button>
          </label>
        </div>
        <div class="tree-scroll thin-scroll">
          <p v-if="!realRows.length" class="tree-empty">{{ realFiles.length ? '没有匹配的文件' : '还没有文件' }}</p>
          <div v-else class="treefile">
            <template v-for="row in realRows" :key="row.key">
              <button
                v-if="row.type === 'dir'"
                type="button"
                class="tree-row dir"
                :style="{ '--depth': row.depth }"
                @click="toggleDir(row.key)"
              >
                <span class="chev" :class="{ open: treeQuery || openDirs.has(row.key) }" aria-hidden="true">
                  <svg viewBox="0 0 10 10" fill="none"><path d="M3 2l4 3-4 3V2z" fill="currentColor"/></svg>
                </span>
                <span class="ico folder" aria-hidden="true">
                  <svg viewBox="0 0 16 16" fill="none"><path d="M1.5 4.5h5l1.2 1.2H14v7.3H1.5V4.5z" stroke="currentColor" stroke-width="1.1"/><path d="M1.5 4.5V3.2c0-.5.4-.9.9-.9H5.7L7 3.5h6.4c.5 0 .9.4.9.9v1.1" stroke="currentColor" stroke-width="1.1"/></svg>
                </span>
                <span class="name">{{ row.label }}</span>
              </button>
              <button
                v-else
                type="button"
                class="tree-row file"
                :class="{ sel: row.rel === realPath, [`kind-${fileKind(row.label)}`]: true }"
                :style="{ '--depth': row.depth }"
                :title="row.rel"
                @click="openReal(row.rel)"
              >
                <span class="chev-sp" aria-hidden="true"></span>
                <span class="ico file" aria-hidden="true">
                  <svg viewBox="0 0 16 16" fill="none"><path d="M4 1.5h5.5L13 5v9.5H4V1.5z" stroke="currentColor" stroke-width="1.1"/><path d="M9 1.5V5H13" stroke="currentColor" stroke-width="1.1"/></svg>
                </span>
                <span class="name">{{ row.label }}</span>
                <span class="ext">{{ fileKind(row.label) === 'file' ? '' : fileKind(row.label).toUpperCase() }}</span>
              </button>
            </template>
          </div>
        </div>
      </aside>

      <section class="code-col">
        <div v-if="writing && !realPath" class="code-empty">
          <ProtoDesigningAnim :caption="statusLine" />
        </div>
        <template v-else-if="realPath">
        <div class="code-path">
          <span class="path-text">{{ realPath }}</span>
          <span class="tab-lang">{{ realLang }}</span>
        </div>
        <div class="code-scroll thin-scroll-dark">
          <DevCodeEditor
            :key="realPath"
            v-model="realContent"
            :lang="realLang"
          />
        </div>
        </template>
        <footer class="code-foot">
          <div class="foot-dock">
            <div v-if="devDone" class="dock-main">
              <div class="dock-links">
                <div class="site-chip">
                  <span class="chip-tag front">前台</span>
                  <button type="button" class="chip-url" :disabled="!localSite.frontUrl" @click="localSite.frontUrl && openUrl(localSite.frontUrl)">{{ localSite.frontUrl || '—' }}</button>
                  <button type="button" class="chip-btn" title="在浏览器打开前台" :disabled="!localSite.frontUrl" @click="localSite.frontUrl && openUrl(localSite.frontUrl)">↗</button>
                  <button type="button" class="chip-btn" title="复制" :disabled="!localSite.frontUrl" @click="localSite.frontUrl && copyText(localSite.frontUrl)">⎘</button>
                </div>
                <div class="site-chip">
                  <span class="chip-tag admin">后台</span>
                  <button type="button" class="chip-url" :disabled="!localSite.adminUrl" @click="localSite.adminUrl && openUrl(localSite.adminUrl)">{{ localSite.adminUrl || '—' }}</button>
                  <button type="button" class="chip-btn" title="在浏览器打开后台" :disabled="!localSite.adminUrl" @click="localSite.adminUrl && openUrl(localSite.adminUrl)">↗</button>
                  <button type="button" class="chip-btn" title="复制" :disabled="!localSite.adminUrl" @click="localSite.adminUrl && copyText(localSite.adminUrl)">⎘</button>
                </div>
              </div>
              <span class="dock-divider" aria-hidden="true" />
              <div class="dock-cred">
                <div class="cred-row"><span class="cred-label">账号：</span><span class="cred-val">{{ localSite.adminUser || '—' }}</span></div>
                <div class="cred-row"><span class="cred-label">密码：</span><span class="cred-val">{{ localSite.adminPass || '—' }}</span></div>
              </div>
            </div>
            <div class="dock-actions">
              <button type="button" class="dock-btn ghost" @click="openChange">需求变动</button>
              <button
                v-if="!writing"
                type="button"
                class="dock-btn primary"
                @click="emit('continue-dev')"
              >{{ devDone ? '重新验收' : '继续开发' }}</button>
              <button type="button" class="dock-btn primary" :disabled="!devDone" @click="emit('confirm')">开发完成，去上线</button>
            </div>
          </div>
        </footer>
      </section>
    </div>
    <NeedChangeDialog
      :open="changeOpen"
      side="dev"
      :before="needPanel?.protoSpec || needPanel?.needBaseline || null"
      :after="needPanel?.devSpec || null"
      :change-log="needPanel?.devChanges || ''"
      @close="changeOpen = false"
    />
  </div>
</template>

<style scoped>
.dev{
  flex:1;min-height:0;display:flex;flex-direction:column;
  background:#F8FAFD;
}
.dev-head{
  flex:0 0 auto;display:flex;align-items:center;justify-content:space-between;gap:12px;
  padding:10px 16px;border-bottom:1px solid var(--line);background:#fff;
}
.head-status{padding:4px 10px;font-size:11px;gap:6px;}
.head-sub{font-size:12px;color:var(--muted);}
.dev-body{flex:1;min-height:0;display:flex;min-width:0;}
.tree{
  width:248px;flex:0 0 248px;display:flex;flex-direction:column;min-height:0;
  border-right:1px solid var(--line);background:#F6F8FC;
}
.tree-head{
  flex:0 0 auto;display:flex;flex-direction:column;gap:8px;
  padding:10px 10px 8px;border-bottom:1px solid var(--line2);
}
.tree-head-row{display:flex;align-items:center;justify-content:space-between;gap:8px;}
.tree-title{font-size:12px;font-weight:700;color:var(--text);}
.tree-count{
  font-size:10px;color:var(--muted);background:#fff;border:1px solid var(--line2);
  padding:1px 7px;border-radius:999px;font-variant-numeric:tabular-nums;white-space:nowrap;
}
.tree-search{
  display:flex;align-items:center;gap:6px;background:#fff;border:1px solid var(--line);
  border-radius:8px;padding:0 8px;height:30px;
}
.tree-search svg{width:14px;height:14px;color:var(--muted);flex:0 0 14px;}
.search-input{
  flex:1;min-width:0;border:none;background:transparent;font-size:12px;
  font-family:inherit;color:var(--text);outline:none;
}
.search-input::placeholder{color:#B6C0D0;}
.search-clear{
  border:none;background:transparent;color:var(--muted);font-size:16px;line-height:1;
  cursor:pointer;padding:0 2px;
}
.search-clear:hover{color:var(--text);}
.tree-scroll{flex:1;min-height:0;overflow:auto;padding:6px 6px 10px;}
.tree-empty{margin:12px 8px;font-size:12px;color:var(--muted);}
.search-results{display:flex;flex-direction:column;gap:4px;}
.search-hit{
  display:flex;flex-direction:column;align-items:stretch;gap:3px;width:100%;
  border:1px solid transparent;border-radius:8px;background:#fff;padding:8px 9px;
  text-align:left;cursor:pointer;font-family:inherit;
}
.search-hit:hover{border-color:var(--line);background:#F8FAFF;}
.search-hit.sel{border-color:#C8D8FA;background:var(--brand-soft);}
.hit-top{display:flex;align-items:center;justify-content:space-between;gap:6px;}
.search-hit .name{font-size:12px;font-weight:600;color:var(--text);font-family:Consolas,Menlo,monospace;}
.hit-tag{
  flex:0 0 auto;font-size:9px;font-weight:700;color:var(--brand-deep);
  background:var(--brand-soft);padding:1px 6px;border-radius:999px;
}
.hit-path{font-size:10px;color:var(--muted);font-family:Consolas,Menlo,monospace;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;}
.hit-snippet{font-size:10px;color:var(--sub);line-height:1.45;font-family:Consolas,Menlo,monospace;}
.treefile{display:flex;flex-direction:column;gap:1px;}
.tree-row{
  display:flex;align-items:center;gap:4px;width:100%;min-height:28px;
  border:none;background:transparent;text-align:left;cursor:pointer;
  border-radius:7px;padding:0 6px 0 0;font-family:inherit;
  padding-left:calc(6px + var(--depth) * 14px);
}
.tree-row.dir{color:var(--sub);}
.tree-row.dir:hover{background:var(--brand-ring);color:var(--text);}
.tree-row.file{color:var(--text);}
.tree-row.file:hover{background:#EEF2FA;}
.tree-row.file.sel{background:var(--brand-soft);color:var(--brand-deep);}
.chev,.chev-sp{width:14px;height:14px;flex:0 0 14px;display:flex;align-items:center;justify-content:center;}
.chev svg{width:8px;height:8px;color:var(--muted);transition:transform .15s;}
.chev.open svg{transform:rotate(90deg);}
.ico{width:16px;height:16px;flex:0 0 16px;display:flex;align-items:center;justify-content:center;}
.ico svg{width:14px;height:14px;}
.tree-row.dir .ico{color:#8A97AB;}
.tree-row.file .ico{color:#8A97AB;}
.tree-row.file.sel .ico{color:var(--brand);}
.tree-row.file.kind-php .ico{color:#7C6FD4;}
.tree-row.file.kind-html .ico{color:#D97706;}
.tree-row.file.kind-css .ico{color:var(--brand);}
.tree-row.file.kind-sql .ico{color:#16A34A;}
.name{
  flex:1;min-width:0;font-size:12px;line-height:1.3;
  overflow:hidden;text-overflow:ellipsis;white-space:nowrap;
  font-family:Consolas,Menlo,monospace;
}
.tree-row.dir .name{font-family:inherit;font-size:12px;font-weight:500;}
.tree-row.file.sel .name{font-weight:600;}
.ext{
  flex:0 0 auto;font-size:9px;font-weight:700;letter-spacing:.03em;
  padding:1px 5px;border-radius:4px;color:var(--muted);background:#ECEFF5;
}
.tree-row.file.sel .ext{color:var(--brand-deep);background:rgba(255,255,255,.7);}
.tree-row.file.kind-php .ext{color:#6D3FD4;background:#F0EBFF;}
.tree-row.file.kind-html .ext{color:#B45309;background:#FDF2E1;}
.tree-row.file.kind-css .ext{color:var(--brand-deep);background:var(--brand-soft);}
.tree-row.file.kind-sql .ext{color:#15803D;background:#E8F6EE;}
.code-col{
  flex:1;min-width:0;min-height:0;display:flex;flex-direction:column;
  position:relative;background:#F8FAFD;
  --dev-foot-h:108px;
}
.editor-tabs{
  flex:0 0 auto;display:flex;align-items:stretch;gap:0;
  padding:0 6px;border-bottom:1px solid var(--line);background:#EEF1F6;overflow-x:auto;
}
.editor-tab{
  flex:0 0 auto;display:inline-flex;align-items:center;gap:4px;max-width:168px;
  height:34px;padding:0 8px 0 10px;border:none;border-right:1px solid var(--line2);
  background:transparent;color:var(--sub);cursor:pointer;font-family:inherit;
  border-top:2px solid transparent;
}
.editor-tab.on{
  background:#fff;color:var(--text);border-top-color:var(--brand);
}
.editor-tab:hover:not(.on){background:rgba(255,255,255,.55);color:var(--text);}
.dirty-dot{color:#D97706;font-size:14px;line-height:1;margin-right:-2px;}
.tab-name{
  font-size:12px;font-family:Consolas,Menlo,monospace;
  overflow:hidden;text-overflow:ellipsis;white-space:nowrap;
}
.tab-close{
  width:18px;height:18px;border-radius:4px;display:flex;align-items:center;justify-content:center;
  font-size:14px;line-height:1;color:var(--muted);flex:0 0 18px;
}
.tab-close:hover{background:#E6E9F0;color:var(--text);}
.tab-close.disabled{opacity:.25;pointer-events:none;}
.code-path{
  flex:0 0 auto;display:flex;align-items:center;gap:8px;
  min-height:38px;padding:7px 14px;border-bottom:1px solid var(--line);background:#fff;
  font-size:11px;line-height:1.4;color:var(--muted);font-family:Consolas,Menlo,monospace;
}
.tab-lang{
  flex:0 0 auto;display:inline-flex;align-items:center;height:24px;
  font-size:10px;color:var(--brand-deep);background:var(--brand-soft);
  padding:0 8px;border-radius:999px;font-weight:600;font-family:inherit;
}
.path-text{flex:1;min-width:0;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;}
.dirty-tag{
  flex:0 0 auto;display:inline-flex;align-items:center;height:24px;
  font-size:10px;color:#D97706;background:#FDF2E1;padding:0 8px;border-radius:999px;
}
.save-hint{flex:0 0 auto;font-size:10px;line-height:24px;color:#64748B;}
.save-err{
  flex:1;min-width:0;font-size:10px;line-height:24px;color:#DC2626;
  overflow:hidden;text-overflow:ellipsis;white-space:nowrap;
}
.save-btn{
  flex:0 0 auto;display:inline-flex;align-items:center;justify-content:center;
  height:24px;padding:0 12px;border:1px solid var(--line);border-radius:6px;
  font-size:11px;font-weight:600;background:#fff;color:var(--text);cursor:pointer;font-family:inherit;
}
.save-btn:hover:not(:disabled){border-color:var(--brand);color:var(--brand-deep);}
.save-btn:disabled{opacity:.55;cursor:not-allowed;}
.code-empty{
  flex:1;min-height:0;display:flex;flex-direction:column;align-items:flex-start;justify-content:center;
  gap:14px;padding:28px 32px;color:var(--muted);font-size:13px;
}
.code-empty p{margin:0;}
.code-scroll{flex:1;min-height:0;overflow:hidden;padding:0;}
.code-foot{
  position:absolute;left:0;right:0;bottom:0;z-index:4;
  padding:10px 14px;
  background:linear-gradient(180deg,rgba(15,23,42,.38) 0%,rgba(15,23,42,.58) 100%);
  border-top:1px solid rgba(255,255,255,.14);
  box-shadow:0 -8px 32px rgba(0,0,0,.18);
  backdrop-filter:blur(28px) saturate(1.55);
  -webkit-backdrop-filter:blur(28px) saturate(1.55);
}
.foot-dock{
  display:flex;align-items:center;justify-content:space-between;gap:12px;
  min-height:48px;
}
.dock-main{
  flex:1;min-width:0;display:flex;align-items:center;gap:10px;
}
.dock-links{display:flex;flex-direction:column;gap:6px;min-width:0;}
.site-chip{
  display:flex;align-items:center;gap:4px;width:100%;max-width:420px;
  padding:4px 6px 4px 4px;border-radius:999px;
  background:rgba(255,255,255,.06);border:1px solid rgba(255,255,255,.08);
}
.chip-tag{
  flex:0 0 auto;font-size:10px;font-weight:700;padding:3px 8px;border-radius:999px;
}
.chip-tag.front{color:#93C5FD;background:rgba(59,130,246,.22);}
.chip-tag.admin{color:#FCD34D;background:rgba(245,158,11,.18);}
.chip-url{
  flex:1;min-width:0;border:none;background:transparent;padding:0 2px;
  font:600 11px/1.3 Consolas,Menlo,monospace;color:#E2E8F0;cursor:pointer;
  overflow:hidden;text-overflow:ellipsis;white-space:nowrap;text-align:left;
}
.chip-url:hover{color:#fff;}
.chip-btn{
  flex:0 0 auto;width:24px;height:24px;border:none;border-radius:999px;
  background:rgba(255,255,255,.08);color:#CBD5E1;font-size:12px;line-height:1;
  cursor:pointer;font-family:inherit;
}
.chip-btn:hover{background:rgba(255,255,255,.16);color:#fff;}
.dock-divider{width:1px;align-self:stretch;background:rgba(255,255,255,.12);flex:0 0 1px;margin:2px 0;}
.dock-cred{
  flex:0 0 auto;display:flex;flex-direction:column;justify-content:center;gap:5px;
  padding:2px 4px 2px 2px;
}
.dock-cred .cred-row{display:flex;align-items:center;gap:0;font-size:11px;line-height:1.35;white-space:nowrap;}
.dock-cred .cred-label{color:#94A3B8;}
.dock-cred .cred-val{font-weight:600;color:#E2E8F0;font-family:Consolas,Menlo,monospace;}
.dock-actions{
  flex:0 0 auto;display:flex;align-items:center;gap:6px;flex-wrap:wrap;
}
.dock-btn{
  border:none;border-radius:10px;padding:8px 14px;font-size:12px;font-weight:600;
  cursor:pointer;font-family:inherit;white-space:nowrap;
}
.dock-btn.ghost{
  background:rgba(255,255,255,.08);color:#E2E8F0;border:1px solid rgba(255,255,255,.1);
}
.dock-btn.ghost:hover{background:rgba(255,255,255,.14);color:#fff;}
.dock-btn.primary{
  background:linear-gradient(180deg,#3B82F6 0%,#2563EB 100%);
  color:#fff;box-shadow:0 4px 16px rgba(37,99,235,.35);
}
.dock-btn.primary:hover:not(:disabled){background:linear-gradient(180deg,#4F8FF7 0%,var(--brand) 100%);}
.dock-btn:disabled{opacity:.45;cursor:not-allowed;}

@media (max-width:1100px){
  .code-col{--dev-foot-h:164px;}
  .foot-dock{flex-direction:column;align-items:stretch;}
  .dock-main{flex-direction:column;align-items:flex-start;}
  .dock-divider{display:none;}
  .dock-actions{justify-content:flex-end;}
}
</style>
