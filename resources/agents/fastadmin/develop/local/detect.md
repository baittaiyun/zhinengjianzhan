# 工程识别

打开工作区后先调用 `detect_workspace`。

## FastAdmin 根目录应具备

- `think`
- `application/`（含 `application/admin`）
- `public/`（网站运行目录）
- 通常还有 `addons/`、`composer.json`、`extend/`

同时：

- 读 `composer.json` 看 ThinkPHP / PHP 约束（本机常用 PHP 7.4；新版可能 8.0）
- 扫是否已装 `addons/cms`、`addons/ldcms`（收费/第三方：有则沿用，没有就用框架自建栏目文章，见 `cms`）
- 看是否有 `install.lock` / 是否仍存在 `public/install.php`（判断装没装）
- 看后台入口：`public/` 下非 `index.php` 的奇怪名 `.php`（安全入口）

## 失败时

请用户选真正的项目根（含 `think`），不要在上级目录或 `public/` 里改业务文件。误选 `public` 时应回到站点根再识别。

细节以当前工作区文件为准；本机面板坑见 `local` / `faq`。
