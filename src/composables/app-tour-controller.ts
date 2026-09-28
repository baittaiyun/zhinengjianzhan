import { ref } from 'vue'

export const appTourOpen = ref(false)

export function openAppTour(): void {
  appTourOpen.value = true
}
