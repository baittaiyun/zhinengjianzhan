# 安全建议

实施时默认遵守，不主动弱化安全。保持框架与系统更新；细节先对照当前工程再改。

## 代码安全

### SQL 注入

禁止把用户输入拼进 SQL。推荐：

- 查询构造器 / 模型：`User::where('username', $username)->find()`
- 参数绑定：`Db::query('... WHERE username=:username', ['username' => $username])`
- 取值过滤：`post('id/d')`、`post('email','','email')`、`post('title/s','','trim,strip_tags,htmlspecialchars,xss_clean')`

修饰符：`s` 字符串、`d` 整型、`b` 布尔、`a` 数组、`f` 浮点。

### XSS

- 入库前过滤；输出用 `|htmlentities` 等，勿直接 `{$Think.get.xxx}` / `$_GET`
- 昵称、评论、头像 URL 等用户可控内容尤其注意
- Api/Frontend 若把 filter 设为 `null` 取原始 POST，必须自己过滤后再入库/输出

### CSRF

表单加 `{:token()}`，服务端校验 `__token__`（跟工程现有 `Validate::is(...,'token')` 习惯）。不要关掉框架防护。

### 其它

- 后台默认登录+鉴权；`$noNeedLogin` / `$noNeedRight` 范围尽量小
- 开启 `$modelValidate`；不信任前端 `data-rule` alone
- 上传：`mimetype`/`maxsize` 配严；允许 pdf/svg 等时服务器应**下载**而非当页执行
- 菜单规则与方法对齐；数据隔离用 `$dataLimit` + `admin_id`
- 密钥只放后台配置/环境变量，不进前端 JS、不进技能示例明文

## 服务器安全

- 生产建议：仅 `runtime`、`public/uploads` 可写；**uploads 禁止执行 PHP**
- Nginx 示例思路：禁止 `/uploads` `/assets` 下 `*.php`；网站根绑定 `public`；`open_basedir` 限制到站点根
- txt/doc/pdf 等建议强制下载（`Content-Disposition: attachment`），避免浏览器当页渲染
- `config`：`app_debug`/`app_trace` = false；`cookie.httponly`；仅 HTTPS 时可 `cookie.secure`
- 后台入口用随机名，勿改成易猜的 `admin.php`；`deny_module_list` 等跟新版安装结果
- 前台/Api 全局过滤保持 `trim,strip_tags,htmlspecialchars` 一类，勿随便去掉

本机开发可用调试；交付/外网必须关调试。更多排障见 `faq`。

内容用途红线（黄赌毒等）见**全局** `content-policy`，**优先于**本节技术安全建议。
