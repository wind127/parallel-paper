import { useEffect, useRef, useState } from 'react'
import type { FormEvent, ReactNode } from 'react'
import { ArrowDownToLine, Check, FileText, FileArchive, Languages, X } from 'lucide-react'
import type { ManuscriptController } from './useManuscript'
import { importProse, readBackupFile } from './model'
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
  const ref = useRef<HTMLDialogElement>(null)
  useEffect(() => { const d = ref.current!; d.showModal(); return () => d.close() }, [])
  return <dialog className="modal" ref={ref} aria-labelledby="dialog-title" onCancel={e => { e.preventDefault(); close() }}
    onClick={e => { if (e.target === ref.current) { const b = ref.current!.getBoundingClientRect(); if (e.clientX < b.left || e.clientX > b.right || e.clientY < b.top || e.clientY > b.bottom) close() } }}>
    <div className="modal-head"><h2 id="dialog-title">{title}</h2><button className="icon-btn" onClick={close} aria-label="关闭"><X size={18}/></button></div>
    {children}
  </dialog>
}

const titles = { settings: 'AI 模型设置', export: '导出文稿', new: '新建文稿', import: '导入文稿', rename: '文稿名称', section: '添加章节', 'edit-section': '编辑章节' }
type Props = { name: DialogName; c: ManuscriptController; ai: AIStatus; setAI: (s: AIStatus) => void; close: () => void; notify: (text: string) => void }

export function Dialogs({ name, c, ai, setAI, close, notify }: Props) {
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
      {name === 'export' ? '完整备份' : '当前文稿副本'}包含批注草稿（{c.notes.size} 条）</label>
    <p>批注将以明文保存在 JSON 中。Markdown 始终不含批注。</p>
  </div>
  async function submit(e: FormEvent) {
    e.preventDefault()
    if (busy) return
    setBusy(true); setError('')
    try {
      if (name === 'settings') {
        const res = await fetch('/api/settings', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ baseURL, model, apiKey }) })
        const data = await res.json()
        if (!res.ok) throw Error(data.error || '设置未能保存。')
        setAI(data)
        notify('模型设置已保存')
      } else if (name === 'import') {
        if (!file || !/\.(md|markdown|txt|json)$/i.test(file.name)) throw Error('请选择 Markdown、纯文本或 JSON 文稿备份。')
        const raw = await file.text()
        const imported = /\.json$/i.test(file.name) ? readBackupFile(raw) : { doc: importProse(raw, source, file.name), notes: new Map<string, string>() }
        backup()
        c.importBackup(imported.doc, imported.notes)
        notify(imported.notes.size ? '已恢复文稿和 ' + imported.notes.size + ' 条批注草稿' : '已导入文稿')
      } else if (name === 'new') {
        backup(); c.newDocument(title); notify('已新建文稿')
      } else if (name === 'rename') c.renameDocument(title)
      else if (name === 'section') c.addSection(title, zh)
      else if (name === 'edit-section') c.renameSection(c.section.id, title, zh)
      close()
    } catch (err) { setError(err instanceof Error ? err.message : '操作失败，请重试。') }
    finally { setBusy(false) }
  }
  if (name === 'checks') return <Modal title="术语与版本核对" close={close}><CheckPanel c={c} close={close}/></Modal>
  if (name === 'export') return <Modal title={titles[name]} close={close}>
    <p className="dialog-intro">选择正文语言，或保存包含段落修订记录的完整备份。</p>
    {([['both','中英对照','Markdown',Languages],['en','英文稿','Markdown',FileText],['zh','中文稿','Markdown',FileText],['backup','完整备份','JSON',FileArchive]] as const).map(([key,label,format,Icon]) =>
      <button key={key} className="export-choice" onClick={() => {
        if (key === 'backup') backup()
        else download(c.doc.title + '-' + key + '.md', c.exportMarkdown(key), 'text/markdown;charset=utf-8')
        notify('已导出' + label); close()
      }}><Icon size={19}/><span>{label}</span><small>{format}</small><ArrowDownToLine size={15}/></button>)}
    {noteOption}
  </Modal>
  return <Modal title={titles[name]} close={close}><form onSubmit={submit}>
    {name === 'settings' ? <>
      <p className="dialog-intro">同步或按批注修订时，会将当前段落的中英文及批注发送给所选模型。支持兼容 Chat Completions 的服务。</p>
      <label>服务地址<input type="url" required value={baseURL} onChange={e => setUrl(e.target.value)}/></label>
      <label>模型名称<input required value={model} onChange={e => setModel(e.target.value)}/></label>
      <label>API 密钥<input autoComplete="off" type="password" value={apiKey} placeholder={ai.hasApiKey ? '留空以沿用同一服务的密钥' : '本机免密模型可留空'} onChange={e => setKey(e.target.value)}/></label>
      <p className="form-note">这里的设置在本次服务运行期间有效。长期配置可写入项目的 .env 文件。</p>
    </> : name === 'import' ? <><p className="dialog-intro">可导入单语 Markdown 或纯文本草稿，也可恢复 JSON 备份。导入前会先下载当前文稿的副本。</p>
      <label>文稿文件<input type="file" accept=".md,.markdown,.txt,.json" required onChange={e => setFile(e.target.files?.[0])}/></label>
      {file && !/\.json$/i.test(file.name) && <label>原文语言<select value={source} onChange={e => setSource(e.target.value as Language)}><option value="en">英文</option><option value="zh">中文</option></select></label>}</> : <>
      {name === 'new' && <p className="dialog-intro">开始写作前，将先下载当前文稿的 JSON 副本。</p>}
      <label>{name.includes('section') ? '英文节名' : '文稿名称'}<input autoFocus required maxLength={300} value={title} onChange={e => setTitle(e.target.value)}/></label>
      {name.includes('section') && <label>中文节名<input required maxLength={300} value={zh} onChange={e => setZh(e.target.value)}/></label>}
    </>}
    {(name === 'new' || name === 'import' || remove) && noteOption}
    {error && <p className="form-error" role="alert">{error}</p>}
    <div className="modal-actions">
      {name === 'edit-section' && c.doc.sections.length > 1 && <button type="button" className="text-danger" onClick={() => setRemove(!remove)}>删除章节</button>}
      <button type="button" className="button" onClick={close}>取消</button>
      <button type="submit" className="button primary" disabled={busy}><Check size={15}/>{busy ? '处理中…' : name === 'new' ? '创建' : name === 'import' ? '打开' : '保存'}</button>
    </div>
    {remove && <div className="delete-section"><p>删除「{c.section.titleZh}」及其中全部段落？</p><button type="button" className="button" onClick={() => { backup(); c.deleteSection(c.section.id); close(); notify('已备份文稿并删除章节') }}>备份并删除</button></div>}
  </form></Modal>
}
