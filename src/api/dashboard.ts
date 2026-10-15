import type { DashboardStats } from '@/views/dashboard/dashboard-stats'

export async function getDashboard(): Promise<DashboardStats> {
  const res = await window.electronAPI.dashboard.get()
  return res.data
}
