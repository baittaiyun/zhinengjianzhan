<script setup lang="ts">
import { computed, onMounted, reactive, ref } from 'vue'
import QRCode from 'qrcode'
import type { ModelSlotId, ModelSupply } from '../../../electron/preload/api'
import FieldSelect from '@/components/model/FieldSelect.vue'
import avatarNeed from '@/assets/roles/need.png'
import avatarDesign from '@/assets/roles/design.png'
import avatarCode from '@/assets/roles/code.png'
import avatarImage from '@/assets/roles/image.png'

type SlotForm = {
  provider: string
  model: string
  apiKey: string
  hasKey: boolean
  note: string
}

type ModelOpt = { id: string; label: string }

const chatProviders: { id: string; label: string; models: ModelOpt[] }[] = [
  {
    id: 'deepseek',
    label: 'DeepSeek',
    models: [
      { id: 'deepseek-flash', label: 'V4.1 Flash' },
      { id: 'deepseek-v4-pro', label: 'V4 Pro' }
    ]
  },
  {
    id: 'qwen',
    label: '通义千问',
    models: [
      { id: 'qwen3.8-max', label: 'Qwen3.8 Max' },
      { id: 'qwen3.8-flash', label: 'Qwen3.8 Flash' },
      { id: 'qwen3.7-plus', label: 'Qwen3.7 Plus' }
    ]
  },
  {
    id: 'doubao',
    label: '豆包',
    models: [
      { id: 'doubao-seed-2-1-pro-260628', label: 'Seed 2.1 Pro' },
      { id: 'doubao-seed-2-1-turbo-260628', label: 'Seed 2.1 Turbo' },
      { id: 'doubao-seed-2-0-code-preview-260215', label: 'Seed 2.0 Code' }
    ]
  },
  {
    id: 'zhipu',
    label: '智谱',
    models: [
      { id: 'glm-5.2', label: 'GLM-5.2' },
      { id: 'glm-5.3-flash', label: 'GLM-5.3 Flash' }
    ]
  },
  {
    id: 'kimi',
    label: 'Kimi',
    models: [
      { id: 'kimi-k2.7-code', label: 'K2.7 Code' },
      { id: 'kimi-k2.6', label: 'K2.6' },
      { id: 'kimi-k2.5', label: 'K2.5' }
    ]
  },
  {
    id: 'minimax',
    label: 'MiniMax',
    models: [
      { id: 'MiniMax-M3', label: 'M3' },
      { id: 'MiniMax-M2.7', label: 'M2.7' }
    ]
  },
  {
    id: 'siliconflow',
    label: '硅基流动',
    models: [
      { id: 'deepseek-ai/DeepSeek-V4-Flash', label: 'DeepSeek V4 Flash' },
      { id: 'Pro/zai-org/GLM-5.1', label: 'GLM-5.1' },
      { id: 'Pro/moonshotai/Kimi-K2.6', label: 'Kimi K2.6' },
      { id: 'Qwen/Qwen3.8-27B', label: 'Qwen3.8 27B' }
    ]
  }
]

const imageProviders: { id: string; label: string; models: ModelOpt[] }[] = [
  {
    id: 'seedream',
    label: '豆包',
    models: [
      { id: 'doubao-seedream-5-0-pro-260628', label: 'Seedream 5.0 Pro' },
      { id: 'doubao-seedream-5-0-260128', label: 'Seedream 5.0 Lite' },
      { id: 'doubao-seedream-4-5-251128', label: 'Seedream 4.5' }
    ]
  },
  {
    id: 'jimeng',
    label: '即梦',
    models: [
      { id: 'jimeng_seedream46_cvtob', label: '图片 4.6' },
      { id: 'jimeng_t2i_v40', label: '图片 4.0' }
    ]
  },
  {
    id: 'qwen-image',
    label: '通义万相',
    models: [
      { id: 'qwen-image-2.0-pro', label: 'Qwen-Image 2.0 Pro' },
      { id: 'qwen-image-2.0', label: 'Qwen-Image 2.0' }
    ]
  },
  {
    id: 'siliconflow-image',
    label: '硅基流动',
    models: [
      { id: 'Qwen/Qwen-Image', label: 'Qwen-Image' },
      { id: 'Kwai-Kolors/Kolors', label: 'Kolors' }
    ]
  }
]

const cards: { id: ModelSlotId; title: string; duty: string; avatar: string }[] = [
  { id: 'need', title: '需求经理', duty: '问清业务，整理确认需求', avatar: avatarNeed },
  { id: 'design', title: '前端设计', duty: '按确认的需求画原型', avatar: avatarDesign },
  { id: 'code', title: '程序员', duty: '确认原型后写站点代码', avatar: avatarCode },
  { id: 'image', title: '图片设计师', duty: '生成首页大图和配图', avatar: avatarImage }
]

const slots = reactive<Record<ModelSlotId, SlotForm>>({
  need: { provider: 'deepseek', model: 'deepseek-flash', apiKey: '', hasKey: false, note: '' },
  design: { provider: 'qwen', model: 'qwen3.8-max', apiKey: '', hasKey: false, note: '' },
  code: { provider: 'kimi', model: 'kimi-k2.7-code', apiKey: '', hasKey: false, note: '' },
  image: { provider: 'seedream', model: 'doubao-seedream-5-0-pro-260628', apiKey: '', hasKey: false, note: '' }
})

const status = ref('')
const busy = ref(false)

function optionsFor(id: ModelSlotId) {
  return id === 'image' ? imageProviders : chatProviders
}

function modelsFor(id: ModelSlotId) {
  return optionsFor(id).find((item) => item.id === slots[id].provider)?.models || []
}

function onProvider(id: ModelSlotId) {
  const found = optionsFor(id).find((item) => item.id === slots[id].provider)
  if (!found) return
  slots[id].model = found.models[0]?.id || ''
}

const supply = ref<ModelSupply | null>(null)
const picks = reactive<Record<ModelSlotId, string>>({ need: '', design: '', code: '', image: '' })
const pickNote = ref('')

function choiceOpts(id: ModelSlotId) {
  const s = supply.value
  if (!s) return []
  const list = s.choices?.[id] || (s.slots[id]?.model ? [{ ...s.slots[id]!, name: '' }] : [])
  return list.map((item) => ({ id: `${item.provider}|${item.model}`, label: item.name ? `${item.model}（${item.name}）` : item.model }))
}

async function savePick(id: ModelSlotId) {
  const [provider, ...rest] = picks[id].split('|')
  const model = rest.join('|')
  const res = await window.electronAPI.model.save({ id, provider, model })
  const title = cards.find((card) => card.id === id)?.title || ''
  pickNote.value = res.ok ? `${title}改用 ${model}` : res.message
}
const qr = ref('')
const supplyNote = ref('')

const balanceText = computed(() => {
  const s = supply.value
  if (!s) return ''
  return s.unit === 'token' ? `${s.balanceToken.toLocaleString()} Token` : `${s.balance} 元`
})

const monthText = computed(() => {
  const s = supply.value
  if (!s) return ''
  return s.unit === 'token' ? `${Math.round(Number(s.month) * s.tokenPerYuan).toLocaleString()} Token` : `${s.month} 元`
})

function packText(pack: ModelSupply['packs'][number]): string {
  const s = supply.value
  const got = s?.unit === 'token' ? `${Math.round(Number(pack.credit) * s.tokenPerYuan).toLocaleString()} Token` : `${pack.credit} 元`
  if (s?.unit !== 'token' && pack.credit === pack.price) return `${pack.name}（${pack.price} 元）`
  return `${pack.name}：付 ${pack.price} 元，到账 ${got}`
}

async function loadSupply() {
  const res = await window.electronAPI.model.supply()
  if (res.ok) {
    supply.value = res.data
    supplyNote.value = ''
  } else {
    supplyNote.value = res.message
  }
}

async function recharge(packId: number) {
  busy.value = true
  qr.value = ''
  supplyNote.value = ''
  const res = await window.electronAPI.model.recharge(packId)
  busy.value = false
  if (!res.ok) {
    supplyNote.value = res.message
    return
  }
  if (!res.data.code_url) {
    supplyNote.value = '下单没有拿到付款码，请联系服务商'
    return
  }
  qr.value = await QRCode.toDataURL(res.data.code_url, { margin: 1, width: 220 })
}

onMounted(async () => {
  await loadSupply()
  const res = await window.electronAPI.model.list()
  for (const row of res.data) {
    slots[row.id].provider = row.provider
    slots[row.id].model = row.model
    slots[row.id].hasKey = row.hasKey
    picks[row.id] = row.model ? `${row.provider}|${row.model}` : ''
  }
})

async function saveOne(id: ModelSlotId) {
  const row = slots[id]
  const res = await window.electronAPI.model.save({
    id,
    provider: row.provider,
    model: row.model,
    apiKey: row.apiKey
  })
  if (!res.ok) {
    row.note = res.message
    return false
  }
  row.hasKey = res.data.hasKey
  row.apiKey = ''
  row.note = '已保存'
  return true
}

async function saveAll() {
  busy.value = true
  status.value = ''
  const saved = await Promise.all(cards.map((card) => saveOne(card.id)))
  busy.value = false
  status.value = saved.every(Boolean) ? '四位都已保存。Key 留在本机。' : '有一位没保存成功，看卡片上的提示。'
}

async function ping(id: ModelSlotId) {
  busy.value = true
  const saved = await saveOne(id)
  if (!saved) {
    busy.value = false
    return
  }
  const res = await window.electronAPI.model.ping(id)
  slots[id].note = res.ok ? res.data : res.message
  busy.value = false
}
</script>

<template>
  <div class="page">
    <div class="page-body thin-scroll">
    <div class="page-inner">
    <div class="page-gap" aria-hidden="true" />
    <section v-if="supply?.mode === 'platform'" class="supply" data-tour="models-panel">
      <div class="supply-head">
        <div>
          <h3>模型由服务商提供</h3>
          <p class="duty">不用填 Key。按用量从余额里扣，余额用完 AI 会暂停。</p>
        </div>
        <div class="supply-bal">
          <span class="muted">余额</span>
          <strong>{{ balanceText }}</strong>
          <span class="muted">本月已用 {{ monthText }}</span>
        </div>
      </div>
      <div class="supply-models">
        <div v-for="card in cards" :key="card.id" class="supply-pick">
          <label>{{ card.title }}</label>
          <FieldSelect v-if="choiceOpts(card.id).length" v-model="picks[card.id]" :options="choiceOpts(card.id)" :label="card.title" @change="savePick(card.id)" />
          <span v-else class="muted">服务商还没提供</span>
        </div>
      </div>
      <p v-if="pickNote" class="note pick-note">{{ pickNote }}</p>
      <div class="supply-pay">
        <button v-for="pack in supply.packs" :key="pack.id" type="button" class="btn btn-primary" :disabled="busy" @click="recharge(pack.id)">{{ packText(pack) }}</button>
        <span v-if="!supply.packs.length" class="muted">服务商还没上架充值包</span>
        <button type="button" class="btn" :disabled="busy" @click="loadSupply">刷新余额</button>
      </div>
      <div v-if="qr" class="supply-qr">
        <img :src="qr" alt="微信扫码付款" />
        <p class="muted">用微信扫码付款，付完点「刷新余额」。</p>
      </div>
      <p v-if="supplyNote" class="note">{{ supplyNote }}</p>
    </section>
    <template v-else>
    <div class="roles" data-tour="models-panel">
      <article v-for="card in cards" :key="card.id" class="role" :class="{ on: slots[card.id].hasKey }">
        <div class="role-head">
          <img class="avatar" :src="card.avatar" :alt="card.title" />
          <div class="role-name">
            <h3>{{ card.title }}</h3>
            <p class="duty">{{ card.duty }}</p>
          </div>
          <span class="badge" :class="slots[card.id].hasKey ? 'b-ok' : 'b-gray'">{{ slots[card.id].hasKey ? '已保存' : '未配置' }}</span>
        </div>
        <div class="fld">
          <label>提供商</label>
          <FieldSelect v-model="slots[card.id].provider" :options="optionsFor(card.id)" label="提供商" @change="onProvider(card.id)" />
        </div>
        <div class="fld">
          <label>模型</label>
          <FieldSelect v-model="slots[card.id].model" :options="modelsFor(card.id)" label="模型" />
        </div>
        <div class="fld">
          <label>API Key</label>
          <input v-model="slots[card.id].apiKey" class="input" type="password" :placeholder="slots[card.id].hasKey ? '已保存，留空则不修改' : '填写 API Key'" />
        </div>
        <button type="button" class="btn test" :disabled="busy" @click="ping(card.id)">{{ card.id === 'image' ? '保存这一格' : '测试连接' }}</button>
        <p v-if="slots[card.id].note" class="note">{{ slots[card.id].note }}</p>
      </article>
    </div>
    <div style="margin-top:18px;display:flex;align-items:center;">
      <button type="button" class="btn btn-primary" :disabled="busy" @click="saveAll">保存全部</button>
      <span class="muted" style="margin-left:12px;">{{ status || 'Key 只存在本机。' }}</span>
    </div>
    </template>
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
.roles{display:grid;grid-template-columns:repeat(4,minmax(0,1fr));gap:16px;}
.role{
  display:flex;flex-direction:column;min-width:0;
  background:#fff;border:1px solid var(--line);border-radius:12px;padding:18px 18px 16px;
}
.role.on{border-color:#BFD3FA;box-shadow:0 8px 24px rgba(46,107,230,.06);}
.role-head{display:flex;align-items:flex-start;gap:12px;margin-bottom:16px;}
.avatar{
  width:52px;height:52px;border-radius:14px;object-fit:cover;object-position:center 18%;
  background:#fff;border:1px solid var(--line2);flex:0 0 52px;
}
.role-name{flex:1;min-width:0;}
.role h3{margin:0 0 4px;font-size:15px;font-weight:700;line-height:1.35;}
.duty{margin:0;font-size:12px;line-height:1.5;color:var(--sub);}
.role-head .badge{flex:0 0 auto;margin-top:2px;}
.role :deep(.fld){margin-bottom:10px;}
.test{width:100%;justify-content:center;margin-top:auto;}
.supply{background:#fff;border:1px solid var(--line);border-radius:12px;padding:20px 22px;}
.supply h3{margin:0 0 4px;font-size:16px;font-weight:700;}
.supply-head{display:flex;justify-content:space-between;align-items:flex-start;gap:16px;}
.supply-bal{display:flex;flex-direction:column;align-items:flex-end;gap:2px;}
.supply-bal strong{font-size:22px;}
.supply-models{display:grid;grid-template-columns:repeat(4,minmax(0,1fr));gap:12px 16px;margin:16px 0 0;font-size:13px;color:var(--sub);}
.supply-pick{min-width:0;}
.supply-pick label{display:block;margin-bottom:6px;}
.pick-note{margin-top:8px;}
.supply-pay{margin-top:16px;}
.supply-pay{display:flex;flex-wrap:wrap;gap:10px;}
.supply-qr{margin-top:16px;}
.supply-qr img{width:220px;height:220px;border:1px solid var(--line2);border-radius:8px;}
.note{margin:8px 0 0;font-size:12px;line-height:1.5;color:var(--muted);}
@media (max-width: 1100px){
  .page-gap{padding-right:0;}
  .roles{grid-template-columns:repeat(2,minmax(0,1fr));}
  .supply-models{grid-template-columns:repeat(2,minmax(0,1fr));}
}
</style>
