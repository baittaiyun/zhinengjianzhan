<script setup lang="ts">
import { nextTick, onBeforeUnmount, ref, watch } from 'vue'

const props = defineProps<{
  open: boolean
  name: string
  fromBrand: boolean
}>()

const emit = defineEmits<{
  close: []
  confirm: [name: string]
}>()

const draftName = ref('')
const input = ref<HTMLInputElement | null>(null)

function onKey(event: KeyboardEvent) {
  if (event.key === 'Escape') emit('close')
}

watch(
  () => props.open,
  async (open) => {
    if (!open) {
      window.removeEventListener('keydown', onKey)
      return
    }
    draftName.value = props.name
    window.addEventListener('keydown', onKey)
    await nextTick()
    input.value?.focus()
    input.value?.select()
  }
)

onBeforeUnmount(() => window.removeEventListener('keydown', onKey))

function submit() {
  emit('confirm', draftName.value.trim())
}
</script>

<template>
  <Teleport to="body">
    <div v-if="open" class="mask" @click.self="emit('close')">
      <form class="box" role="dialog" aria-modal="true" aria-label="保存草稿" @submit.prevent="submit">
        <header class="head">
          <h2>保存草稿</h2>
          <button type="button" class="x" aria-label="关闭" @click="emit('close')">
            <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M6 6l12 12M18 6L6 18" stroke-linecap="round" /></svg>
          </button>
        </header>
        <div class="body">
          <label class="fld">
            <span>站点名称</span>
            <input
              ref="input"
              v-model="draftName"
              class="input"
              maxlength="40"
              placeholder="未命名站点"
            />
          </label>
          <p class="note">{{ fromBrand ? '已填入右侧品牌名称，可改后再存。' : '还没有品牌名，先起一个草稿名，方便以后找。' }}</p>
        </div>
        <footer class="foot">
          <button type="button" class="btn btn-default" @click="emit('close')">取消</button>
          <button type="submit" class="btn btn-primary">保存</button>
        </footer>
      </form>
    </div>
  </Teleport>
</template>

<style scoped>
.mask{
  position:fixed;inset:0;z-index:90;
  background:rgba(15,23,42,.38);backdrop-filter:blur(4px);
  display:flex;align-items:center;justify-content:center;padding:24px;
}
.box{
  width:min(420px,92vw);background:#fff;border:1px solid var(--line);border-radius:14px;
  box-shadow:0 20px 50px rgba(24,40,80,.16);
}
.head{
  display:flex;align-items:center;justify-content:space-between;gap:12px;
  padding:16px 16px 12px;border-bottom:1px solid var(--line2);
}
.head h2{margin:0;font-size:16px;font-weight:600;}
.x{
  width:32px;height:32px;border:none;border-radius:8px;background:transparent;color:var(--sub);
  display:flex;align-items:center;justify-content:center;cursor:pointer;
}
.x:hover{background:#F4F6FA;color:var(--text);}
.x svg{width:16px;height:16px;}
.body{padding:16px;}
.fld{display:block;}
.fld span{display:block;margin-bottom:6px;font-size:12px;color:var(--sub);}
.note{margin:10px 0 0;font-size:12px;line-height:1.5;color:var(--muted);}
.foot{display:flex;justify-content:flex-end;gap:8px;padding:0 16px 16px;}
</style>
