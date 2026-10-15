# 站点结构清单（site.json）

开发 AI 照原型写这份清单，由程序导入后台。AI 只写数据，不写 PHP。

    php addons/jzcms/tools/schema.php site.json

- 先整份检查，有一处不对就一条都不写，并列出每处错误；
- 用于建站时导入；重复执行会用清单里的值覆盖后台改过的同名数据；
- 可以重复执行：模型按 name、栏目和表单按 diyname、字段按 name、设置项按 name 更新，不会重复建；
- 原型里写死的条目（产品、案例、新闻）写进 contents，导入后客户在后台就能直接改；
- 只建结构和数据，不建模板。列表栏目要有同名模板（如 news.html），或者用 list_tpl / show_tpl 指定。

## 格式

```json
{
  "models": [
    {"name": "新闻", "remark": "", "fields": [
      {"name": "source_name", "title": "来源", "type": "string"},
      {"name": "news_type", "title": "新闻类型", "type": "select", "options": ["company|公司新闻", "industry|行业动态"], "filter": 1}
    ]}
  ],
  "channel_fields": [
    {"name": "banner_title", "title": "横幅标题", "type": "string"}
  ],
  "channels": [
    {"name": "新闻中心", "diyname": "news", "type": "list", "model": "新闻", "list_tpl": "", "show_tpl": "", "seotitle": "", "keywords": "", "seodesc": "", "isnav": 1,
     "fields": {"banner_title": "新闻中心"}},
    {"name": "公司新闻", "diyname": "company-news", "type": "list", "model": "新闻", "parent": "news"},
    {"name": "关于我们", "diyname": "about", "type": "page", "content": "<p>...</p>"}
  ],
  "contents": [
    {"channel": "news", "title": "公司新闻标题", "image": "/uploads/a.jpg", "images": ["/uploads/b.jpg"], "description": "摘要",
     "content": "<p>正文</p>", "flag": ["recommend"], "publishtime": "2026-10-01", "seotitle": "", "keywords": "", "seodesc": "",
     "fields": {"source_name": "官网", "news_type": "company"}}
  ],
  "forms": [
    {"title": "在线留言", "diyname": "message", "iscaptcha": 0, "successtip": "提交成功", "fields": [
      {"name": "uname", "title": "姓名", "type": "string", "required": 1}
    ]}
  ],
  "settings": [
    {"name": "wechat", "title": "微信号", "type": "string", "value": ""},
    {"name": "phone", "value": "400-000-0000"}
  ]
}
```

## 字段（models.fields / channel_fields / forms.fields）

| 键 | 说明 |
|---|---|
| name | 小写字母开头，2-30 位小写字母、数字、_；不能用系统自带的名字 |
| title | 后台显示名称 |
| type | string text editor number image images file select selects radio checkbox switch date datetime lines related |
| options | select/selects/radio/checkbox 必填，数组，每项「值\|名称」；related 填栏目 diyname |
| required / filter / list | 1 = 必填 / 前台可筛选（仅模型字段）/ 后台列表显示 |
| default / tip / weigh | 默认值 / 提示 / 排序 |

## 栏目（channels）

- type：list（列表，必须填 model）、page（单页）、link（外链，填 outlink）；
- parent 填上级栏目的 diyname，上级要写在前面；
- diyname 不能用 index、search、form、sitemap、api、addons、uploads、assets、static。

## 内容（contents）

- channel 填列表栏目的 diyname；同一栏目按 title 更新，不会重复建；
- fields 里只能写这个栏目所用模型的字段，值按字段类型校验（下拉只能填选项里的值）；
- flag：top 置顶、hot 热门、recommend 推荐、new 最新；publishtime 写成 2026-10-01；
- 关联内容（related）字段先留空，导入后在后台选。

## 栏目字段值（channels.fields）

- 只能写 channel_fields 里有的字段。

## 设置项（settings）

- 已有的设置项（自带 12 项和之前加的）只改 value；
- 新的要填 title，type 用 string text number image images file editor switch；
- 不能改 FastAdmin 系统配置（如 version）。

16 种字段类型覆盖不了的需求，AI 只能报出来，不能自己开发。

## 页面文本 texts（可选）

模板里的 `{jz:text}` 导入时会自动建好，一般不用写这一节。需要改后台显示名称、类型或直接给值时才写：

```json
"texts": [
  {"block": "home_hero", "name": "title", "title": "首屏标题", "blocktitle": "首页首屏", "type": "string", "value": "可选，写了就覆盖"}
]
```

- `type` 只能是 `string`、`text`、`image`；
- 不写 `value`：已有的条目保持客户改过的值，新条目用模板里的 `default`。
