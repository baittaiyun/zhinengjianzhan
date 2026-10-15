import { createRouter, createWebHashHistory } from 'vue-router'
import { useSessionStore } from '@/stores/session'

const router = createRouter({
  history: createWebHashHistory(),
  routes: [
    { path: '/login', name: 'login', component: () => import('@/views/auth/LoginView.vue'), meta: { public: true } },
    {
      path: '/',
      component: () => import('@/views/shell/AppShell.vue'),
      children: [
        { path: '', redirect: '/dashboard' },
        { path: 'sites', name: 'sites', component: () => import('@/views/sites/SitesView.vue') },
        { path: 'sites/versions', name: 'site-versions', component: () => import('@/views/sites/VersionsView.vue') },
        { path: 'build', name: 'build', component: () => import('@/views/build/BuildView.vue') },
        { path: 'dashboard', name: 'dashboard', component: () => import('@/views/dashboard/DashboardView.vue') },
        { path: 'servers', name: 'servers', component: () => import('@/views/server/ServersView.vue') },
        { path: 'localenv', name: 'localenv', component: () => import('@/views/localenv/LocalEnvView.vue') },
        { path: 'models', name: 'models', component: () => import('@/views/model/ModelConfigView.vue') },
        { path: 'preview', name: 'preview', component: () => import('@/views/preview/PreviewSettingsView.vue') },
        { path: 'member', name: 'member', component: () => import('@/views/account/MemberCenterView.vue') },
        { path: 'plans', name: 'plans', component: () => import('@/views/account/PlansView.vue') },
        { path: 'upgrade', redirect: '/dashboard' }
      ]
    },
    {
      path: '/ops',
      component: () => import('@/views/ops/OpsShell.vue'),
      children: [
        { path: '', redirect: '/ops/dashboard' },
        { path: 'login', name: 'ops-login', component: () => import('@/views/ops/OpsLoginView.vue'), meta: { public: true, ops: true } },
        { path: 'dashboard', name: 'ops-dashboard', component: () => import('@/views/ops/OpsDashboardView.vue'), meta: { ops: true } },
        { path: 'users', name: 'ops-users', component: () => import('@/views/ops/OpsUsersView.vue'), meta: { ops: true } },
        { path: 'plans', name: 'ops-plans', component: () => import('@/views/ops/OpsPlansView.vue'), meta: { ops: true } },
        { path: 'orders', name: 'ops-orders', component: () => import('@/views/ops/OpsOrdersView.vue'), meta: { ops: true } },
        { path: 'sites', name: 'ops-sites', component: () => import('@/views/ops/OpsSitesView.vue'), meta: { ops: true } },
        { path: 'license', name: 'ops-license', component: () => import('@/views/ops/OpsLicenseView.vue'), meta: { ops: true } }
      ]
    }
  ]
})

router.beforeEach(async (to) => {
  const session = useSessionStore()
  if (!session.ready) await session.refresh()
  if (to.meta.ops) return true
  if (to.meta.public) {
    if (session.user && to.path === '/login') return { path: '/dashboard' }
    return true
  }
  if (!session.user) return { path: '/login' }
  return true
})

export default router
