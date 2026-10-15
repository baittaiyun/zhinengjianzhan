<script setup lang="ts">
import { onMounted, ref } from 'vue'
import PreviewGuideCarousel from '@/components/preview/PreviewGuideCarousel.vue'
import {
  clearPreviewConfig,
  deletePreviewProject,
  getPreviewConfig,
  savePreviewConfig,
  testPreviewConnection
} from '@/api/preview'
import { openExternal } from '@/api/shell'

const accountId = ref('')
const projectName = ref('jz-preview-test')
const apiToken = ref('')
const hasToken = ref(false)
const lastUrl = ref('')
const busy = ref<'' | 'load' | 'save' | 'test' | 'delete' | 'clear'>('')
const hint = ref('')
const hintTone = ref<'ok' | 'warn' | 'error'>('warn')

function parseAccountId(raw: string): string {
  const text = raw.trim()
  const fromUrl = text.match(/dash\.cloudflare\.com\/([a-f0-9]{32})/i)
  if (fromUrl) return fromUrl[1].toLowerCase()
  if (/^[a-f0-9]{32}$/i.test(text)) return text.toLowerCase()
  return text
}

function onAccountIdBlur() {
  accountId.value = parseAccountId(accountId.value)
}

function openApiTokens() {
  onAccountIdBlur()
  const id = accountId.value.trim()
  if (!id) {
    showHint('请先填写 Account ID。它是控制台网址中间那段，不是 API Token。', 'warn')
    return
  }
  void openExternal(`https://dash.cloudflare.com/${id}/api-tokens`)
}

function showHint(text: string, tone: 'ok' | 'warn' | 'error' = 'warn') {
  hint.value = text
  hintTone.value = tone
}

function applyConfig(config: {
  accountId: string
  projectName: string
  hasToken: boolean
  lastUrl: string
}) {
  accountId.value = config.accountId
  projectName.value = config.projectName || 'jz-preview-test'
  hasToken.value = config.hasToken
  lastUrl.value = config.lastUrl
  apiToken.value = ''
}

async function loadConfig() {
  busy.value = 'load'
  try {
    applyConfig(await getPreviewConfig())
    hint.value = ''
  } catch (error) {
    showHint(error instanceof Error ? error.message : '读取配置失败', 'error')
  } finally {
    busy.value = ''
  }
}

async function persistConfig(showSuccess = true) {
  onAccountIdBlur()
  const config = await savePreviewConfig({
    accountId: accountId.value.trim(),
    projectName: projectName.value.trim(),
    apiToken: apiToken.value.trim() || undefined
  })
  applyConfig(config)
  if (showSuccess) showHint('配置已加密保存，所有原型共用这份设置。', 'ok')
}

async function saveOnly() {
  busy.value = 'save'
  try {
    await persistConfig()
  } catch (error) {
    showHint(error instanceof Error ? error.message : '保存失败', 'error')
  } finally {
    busy.value = ''
  }
}

async function testConnection() {
  busy.value = 'test'
  try {
    await persistConfig(false)
    showHint(await testPreviewConnection(), 'ok')
  } catch (error) {
    showHint(error instanceof Error ? error.message : '连接失败', 'error')
  } finally {
    busy.value = ''
  }
}

async function copyUrl() {
  if (!lastUrl.value) return
  try {
    await navigator.clipboard.writeText(lastUrl.value)
    showHint('预览链接已复制。', 'ok')
  } catch {
    showHint('复制失败，请手动选择链接。', 'error')
  }
}

async function removeRemoteProject() {
  if (!window.confirm(`确定删除 Cloudflare Pages 预览项目「${projectName.value}」吗？该项目下的客户预览链接会失效。`)) return
  busy.value = 'delete'
  try {
    const result = await deletePreviewProject()
    lastUrl.value = ''
    showHint(result.deleted ? '远端预览项目已删除。' : '远端项目不存在，无需删除。', 'ok')
  } catch (error) {
    showHint(error instanceof Error ? error.message : '删除失败', 'error')
  } finally {
    busy.value = ''
  }
}

async function clearLocal() {
  if (!window.confirm('只清除本机保存的 Account ID 和 Token。远端项目不会被删除，是否继续？')) return
  busy.value = 'clear'
  try {
    applyConfig(await clearPreviewConfig())
    showHint('本地 Cloudflare 配置已清除。', 'ok')
  } catch (error) {
    showHint(error instanceof Error ? error.message : '清除失败', 'error')
  } finally {
    busy.value = ''
  }
}

onMounted(() => {
  void loadConfig()
})
</script>

<template>
  <div class="page">
    <div class="page-body thin-scroll">
      <div class="page-inner">
        <div class="page-gap" aria-hidden="true" />

        <div class="layout" data-tour="preview-panel">
        <section class="card">
          <div class="callout">
            API Token 仅保存在本机并由系统加密。建议创建专用 Token，仅授权此账号的 Cloudflare Pages 编辑权限。
          </div>

          <div class="official-row">
            <button type="button" class="btn btn-default" @click="openExternal('https://dash.cloudflare.com/sign-up')">
              去官网注册
            </button>
            <button type="button" class="btn btn-default" @click="openApiTokens">
              创建 API Token
            </button>
          </div>

          <label class="field">
            <span>Account ID</span>
            <input
              v-model="accountId"
              class="input"
              autocomplete="off"
              placeholder="控制台网址中间那段，例如 b8df08a95e63c3eef5a1e6718ebbc24a"
              @blur="onAccountIdBlur"
            />
            <em>这是账号编号，不是密钥。可直接粘贴 dash.cloudflare.com 完整网址，系统会自动抽出中间那段。</em>
          </label>

          <label class="field">
            <span>API Token</span>
            <input
              v-model="apiToken"
              class="input password-input"
              type="password"
              autocomplete="new-password"
              :placeholder="hasToken ? '已保存；留空则继续使用原 Token' : '在「创建 API Token」页生成的密钥'"
            />
            <em>这才是密钥。填好 Account ID 后点上方「创建 API Token」，创建后只显示一次，请立刻复制回来。</em>
          </label>

          <label class="field">
            <span>预览项目名</span>
            <input v-model="projectName" class="input" autocomplete="off" placeholder="jz-preview-test" />
            <em>只能使用小写字母、数字和连字符。发布时会创建或复用这个专用项目。</em>
          </label>

          <p v-if="hint" class="hint" :class="hintTone">{{ hint }}</p>

          <div v-if="lastUrl" class="result">
            <span>最近一次预览链接</span>
            <input class="input" :value="lastUrl" readonly />
            <div class="result-actions">
              <button type="button" class="btn btn-default" @click="copyUrl">复制链接</button>
              <button type="button" class="btn btn-default" @click="openExternal(lastUrl)">浏览器打开</button>
            </div>
          </div>

          <div class="actions">
            <button type="button" class="btn btn-primary" :disabled="Boolean(busy)" @click="saveOnly">
              {{ busy === 'save' ? '保存中…' : '保存配置' }}
            </button>
            <button type="button" class="btn btn-default" :disabled="Boolean(busy)" @click="testConnection">
              {{ busy === 'test' ? '检测中…' : '测试连接' }}
            </button>
            <button type="button" class="btn btn-danger" :disabled="Boolean(busy)" @click="removeRemoteProject">
              {{ busy === 'delete' ? '删除中…' : '删除远端预览项目' }}
            </button>
            <button type="button" class="btn btn-danger" :disabled="Boolean(busy)" @click="clearLocal">
              {{ busy === 'clear' ? '清除中…' : '清除本地配置' }}
            </button>
          </div>
        </section>
        <PreviewGuideCarousel />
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
.page-inner{padding:0 28px 28px;width:100%;box-sizing:border-box;}
.page-gap{height:8px;margin:0 0 16px;padding-right:138px;}
.layout{
  display:grid;grid-template-columns:minmax(380px,520px) minmax(360px,1fr);gap:20px;align-items:stretch;
  width:100%;
}
.card{
  display:flex;flex-direction:column;gap:14px;
  background:#fff;border:1px solid var(--line);border-radius:12px;padding:20px;
}
.callout{padding:10px 12px;border:1px solid var(--brand-border);border-radius:9px;background:var(--brand-soft);font-size:12px;line-height:1.55;color:var(--brand-deep);}
.official-row{display:flex;gap:8px;flex-wrap:wrap;}
.field{display:flex;flex-direction:column;gap:6px;}
.field>span,.result>span{font-size:12px;font-weight:700;}
.field em{font-size:11px;font-style:normal;color:var(--muted);}
.hint{margin:0;padding:8px 10px;border-radius:8px;font-size:12px;line-height:1.45;}
.hint.ok{background:var(--ok-soft);color:var(--ok);}
.hint.warn{background:#FFF7E6;color:#9A6700;}
.hint.error{background:#FEF0F0;color:#B42318;}
.result{display:flex;flex-direction:column;gap:7px;padding:12px;border:1px solid var(--line);border-radius:10px;background:#FAFBFD;}
.result-actions,.actions{display:flex;gap:8px;flex-wrap:wrap;}
.btn-danger{background:#fff;border:1px solid #FECACA;color:#B42318;}
.btn-danger:hover{background:#FEF2F2;}
.btn-danger:disabled{opacity:.5;cursor:default;}
@media (max-width: 1100px){
  .page-gap{padding-right:0;}
  .layout{grid-template-columns:1fr;}
}
</style>
