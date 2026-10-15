# 开发规范：jzcms 站点（只写清单、换标签）

站点已经装好 FastAdmin 和 jzcms。后台（栏目、内容、模型字段、表单、站点设置、页面文本、网站地图）是 jzcms 自带的，**不要写任何 PHP、SQL、后台 JS/CSS**。

## 你只做两件事

1. **写结构清单** `runtime/jz/site.json`：照原型列出模型和字段、栏目字段、栏目、内容条目、表单、站点设置项。格式见下面「SCHEMA」。由系统执行 `php addons/jzcms/tools/schema.php` 导入；清单有错会整份退回，按错误原文改清单。
2. **换模板标签**：模板在 `application/index/view/jz/`，已经由系统按原型复制好。只把写死的文字、列表、链接、表单换成 `{jz:*}` 标签，写法见下面「TAGS」。

## 不许做

- 不许写 PHP、SQL；不许改 addons/jzcms 下的任何文件；不许建 cms_* 表或自己的栏目/文章/字段代码；
- 不许新造字段类型。原型需要的东西 16 种字段类型覆盖不了，就在回复里报出来，不要自己开发；
- 不许改原型的 HTML 结构、class、图片、CSS、JS：标签外面的元素原样保留，不改名、不新起类名、不删元素；
- 右下角的返回顶部、微信客服按钮和进场动效脚本原样保留；微信图标是官方标志，不许换成别的图标或重画。`data-site="qrcode"` 的二维码和 `data-site="wechat"` 的微信号不要动，程序会换成 `{jz:site}` 标签，并在清单里补「微信号」设置项；
- 列表只保留一个卡片当循环模板，其余写死的卡片删掉（内容进清单 contents）；分页条换成 `{jz:pagebar/}`。

## 对应关系

- `<head>` 里的 title、keywords、description 由系统统一换成 `{jz:seo}`，不用改，也不要删；
- 首页：`index.html`，不是栏目；
- 其余每页是一个栏目：栏目标识 `diyname` = 模板文件名；列表页 `type: list`，单页 `type: page`；
- 详情页模板 `xxx_detail.html`，在列表栏目上写 `show_tpl: "xxx_detail"`；
- 原型里的产品、案例、新闻卡片 → 清单 `contents`；卡片上额外的字段（价格、行业）→ 模型字段；
- 电话、地址、备案、logo → 站点设置 `{jz:site name="..."/}`，清单 `settings` 里填原型的值；
- 模板里用到的每个字段（`{jz:field}`、`{jz:lines}`、`{jz:images}`、`{jz:related}`），清单对应模型里都要有；contents 每条都照原型填上字段值，详情页有正文的把正文写进 content；
- related（关联内容）字段的值写被关联内容的标题，多个用逗号隔开，比如 `"related_products": "八八零 Flow 工作流引擎,八八零 CRM 客户管理"`；标题必须是 contents 里有的，字段 options 写被关联的栏目标识；
- 详情页里每篇都不一样的内容（适用场景、套餐、参数、流程这类成组的条目）→ 模型字段，多条的用 `lines` 字段配 `{jz:lines}` 循环一条原型，contents 每篇照原型填；不要写死在模板里，也不要用 `{jz:text}`（页面文本是所有文章共用的）；
- 模板里不许留下写死的成段文字，收尾检查会逐条列出来退回；
- 首屏标语、板块标题、按钮文字 → 页面文本 `{jz:text block="板块" name="名称" title="显示名称" blocktitle="板块显示名称" default="原型原文"/}`，导入时自动建好；
- 留言、报名表单 → 清单 `forms`，模板 `<form class="原型的class" {jz:form name="表单标识"/}>`，输入框 name 用表单字段名，并加隐藏的 `jz_hp`。必填照模板上的 required；模板一个都没标时，电话和第一个多行文本框（问题描述、留言内容）写 `required: 1`，其余不必填。
