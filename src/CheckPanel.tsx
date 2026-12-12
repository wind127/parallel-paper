import { useMemo, useRef, useState } from 'react'
import { changedSpan, checkTerms, compareDocuments, checkAlignment, riskNames } from './checks'
import type { Change } from './checks'
import { readBackupFile } from './model'
import type { Manuscript } from './model'
import type { ManuscriptController } from './useManuscript'

export function TextChange({ before, after }: { before: string; after: string }) {
  if (before === after) return null
  const span = changedSpan(before, after)
  return <div className="pp-diff">
    <p><small>旧版</small>{span.prefix}<del>{span.before}</del>{span.suffix}{!before && '（空）'}</p>
    <p><small>当前</small>{span.prefix}<ins>{span.after}</ins>{span.suffix}{!after && '（空）'}</p>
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
    <div className="check-switch">
      {Object.entries({terms: '术语一致性', alignment: '双语与跨章', compare: '对比旧备份'}).map(([key, name]) =>
        <button key={key} aria-pressed={tab === key} onClick={() => { setTab(key); setLimit(25) }}>{name}</button>)}
    </div>
    <div hidden={!alignment}>
      <p className="dialog-intro">按段比对数值、百分比、图表、方括号引文与否定词，跨章核对英文缩写。单位换算、同义改写和缩写猜测可能误报，请核对原文。</p>
      <p role="status">{risks.length} 处待核对</p>
      {risks.length > 0 && <button className="check-run" onClick={() => {
        const body = risks.map(row => [riskNames[row.kind], row.label, row.detail].join(' · ')).join('\n')
        const link = document.createElement('a')
        link.href = URL.createObjectURL(new Blob([body], { type: 'text/plain;charset=utf-8' }))
        link.download = '双语复查清单.txt'
        link.click()
        setTimeout(() => URL.revokeObjectURL(link.href), 1000)
      }}>导出复查清单</button>}
      {risks.slice(0, limit).map((issue, index) => <div key={index}>
        <button className="check-entry" onClick={() => locate(issue.target)}>
          <strong>{riskNames[issue.kind]} · {issue.label}</strong>
          <span>{issue.detail} →</span>
        </button>
        {issue.previous && <button className="check-run" onClick={() => locate(issue.previous!)}>回看首次定义</button>}
      </div>)}
    </div>
    <div hidden={tab !== 'terms'}>
      <label>双语术语表
        <textarea rows={4} maxLength={16000} value={c.glossary}
          placeholder={'tree canopy = 树冠 | 林冠\nheat exposure = 热暴露'}
          onChange={event => { c.setGlossary(event.target.value); setQuery('') }}/>
      </label>
      <p className="dialog-intro">每行一组，英文 = 中文。多种译法用 | 隔开。只在本页内存中保留，刷新后清空。</p>
      <button className="check-run" disabled={!c.glossary.trim()} onClick={() => {setQuery(c.glossary); setLimit(25)}}>检查全文</button>
      {review && ('error' in review ? <p role="alert">{review.error}</p> : <>
        <p role="status">{review.terms} 组术语 · 命中 {review.hits} 处 · {review.issues.length} 处待核对</p>
        <p className="dialog-intro">逐段检查两侧是否都有约定用语。英文按完整词组匹配，不区分大小写。仅提示，不替换正文。</p>
        {review.issues.slice(0, limit).map((issue, index) => <button className="check-entry" key={index} onClick={() => locate(issue.target)}>
          <strong>{issue.term}</strong><span>{issue.label} · {issue.missing} →</span>
        </button>)}
      </>)}
    </div>
    <div hidden={!compare}>
      <p className="dialog-intro">选择之前的完整 JSON 备份。只读比较标题、章节和双语正文，忽略批注与修订历史。不会覆盖当前稿。</p>
      <label>旧版备份<input type="file" accept=".json" onChange={event => void load(event.target.files?.[0])}/></label>
      {message && <p role="status">{message}</p>}
      {difference && <>
        <p role="status">匹配 {difference.matched} 个段落 · {difference.changes.length} 项变化</p>
        {!difference.matched && <p role="alert">没有相同的段落编号，请确认两份文稿是否同源。无法匹配的段落分别列为新增和删除。</p>}
        {difference.changes.slice(0, limit).map((change, index) => <details key={index}>
          <summary>{change.kind} · {change.label}</summary>
          {(['en', 'zh'] as const).map(lang => <TextChange key={lang} before={change.before?.[lang] ?? ''} after={change.after?.[lang] ?? ''}/>)}
          {change.target && <button className="check-run" onClick={() => locate(change.target!)}>定位到当前稿</button>}
        </details>)}
      </>}
    </div>
    {(count ?? 0) > limit && <button className="check-run" onClick={() => setLimit(limit + 25)}>显示更多</button>}
  </div>
}
