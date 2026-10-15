# 常见问题（实施向）

先对当前工程 `read_file` / 顶栏检测再下结论，不要用另一套框架的报错解释。

## 本机建站智脑（优先）

- 访问下载 PHP 文件：站点还是纯静态，或 Windows 宝塔 Nginx 没启用 PHP。让用户点顶栏「站点 PHP 版本 / 帮我处理」，不要改伪静态。装好后用 `http://目录名.test`，不要点下载栏旧文件。
- 宝塔域名管理还是 `default.com`：只改 Nginx 界面不会变。点顶栏「站点域名 / 帮我处理」。标题里的 `[default.com]` 只是站点名。
- 安装页要填数据库/管理员：不要让小白自己填。点顶栏「网站安装 / 帮我处理」。账号是 `admin`。密码和后台入口每次安装随机生成，以安装结果为准。
- 装完宝塔「数据库」是空的：库已在 MySQL（一般 `fa_` + 目录名）。看主界面「数据库 / MySQL」，站点设置侧栏没有数据库菜单；再点「网站安装 / 帮我处理」会补登记。
- 点 + 只出空对话：+ 是新建网站；对话里再选 FastAdmin。没启用宝塔/小皮先去环境页。删除会话不删站点。
- 装完跳到 `入口.php/index/login` 却 404：官方后台就是 PATHINFO。点「站点 PHP 版本 / 帮我处理」，不要改伪静态。
- 安装页红条「当前代码仅包含核心代码」：点底栏「下载源码」补 `public/assets/libs`，不要让用户去官网下完整包。
- 删了源码后仍显示就绪：应重新识别；底栏应出现「下载源码」。
- 识别失败：要有 `think` 的根，不是 `public/`。

## 框架侧排障（蒸馏要点）

| 现象 | 处理要点 |
|------|----------|
| 调试正常、生产失效 | 改过核心 JS/CSS 需重新压缩打包；外网务必关 `app_debug` |
| 外网后台极慢 | 关调试；静态资源可走 CDN（`extra/site.php` 的 `cdnurl` + `config` 的 `__CDN__`） |
| 控制器不存在 E/N | PATHINFO 未配对；本机走顶栏「站点 PHP 版本」 |
| 只能首页、其它 404 / no input file | 伪静态/网站根未指 `public`；本机优先顶栏处理，勿乱改规则 |
| `php think` 不是命令 | PHP 未进 PATH，或没在含 `think` 的根目录执行 |
| 未知数据格式 / 网络错误 | 多半服务端非 JSON；开 `app_debug`，看 Network Preview 或 `runtime/log`；PHP 建议 ≥7.4 |
| 页面暂时无法访问 | `app_debug=false` 时隐藏详情；开调试 + `display_errors` |
| 一登录就退出 | `loginip_check`；CDN/负载均衡时 IP 不准可关检测或配 `http_agent_ip` |
| 页头多出一个 ●/? | 某文件 UTF-8 BOM，去掉 BOM |
| Forbidden 提交 | 看 `runtime/log`；宝塔防火墙可能拦 |
| 上传 HTTP -200 / 未上传 | 清缓存；查 Network；查 `php.ini` 上传大小与 `extra/upload.php` 的 `mimetype` |
| 不允许的文件类型 | 改 `application/extra/upload.php` 的 `mimetype` |
| 富文本首行空格被滤 | 基类全局 `trim`；单字段可用 `post(..., 'xss_clean')`，勿随便去掉 `strip_tags` |
| SQL content 字段过长 | `fa_admin_log.content` 改为 `longtext` |
| only_full_group_by | MySQL `sql_mode` 去掉 `ONLY_FULL_GROUP_BY` |
| 字符集混用 Illegal mix | 表统一如 `utf8mb4_general_ci` |
| 验证码不显示 | `login_captcha`、GD 库、BOM、开调试看 captcha 接口 |
| 登录失败过多锁 1 天 | 表 `fa_admin` 对应行 `loginfailure=0` |
| 前台自建控制器无权限 | `Frontend` 鉴权：`$noNeedRight=['*']` 或会员规则授权 |
| 后台有组权限仍无权限 | 规则须细化到方法；`php think menu -c 控制器` |
| CRUD 要回收站 | 表有 `deletetime` 且默认 `null`（不能为 0） |
| 取当前管理员 | 控制器 `$this->auth->id`；Model 用 `Auth::instance()` 或 Session `admin` |
| 取前台会员 | `$this->auth`；Model：`\app\common\library\Auth::instance()->getUser()` |
| 多级菜单 | `config.php` 的 `multiplenav`；1.3+ 也可后台布局 |
| 关前台会员中心 | `fastadmin.usercenter=false` |
| 列表拖拽灰 | 开了固定列则不支持拖拽，去掉 `fixedColumns` |
| 系统配置加不了项 | 1.3+ 仅调试模式可加配置项 |
| CDN 配错进不了后台 | 清空 `application/extra/site.php` 的 `cdnurl` |
| HTTPS 却出 http 图 | 云存储 CDN、或配 `is_https` / `https_agent_name` / 回源 `HTTP_X_FORWARDED_PROTO` |

## 开发习惯

- CRUD 生不出组件：表/字段缺注释，或复合主键。
- 菜单看不见：没写入 `fa_auth_rule`，或角色未授权；超管刷新权限。
- 列表空白：JS 路径与控制器不一致，或 `index` 没返回 JSON。
- 改了代码没变化：浏览器缓存、`runtime/cache`，或改错被覆盖的视图。
- 调试：改 `application/config.php` 的 `app_debug`，第二个值 `true` 为开、`false` 为关。不要写 `.env`。
