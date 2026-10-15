# jzcms 前台标签手册

模板放在站点的 `application/index/view/jz/`（不在插件里，升级插件不会冲掉）。
文件名约定：首页 `index.html`；栏目列表 `<栏目标识>.html`；详情 `<栏目标识>_detail.html`；搜索 `search.html`。栏目里也可以单独指定模板。
模板里只许用下面的标签和 `{$item.xxx}` 这类循环变量。禁止 `<?php`、自己写查询、改 class/CSS/JS。
加栏目、加字段都不用改代码，也不用新标签：字段名直接写进 `name="..."`。

## 页面信息
| 写法 | 输出 |
|---|---|
| `{jz:seo type="title"/}` | 页面标题：内容 SEO 标题 → 标题-站名；栏目 SEO 标题 → 栏目名-站名；首页站名 |
| `{jz:seo type="keywords"/}` / `type="description"` | 关键词、描述：内容 → 栏目 → 网站信息，哪层填了用哪层 |
| `{jz:site name="logo"/}` | 系统配置里的任一项（name、beian、logo、phone、email、address、qrcode、copyright、gongan、statcode…，后台新加的配置项也能直接取）；`default="..."` 没填时用原型值 |
| `{jz:date format="Y"/}` | 当前年份 |

## 导航、栏目
| 写法 | 说明 |
|---|---|
| `{jz:nav}...{$nav.url} {$nav.name} {$nav.active}...{/jz:nav}` | 顶级栏目（勾了导航显示的）；`{$nav.children}` 是子栏目；`channel="products"` 取某栏目的子栏目 |
| `{jz:crumbs}{$crumb.url} {$crumb.name}{/jz:crumbs}` | 面包屑 |
| `{jz:channel field="name"/}` | 当前栏目的字段（name、description、image、content…）；`channel="about"` 取别的栏目；正文加 `raw="1"` |
| `{jz:channel field="banner_title"/}` | 栏目字段（栏目管理 → 栏目字段 里加，所有栏目共用） |
| `{jz:url channel="products"/}`、`{jz:url channel="products" id="12"/}` | 栏目地址、内容地址 |

## 内容列表
| 写法 | 说明 |
|---|---|
| `{jz:arclist channel="products" row="6"}...{/jz:arclist}` | 指定栏目的内容（多个栏目逗号分开）；`orderby="new"`/`old`/字段名；`exclude="1"` 排除当前篇 |
| `{jz:list empty="暂无内容"}...{/jz:list}` | 当前栏目分页列表，自动按地址参数筛选、排序 |
| `{jz:pagebar/}`、`{jz:total/}` | 分页条、总条数（搜索页加 `type="search"`） |
| `{jz:filter field="industry"}{$opt.url} {$opt.name} {$opt.active}{/jz:filter}` | 下拉/单选/多选字段的筛选项 |
| `{jz:filterall field="industry"/}`、`show="active" text="on"` | “全部”的地址；选中时输出 text |
| `{jz:sort by="new"/}`、`by="price" dir="asc"` | 排序地址；by 写 weigh（后台排序）、new、old 或数字字段名 |
| `{jz:search}...{/jz:search}`、`{jz:keyword/}` | 搜索结果（地址参数 q）、搜索词 |
| `{jz:recommend row="3"}` | 同栏目其它内容 |
| `{jz:prev}{$item.url}{/jz:prev}`、`{jz:next}...{/jz:next}` | 上一篇、下一篇 |

循环里每条内容有：`{$item.title} {$item.url} {$item.image} {$item.description} {$item.date} {$item.views} {$item.column_name} {$item.i}（1 起） {$item.no}（01 起）`。

## 字段（后台模型里加的）
| 写法 | 说明 |
|---|---|
| `{jz:field name="price"/}` | 当前内容的字段；循环里加 `item="item"`；选项类加 `show="label"` 显示名称；`default="..."` |
| `{jz:lines name="features"}{$row.0} {$row.1} {$row.text}{/jz:lines}` | 多行列表字段：一行一条，按 `|` 分列 |
| `{jz:related name="related_cases"}{$item.title}{/jz:related}` | 关联内容字段 |
| `{jz:images}{$img.url}{/jz:images}` | 组图；`field="字段名"` 取图片类字段 |
| `{jz:article field="title"/}` | 当前内容的固定字段；正文 `field="content" raw="1"` |
| `{jz:has field="price"}...{/jz:has}` | 有值才输出（也可 `related="字段"`、`lines="字段"`、`prev="1"`、`next="1"`、`list="1"` 当前列表、`list="search"` 搜索结果）；`not="1"` 反过来。每个属性都要写值，`{jz:has list not="1"}` 这种不带值的写法不认 |

## 表单（后台表单管理里建）
```html
<form class="原型的class" {jz:form name="message"/}>
  <input name="name"> <input name="phone"> <textarea name="content"></textarea>
  <input type="text" name="jz_hp" style="display:none">   <!-- 防机器人，必须有 -->
  <!-- 表单开了验证码时： --> <input name="captcha"> <img src="{jz:captcha/}">
  <button>提交</button>
</form>
```
输入框的 name 就是后台加的字段名；没在后台加的字段提交了也不存。普通提交会弹提示后返回，AJAX 提交返回 `{"code":1,"msg":"..."}`。

## 页面文本

原型里写死、又要让客户在后台改的文字（首屏标语、板块标题、按钮文字），换成：

```html
<h1 class="原型的class">{jz:text block="home_hero" name="title" title="首屏标题" blocktitle="首页首屏" default="原型里的原文"/}</h1>
```

- `block`、`name`：小写字母开头，只用小写字母、数字、`_`；同一个 block+name 在所有页面是同一条；
- `title`、`blocktitle`：后台「网站内容 → 页面文本」里显示的名称，一个 block 一个页签；
- `default`：原型原文。后台没填时显示它；
- 执行 `php addons/jzcms/tools/schema.php site.json` 时会扫描 application/index/view/jz 下的模板，没有的自动建好，已有的不会覆盖客户改过的内容。
