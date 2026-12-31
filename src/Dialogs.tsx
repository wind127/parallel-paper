import { useLabels } from "./interfaceLanguage"
import { useEffect, useRef, useState } from 'react'
import type { FormEvent, ReactNode } from 'react'
import { ArrowDownToLine, Check, FileText, FileArchive, Languages, X } from 'lucide-react'
import type { ManuscriptController } from './useManuscript'
import { importProse, readBackupFile, readManuscriptText } from './model'
import type { Language } from './model'
import { CheckPanel } from './CheckPanel'

export type DialogName = 'settings' | 'export' | 'new' | 'import' | 'rename' | 'section' | 'edit-section' | 'checks'
export type AIStatus = { configured: boolean; model: string; baseURL: string; hasApiKey: boolean }
export const defaultAI: AIStatus = { configured: false, model: 'gpt-4o-mini', baseURL: 'https://api.openai.com/v1', hasApiKey: false }

function download(filename: string, content: string, mime: string) {
  const url = URL.createObjectURL(new Blob([content], { type: mime }))
  const a = document.createElement('a')
  a.href = url
  a.download = filename.replace(/[<>:"/\\|?*\x00-\x1F]/g, '_')
  document.body.appendChild(a)
  a.click()
  a.remove()
  setTimeout(() => URL.revokeObjectURL(url), 1000)
}

function Modal({ title, close, children }: { title: string; close: () => void; children: ReactNode }) {
  const t = useLabels()
  const ref = useRef<HTMLDialogElement>(null)
  useEffect(() => { const d = ref.current!; d.showModal(); return () => d.close() }, [])
  return <dialog className="modal" ref={ref} aria-labelledby="dialog-title" onCancel={e => { e.preventDefault(); close() }}
    onClick={e => { if (e.target === ref.current) { const b = ref.current!.getBoundingClientRect(); if (e.clientX < b.left || e.clientX > b.right || e.clientY < b.top || e.clientY > b.bottom) close() } }}>
    <div className="modal-head"><h2 id="dialog-title">{title}</h2><button className="icon-btn" onClick={close} aria-label={t("关闭", "Close")}><X size={18}/></button></div>
    {children}
  </dialog>
}

const englishTitles = { settings: "AI settings", export: "Export", new: "New manuscript", import: "Import manuscript", rename: "Manuscript title", section: "Add section", "edit-section": "Edit section" }
const titles = { settings: 'AI 模型设置', export: '导出文稿', new: '新建文稿', import: '导入文稿', rename: '文稿名称', section: '添加章节', 'edit-section': '编辑章节' }
type Props = { name: DialogName; c: ManuscriptController; ai: AIStatus; setAI: (s: AIStatus) => void; close: () => void; notify: (text: string) => void }

export function Dialogs({ name, c, ai, setAI, close, notify }: Props) {
  const t = useLabels()
  const [title, setTitle] = useState(name === 'rename' ? c.doc.title : name === 'edit-section' ? c.section.titleEn : '')
  const [zh, setZh] = useState(name === 'edit-section' ? c.section.titleZh : '')
  const [baseURL, setUrl] = useState(ai.baseURL)
  const [model, setModel] = useState(ai.model)
  const [apiKey, setKey] = useState('')
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)
  const [remove, setRemove] = useState(false)
  const [file, setFile] = useState<File>()
  const [source, setSource] = useState<Language>('en')
  const [includeNotes, setIncludeNotes] = useState(false)
  const backup = () => download(c.doc.title + (includeNotes ? '.notes.parallel.json' : '.parallel.json'), c.exportBackup(includeNotes), 'application/json')
  const noteOption = c.notes.size > 0 && <div className="backup-notes">
    <label><input type="checkbox" checked={includeNotes} onChange={event => setIncludeNotes(event.target.checked)}/>
      {name === 'export' ? t("完整备份", "Full backup") : t("当前文稿副本", "Current draft")}{t("包含批注草稿（", " with draft notes (")}{c.notes.size} {t("条）", ")")}</label>
    <p>{t("批注将以明文保存在 JSON 中。Markdown 始终不含批注。", "JSON stores notes in plain text. Markdown never includes notes.")}</p>
  </div>
  async function submit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault()
    if (busy) return
    const form = e.currentTarget
    setBusy(true); setError('')
    try {
      if (name === 'settings') {
        const res = await fetch('/api/settings', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ baseURL, model, apiKey }) })
        const data = await res.json()
        if (!res.ok) throw Error(data.error || '设置未能保存。')
        setAI(data)
        notify(t("模型设置已保存", "Model settings saved"))
      } else if (name === 'import') {
        if (!file || !/\.(md|markdown|txt|json)$/i.test(file.name)) throw Error('请选择 Markdown、纯文本或 JSON 文稿备份。')
        const raw = await readManuscriptText(file, t('请使用 UTF-8 编码的文件，当前文稿已保留。', 'Choose a UTF-8 file. Your manuscript is unchanged.'))
        if (!form.isConnected) return
        const imported = /\.json$/i.test(file.name) ? readBackupFile(raw) : { doc: importProse(raw, source, file.name), notes: new Map<string, string>() }
        backup()
        c.importBackup(imported.doc, imported.notes)
        notify(imported.notes.size ? '已恢复文稿和 ' + imported.notes.size + ' 条批注草稿' : t("已导入文稿", "Manuscript imported"))
      } else if (name === 'new') {
        backup(); c.newDocument(title); notify(t("已新建文稿", "Manuscript created"))
      } else if (name === 'rename') c.renameDocument(title)
      else if (name === 'section') c.addSection(title, zh)
      else if (name === 'edit-section') c.renameSection(c.section.id, title, zh)
      close()
    } catch (err) { setError(err instanceof Error ? err.message : '操作失败，请重试。') }
    finally { setBusy(false) }
  }
  if (name === 'checks') return <Modal title={t("术语与版本核对", "Manuscript checks")} close={close}><CheckPanel c={c} close={close}/></Modal>
  if (name === 'export') return <Modal title={t(titles[name], englishTitles[name])} close={close}>
    <p className="dialog-intro">{t("选择正文语言，或保存包含段落修订记录的完整备份。", "Choose a manuscript language, or back up both drafts with paragraph history.")}</p>
    {([['both',t("中英对照", "Side by side"),'Markdown',Languages],['en',t("英文稿", "English draft"),'Markdown',FileText],['zh',t("中文稿", "Chinese draft"),'Markdown',FileText],['backup',t("完整备份", "Full backup"),'JSON',FileArchive]] as const).map(([key,label,format,Icon]) =>
      <button key={key} className="export-choice" onClick={() => {
        if (key === 'backup') backup()
        else download(c.doc.title + '-' + key + '.md', c.exportMarkdown(key), 'text/markdown;charset=utf-8')
        notify(t('已导出','Exported ') + label); close()
      }}><Icon size={19}/><span>{label}</span><small>{format}</small><ArrowDownToLine size={15}/></button>)}
    {noteOption}
  </Modal>
  return <Modal title={t(titles[name], englishTitles[name])} close={close}><form onSubmit={submit}>
    {name === 'settings' ? <>
      <p className="dialog-intro">{t("同步或按批注修订时，会将当前段落的中英文及批注发送给所选模型。支持兼容 Chat Completions 的服务。", "Sync and AI revisions send the current paragraph in both languages and relevant notes to the selected model. Use a Chat Completions compatible service.")}</p>
      <label>{t("服务地址", "Service URL")}<input type="url" required value={baseURL} onChange={e => setUrl(e.target.value)}/></label>
      <label>{t("模型名称", "Model name")}<input required value={model} onChange={e => setModel(e.target.value)}/></label>
      <label>{t("API 密钥", "API key")}<input autoComplete="off" type="password" value={apiKey} placeholder={ai.hasApiKey ? t("留空以沿用同一服务的密钥", "Leave blank to reuse this service’s key") : t("本机免密模型可留空", "Optional for a local service without authentication")} onChange={e => setKey(e.target.value)}/></label>
      <p className="form-note">{t("这里的设置在本次服务运行期间有效。长期配置可写入项目的 .env 文件。", "Settings last until the server stops. Use the project .env file to persist them.")}</p>
    </> : name === 'import' ? <><p className="dialog-intro">{t("可导入单语 Markdown 或纯文本草稿，也可恢复 JSON 备份。导入前会先下载当前文稿的副本。", "Import Markdown or plain text in one language, or restore JSON. A copy of your current draft downloads first.")}</p>
      <label>{t("文稿文件", "Manuscript file")}<input type="file" accept=".md,.markdown,.txt,.json" required disabled={busy} onChange={e => setFile(e.target.files?.[0])}/></label>
      {file && !/\.json$/i.test(file.name) && <label>{t("原文语言", "Source language")}<select value={source} onChange={e => setSource(e.target.value as Language)}><option value="en">{t("英文", "English")}</option><option value="zh">{t("中文", "Chinese")}</option></select></label>}</> : <>
      {name === 'new' && <p className="dialog-intro">{t("开始写作前，将先下载当前文稿的 JSON 副本。", "A JSON copy of the current manuscript downloads first.")}</p>}
      <label>{name.includes('section') ? t("英文节名", "English section title") : t("文稿名称", "Manuscript title")}<input autoFocus required maxLength={300} value={title} onChange={e => setTitle(e.target.value)}/></label>
      {name.includes('section') && <label>{t("中文节名", "Chinese section title")}<input required maxLength={300} value={zh} onChange={e => setZh(e.target.value)}/></label>}
    </>}
    {(name === 'new' || name === 'import' || remove) && noteOption}
    {error && <p className="form-error" role="alert">{error}</p>}
    <div className="modal-actions">
      {name === 'edit-section' && c.doc.sections.length > 1 && <button type="button" className="text-danger" onClick={() => setRemove(!remove)}>{t("删除章节", "Delete section")}</button>}
      <button type="button" className="button" onClick={close}>{t("取消", "Cancel")}</button>
      <button type="submit" className="button primary" disabled={busy}><Check size={15}/>{busy ? t("处理中…", "Working…") : name === 'new' ? t("创建", "Create") : name === 'import' ? t("打开", "Open") : t("保存", "Save")}</button>
    </div>
    {remove && <div className="delete-section"><p>删除「{c.section.titleZh}」及其中全部段落？</p><button type="button" className="button" onClick={() => { backup(); c.deleteSection(c.section.id); close(); notify('已备份文稿并删除章节') }}>{t("备份并删除", "Back up and delete")}</button></div>}
  </form></Modal>
}
