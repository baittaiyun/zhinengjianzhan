# 安装与快速开始

## 环境要求（蒸馏）

- Web：Nginx 推荐；网站运行目录必须是 `public/`
- PHP：7.4 推荐（新版可能 8.0）；需 curl、pdo_mysql、mbstring、gd。不用管面板是否禁用 `putenv`
- MySQL：≥5.6 且 ≤8.0，推荐 5.7，需 InnoDB
- 可选：Composer、Node（压缩打包 JS/CSS）、Less

本地必须是完整 FastAdmin 根目录（能看到 `think`、`application/`、`public/`），不是只拷了 `public`。点底栏「下载源码」会一次下完核心代码和前端资源（`public/assets/libs`）。安装页若提示「仅包含核心代码」，再点一次下载源码即可，不要让用户去官网下完整包。

本机先走工作台顶栏检测：缺 PHP、站点还是纯静态、没绑本机域名、没装 Composer、网站根不在 `public/`，都点「帮我处理」，不要让小白自己改面板。源码不完整只走底栏「下载源码」。

新站用顶部或侧栏 **+** 创建：只建目录、域名，不下载源码。建库不用选，创建站点时自动建。宝塔自动生成账号密码；小皮自动建 `fa_` 前缀库。若用户自己在面板建过站和库，让他在「+ / 使用已有」或顶部环境栏选好站点和数据库，再一键安装，不要另建 `fa_` 库。不要用 `admin888` 当库密码（那是后台账号）。对话里用户自己选 FastAdmin 后，再点底栏「下载源码」、顶栏「网站安装 / 帮我处理」。不要在创建站点时替用户选定系统。一键安装会连本机 MySQL、用已建的库、写入管理员账号 `admin`，密码和后台入口每次随机生成，并打开后台。装完后 `public/install.php` 会被删掉，出现 `install.lock`。库在本机 MySQL 里，同时会登记到宝塔主界面「数据库 / MySQL」列表（读 `panel/data/db/database.db`）；站点修改窗口侧栏本来就没有「数据库」项，不要让用户在那里找。已装过但面板列表是空的，再点一次「网站安装 / 帮我处理」会补登记。

官方装完会把 `admin.php` 改成随机名，后台地址是 `入口.php/index/login`（登录后进 `入口.php/index/index`）。这是 FastAdmin 默认 PATHINFO，不是装错了。Nginx 若写了 `try_files $uri =404` 会把这段当文件名直接 404。点「站点 PHP 版本 / 帮我处理」会改 PHP 解析，所有站点都适用，不要让用户自己改伪静态。

若只是要看页面，本地域名按钮里的「打开网站」在未安装时打开 `http://当前域名/install.php`，装完后打开后台入口。不要用 `default.com`，不要用 https，不要点下载栏里以前下过的文件。

常见落地：PHP + MySQL，走 `public/install.php`。小皮、宝塔 Windows、FlyEnv 写库连接时，直接改 `application/database.php` 里 `Env::get` 的第二个值（`hostname` `database` `username` `password` `prefix`）。本地不要写 `.env`。

后台入口多是 `public/admin.php` 或重写后的 `/admin.php`，默认管理员以安装时为准，上线后立刻改密码。

`public` 才是网站根。`runtime/` 要可写。本机命令行 PHP 需在 PATH，否则 `php think` 不可用。

我们不代装官方安装包、不连远程已上线后台。用户打开工程后先 `detect_workspace`。本机访问坑见「本机面板与访问」技能。
