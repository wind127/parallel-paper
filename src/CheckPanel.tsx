import { useMemo, useRef, useState } from 'react'
import { ArrowDownToLine, ArrowUpRight, CheckCircle2, CornerUpLeft } from 'lucide-react'
import { changedSpan, checkTerms, compareDocuments, checkAlignment, riskNames } from './checks'
import type { AlignmentRisk, Change } from './checks'
import { readBackupFile } from './model'
import type { Manuscript } from './model'
import type { ManuscriptController } from './useManuscript'

const riskSeverity: Record<AlignmentRisk['kind'], 'high' | 'medium' | 'info' | 'low'> = {
  missing: 'high',
  number: 'medium',
  reference: 'medium',
  citation: 'medium',
  definition: 'info',
  polarity: 'low',
}

export function TextChange({ before, after }: { before: string; after: string }) {
  if (before === after) return null
  const span = changedSpan(before, after)
  return <div className="pp-diff">
    <p><small>旧版</small><span>{span.prefix}<del>{span.before}</del>{span.suffix}{!before && '（空）'}</span></p>
    <p><small>当前</small><span>{span.prefix}<ins>{span.after}</ins>{span.suffix}{!after && '（空）'}</span></p>
  </div>
}

export function CheckPanel({ c, close }: { c: ManuscriptController; close: () => void }) {
  const [tab, setTab] = useState('terms')
  const compare = tab === 'compare'
  const alignment = tab === 'alignment'
  const risks = useMemo(() => alignment ? checkAlignment(c.doc) : [], [alignment, c.doc])
  const [query, setQuery] = useState('')
  const [baseline, setBaseline] = useState<Manuscript | null>(null)
  const [message, setMessage] = useState('')
  const [limit, setLimit] = useState(25)
  const request = useRef(0)
  const review = useMemo(() => {
    if (!query) return null
    try { return checkTerms(c.doc, query) }
    catch (error) { return { error: (error as Error).message } }
  }, [query, c.doc])
  const difference = useMemo(() => baseline ? compareDocuments(baseline, c.doc) : null, [baseline, c.doc])

  async function load(file?: File) {
    const id = ++request.current
    setBaseline(null)
    setLimit(25)
    if (!file) { setMessage(''); return }
    if (file.size > 10 * 1024 * 1024) { setMessage('请使用不超过 10 MiB 的备份。'); return }
    setMessage('正在读取备份…')
    try {
      const raw = await file.text()
      if (id !== request.current) return
      setBaseline(readBackupFile(raw).doc)
      setMessage('')
    } catch {
      if (id === request.current) setMessage('无法读取完整 JSON 备份。当前文稿未改动。')
    }
  }

  function locate(target: NonNullable<Change['target']>) {
    c.selectSection(target.sectionId)
    close()
    requestAnimationFrame(() => requestAnimationFrame(() => {
      const element = target.paragraphId ? document.getElementById('paragraph-' + target.paragraphId) : document.querySelector('.pp-paper')
      if (element instanceof HTMLElement) {
        element.focus({ preventScroll: true })
        element.scrollIntoView({ block: 'center' })
      }
    }))
  }

  const count = alignment ? risks.length : compare ? difference?.changes.length : review && 'issues' in review ? review.issues.length : 0
  return <div className="pp-checks">
    <div className="check-switch" role="group" aria-label="核对方式">
      {Object.entries({terms: '术语一致性', alignment: '双语与跨章', compare: '对比旧备份'}).map(([key, name]) =>
        <button key={key} aria-pressed={tab === key} onClick={() => { setTab(key); setLimit(25) }}>{name}</button>)}
    </div>
    <div hidden={!alignment} className="check-pane">
      <p className="dialog-intro">按段比对数值、百分比、图表、方括号引文与否定词，跨章核对英文缩写。单位换算、同义改写和缩写猜测可能误报，请核对原文。</p>
      <div className="check-summary">
        <p role="status" className="check-status-text">{risks.length} 处待核对</p>
        {risks.length > 0 && <button className="button check-secondary" onClick={() => {
          const body = risks.map(row => [riskNames[row.kind], row.label, row.detail].join(' · ')).join('\n')
          const link = document.createElement('a')
          link.href = URL.createObjectURL(new Blob([body], { type: 'text/plain;charset=utf-8' }))
          link.download = '双语复查清单.txt'
          link.click()
          setTimeout(() => URL.revokeObjectURL(link.href), 1000)
        }}><ArrowDownToLine size={14}/>导出复查清单</button>}
      </div>
      {risks.length === 0 ? (
        <div className="check-empty"><CheckCircle2 size={16}/>当前未检测到明显的双语或跨章出入。</div>
      ) : (
        <div className="check-list">
          {risks.slice(0, limit).map((issue, index) => {
            const severity = riskSeverity[issue.kind]
            return <div key={index} className="check-item" data-severity={severity}>
              <button className="check-entry" onClick={() => locate(issue.target)}>
                <div className="check-entry-head">
                  <span className="check-tag" data-severity={severity}>{riskNames[issue.kind]}</span>
                  <strong className="check-loc">{issue.label}</strong>
                  <ArrowUpRight size={14} className="check-jump" aria-hidden="true"/>
                </div>
                <span className="check-detail">{issue.detail}</span>
              </button>
              {issue.previous && <div className="check-item-foot">
                <button className="check-subaction" onClick={() => locate(issue.previous!)}><CornerUpLeft size={13}/>回看首次定义</button>
              </div>}
            </div>
          })}
        </div>
      )}
    </div>
    <div hidden={tab !== 'terms'} className="check-pane">
      <label>双语术语表
        <textarea rows={4} maxLength={16000} value={c.glossary}
          placeholder={'tree canopy = 树冠 | 林冠\nheat exposure = 热暴露'}
          onChange={event => { c.setGlossary(event.target.value); setQuery('') }}/>
      </label>
      <div className="check-toolbar">
        <p className="form-note">每行一组，英文 = 中文。多种译法用 | 隔开。只在本页内存中保留，刷新后清空。</p>
        <button className="check-run" disabled={!c.glossary.trim()} onClick={() => {setQuery(c.glossary); setLimit(25)}}>检查全文</button>
      </div>
      {review && ('error' in review ? <p role="alert" className="form-error">{review.error}</p> : <>
        <div className="check-summary">
          <p role="status" className="check-status-text">{review.terms} 组术语 · 命中 {review.hits} 处 · {review.issues.length} 处待核对</p>
        </div>
        <p className="dialog-intro check-note">逐段检查两侧是否都有约定用语。英文按完整词组匹配，不区分大小写。仅提示，不替换正文。</p>
        {review.issues.length === 0 ? (
          <div className="check-empty"><CheckCircle2 size={16}/>已命中的段落均符合术语表约定。</div>
        ) : (
          <div className="check-list">
            {review.issues.slice(0, limit).map((issue, index) => <div className="check-item" data-severity="medium" key={index}>
              <button className="check-entry" onClick={() => locate(issue.target)}>
                <div className="check-entry-head">
                  <span className="check-tag" data-severity="medium">{issue.term}</span>
                  <strong className="check-loc">{issue.label}</strong>
                  <ArrowUpRight size={14} className="check-jump" aria-hidden="true"/>
                </div>
                <span className="check-detail">{issue.missing}</span>
              </button>
            </div>)}
          </div>
        )}
      </>)}
    </div>
    <div hidden={!compare} className="check-pane">
      <p className="dialog-intro">选择之前的完整 JSON 备份。只读比较标题、章节和双语正文，忽略批注与修订历史。不会覆盖当前稿。</p>
      <label className="check-file-label">旧版备份<input type="file" accept=".json" onChange={event => void load(event.target.files?.[0])}/></label>
      {message && <p role="status" className="check-status-text">{message}</p>}
      {difference && <>
        <div className="check-summary">
          <p role="status" className="check-status-text">匹配 {difference.matched} 个段落 · {difference.changes.length} 项变化</p>
        </div>
        {!difference.matched && <p role="alert" className="form-error">没有相同的段落编号，请确认两份文稿是否同源。无法匹配的段落分别列为新增和删除。</p>}
        <div className="check-list">
          {difference.changes.slice(0, limit).map((change, index) => <details key={index} className="check-diff-card">
            <summary><span className="check-tag" data-severity={change.kind === '删除' ? 'high' : change.kind === '新增' ? 'info' : 'medium'}>{change.kind}</span><span className="check-loc">{change.label}</span></summary>
            <div className="check-diff-body">
              {(['en', 'zh'] as const).map(lang => <TextChange key={lang} before={change.before?.[lang] ?? ''} after={change.after?.[lang] ?? ''}/>)}
              {change.target && <button className="check-subaction" onClick={() => locate(change.target!)}><ArrowUpRight size={13}/>定位到当前稿</button>}
            </div>
          </details>)}
        </div>
      </>}
    </div>
    {(count ?? 0) > limit && <div className="check-more"><button className="button" onClick={() => setLimit(limit + 25)}>显示更多</button></div>}
  </div>
}
