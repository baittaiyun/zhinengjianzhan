import { ref } from 'vue'

export const upgradeDialogOpen = ref(false)

export function openUpgradeDialog(): void {
  upgradeDialogOpen.value = true
}
