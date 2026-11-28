import fs from 'fs'
import path from 'path'
import { readDevProgress, readLocalSite, readPanel, readPrototypePages, type ConfirmedNeedSpec, type PanelColumn } from './buildSession'
import { isDeliverablePrototypeHtml } from './protoHtmlValid'
import { listDeploys } from '../deploy/DeployService'
import { hardcodedOnDisk } from '../build/DevBuildService'
import { wantWechat } from '../../../src/utils/protoFloat'

const DEV_STEPS = ['结构清单', '模板标签', '收尾检查']

function lastLines(text: string, n: number): string[] {
  return (text || '')
    .split('\n')
    .map((row) => row.trim())
    .filter(Boolean)
    .slice(-n)
}

function safe<T>(fn: () => T, fallback: T): T {
  try {
    return fn()
  } catch {
    return fallback
  }
}

function bullets(title: string, rows: string[]): string[] {
  return rows.length ? [`${title}\n- ${rows.join('\n- ')}`] : []
}

type SpecLike = Pick<ConfirmedNeedSpec, 'brand' | 'industry' | 'slogan' | 'styleId' | 'audience' | 'columns' | 'colors' | 'pages' | 'must' | 'mustNot'>

function columnNames(columns: PanelColumn[]): string[] {
  return (columns || []).flatMap((col) => [col.name, ...columnNames(col.children || [])])
}

function listDiff(label: string, before: string[], after: string[]): string[] {
  const added = after.filter((name) => !before.includes(name))
  const removed = before.filter((name) => !after.includes(name))
  return [...(added.length ? [`${label}加了 ${added.join('、')}`] : []), ...(removed.length ? [`${label}去掉了 ${removed.join('、')}`] : [])]
}

/** 两版需求之间改了什么，给需求、原型、开发对话看版本变化 */
export function specDiff(before: SpecLike, after: SpecLike): string[] {
  const rows: string[] = []
  const text: [string, keyof SpecLike][] = [['品牌', 'brand'], ['行业', 'industry'], ['一句话定位', 'slogan'], ['风格', 'styleId'], ['目标客户', 'audience']]
  for (const [label, key] of text) {
    if (String(before[key] || '') !== String(after[key] || '')) rows.push(`${label}：${before[key] || '空'} → ${after[key] || '空'}`)
  }
  rows.push(...listDiff('栏目', columnNames(before.columns), columnNames(after.columns)))
  rows.push(...listDiff('页面', (before.pages || []).map((p) => p.name), (after.pages || []).map((p) => p.name)))
  rows.push(...listDiff('明确要的', before.must || [], after.must || []))
  rows.push(...listDiff('明确不要的', before.mustNot || [], after.mustNot || []))
  const briefChanged = (after.pages || []).filter((p) => {
    const old = (before.pages || []).find((row) => row.name === p.name)
    return old && (old.brief !== p.brief || old.kind !== p.kind)
  })
  if (briefChanged.length) rows.push(`页面说明改了：${briefChanged.map((p) => p.name).join('、')}`)
  const tone = (spec: SpecLike) => (spec.colors || []).map((c) => `${c.label}${c.color}`).join('、')
  if (tone(before) !== tone(after)) rows.push(`配色：${tone(before) || '空'} → ${tone(after) || '空'}`)
  return rows
}

function dayOf(at: string): string {
  return (at || '').replace('T', ' ').slice(0, 16)
}

/** 程序按实际记录写的进度和风险，放进需求、原型、开发对话的提示词，AI 不靠聊天记录猜 */
export function stageMemory(phase: 'need' | 'proto' | 'dev' = 'proto'): string {
  return safe(() => {
    const panel = readPanel()
    const progress = readDevProgress()
    const site = readLocalSite()
    const deploys = safe(() => listDeploys(), [])
    const devStarted = progress.copied || progress.finished.length > 0

    const savedPages = readPrototypePages().filter((page) => isDeliverablePrototypeHtml(page.html))
    const saved = savedPages.map((page) => page.name)
    const planned = panel.pages.map((page) => page.name)
    const missing = planned.filter((name) => !saved.includes(name))
    const lines = [
      `原型：计划 ${planned.length} 页，已存好 ${saved.length} 页（${saved.join('、') || '无'}）${missing.length ? `，还缺 ${missing.join('、')}` : '，没有缺页'}。`,
      ...bullets('原型做过的改动（最近 15 条）：', lastLines(panel.protoChanges, 15))
    ]
    const withKit = savedPages.filter((page) => page.html.includes('<!--jz-float-->')).length
    const withWx = savedPages.filter((page) => page.html.includes('class="jz-wx"')).length
    const qrState = panel.wechatMode === 'client' ? '用户在需求面板传了真码' : panel.wechatMode === 'placeholder' ? '用程序的占位码（扫不出来，开发后在后台换真码）' : panel.wechatMode === 'none' ? '用户选了不要微信' : '还没选'
    lines.push(`微信二维码：${qrState}；微信号：${panel.wechat || '没填'}。要换二维码，请用户在需求面板「微信客服」里传，不要自己画。`)
    lines.push(
      `右下角按钮（程序按实际页面查的）：返回顶部 ${withKit}/${saved.length} 页有；微信客服按钮${wantWechat(panel) ? '已开' : '没开'}，${withWx}/${saved.length} 页有。`
    )

    if (!devStarted) {
      lines.push('开发：还没开始。')
    } else {
      const left = DEV_STEPS.filter((step) => !progress.finished.includes(step))
      lines.push(
        `开发：原型${progress.copied ? '已' : '还没'}复制进站点；已完成 ${progress.finished.join('、') || '无'}${left.length ? `；还剩 ${left.join('、')}` : ''}；${progress.done ? '收尾检查已通过' : '收尾检查还没通过'}。`
      )
    }
    const syncRisks: string[] = []
    if (site?.root) {
      const manifest = fs.existsSync(path.join(site.root, 'runtime', 'jz', 'site.json'))
      lines.push(`本地站点：${site.host || site.name}，结构清单 runtime/jz/site.json ${manifest ? '已有' : '还没有'}。`)
      if (devStarted) {
        const viewDir = path.join(site.root, 'application', 'index', 'view', 'jz')
        const tpls = safe(() => fs.readdirSync(viewDir).filter((name) => name.endsWith('.html')).map((name) => fs.readFileSync(path.join(viewDir, name), 'utf8')), [] as string[])
        if (tpls.length) {
          const devKit = tpls.filter((html) => html.includes('<!--jz-float-->')).length
          const devWx = tpls.filter((html) => html.includes('class="jz-wx"')).length
          lines.push(`开发模板（程序按站点文件查的）：返回顶部 ${devKit}/${tpls.length} 页有；微信客服按钮 ${devWx}/${tpls.length} 页有。`)
          const behind: string[] = []
          if (withKit > 0 && devKit < tpls.length) behind.push(`原型有返回顶部，开发模板只有 ${devKit}/${tpls.length} 页有`)
          if (withWx > 0 && devWx < tpls.length) behind.push(`原型有微信客服按钮，开发模板只有 ${devWx}/${tpls.length} 页有`)
          if (withWx === 0 && devWx > 0) behind.push(`原型已去掉微信客服，开发模板还有 ${devWx} 页带着`)
          if (behind.length) {
            lines.push(`原型在开发之后改过，开发${deploys.length ? '和线上' : ''}还没同步：${behind.join('；')}。`)
            syncRisks.push(`开发${deploys.length ? '和线上' : ''}跟原型没对上（见上面「原型在开发之后改过」）。要同步，得到开发阶段重跑「模板标签」${deploys.length ? '，再重新上线一次' : ''}；用户问做到哪了，要主动说这一条，不许说已经全部做完。`)
          }
        }
        const hard = safe(() => hardcodedOnDisk(site.root), [] as { page: string; words: string[] }[])
        if (hard.length) {
          lines.push(`模板里还写死的文字：${hard.slice(0, 8).map((row) => `${row.page}（${row.words.length} 处）`).join('、')}。`)
        }
      }
    }
    lines.push(...bullets('开发做过的改动（最近 15 条）：', lastLines(panel.devChanges, 15)))
    lines.push(
      deploys.length
        ? `上线：已上线 ${deploys.map((row) => `${row.domain}（${row.at}）`).join('、')}。服务器和域名已经定了，不要再问服务器、主机、域名选哪家；聊天记录或备注里以前说的服务器待定，已经过时，不要再提。`
        : '上线：还没上线。'
    )

    const base = panel.needBaseline
    if (!base) {
      lines.push('需求版本：需求还没确认（还没进原型），现在改需求不影响别的阶段。')
    } else {
      lines.push(`需求版本：需求确认版定在 ${dayOf(base.at)}。`)
      if (phase === 'need') {
        const now = specDiff(base, panel)
        lines.push(...(now.length ? bullets('确认之后，右侧需求又改了：', now) : ['确认之后，右侧需求没改过。']))
      }
      if (panel.protoSpec) {
        const proto = specDiff(base, panel.protoSpec)
        lines.push(...(proto.length ? bullets(`原型阶段对需求的改动（原型版 ${dayOf(panel.protoSpec.at)}）：`, proto) : ['原型阶段没改过需求。']))
      }
      if (panel.devSpec && panel.protoSpec) {
        const dev = specDiff(panel.protoSpec, panel.devSpec)
        lines.push(...(dev.length ? bullets(`开发阶段对需求的改动（开发版 ${dayOf(panel.devSpec.at)}）：`, dev) : ['开发阶段没改过需求。']))
      }
    }

    const risks = [
      '顶栏、页脚和公共样式是所有页共用的，只改一页会跟其他页对不上；动这几处要先说明会影响全站。',
      phase === 'need'
        ? '右下角返回顶部和微信客服按钮由程序统一加。自写块打开就要看得见，不要先藏起来。微信号和二维码请用户在右侧「补充信息 → 微信客服」里填和传，也可以把二维码截图直接贴进对话框；不要自己画二维码。'
        : '右下角返回顶部和微信客服按钮由程序统一加，不要答应用户去手写或重画。自写块打开就要看得见。加没加上，只按上面「右下角按钮」那一行说，不许说已经加好。用户要加或去掉微信客服，请他在对话里直接说「加上微信客服」或「去掉微信客服」，程序会马上改全站。'
    ]
    if (phase === 'need' && saved.length) {
      risks.push('原型已经画了：已画好的页不会因为改需求自动重画。加页面要到原型阶段补画；删页面、改栏目名、改风格或配色，已画的页要用户到原型阶段改稿或重画。改之前先告诉用户会影响哪几页。')
    }
    if (phase === 'need' && base) {
      risks.push('需求已经确认过，现在改的是新版本：每次改动都要在【回答】里说清楚改了什么、跟确认版比有什么不同，用户同意了才写进【提交数据】。')
    }
    risks.push(...syncRisks)
    if (devStarted) {
      risks.push('开发已经开始：原型再改，开发里的模板可能不会自动跟着变，要提醒用户改完需要同步到开发。')
      risks.push('已完成的开发步骤不要重做；结构清单里的字段名、模板里的 {jz:*} 标签已经和后台数据对上，改名或删掉会让后台已有内容对不上。')
    }
    if (deploys.length) {
      risks.push('网站已经上线，线上有真实内容：更新上线只补新字段，不覆盖文章；删字段、改字段名、改栏目结构会让线上内容对不上，动之前要先跟用户说清楚。')
    }

    return [
      '## 当前进度（程序按实际记录生成，以这里为准。聊天记录里以前的说法跟这里对不上时，按这里说；用户问做到哪了，照这里回答）',
      ...lines,
      ...bullets('## 动了有风险的地方', risks)
    ].join('\n')
  }, '')
}
