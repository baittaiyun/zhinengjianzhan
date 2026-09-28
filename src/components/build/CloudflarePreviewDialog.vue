<script setup lang="ts">
import { onBeforeUnmount, ref, watch } from 'vue'
import { useRouter } from 'vue-router'
import { getPreviewConfig, publishPreview } from '@/api/preview'
import { openExternal } from '@/api/shell'

const props = defineProps<{
  open: boolean
  buildHtml: () => Promise<string>
}>()
const emit = defineEmits<{ close: [] }>()
const router = useRouter()

const configured = ref(false)
const lastUrl = ref('')
const busy = ref<'' | 'load' | 'publish'>('')
const hint = ref('')
const hintTone = ref<'ok' | 'warn' | 'error'>('warn')

function showHint(text: string, tone: 'ok' | 'warn' | 'error' = 'warn') {
  hint.value = text
  hintTone.value = tone
}

async function loadConfig() {
  busy.value = 'load'
  try {
    const config = await getPreviewConfig()
    configured.value = Boolean(config.accountId && config.hasToken)
    lastUrl.value = config.lastUrl
    hint.value = configured.value ? '' : '请先在左侧「客户预览」填写 Cloudflare 账号，全软件共用，不用每个原型再配。'
    hintTone.value = 'warn'
  } catch (error) {
    configured.value = false
    showHint(error instanceof Error ? error.message : '读取配置失败', 'error')
  } finally {
    busy.value = ''
  }
}

async function publishPrototype() {
  if (!configured.value) return
  busy.value = 'publish'
  try {
    const html = await props.buildHtml()
    const result = await publishPreview(html)
    lastUrl.value = result.url
    showHint(`已发布并部署完成（版本 ${result.contentVersion}）。请用下方链接打开，不要用旧标签页缓存。`, 'ok')
  } catch (error) {
    showHint(error instanceof Error ? error.message : '发布失败', 'error')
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

function goSettings() {
  emit('close')
  void router.push('/preview')
}

function onKeydown(event: KeyboardEvent) {
  if (event.key === 'Escape' && !busy.value) emit('close')
}

watch(
  () => props.open,
  (open) => {
    if (open) {
      window.addEventListener('keydown', onKeydown)
      void loadConfig()
    } else {
      window.removeEventListener('keydown', onKeydown)
    }
  }
)

onBeforeUnmount(() => window.removeEventListener('keydown', onKeydown))
</script>

<template>
  <Teleport to="body">
    <div v-if="open" class="cf-mask" @click.self="!busy && emit('close')">
      <section class="cf-dialog" role="dialog" aria-modal="true" aria-label="发布客户预览">
        <header class="cf-head">
          <div>
            <h4>发布客户预览</h4>
            <p>使用已保存的 Cloudflare 配置发布右侧完整原型。</p>
          </div>
          <button type="button" class="cf-close" :disabled="Boolean(busy)" aria-label="关闭" @click="emit('close')">×</button>
        </header>

        <div class="cf-body">
          <p v-if="hint" class="cf-hint" :class="hintTone">{{ hint }}</p>

          <div v-if="lastUrl" class="cf-result">
            <span>预览链接</span>
            <input class="input" :value="lastUrl" readonly />
            <div class="cf-result-actions">
              <button type="button" class="btn btn-default" @click="copyUrl">复制链接</button>
              <button type="button" class="btn btn-default" @click="openExternal(lastUrl)">浏览器打开</button>
            </div>
          </div>
        </div>

        <footer class="cf-foot">
          <button type="button" class="btn btn-default" :disabled="Boolean(busy)" @click="goSettings">
            修改配置
          </button>
          <div class="cf-actions">
            <button v-if="!configured" type="button" class="btn btn-primary" @click="goSettings">去配置</button>
            <button v-else type="button" class="btn btn-primary" :disabled="Boolean(busy)" @click="publishPrototype">
              {{ busy === 'publish' ? '上传并等待部署…' : '发布当前原型' }}
            </button>
          </div>
        </footer>
      </section>
    </div>
  </Teleport>
</template>

<style scoped>
.cf-mask{
  position:fixed;inset:0;z-index:1200;display:flex;align-items:center;justify-content:center;
  padding:24px;background:rgba(15,23,42,.48);
}
.cf-dialog{
  width:min(560px,calc(100vw - 40px));max-height:calc(100vh - 48px);overflow:auto;
  border:1px solid var(--line);border-radius:14px;background:#fff;color:var(--text);
}
.cf-head{
  display:flex;align-items:flex-start;justify-content:space-between;gap:16px;
  padding:18px 20px 14px;border-bottom:1px solid var(--line2);
}
.cf-head h4{margin:0;font-size:16px;}
.cf-head p{margin:5px 0 0;font-size:12px;color:var(--muted);}
.cf-close{border:0;background:none;font-size:24px;line-height:1;color:var(--muted);cursor:pointer;}
.cf-body{display:flex;flex-direction:column;gap:14px;padding:18px 20px;}
.cf-hint{margin:0;padding:8px 10px;border-radius:8px;font-size:12px;line-height:1.45;}
.cf-hint.ok{background:var(--ok-soft);color:var(--ok);}
.cf-hint.warn{background:#FFF7E6;color:#9A6700;}
.cf-hint.error{background:#FEF0F0;color:#B42318;}
.cf-result{display:flex;flex-direction:column;gap:7px;padding:12px;border:1px solid var(--line);border-radius:10px;background:#FAFBFD;}
.cf-result>span{font-size:12px;font-weight:700;}
.cf-result-actions{display:flex;gap:8px;}
.cf-foot{
  display:flex;align-items:center;justify-content:space-between;gap:14px;flex-wrap:wrap;
  padding:14px 20px;border-top:1px solid var(--line2);background:#FCFCFD;
}
.cf-actions{display:flex;align-items:center;gap:8px;}
.cf-close:disabled{opacity:.5;cursor:default;}
</style>
