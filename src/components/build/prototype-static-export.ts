export type PrototypePageSnapshot = {
  tab: string
  html: string
}

function documentCss(): string {
  const chunks: string[] = []
  for (const sheet of Array.from(document.styleSheets)) {
    try {
      chunks.push(Array.from(sheet.cssRules).map((rule) => rule.cssText).join('\n'))
    } catch {
      // Cross-origin styles cannot be read; the current prototype uses local styles.
    }
  }
  return chunks.join('\n')
}

function escapeAttribute(value: string): string {
  return value
    .replaceAll('&', '&amp;')
    .replaceAll('"', '&quot;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
}

export function buildStaticPrototypeHtml(pages: PrototypePageSnapshot[]): string {
  if (!pages.length) throw new Error('没有获取到原型页面')

  const pageMarkup = pages
    .map(
      ({ tab, html }, index) =>
        `<div class="preview-page${index === 0 ? ' active' : ''}" data-tab="${escapeAttribute(tab)}">${html}</div>`
    )
    .join('\n')

  return `<!doctype html>
<html lang="zh-CN">
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width,initial-scale=1">
  <meta name="robots" content="noindex,nofollow">
  <title>客户网站原型预览</title>
  <style>
${documentCss()}
html,body{width:100%;height:100%;overflow:hidden;background:#fff}
body{margin:0}
.preview-page{display:none;width:100%;height:100%}
.preview-page.active{display:block}
.preview-page>.site-frame{width:100%;height:100%}
  </style>
</head>
<body>
${pageMarkup}
<script>
(() => {
  const pages = Array.from(document.querySelectorAll('.preview-page'));
  const show = (tab) => {
    pages.forEach((page) => {
      const active = page.dataset.tab === tab;
      page.classList.toggle('active', active);
      page.querySelectorAll('.nav-item').forEach((item) => {
        const on = item.textContent.trim() === tab;
        item.classList.toggle('on', on);
        item.setAttribute('aria-selected', String(on));
      });
    });
    window.scrollTo(0, 0);
  };
  document.querySelectorAll('.nav-item').forEach((item) => {
    item.addEventListener('click', () => show(item.textContent.trim()));
  });
  document.querySelectorAll('a[href="#"], form').forEach((item) => {
    item.addEventListener('click', (event) => event.preventDefault());
    item.addEventListener('submit', (event) => event.preventDefault());
  });
  const syncCompact = () => {
    document.querySelectorAll('.site-frame').forEach((frame) => {
      frame.classList.toggle('compact', window.innerWidth <= 640);
    });
  };
  window.addEventListener('resize', syncCompact);
  syncCompact();
})();
</script>
</body>
</html>`
}
