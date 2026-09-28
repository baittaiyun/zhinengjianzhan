import { ref } from 'vue'
import { readWorkspaceFile, writeWorkspaceFile } from '@/api/workspace'
import {
  DEV_FILE_CODE,
  DEV_FILE_META,
  type DevFileId
} from '@/components/build/dev-files'

const AUTO_SAVE_MS = 1200
const ALL_FILE_IDS = Object.keys(DEV_FILE_CODE) as DevFileId[]

export function useDevFileSave() {
  const fileContents = ref<Record<DevFileId, string>>({ ...DEV_FILE_CODE })
  const savedBaseline = ref<Record<DevFileId, string>>({ ...DEV_FILE_CODE })
  const saveError = ref('')
  const saving = ref(false)
  const autoSaveFailed = ref(false)
  const timers = new Map<DevFileId, ReturnType<typeof setTimeout>>()

  function isDirty(id: DevFileId) {
    return fileContents.value[id] !== savedBaseline.value[id]
  }

  function hasAnyDirty() {
    return ALL_FILE_IDS.some((id) => isDirty(id))
  }

  async function initFiles() {
    for (const id of ALL_FILE_IDS) {
      const rel = DEV_FILE_META[id].path
      const res = await readWorkspaceFile(rel)
      if (res.ok) {
        fileContents.value[id] = res.data.content
        savedBaseline.value[id] = res.data.content
        continue
      }
      if (res.code === 'NOT_FOUND') {
        await writeWorkspaceFile(rel, DEV_FILE_CODE[id])
        fileContents.value[id] = DEV_FILE_CODE[id]
        savedBaseline.value[id] = DEV_FILE_CODE[id]
      }
    }
  }

  async function saveFile(id: DevFileId, manual = false): Promise<boolean> {
    if (!isDirty(id)) {
      if (manual) saveError.value = ''
      autoSaveFailed.value = false
      return true
    }

    saving.value = true
    if (manual) saveError.value = ''

    try {
      const rel = DEV_FILE_META[id].path
      const res = await writeWorkspaceFile(rel, fileContents.value[id])
      if (!res.ok) {
        autoSaveFailed.value = true
        saveError.value = manual
          ? res.message
          : `自动保存失败：${res.message}，请手动保存（Ctrl+S）`
        return false
      }

      savedBaseline.value[id] = fileContents.value[id]
      if (!hasAnyDirty()) {
        autoSaveFailed.value = false
        saveError.value = ''
      }
      return true
    } finally {
      saving.value = false
    }
  }

  function scheduleAutoSave(id: DevFileId) {
    const prev = timers.get(id)
    if (prev) clearTimeout(prev)
    timers.set(
      id,
      setTimeout(() => {
        timers.delete(id)
        void saveFile(id, false)
      }, AUTO_SAVE_MS)
    )
  }

  function flushAutoSave(id: DevFileId) {
    const prev = timers.get(id)
    if (prev) {
      clearTimeout(prev)
      timers.delete(id)
    }
    void saveFile(id, false)
  }

  function dispose() {
    for (const t of timers.values()) clearTimeout(t)
    timers.clear()
  }

  return {
    fileContents,
    savedBaseline,
    saveError,
    saving,
    autoSaveFailed,
    isDirty,
    initFiles,
    saveFile,
    scheduleAutoSave,
    flushAutoSave,
    dispose
  }
}
