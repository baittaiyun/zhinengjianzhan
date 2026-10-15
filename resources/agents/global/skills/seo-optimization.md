# SEO 优化（建站智脑 · 全局技能）

用户勾选「SEO 优化设计」后，原型与 FastAdmin 前台须落实下列项。与 `geo-optimization.md` 可同时生效。

客户站「站点配置」里 SEO 是必做，不依赖勾选才出现。至少要有标题、关键词、描述。Logo 也在站点配置里，必有上传项。首页句子仍归首页设置，不塞进 SEO。

## 用户勾选 → 开发必做

### `meta` · 页面 Meta

- 每页独立 `<title>`（品牌 + 栏目/文章名，避免全站同 title）。
- `<meta name="description">` 80～160 字摘要，与首屏/正文一致。
- 需要时 `<meta name="keywords">`（次要，不堆砌）。
- 列表/详情从 CMS 字段或控制器 assign `title`、`keywords`、`description`。

### `sitemap` · 站点地图

- 提供 `sitemap.xml`（首页 + 各栏目列表 + 已发布文章 URL）。
- `robots.txt` 允许抓取，并指向 sitemap 地址。
- 上线域名以用户配置为准；stub 环境可用相对路径占位。

### `schema` · 结构化数据

- 全站：`WebSite` + `Organization`（name、url、logo）。
- 栏目列表：`BreadcrumbList`（首页 → 当前栏目）。
- 文章详情：`Article` 或 `NewsArticle`（headline、datePublished、author 组织名）。
- JSON-LD 放在页面内，**与可见文案一致**，不要虚报。

### `og` · 分享预览

- `og:title`、`og:description`、`og:url`、`og:type`。
- `og:image` 用站内绝对 URL（如 logo 或文章封面）；无图可省略 og:image，不要外链图床。
- 可选 `twitter:card` summary_large_image。

## 通用

- 语义化 HTML（h1 唯一、alt、lang="zh-CN"）。
- 链接用可爬取的 `<a href>`，核心导航不用纯 JS 跳转。
- 图片压缩与合理尺寸；不阻塞首屏的 defer/async 脚本。

## 禁止

- ❌ 隐藏文字、关键词堆砌、与正文不符的 meta。
- ❌ 未部署时写死生产域名到代码（用配置或 `__CDN__` / 站点配置）。
