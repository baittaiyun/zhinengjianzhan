export type DevFileId =
  | 'content-php'
  | 'index-php'
  | 'article-php'
  | 'category-php'
  | 'index-html'
  | 'header-html'
  | 'site-css'
  | 'site-sql'

export type DevTreeNode = {
  id?: DevFileId
  label: string
  type: 'dir' | 'file'
  depth: number
  children?: DevTreeNode[]
}

export const DEV_TREE: DevTreeNode[] = [
  {
    label: 'application/',
    type: 'dir',
    depth: 0,
    children: [
      {
        label: 'admin/controller/',
        type: 'dir',
        depth: 1,
        children: [
          { id: 'article-php', label: 'Article.php', type: 'file', depth: 2 },
          { id: 'category-php', label: 'Category.php', type: 'file', depth: 2 }
        ]
      },
      {
        label: 'index/controller/',
        type: 'dir',
        depth: 1,
        children: [
          { id: 'content-php', label: 'Content.php', type: 'file', depth: 2 },
          { id: 'index-php', label: 'Index.php', type: 'file', depth: 2 }
        ]
      },
      {
        label: 'index/view/',
        type: 'dir',
        depth: 1,
        children: [
          {
            label: 'index/',
            type: 'dir',
            depth: 2,
            children: [{ id: 'index-html', label: 'index.html', type: 'file', depth: 3 }]
          },
          {
            label: 'common/',
            type: 'dir',
            depth: 2,
            children: [{ id: 'header-html', label: 'header.html', type: 'file', depth: 3 }]
          }
        ]
      }
    ]
  },
  {
    label: 'public/assets/css/',
    type: 'dir',
    depth: 0,
    children: [{ id: 'site-css', label: 'site.css', type: 'file', depth: 1 }]
  },
  {
    label: 'sql/',
    type: 'dir',
    depth: 0,
    children: [{ id: 'site-sql', label: 'site.sql', type: 'file', depth: 1 }]
  }
]

export const DEV_FILE_META: Record<DevFileId, { path: string; lang: string }> = {
  'content-php': { path: 'application/index/controller/Content.php', lang: 'PHP' },
  'index-php': { path: 'application/index/controller/Index.php', lang: 'PHP' },
  'article-php': { path: 'application/admin/controller/Article.php', lang: 'PHP' },
  'category-php': { path: 'application/admin/controller/Category.php', lang: 'PHP' },
  'index-html': { path: 'application/index/view/index/index.html', lang: 'HTML' },
  'header-html': { path: 'application/index/view/common/header.html', lang: 'HTML' },
  'site-css': { path: 'public/assets/css/site.css', lang: 'CSS' },
  'site-sql': { path: 'sql/site.sql', lang: 'SQL' }
}

export const DEV_FILE_CODE: Record<DevFileId, string> = {
  'content-php': `<?php
namespace app\\index\\controller;

use app\\common\\controller\\Frontend;

class Content extends Frontend
{
    protected $noNeedLogin = ['index', 'lists', 'detail'];

    public function index()
    {
        $this->view->assign('title', '首页');
        return $this->view->fetch();
    }

    public function lists()
    {
        $diyname = $this->request->param('diyname', 'news');
        $list = model('CmsArchives')
            ->where(['channel' => $diyname, 'status' => 'normal'])
            ->order('weigh desc,id desc')
            ->paginate(10);

        $this->view->assign('list', $list);
        $this->view->assign('diyname', $diyname);
        return $this->view->fetch('lists');
    }
}`,

  'index-php': `<?php
namespace app\\index\\controller;

use app\\common\\controller\\Frontend;

class Index extends Frontend
{
    public function index()
    {
        return $this->redirect('/index/content/index');
    }
}`,

  'article-php': `<?php
namespace app\\admin\\controller;

use app\\common\\controller\\Backend;

class Article extends Backend
{
    protected $model = null;

    public function _initialize()
    {
        parent::_initialize();
        $this->model = model('CmsArchives');
    }

    public function index()
    {
        if ($this->request->isAjax()) {
            list($where, $sort, $order, $offset, $limit) = $this->buildparams();
            $list = $this->model->where($where)->order($sort, $order)->paginate($limit);
            return json(['total' => $list->total(), 'rows' => $list->items()]);
        }
        return $this->view->fetch();
    }
}`,

  'category-php': `<?php
namespace app\\admin\\controller;

use app\\common\\controller\\Backend;

class Category extends Backend
{
    protected $model = null;

    public function _initialize()
    {
        parent::_initialize();
        $this->model = model('CmsChannel');
    }
}`,

  'index-html': `{include file="common/header" /}

<section class="hero">
  <div class="hero-inner">
    <p class="eyebrow">四川柏态云科技有限公司</p>
    <h1>让企业上云更简单</h1>
    <p class="lead">一站式云计算、智能建站与企业数字化服务。</p>
    <div class="hero-actions">
      <a class="btn btn-primary" href="/products">了解产品</a>
      <a class="btn btn-ghost" href="/contact">联系销售</a>
    </div>
  </div>
</section>

<section class="section feat-grid">
  <article class="feat">…弹性云服务…</article>
  <article class="feat">…智能建站…</article>
  <article class="feat">…数据安全…</article>
</section>`,

  'header-html': `<header class="site-head">
  <a class="brand" href="/">
    <img src="__CDN__/assets/img/logo.svg" alt="柏态云" />
    <span>柏态云</span>
  </a>
  <nav class="site-nav">
    {cms:channel name="nav"}
    <a href="{$vo.url}" class="{$vo.active ? 'on' : ''}">{$vo.title}</a>
    {/cms:channel}
  </nav>
  <a class="head-cta" href="tel:4008001234">400-800-1234</a>
</header>`,

  'site-css': `:root {
  --brand: #2E6BE6;
  --brand-deep: #1F4FC4;
  --text: #1B2430;
}

body {
  margin: 0;
  font-family: "PingFang SC", "Microsoft YaHei", sans-serif;
  color: var(--text);
}

.hero {
  background: linear-gradient(135deg, #1F4FC4, #5B93F0);
  color: #fff;
  padding: 56px 28px;
}

.feat-grid {
  display: grid;
  grid-template-columns: repeat(3, minmax(0, 1fr));
  gap: 16px;
  padding: 28px;
}

@media (max-width: 768px) {
  .feat-grid { grid-template-columns: 1fr; }
}`,

  'site-sql': `-- 柏态云官网 · 栏目与文章表（stub 演示）
CREATE TABLE IF NOT EXISTS fa_cms_channel (
  id int unsigned NOT NULL AUTO_INCREMENT,
  name varchar(50) NOT NULL,
  diyname varchar(50) NOT NULL,
  weigh int NOT NULL DEFAULT 0,
  status enum('normal','hidden') DEFAULT 'normal',
  PRIMARY KEY (id)
);

INSERT INTO fa_cms_channel (name, diyname, weigh) VALUES
('首页', 'index', 100),
('关于我们', 'about', 90),
('产品服务', 'products', 80),
('新闻动态', 'news', 70),
('联系我们', 'contact', 60);`
}
