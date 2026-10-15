/** stub：本地站点访问信息，接 SiteService / 环境检测后由主进程下发 */
export type DevLocalSite = {
  host: string
  frontUrl: string
  adminUrl: string
  adminUser: string
  adminPass: string
}

export const DEV_LOCAL_SITE: DevLocalSite = {
  host: '',
  frontUrl: '',
  adminUrl: '',
  adminUser: '',
  adminPass: ''
}
