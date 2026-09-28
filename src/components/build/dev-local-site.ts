/** stub：本地站点访问信息，接 SiteService / 环境检测后由主进程下发 */
export type DevLocalSite = {
  host: string
  frontUrl: string
  adminUrl: string
  adminUser: string
  adminPass: string
}

export const DEV_LOCAL_SITE: DevLocalSite = {
  host: 'cesee.test',
  frontUrl: 'http://cesee.test/',
  adminUrl: 'http://cesee.test/admin.php/index/login',
  adminUser: 'admin',
  adminPass: 'admin888'
}
