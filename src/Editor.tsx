import { useLabels } from "./interfaceLanguage"
import { useEffect, useRef, useState } from 'react'
import {
  ArrowRight, ArrowRightLeft, Check, ChevronDown, Ellipsis, History,
  Link2, LoaderCircle, MessageSquarePlus, Plus, RotateCcw,
  Sparkles, Trash2, X,
} from 'lucide-react'
import type { ManuscriptController } from './useManuscript'
import type { Paragraph } from './model'
import { TextChange } from './CheckPanel'
import './editor.css'

type Language = 'en' | 'zh'
type EditorProps = { controller: ManuscriptController; onConfigureAI?: () => void }
type ParagraphProps = EditorProps & { paragraph: Paragraph; number: number }

const pad = (n: number) => String(n).padStart(2, '0')
const langName = { en: '英文', zh: '中文' }
const opposite = { en: 'zh', zh: 'en' } as const

function WritingField({ paragraph, language, number, controller }: ParagraphProps & { language: Language }) {
  const composing = useRef(false)
  const label = '第 ' + number + ' 段' + langName[language]
  const text = paragraph[language]
  const placeholder = language === 'en' ? 'Write in English…' : '写下中文…'
  return (
    <div className={'pp-writing-column pp-writing-' + language}>
      <span className="pp-mobile-language">{langName[language]}</span>
      <div className="pp-writing-field">
        <span aria-hidden="true" className="pp-field-measure">{(text || placeholder) + '\u200b'}</span>
        <textarea
          aria-label={label}
          data-field={paragraph.id + '-' + language}
          lang={language === 'en' ? 'en' : 'zh-CN'}
          value={text} rows={1} placeholder={placeholder} spellCheck={language === 'en'}
          readOnly={controller.mode === 'review'}
          onCompositionStart={() => { composing.current = true }}
          onCompositionEnd={event => {
            composing.current = false
            controller.edit(paragraph.id, language, event.currentTarget.value)
          }}
          onChange={event => controller.edit(paragraph.id, language, event.target.value, composing.current)}
        />
      </div>
    </div>
  )
}

function ParagraphEditor({ controller: c, paragraph: p, number, onConfigureAI }: ParagraphProps) {
  const t = useLabels()
  const [menu, setMenu] = useState(false)
  const [history, setHistory] = useState(false)
  const [confirmDelete, setConfirmDelete] = useState(false)
  const note = c.notes.get(p.id) ?? ''
  const [editingNote, setEditingNote] = useState(() => Boolean(note))
  const [preferredSource, setPreferredSource] = useState<Language>('en')
  const [completion, setCompletion] = useState('')
  const menuRef = useRef<HTMLDivElement>(null)
  const noteRef = useRef<HTMLTextAreaElement>(null)
  const composing = useRef(false)
  const activity = c.activity[p.id]
  const review = c.mode === 'review'
  const busy = Boolean(activity?.busy)
  const preferred = p.dirty === 'both' ? preferredSource : p.dirty ?? 'en'
  const source = p[preferred].trim() ? preferred : opposite[preferred]
  const canRevise = Boolean(note.trim() && (p.en.trim() || p.zh.trim()) && !busy)

  useEffect(() => {
    if (!menu) return
    const closeOutside = (event: PointerEvent) => {
      if (!menuRef.current?.contains(event.target as Node)) setMenu(false)
    }
    const escape = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        setMenu(false)
        menuRef.current?.querySelector('button')?.focus()
      }
    }
    document.addEventListener('pointerdown', closeOutside)
    document.addEventListener('keydown', escape)
    return () => {
      document.removeEventListener('pointerdown', closeOutside)
      document.removeEventListener('keydown', escape)
    }
  }, [menu])

  function openNote() {
    setEditingNote(true)
    setCompletion('')
    requestAnimationFrame(() => noteRef.current?.focus())
  }

  async function applyNote() {
    if (!canRevise) return
    const applied = await c.revise(p.id, note.trim(), source)
    if (applied) {
      c.changeNote(p.id, '')
      setEditingNote(false)
      setCompletion('已按批注修订')
    }
  }

  async function synchronize(language: Language) {
    if (await c.sync(p.id, language)) setCompletion(language === 'en' ? '中文已同步' : '英文已同步')
  }

  useEffect(() => {
    if (p.dirty) setCompletion('')
  }, [p.dirty])

  const dirtySide = p.dirty === 'both' ? null : p.dirty
  const syncSource = dirtySide && (p[dirtySide].trim() ? dirtySide : opposite[dirtySide])
  const fieldProps = { paragraph: p, number, controller: c }

  return (
    <article id={'paragraph-' + p.id} tabIndex={-1} data-dirty={p.dirty || undefined} className={'pp-paragraph' + (busy ? ' pp-paragraph-busy' : '')} aria-label={'第 ' + number + ' 段'}>
      <div className="pp-pair">
        <div className="pp-row-gutter" ref={menuRef}>
          <button type="button" className={'pp-paragraph-number' + (menu ? ' pp-menu-open' : '')}
            title={'第 ' + number + ' 段操作'} aria-label={'第 ' + number + ' 段操作'} aria-expanded={menu}
            onClick={() => setMenu(!menu)}>
            <span>{pad(number)}</span><Ellipsis size={15} />
          </button>
          {menu && <div className="pp-row-menu">
            <button onClick={() => { setMenu(false); setHistory(true) }}><History size={15} />{t("修订记录", "History")}</button>
            <button onClick={() => { setMenu(false); setConfirmDelete(true) }}><Trash2 size={15} />{t("删除段落", "Delete paragraph")}</button>
          </div>}
        </div>
        <WritingField {...fieldProps} language="en" />
        <WritingField {...fieldProps} language="zh" />
      </div>

      {(p.dirty || busy || (review && !editingNote) || completion) && (
        <div className="pp-row-tools" aria-live="polite">
          {busy ? <span className="pp-pending"><LoaderCircle size={13} className="pp-spin" />{t("AI 正在处理…", "Working…")}</span>
            : p.dirty === 'both' ? <>
              <span>{t("两侧都有修改", "Both sides changed")}</span>
              <button aria-label={t("用英文更新中文", "Update Chinese from English")} disabled={!p.en.trim()} onClick={() => void synchronize('en')}>{t("英文", "English")} <ArrowRight size={12} /> {t("中文", "Chinese")}</button>
              <button aria-label={t("用中文更新英文", "Update English from Chinese")} disabled={!p.zh.trim()} onClick={() => void synchronize('zh')}>{t("中文", "Chinese")} <ArrowRight size={12} /> {t("英文", "English")}</button>
              {p.en.trim() && p.zh.trim() && <button onClick={() => { c.markAligned(p.id); setCompletion('已人工对齐') }}>
                <Check size={13} />{t("标记为已对齐", "Mark as aligned")}</button>}
            </> : dirtySide && syncSource ? <>
              <span className="pp-pending-mark" /> <span>{langName[dirtySide]}{t("已修改", "edited")}</span>
              <button onClick={() => void synchronize(syncSource)}><ArrowRightLeft size={13} />
                {dirtySide === syncSource ? '同步到' + langName[opposite[syncSource]] : '从' + langName[syncSource] + '重新翻译'}</button>
            </> : completion && <span className="pp-done"><Check size={14} />{completion}
              <button onClick={() => setHistory(true)}>{t("查看记录", "View history")}</button></span>}
          {review && !editingNote && !busy && <button className="pp-note-trigger" onClick={openNote}>
            <MessageSquarePlus size={14} />{note.trim() ? t("继续批注", "Continue note") : t("添加批注", "Add note")}</button>}
        </div>
      )}

      {activity?.error && <div className="pp-error" role="alert">
        <span>{activity.error}</span>
        {onConfigureAI && <button onClick={onConfigureAI}>{t("AI 设置", "AI settings")}</button>}
      </div>}

      {review && editingNote && <div className="pp-note">
        <label className="pp-note-label"><MessageSquarePlus size={15} />
          第 {number} 段批注
          <textarea ref={noteRef} value={note} placeholder="例如：保留研究结论，简化英文句式，并同步中文。"
            rows={2} disabled={busy} onChange={event => c.changeNote(p.id, event.target.value)}
            onCompositionStart={() => { composing.current = true }}
            onCompositionEnd={() => { composing.current = false }}
            onKeyDown={event => {
              if (event.key === 'Enter' && (event.ctrlKey || event.metaKey) && !composing.current) {
                event.preventDefault()
                void applyNote()
              }
            }} />
        </label>
        <div className="pp-note-actions">
          {p.dirty === 'both' && <label className="pp-source-choice">{t("参考原文", "Source")}
            <select value={source} onChange={e => setPreferredSource(e.target.value as Language)}>
              <option value="en" disabled={!p.en.trim()}>{t("英文", "English")}</option><option value="zh" disabled={!p.zh.trim()}>{t("中文", "Chinese")}</option>
            </select>
          </label>}
          <button disabled={busy} onClick={() => setEditingNote(false)}>{t("收起", "Hide")}</button>
          <button className="pp-primary" onClick={() => void applyNote()} disabled={!canRevise}>
            <Sparkles size={14} />{t("按批注修订", "Revise with AI")}</button>
        </div>
      </div>}

      {history && <div className="pp-history">
        <div className="pp-panel-heading"><History size={15} />第 {number} 段修订记录
          <button title={t("关闭修订记录", "Close history")} aria-label={t("关闭修订记录", "Close history")} onClick={() => setHistory(false)}><X size={14} /></button>
        </div>
        {!p.history.length && <p>{t("本段暂无可恢复的版本。", "No previous versions yet.")}</p>}
        {p.history.map(revision => <details key={revision.id}>
          <summary><ChevronDown size={14} /><span>{revision.label}</span>
            <time dateTime={new Date(revision.at).toISOString()}>{new Date(revision.at).toLocaleString('zh-CN', { month: 'numeric', day: 'numeric', hour: '2-digit', minute: '2-digit' })}</time>
          </summary>
          <div className="pp-revision-text">
            <TextChange before={revision.en} after={p.en}/>
            <TextChange before={revision.zh} after={p.zh}/>
            {revision.en === p.en && revision.zh === p.zh && <p>双语正文与当前版本相同。</p>}
          </div>
          <button onClick={() => { c.restore(p.id, revision.id); setHistory(false); setCompletion('') }}>
            <RotateCcw size={13} />恢复此版本</button>
        </details>)}
      </div>}

      {confirmDelete && <div className="pp-delete-confirm" role="group" aria-label="确认删除段落">
        <span>删除第 {number} 段的双语正文及修订记录？</span>
        <button autoFocus onClick={() => setConfirmDelete(false)}>保留段落</button>
          <button onClick={() => c.deleteParagraph(p.id)}>确认删除</button>
      </div>}
    </article>
  )
}

export default function Editor({ controller: c, onConfigureAI }: EditorProps) {
  const t = useLabels()
  const paperRef = useRef<HTMLDivElement>(null)
  const index = c.doc.sections.findIndex(section => section.id === c.section.id) + 1
  function newParagraph() {
    const id = c.addParagraph()
    if (c.mode === 'review') c.setMode('manual')
    requestAnimationFrame(() => {
      const fields = paperRef.current?.querySelectorAll<HTMLTextAreaElement>('textarea[data-field]')
      Array.from(fields || []).find(field => field.dataset.field === id + '-en')?.focus()
    })
  }
  return (
    <div className="pp-editor" ref={paperRef}>
      <section className="pp-paper" tabIndex={-1} aria-label={(c.section.titleZh || c.section.titleEn) + '双语编辑区'}>
        <header className="pp-section-heading">
          <div className="pp-section-meta"><span className="pp-section-rule" />第 {pad(index)} 节</div>
          <h2><span lang={c.section.titleEn ? "en" : "zh-CN"}>{c.section.titleEn || c.section.titleZh}</span>{c.section.titleEn && c.section.titleZh && <small>{c.section.titleZh}</small>}</h2>
        </header>
        <div className="pp-language-bar">
          <div><span className="pp-language-mark" aria-hidden="true">En</span>English</div>
          <Link2 className="pp-language-link" size={15} aria-hidden="true" />
          <div><span className="pp-language-mark pp-zh-mark" aria-hidden="true">中</span>{t("中文", "Chinese")}</div>
        </div>
        <div className="pp-paragraph-list">
          {c.section.paragraphs.map((paragraph, i) => <ParagraphEditor key={paragraph.id}
            controller={c} paragraph={paragraph} number={i + 1} onConfigureAI={onConfigureAI} />)}
        </div>
        <div className="pp-paper-end">
          <button className="pp-add" onClick={newParagraph}><Plus size={16} />{t("添加段落", "Add paragraph")}</button>
        </div>
      </section>
    </div>
  )
}
