/** stub：内存版本列表，不读磁盘、不对照真实线上文件。 */
export type StubVersion = {
  id: string
  siteId: string
  label: string
  at: string
  note: string
  current: boolean
  pathHint: string
}

export type StubDiffRow = {
  file: string
  change: 'changed' | 'added' | 'removed'
  vs: string
}

export type CompareKind = 'local-online' | 'snap-online' | 'snap-local'

const VERSIONS: Record<string, StubVersion[]> = {
  btyun: [
    {
      id: 'v3',
      siteId: 'btyun',
      label: 'v3',
      at: '2026-09-18 16:40',
      note: '上线成功 · 当前线上',
      current: true,
      pathHint: '本机 .jz-versions/2026-09-18-1640'
    },
    {
      id: 'v2',
      siteId: 'btyun',
      label: 'v2',
      at: '2026-09-10 11:08',
      note: '换首页大图',
      current: false,
      pathHint: '本机 .jz-versions/2026-09-10-1108'
    },
    {
      id: 'v1',
      siteId: 'btyun',
      label: 'v1',
      at: '2026-08-22 09:15',
      note: '首次上线',
      current: false,
      pathHint: '本机 .jz-versions/2026-08-22-0915'
    }
  ]
}

let lastRollback: { siteId: string; versionId: string } | null = null

export const VersionService = {
  list(siteId: string): StubVersion[] {
    return (VERSIONS[siteId] || []).map((v) => ({ ...v }))
  },
  /** stub：固定差异，不读文件。 */
  diff(siteId: string, versionId: string, compare: CompareKind): {
    rows: StubDiffRow[]
    aiNote: string
  } {
    void siteId
    if (compare === 'local-online') {
      return {
        rows: [
          { file: 'application/index/view/index/index.html', change: 'changed', vs: '本机改过，线上仍是 v3' },
          { file: 'public/assets/css/home.css', change: 'changed', vs: '本机与线上不一致' },
          { file: 'application/admin/controller/Job.php', change: 'added', vs: '仅本机有，未发布' }
        ],
        aiNote: '本机和线上差 3 个程序文件。新闻、图片不在对照里。若首页改坏了，可回 v2。'
      }
    }
    if (compare === 'snap-online') {
      return {
        rows: [
          { file: 'application/index/view/index/index.html', change: 'changed', vs: `${versionId} 与当前线上不同` },
          { file: 'public/assets/img/banner.jpg', change: 'changed', vs: '快照里是旧 Banner' }
        ],
        aiNote: `对照的是本地快照 ${versionId} 和当前线上。回滚会按快照覆盖程序文件，再等你确认发布。`
      }
    }
    return {
      rows: [
        { file: 'application/index/view/index/index.html', change: 'changed', vs: '本机相对快照有未保存改动' },
        { file: 'application/admin/controller/Job.php', change: 'added', vs: '本机多了招聘控制器' }
      ],
      aiNote: '这是本机工程和历史快照的差。回滚会先覆盖本机工程，不会让 AI 重写代码。'
    }
  },
  /** stub：只记意图，不拷贝、不发布。 */
  rollback(siteId: string, versionId: string): { stub: true; versionId: string; message: string } {
    lastRollback = { siteId, versionId }
    return {
      stub: true,
      versionId,
      message: `已记下回滚到 ${versionId}。stub：未覆盖本机、未发布线上。`
    }
  },
  lastRollback(): { siteId: string; versionId: string } | null {
    return lastRollback ? { ...lastRollback } : null
  }
}
