<script setup lang="ts">
import { computed, onBeforeUnmount, onMounted, ref, watch } from 'vue'
import AvatarCrop from '@/components/account/AvatarCrop.vue'
import defaultAvatar from '@/assets/default-avatar.png'
import { useSessionStore } from '@/stores/session'

const session = useSessionStore()

const name = ref('')
const avatarPreview = ref<string | null>(null)
const oldPassword = ref('')
const newPassword = ref('')
const confirmPassword = ref('')
const showOld = ref(false)
const showNew = ref(false)
const showConfirm = ref(false)
const avatarHint = ref('')
const fileEl = ref<HTMLInputElement | null>(null)
const cropSrc = ref('')
const hint = ref('')
const saving = ref(false)

onMounted(() => void session.refreshPlan())

const phone = computed(() => session.user?.phone || '—')
const plan = computed(() => session.user?.plan || '未开通')

watch(
  () => session.user,
  (user) => {
    if (!user) return
    name.value = user.name
    avatarPreview.value = user.avatar ?? null
  },
  { immediate: true }
)

function onPickAvatar(event: Event) {
  const input = event.target as HTMLInputElement
  const file = input.files?.[0]
  input.value = ''
  if (!file) return
  const nameOk = /\.(jpe?g|png|webp)$/i.test(file.name)
  const typeOk = file.type === 'image/jpeg' || file.type === 'image/png' || file.type === 'image/webp'
  if (!typeOk && !nameOk) {
    avatarHint.value = '请选择 JPG、PNG 或 WebP'
    return
  }
  if (file.size > 8 * 1024 * 1024) {
    avatarHint.value = '原图请小于 8MB，裁完会自动缩小'
    return
  }
  if (cropSrc.value) URL.revokeObjectURL(cropSrc.value)
  cropSrc.value = URL.createObjectURL(file)
  avatarHint.value = ''
}

async function applyAvatar(url: string | null) {
  avatarPreview.value = url
  await session.updateProfile({ avatar: url })
  avatarHint.value = url ? '头像已更新' : '已恢复默认'
}

function closeCrop() {
  if (cropSrc.value) URL.revokeObjectURL(cropSrc.value)
  cropSrc.value = ''
}

async function onCropped(url: string) {
  closeCrop()
  await applyAvatar(url)
}

onBeforeUnmount(closeCrop)

function resetAvatar() {
  void applyAvatar(null)
}

function pickAvatar() {
  fileEl.value?.click()
}

async function saveProfile() {
  hint.value = ''
  const trimmed = name.value.trim()
  if (!trimmed) {
    hint.value = '昵称不能为空'
    return
  }
  if (newPassword.value || confirmPassword.value || oldPassword.value) {
    if (!oldPassword.value) {
      hint.value = '修改密码请先填写当前密码'
      return
    }
    if (newPassword.value.length < 6) {
      hint.value = '新密码至少 6 位'
      return
    }
    if (newPassword.value !== confirmPassword.value) {
      hint.value = '两次输入的新密码不一致'
      return
    }
  }

  const changedPassword = Boolean(newPassword.value)
  saving.value = true
  try {
    await session.updateProfile({
      name: trimmed,
      avatar: avatarPreview.value,
      password: changedPassword ? newPassword.value : undefined
    })
    oldPassword.value = ''
    newPassword.value = ''
    confirmPassword.value = ''
    hint.value = changedPassword ? '昵称已保存。密码还没接到后台，这次没有改掉。' : '昵称已保存。'
  } finally {
    saving.value = false
  }
}
</script>

<template>
  <div class="page">
    <div class="page-body thin-scroll">
      <div class="page-inner">
        <div class="page-gap" aria-hidden="true" />

        <div class="profile-grid">
          <section class="card avatar-card">
            <h4 class="sec-title">头像</h4>
            <div class="avatar-wrap">
              <button type="button" class="avatar-preview" aria-label="更换头像" @click="pickAvatar">
                <img v-if="avatarPreview" :src="avatarPreview" alt="" class="avatar-img" />
                <img v-else :src="defaultAvatar" alt="" class="avatar-img" />
                <span class="avatar-mask">更换</span>
              </button>
              <div class="avatar-actions">
                <button type="button" class="btn btn-default btn-sm" @click="pickAvatar">上传头像</button>
                <button v-if="avatarPreview" type="button" class="btn btn-default btn-sm" @click="resetAvatar">
                  恢复默认
                </button>
              </div>
              <input
                ref="fileEl"
                type="file"
                accept="image/jpeg,image/png,image/webp,.jpg,.jpeg,.png,.webp"
                hidden
                @change="onPickAvatar"
              />
              <p class="avatar-tip muted">选图后裁成正方形。原图不超过 8MB，保存的是缩小后的一块。</p>
              <p v-if="avatarHint" class="avatar-hint">{{ avatarHint }}</p>
            </div>

            <div class="meta-list">
              <div class="meta-row">
                <span class="k">手机号</span>
                <strong class="meta-val">{{ phone }}</strong>
              </div>
              <div class="meta-row">
                <span class="k">当前套餐</span>
                <strong class="meta-val">{{ plan }}</strong>
              </div>
            </div>
          </section>

          <section class="card form-card">
            <h4 class="sec-title">基本资料</h4>
            <div class="fld">
              <label for="member-name">昵称</label>
              <input id="member-name" v-model="name" class="input" maxlength="20" placeholder="请输入昵称" />
            </div>

            <h4 class="sec-title pwd-title">修改密码</h4>
            <div class="fld">
              <label for="member-old-pwd">当前密码</label>
              <div class="password-wrap">
                <input
                  id="member-old-pwd"
                  v-model="oldPassword"
                  class="input password-input"
                  :type="showOld ? 'text' : 'password'"
                  placeholder="如需改密码请填写"
                  autocomplete="current-password"
                />
                <button
                  type="button"
                  class="password-toggle"
                  :aria-label="showOld ? '隐藏密码' : '显示密码'"
                  @click="showOld = !showOld"
                >
                  <svg v-if="showOld" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
                    <path d="M17.94 17.94A10.07 10.07 0 0112 20c-7 0-11-8-11-8a18.45 18.45 0 015.06-5.94" />
                    <path d="M9.9 4.24A9.12 9.12 0 0112 4c7 0 11 8 11 8a18.5 18.5 0 01-2.16 3.19" />
                    <path d="M1 1l22 22" />
                    <path d="M14.12 14.12a3 3 0 01-4.24-4.24" />
                  </svg>
                  <svg v-else viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
                    <path d="M1 12s4-8 11-8 11 8 11 8-4 8-11 8-11-8-11-8z" />
                    <circle cx="12" cy="12" r="3" />
                  </svg>
                </button>
              </div>
            </div>
            <div class="fld">
              <label for="member-new-pwd">新密码</label>
              <div class="password-wrap">
                <input
                  id="member-new-pwd"
                  v-model="newPassword"
                  class="input password-input"
                  :type="showNew ? 'text' : 'password'"
                  placeholder="至少 6 位"
                  autocomplete="new-password"
                />
                <button
                  type="button"
                  class="password-toggle"
                  :aria-label="showNew ? '隐藏密码' : '显示密码'"
                  @click="showNew = !showNew"
                >
                  <svg v-if="showNew" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
                    <path d="M17.94 17.94A10.07 10.07 0 0112 20c-7 0-11-8-11-8a18.45 18.45 0 015.06-5.94" />
                    <path d="M9.9 4.24A9.12 9.12 0 0112 4c7 0 11 8 11 8a18.5 18.5 0 01-2.16 3.19" />
                    <path d="M1 1l22 22" />
                    <path d="M14.12 14.12a3 3 0 01-4.24-4.24" />
                  </svg>
                  <svg v-else viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
                    <path d="M1 12s4-8 11-8 11 8 11 8-4 8-11 8-11-8-11-8z" />
                    <circle cx="12" cy="12" r="3" />
                  </svg>
                </button>
              </div>
            </div>
            <div class="fld">
              <label for="member-confirm-pwd">确认新密码</label>
              <div class="password-wrap">
                <input
                  id="member-confirm-pwd"
                  v-model="confirmPassword"
                  class="input password-input"
                  :type="showConfirm ? 'text' : 'password'"
                  placeholder="再次输入新密码"
                  autocomplete="new-password"
                />
                <button
                  type="button"
                  class="password-toggle"
                  :aria-label="showConfirm ? '隐藏密码' : '显示密码'"
                  @click="showConfirm = !showConfirm"
                >
                  <svg v-if="showConfirm" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
                    <path d="M17.94 17.94A10.07 10.07 0 0112 20c-7 0-11-8-11-8a18.45 18.45 0 015.06-5.94" />
                    <path d="M9.9 4.24A9.12 9.12 0 0112 4c7 0 11 8 11 8a18.5 18.5 0 01-2.16 3.19" />
                    <path d="M1 1l22 22" />
                    <path d="M14.12 14.12a3 3 0 01-4.24-4.24" />
                  </svg>
                  <svg v-else viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
                    <path d="M1 12s4-8 11-8 11 8 11 8-4 8-11 8-11-8-11-8z" />
                    <circle cx="12" cy="12" r="3" />
                  </svg>
                </button>
              </div>
            </div>

            <p v-if="hint" class="ai-live hint">{{ hint }}</p>

            <div class="form-actions">
              <button type="button" class="btn btn-primary" :disabled="saving" @click="saveProfile">
                {{ saving ? '保存中…' : '保存修改' }}
              </button>
            </div>
          </section>
        </div>
      </div>
    </div>
    <AvatarCrop v-if="cropSrc" :src="cropSrc" @confirm="onCropped" @cancel="closeCrop" />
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

.profile-grid{
  display:grid;grid-template-columns:280px minmax(0,1fr);gap:16px;align-items:start;
}
.avatar-card,.form-card{padding:20px 22px;}
.avatar-wrap{display:flex;flex-direction:column;align-items:center;text-align:center;margin:16px 0 20px;}
.avatar-preview{
  position:relative;width:96px;height:96px;border-radius:50%;overflow:hidden;
  background:linear-gradient(135deg,#EAF1FE,#D6E4FD);
  display:flex;align-items:center;justify-content:center;margin-bottom:14px;
  border:2px solid var(--line);padding:0;cursor:pointer;font-family:inherit;
}
.avatar-img{width:100%;height:100%;object-fit:cover;display:block;}
.avatar-mask{
  position:absolute;inset:0;display:flex;align-items:center;justify-content:center;
  background:rgba(15,23,42,.45);color:#fff;font-size:13px;font-weight:600;
  opacity:0;transition:opacity .15s ease;
}
.avatar-preview:hover .avatar-mask{opacity:1;}
.avatar-actions{display:flex;gap:8px;flex-wrap:wrap;justify-content:center;}
.avatar-tip{margin:10px 0 0;font-size:11px;line-height:1.5;}
.avatar-hint{margin:6px 0 0;font-size:12px;line-height:1.5;color:var(--brand-deep);}

.meta-list{
  margin-top:4px;padding:10px 12px;border-radius:8px;
  background:#FAFBFD;border:1px solid var(--line2);
}
.meta-row{display:flex;justify-content:space-between;gap:12px;font-size:13px;padding:7px 0;}
.meta-row + .meta-row{border-top:1px solid var(--line2);}
.meta-row .k{color:var(--muted);}
.meta-val{
  color:var(--brand-deep);font-weight:600;font-size:12px;
  padding:3px 10px;border-radius:6px;
  background:var(--brand-soft);border:1px solid var(--brand-border);
}

.pwd-title{margin-top:8px;margin-bottom:14px;}
.hint{margin:4px 0 14px;}
.form-actions{display:flex;align-items:center;gap:12px;margin-top:4px;}

@media (max-width:960px){
  .page-gap{padding-right:0;}
  .profile-grid{grid-template-columns:1fr;}
}
</style>
