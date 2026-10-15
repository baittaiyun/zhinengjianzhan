import { defineStore } from 'pinia'
import { computed, ref } from 'vue'
import type { TourState } from '@/api/tour'
import * as tourApi from '@/api/tour'

export const useTourStore = defineStore('tour', () => {
  const state = ref<TourState | null>(null)
  const ready = ref(false)

  const completed = computed(() => state.value?.completed ?? false)

  async function refresh(phone: string): Promise<void> {
    state.value = await tourApi.getTour(phone)
    ready.value = true
  }

  async function complete(phone: string): Promise<void> {
    state.value = await tourApi.completeTour(phone)
  }

  async function reset(): Promise<void> {
    state.value = await tourApi.resetTour()
  }

  return { state, ready, completed, refresh, complete, reset }
})
