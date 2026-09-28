import type { TourState } from '../../electron/preload/api'

export type { TourState }

export async function getTour(): Promise<TourState> {
  const res = await window.electronAPI.tour.get()
  return res.data
}

export async function completeTour(): Promise<TourState> {
  const res = await window.electronAPI.tour.complete()
  return res.data
}

export async function resetTour(): Promise<TourState> {
  const res = await window.electronAPI.tour.reset()
  return res.data
}
