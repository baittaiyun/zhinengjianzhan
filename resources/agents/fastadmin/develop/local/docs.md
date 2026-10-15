# 内置技能目录

选了 FastAdmin 后自动注入，不必勾知识库。官方全文不搬进仓库，只用蒸馏后的标准。

**现行官方蒸馏**（2026-10-05）：`../official/00-目录.md`。不含「参考文档列表」「参与开源生态贡献」。ThinkPHP 5 在 `../thinkphp5/00-目录.md`。`admin-build.md`、`cms.md`、`site-front.md` 是我们自己的，不是官方章。下面旧表里的 ✓ 不要再当成「已经按现行官网写全」。

**第一版范围**：框架本体技能补全（安装/配置/模块/CRUD/菜单/库表/前后端/表格/组件/API/安全/FAQ/自建栏目/原型）。

**共用技能**（与 FastAdmin 技能同目录）：

| 技能 | 文件 |
|------|------|
| 内容红线（最高优先） | `global/skills/content-policy.md` |
| 扩展 / 插件（v1 暂缓主动开发） | `extend/addon.md` |
| 客户站效果句（开发验收口径） | `customer-effect.md` |

对应 [官方框架文档](https://doc.fastadmin.net/doc/) 侧栏 → **本 CMS** 技能（路径相对 `fastadmin/develop/`）：

| 官方章节 | 技能文件 | v1 |
|----------|----------|-----|
| 介绍 / 安装 / 快速开始 | `local/install.md` + `local/local.md` | ✓ |
| 架构 | `extend/stack.md` | ✓ |
| 配置 / env / 默认配置 | `data/config.md` | ✓ |
| 模块（后台/前台/API/公共） | `data/module.md` | ✓ |
| 命令行 / CRUD / 菜单 / 打包 / API 文档 | `extend/command.md` + `admin/crud.md` + `admin/menu.md` | ✓ |
| 插件命令 / 插件章节 | 用 `extend/addon.md`；FA 命令细节见 `extend/command.md` | 暂缓 |
| 多语言 | `data/lang.md` | ✓ |
| 数据库 | `data/database.md` | ✓ |
| 控制器 | `admin/backend.md` | ✓ |
| 后台页怎么拆、首屏文案、禁止 .env | `admin/admin-build.md` | ✓ |
| 前端 | `front/frontend.md` | ✓ |
| 组件（上传/SelectPage/验证/编辑器/Favisible 等） | `extend/component.md` | ✓ |
| 表格（实例化/列/格式化/事件） | `data/table.md` | ✓ |
| 扩展（函数/辅助类） | `extend/extend.md` | ✓ |
| 安全建议 | `local/security.md` | ✓ |
| 常见问题 | `local/faq.md` | ✓ |
| API 模块 | `admin/api.md` | ✓ |
| 栏目文章（框架自建，非付费 CMS） | `front/cms.md` | ✓ |
| 前台站点写法 | `front/site-front.md` | ✓ |
| 工程识别 / 本机面板 | `local/detect.md` + `local/local.md` | ✓ |

写代码硬要求：HTML/CSS/JS 分文件；后端按 controller/model/validate/lang 拆；组件分文件夹；禁止重复堆砌。**图标按场景，见 `content-policy`：UI 原型＝内联 SVG；官网前台＝IconPark `data-ip-icon`；后台/插件视图＝`fa fa-*`。⚠️ emoji 全局禁止。**

细节以**当前工作区文件**为准：先 `read_file` / `list_dir` 再写。官网产品字段清单见仓库外文档 `docs/jianzhan-zhiniao/06-官网内容站-字段与调用.md`（技能给执行约定，长表给产品设计）。
