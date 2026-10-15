import type { TourState } from '../../electron/preload/api'

export type { TourState }

export async function getTour(phone: string): Promise<TourState> {
  const res = await window.electronAPI.tour.get(phone)
  return res.data
}

export async function completeTour(phone: string): Promise<TourState> {
  const res = await window.electronAPI.tour.complete(phone)
  return res.data
}

export async function resetTour(): Promise<TourState> {
  const res = await window.electronAPI.tour.reset()
  return res.data
}
