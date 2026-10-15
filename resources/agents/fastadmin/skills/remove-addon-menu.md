# 去掉 FastAdmin「插件管理」菜单

交付的官网后台不要出现左侧「插件管理」。只拿掉这个菜单和它的页面，插件目录和命令行仍然留着。

菜单存在表 `fa_auth_rule`。父节点 `name` 是 `addon`（语言包把标题显示成「插件管理」），子节点是 `addon/index`、`addon/add`、`addon/edit`、`addon/del`、`addon/downloaded`、`addon/state`、`addon/config`、`addon/refresh`、`addon/multi`。

## 怎么删

1. 在站点库执行：

```sql
DELETE FROM `fa_auth_rule` WHERE `name` = 'addon' OR `name` LIKE 'addon/%';
```

2. 删掉站点 `runtime/cache/` 里的缓存文件。不删的话，刷新后台仍会看到旧菜单。

3. 删掉只为这个页面服务的文件（见下表）。

4. 改两处源码，避免重装或角标把菜单又带回来：
   - `application/admin/controller/Index.php` 里 `getSidebar` 的 `'addon' => ['new', 'red', 'badge']` 这一行删掉。
   - `application/admin/lang/zh-cn.php` 里 `'Addon' => '插件管理'` 和 `'Addon tips'` 那两行删掉。
   - 安装脚本 `application/admin/command/Install/fastadmin.sql` 里，`name` 为 `addon` 以及 `addon/` 开头的 `INSERT INTO fa_auth_rule` 全部删掉。

## 要删除的文件

- `application/admin/controller/Addon.php`
- `application/admin/view/addon/index.html`
- `application/admin/view/addon/config.html`
- `public/assets/js/backend/addon.js`
- `application/admin/lang/zh-cn/addon.php`

删完后目录 `application/admin/view/addon/` 若已空，一并删掉。

## 不要删

这些不是「插件管理」菜单，删了会影响插件本身或别的按钮：

- `addons/` 目录
- `application/extra/addons.php`
- `application/admin/command/Addon.php`（命令行 `php think addon`）
- `application/common/lang/zh-cn/addon.php`
- `public/assets/js/addons.js`
- `application/admin/view/common/header.html` 里的「清除插件缓存」
- 控制台首页上的插件数量统计
