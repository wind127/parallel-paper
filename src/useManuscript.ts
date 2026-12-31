import { useEffect, useRef, useState } from 'react'
import {
  createDocument, exampleDocument, getParagraph, markdown, markEdited,
  paragraph, parseBackup, replaceParagraph, serializeBackup, uid, withSnapshot,
} from './model'
import type { Language, Manuscript, Mode } from './model'
import { ParagraphRequests } from './requests'

const documentKey = 'parallel-paper.manuscript.v1'
const viewKey = 'parallel-paper.view.v1'
const notesKey = (doc: Manuscript) => 'parallel-paper:notes:' + doc.id
const conflictMessage = '另一标签页已保存不同的稿件。本页的改动保留在内存中，请先导出备份。'
const inaccessibleMessage = '浏览器无法保存稿件，请下载 JSON 备份以保留改动。'
interface Activity { busy: boolean; error?: string }
interface Session {
  doc: Manuscript
  raw: string | null
  sectionId: string
  autoSync: boolean
  saveError: string | null
}

function loadNotes(doc: Manuscript) {
  const notes = new Map<string, string>()
  try {
    const saved = sessionStorage.getItem(notesKey(doc))
    const values = saved === null ? null : JSON.parse(saved)
    for (const section of doc.sections) {
      for (const { id } of section.paragraphs) {
        const text = values === null ? sessionStorage.getItem('parallel-paper:note:' + id) : values[id]
        if (typeof text === 'string' && text) notes.set(id, text)
      }
    }
  } catch { return notes }
  return notes
}

function loadSession(): Session {
  let raw: string | null = null
  let saveError: string | null = null
  let doc: Manuscript | undefined
  try {
    raw = localStorage.getItem(documentKey)
    if (raw !== null) doc = parseBackup(raw)
  } catch {
    saveError = raw === null ? inaccessibleMessage : '原有本地稿件无法读取，已保留原始数据。请导出当前改动作为备份。'
  }
  doc ??= exampleDocument()
  let sectionId = doc.sections.find(s => s.id === 'introduction')?.id ?? doc.sections[0].id
  let autoSync = false
  try {
    const view = JSON.parse(localStorage.getItem(viewKey) ?? '{}')
    if (view.docId === doc.id && doc.sections.some(s => s.id === view.sectionId)) sectionId = view.sectionId
    autoSync = view.autoSync === true
  } catch { /* Preferences can be regenerated from the defaults above. */ }
  return { doc, raw, sectionId, autoSync, saveError }
}

export function useManuscript() {
  const [initial] = useState(loadSession)
  const [doc, setDoc] = useState(initial.doc)
  const current = useRef(doc)
  const [notes, setNotes] = useState(() => loadNotes(initial.doc))
  const activeNotes = useRef(notes)
  const pendingNotes = useRef(false)
  const [noteSaveError, setNoteSaveError] = useState(false)
  const [sectionId, selectSection] = useState(initial.sectionId)
  const section = doc.sections.find(s => s.id === sectionId) ?? doc.sections[0]
  const [mode, setMode] = useState<Mode>('manual')
  const [glossary, setGlossary] = useState('')
  const [autoSync, setAutoSyncState] = useState(initial.autoSync)
  const auto = useRef(autoSync)
  const [saveError, setSaveError] = useState<string | null>(initial.saveError)
  const [saving, setSaving] = useState(false)
  const [activity, setActivity] = useState<Record<string, Activity>>({})
  const baseline = useRef(initial.raw)
  const unreadable = useRef(initial.raw !== null && initial.saveError !== null)
  const pendingSave = useRef(false)
  const saveTimer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined)
  const translateTimers = useRef(new Map<string, ReturnType<typeof setTimeout>>())
  const [requests] = useState(() => new ParagraphRequests())
  const typing = useRef({ id: '', lang: '', at: 0 })

  function writeNotes(silent = false) {
    try {
      sessionStorage.setItem(notesKey(current.current), JSON.stringify(Object.fromEntries(activeNotes.current)))
      pendingNotes.current = false
    } catch { /* Keep the draft in memory and retry before leaving the page. */ }
    if (!silent) setNoteSaveError(pendingNotes.current)
  }

  function saveNotes(next: Map<string, string>, newDocument = false) {
    // A new document with no drafts has nothing to lose. Clearing the last
    // draft in an existing document still needs a successful write.
    pendingNotes.current = !newDocument || next.size > 0
    activeNotes.current = next
    setNotes(next)
    writeNotes()
  }

  function changeNote(id: string, text: string) {
    const next = new Map(activeNotes.current)
    if (text) next.set(id, text)
    else next.delete(id)
    saveNotes(next)
  }

  function flush(silent = false) {
    clearTimeout(saveTimer.current)
    if (pendingNotes.current) writeNotes(silent)
    if (!pendingSave.current) return
    try {
      if (unreadable.current) return
      if (localStorage.getItem(documentKey) !== baseline.current) throw new Error(conflictMessage)
      const raw = JSON.stringify(current.current)
      localStorage.setItem(documentKey, raw)
      pendingSave.current = false
      baseline.current = raw
      if (!silent) setSaveError(null)
    } catch (error) {
      if (!silent) setSaveError(error instanceof Error && error.message === conflictMessage ? conflictMessage : inaccessibleMessage)
    } finally {
      if (!silent) setSaving(false)
    }
  }

  function commit(next: Manuscript) {
    const updated = { ...next, updatedAt: Date.now() }
    current.current = updated
    setDoc(updated)
    pendingSave.current = true
    setSaving(true)
    clearTimeout(saveTimer.current)
    saveTimer.current = setTimeout(flush, 180)
  }

  function status(id: string, value?: Activity) {
    setActivity(previous => {
      if (!value && !previous[id]) return previous
      const next = { ...previous }
      if (value) next[id] = value
      else delete next[id]
      return next
    })
  }

  function cancel(id: string) {
    clearTimeout(translateTimers.current.get(id))
    translateTimers.current.delete(id)
    requests.cancel(id)
    status(id)
  }

  function cancelAll() {
    for (const timer of translateTimers.current.values()) clearTimeout(timer)
    translateTimers.current.clear()
    requests.cancelAll()
    typing.current.id = ''
  }

  useEffect(() => {
    if (baseline.current === null && !initial.saveError && !pendingSave.current) {
      pendingSave.current = true
      flush()
    }
    // Flush the last keystroke when backgrounding, navigating, or reloading.
    const hide = () => flush()
    const visibility = () => { if (document.visibilityState === 'hidden') flush() }
    const beforeUnload = (event: BeforeUnloadEvent) => {
      flush()
      if (pendingSave.current || pendingNotes.current) { event.preventDefault(); event.returnValue = '' }
    }
    const otherTab = (event: StorageEvent) => {
      if (event.key !== documentKey && event.key !== null) return
      if (event.newValue === baseline.current) return
      if (pendingSave.current || pendingNotes.current || activeNotes.current.size || event.newValue === null) {
        setSaveError(conflictMessage)
        return
      }
      try {
        const next = parseBackup(event.newValue)
        cancelAll()
        setActivity({})
        current.current = next
        setDoc(next)
        baseline.current = event.newValue
        unreadable.current = false
        setSaveError(null)
      } catch { setSaveError(conflictMessage) }
    }
    window.addEventListener('pagehide', hide)
    window.addEventListener('beforeunload', beforeUnload)
    document.addEventListener('visibilitychange', visibility)
    window.addEventListener('storage', otherTab)
    return () => {
      flush(true)
      cancelAll()
      window.removeEventListener('pagehide', hide)
      window.removeEventListener('beforeunload', beforeUnload)
      document.removeEventListener('visibilitychange', visibility)
      window.removeEventListener('storage', otherTab)
    }
  }, [])

  useEffect(() => {
    try {
      localStorage.setItem(viewKey, JSON.stringify({ docId: doc.id, sectionId: section.id, autoSync }))
    } catch { /* Report document write failures through saveError. */ }
  }, [doc.id, section.id, autoSync])

  async function assist(id: string, mode: 'auto' | 'translate' | 'revise', requested?: Language, instruction = '') {
    const action = mode === 'auto' ? 'translate' : mode
    const original = getParagraph(current.current, id)
    if (!original) return false
    cancel(id)
    if (original.dirty === 'both' && !requested && action === 'translate') {
      status(id, { busy: false, error: '两种语言都已修改，请先选择要保留的原文。' })
      return false
    }
    const source = requested ?? (original.dirty === 'zh' || !original.en.trim() ? 'zh' : 'en')
    const target = source === 'en' ? 'zh' : 'en'
    if (action === 'translate' && !original[source].trim()) {
      status(id, { busy: false, error: '原文为空，请补写原文，或选择另一种语言作为原文。' })
      return false
    }
    if (action === 'revise' && (!instruction.trim() || !(original.en.trim() || original.zh.trim()))) {
      status(id, { busy: false, error: '请先填写段落正文和批注。' })
      return false
    }
    const signal = requests.start(id, mode === 'auto')
    status(id, { busy: true })
    try {
      const response = await fetch('/api/assist', {
        method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ action, source, en: original.en, zh: original.zh, instruction: instruction.trim() }),
        signal,
      })
      const result = await response.json().catch(() => null)
      if (!response.ok) throw new Error(typeof result?.error === 'string' ? result.error : '请求失败，请检查 AI 设置后重试。')
      if (typeof result?.en !== 'string' || typeof result.zh !== 'string' ||
          !result[target].trim() || (action === 'revise' && !result[source].trim())) {
        throw new Error('AI 返回的双语段落不完整，原文已保留。')
      }
      if (signal.aborted || getParagraph(current.current, id) !== original) return false
      typing.current.id = ''
      const label = action === 'translate' ? '同步前' : '批注修改前 · ' + instruction.trim().slice(0, 120)
      commit(replaceParagraph(current.current, id, p => ({
        ...withSnapshot(p, label),
        ...(action === 'translate' ? { [target]: result[target] } : { en: result.en, zh: result.zh }),
        dirty: null,
      })))
      status(id)
      return true
    } catch (error) {
      if (!signal.aborted) {
        status(id, { busy: false, error: error instanceof Error ? error.message : '连接失败，请稍后重试。' })
      }
      return false
    } finally {
      requests.finish(id, signal)
    }
  }

  function scheduleTranslation(id: string, lang: Language) {
    clearTimeout(translateTimers.current.get(id))
    translateTimers.current.set(id, setTimeout(() => void assist(id, 'auto', lang), 1400))
  }

  function edit(id: string, lang: Language, text: string, composing = false) {
    const p = getParagraph(current.current, id)
    if (!p) return
    if (p[lang] === text) {
      if (!composing && auto.current && p.dirty === lang && text.trim()) scheduleTranslation(id, lang)
      return
    }
    cancel(id)
    const at = Date.now()
    const newGroup = typing.current.id !== id || typing.current.lang !== lang || at - typing.current.at > 2500
    typing.current = { id, lang, at }
    const other = lang === 'en' ? 'zh' : 'en'
    const dirty = !text.trim() && !p[other].trim() ? null : markEdited(p.dirty, lang)
    commit(replaceParagraph(current.current, id, before => ({
      ...(newGroup ? withSnapshot(before, '手动编辑前') : before), [lang]: text, dirty,
    })))
    if (!composing && auto.current && dirty !== 'both' && text.trim()) scheduleTranslation(id, lang)
  }

  function setAutoSync(enabled: boolean) {
    auto.current = enabled
    setAutoSyncState(enabled)
    if (!enabled) {
      for (const timer of translateTimers.current.values()) clearTimeout(timer)
      translateTimers.current.clear()
      for (const id of requests.cancelAutomatic()) status(id)
    }
  }

  function restore(id: string, revisionId: string) {
    const p = getParagraph(current.current, id)
    const previous = p?.history.find(r => r.id === revisionId)
    if (!p || !previous) return
    cancel(id)
    typing.current.id = ''
    commit(replaceParagraph(current.current, id, before => ({
      ...withSnapshot(before, '恢复版本前'), en: previous.en, zh: previous.zh, dirty: previous.dirty,
    })))
  }

  function markAligned(id: string) {
    const p = getParagraph(current.current, id)
    if (!p?.dirty || !p.en.trim() || !p.zh.trim()) return
    cancel(id)
    typing.current.id = ''
    commit(replaceParagraph(current.current, id, before => ({
      ...withSnapshot(before, '人工对齐前'), dirty: null,
    })))
  }

  function addParagraph() {
    const added = paragraph()
    const draft = current.current
    commit({ ...draft, sections: draft.sections.map(s => s.id === section.id ? { ...s, paragraphs: [...s.paragraphs, added] } : s) })
    return added.id
  }

  function deleteParagraph(id: string) {
    cancel(id)
    if (activeNotes.current.has(id)) changeNote(id, '')
    const draft = current.current
    commit({ ...draft, sections: draft.sections.map(s => ({ ...s, paragraphs: s.paragraphs.filter(p => p.id !== id) })) })
  }

  function addSection(titleEn: string, titleZh: string) {
    const added = { id: uid(), titleEn: titleEn.trim() || 'Untitled', titleZh: titleZh.trim() || '新章节', paragraphs: [paragraph()] }
    const draft = current.current
    commit({ ...draft, sections: [...draft.sections, added] })
    selectSection(added.id)
    return added.id
  }

  function renameSection(id: string, titleEn: string, titleZh: string) {
    const draft = current.current
    commit({ ...draft, sections: draft.sections.map(s => s.id === id ? { ...s, titleEn: titleEn.trim() || s.titleEn, titleZh: titleZh.trim() || s.titleZh } : s) })
  }

  function deleteSection(id: string) {
    const draft = current.current
    const removing = draft.sections.find(s => s.id === id)
    if (!removing || draft.sections.length === 1) return
    const remaining = new Map(activeNotes.current)
    for (const p of removing.paragraphs) {
      cancel(p.id)
      remaining.delete(p.id)
    }
    if (remaining.size !== activeNotes.current.size) saveNotes(remaining)
    const sections = draft.sections.filter(s => s.id !== id)
    if (section.id === id) selectSection(sections[0].id)
    commit({ ...draft, sections })
  }

  function replaceDocument(next: Manuscript, drafts = new Map<string, string>()) {
    if (unreadable.current) throw new Error('原稿无法读取，请先保留原始数据。')
    if (localStorage.getItem(documentKey) !== baseline.current) throw new Error(conflictMessage)
    cancelAll()
    setActivity({})
    commit(next)
    saveNotes(drafts, true)
    setGlossary('')
    const annotated = next.sections.find(section => section.paragraphs.some(item => drafts.has(item.id)))
    selectSection(annotated?.id ?? next.sections[0].id)
    setMode(annotated ? 'review' : 'manual')
  }

  return {
    doc, section, selectSection, mode, setMode, activity, saveError, saving, autoSync, setAutoSync,
    glossary, setGlossary,
    notes, changeNote, noteSaveError,
    edit, restore, markAligned, addParagraph, deleteParagraph, addSection, renameSection, deleteSection,
    sync: (id: string, source?: Language) => assist(id, 'translate', source),
    revise: (id: string, instruction: string, source?: Language) => assist(id, 'revise', source, instruction),
    renameDocument: (title: string) => commit({ ...current.current, title: title.trim() || '未命名论文' }),
    newDocument: (title: string) => replaceDocument(createDocument(title)),
    importBackup: (imported: Manuscript, drafts?: Map<string, string>) => replaceDocument({ ...imported, id: uid() }, drafts),
    exportBackup: (includeNotes = false) => serializeBackup(current.current, includeNotes ? activeNotes.current : undefined),
    exportMarkdown: (lang: Language | 'both') => markdown(current.current, lang),
  }
}

export type ManuscriptController = ReturnType<typeof useManuscript>
