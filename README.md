# 建站智脑

建站智脑是四川柏态云科技有限公司的桌面软件。用来在本机把一个网站从需求做到可预览的站点：先把需求说清楚，再生成可点击的原型，确认之后再开发，最后绑定服务器上线。

当前版本 1.0.3。应用 ID：`com.btyit.jianzhanzhiniao`。

## 官网

四川柏态云科技有限公司。官网 [www.btyit.com](https://www.btyit.com)。

建站智脑产品页：[www.btyit.com/list/9](https://www.btyit.com/list/9)。用对话把栏目和页面梳理清楚，确认原型之后，再生成可维护的站点和后台。

桌面端下载：[www.btyit.com/download](https://www.btyit.com/download)。

## 界面

![AI 工作台](screenshots/workbench.png)

## 软件里有什么

- **AI 工作台**：登录后的首页。
- **我的站点**：已经建过的站点。
- **AI 建站**：对话收集需求，生成原型，确认后进入开发。需求、原型、开始开发、开始上线，都要本人点按钮确认。
- **服务器**：绑定要上线的服务器。
- **本地环境**：检测本机是否具备跑站点的环境。
- **模型配置**：配置对话和生图要用的模型。
- **客户预览**：把站点给客户看。

## 本机运行

需要 Node.js 20 或更高版本。

```bash
npm install
npm run dev
```

检查类型：

```bash
npm run typecheck
```

## 打包

Windows 安装包：

```bash
npm run dist:win
```

生成 `release/建站智脑-1.0.3-setup.exe`。

Mac 安装包：

```bash
npm run dist:mac
```

## 技术

Electron、Vue 3、TypeScript、Vite。界面在 `src/`，主进程在 `electron/`，给智能体读的技能在 `resources/agents/`。

## 版权

版权归四川柏态云科技有限公司。许可证为 UNLICENSED。仓库设为公开，只表示代码可以被看到，不表示可以随意使用、修改或再分发。
