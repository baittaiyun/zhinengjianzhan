export type VisualStyleId = 'clean-blue' | 'tech-dark' | 'biz-gray' | 'vivid'

export type VisualSwatch = { label: string; color: string }

export type VisualStyle = {
  id: VisualStyleId
  name: string
  cls: string
  lines: string[]
  colors: VisualSwatch[]
}

export const VISUAL_STYLES: VisualStyle[] = [
  {
    id: 'clean-blue',
    name: '干净专业 · 蓝',
    cls: 's-blue',
    lines: [
      '方向：干净、专业。浅色纸，对齐严，一次把事情说清。',
      '版式：顶部一条导航。留白偏多，区块之间用浅灰线分开。首页先讲做什么，再放产品。',
      '文字：重点标题用主色，正文近黑，说明用灰。',
      '用色：导航、主按钮、重点标题共用主色。辅助色用于次级模块、边框、标签。点缀色只做小面积强调，不铺成大背景。纸和正文用黑、白、灰。'
    ],
    colors: [
      { label: '主色', color: '#1747FF' },
      { label: '辅助色', color: '#0E2F86' },
      { label: '点缀色', color: '#FF5A1F' }
    ]
  },
  {
    id: 'tech-dark',
    name: '科技深色',
    cls: 's-dark',
    lines: [
      '方向：科技、深色纸。内容仍要一眼能读，不靠花纹撑场面。',
      '版式：导航贴顶。区块少用线，靠深浅块分开。首页先给结论，再展开能力。',
      '文字：标题用浅色，重点词用主色。说明用灰，不把正文做成纯白大段。',
      '用色：主色保持鲜亮。导航、主按钮、重点标题共用主色。辅助色用于次级模块和标签。点缀色只做小面积。纸是深色，不占这三颗颜色。'
    ],
    colors: [
      { label: '主色', color: '#38BDF8' },
      { label: '辅助色', color: '#6366F1' },
      { label: '点缀色', color: '#22D3EE' }
    ]
  },
  {
    id: 'biz-gray',
    name: '商务简约 · 灰白',
    cls: 's-gray',
    lines: [
      '方向：商务、简约。白纸和浅灰，装饰少，线很轻。',
      '版式：顶部一条导航。栏目清楚，区块间距拉开。首页少口号，多把业务说具体。',
      '文字：标题近黑，说明用灰，不靠大色块抢内容。',
      '用色：客户还没指定主色。先不按行业补一颗颜色。导航和主按钮沿用页面默认色，等客户确认主色后，再补辅助色和点缀色。'
    ],
    colors: [
      { label: '主色', color: '#4B5563' },
      { label: '辅助色', color: '#9CA3AF' },
      { label: '点缀色', color: '#111827' }
    ]
  },
  {
    id: 'vivid',
    name: '活力现代 · 绿橙',
    cls: 's-vivid',
    lines: [
      '方向：活力、现代。浅色纸，颜色更近、更亮，仍保持一块主色说了算。',
      '版式：导航清楚。首页可以用一块主色条带起产品，不要整页铺满。',
      '文字：重点标题用主色，正文近黑。',
      '用色：导航、主按钮、重点标题共用主色。辅助色用于次级模块、边框、标签。点缀色只做强调和小按钮，不铺成大背景。'
    ],
    colors: [
      { label: '主色', color: '#0E9F6E' },
      { label: '辅助色', color: '#085041' },
      { label: '点缀色', color: '#F5B400' }
    ]
  }
]

export function visualStyleByTitle(title: string): VisualStyle | undefined {
  const compact = title.replace(/\s/g, '')
  if (!compact) return undefined
  return VISUAL_STYLES.find((item) => {
    const name = item.name.replace(/\s/g, '')
    return compact === name || compact.includes(name) || name.includes(compact)
  })
}

export function styleOfferPalettes(): { title: string; colors: VisualSwatch[] }[] {
  return VISUAL_STYLES.map((item) => ({ title: item.name, colors: item.colors.map((color) => ({ ...color })) }))
}
