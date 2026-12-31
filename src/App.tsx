import { InterfaceLanguage, useInterfaceLanguage } from "./interfaceLanguage"
import { useEffect, useRef, useState } from 'react'
import { AppWindow, ArrowDownToLine, ArrowLeftRight, BookMarked, BookOpen, Check, ChevronDown, ChevronRight, CircleHelp, Ellipsis, FilePlus2, FileText, FolderOpen, Layers, ListTree, Menu, MessageSquareText, PanelLeftOpen, Pencil, Plus, Scan, Settings2, X } from 'lucide-react'
import Editor from './Editor'
import { defaultAI, Dialogs } from './Dialogs'
import type { AIStatus, DialogName } from './Dialogs'
import { useManuscript } from './useManuscript'

// A section through a tree trunk, drawn like a field notebook cover.
function GrowthRings() {
  const ref = useRef<HTMLCanvasElement>(null)
  useEffect(() => {
    const ctx = ref.current?.getContext('2d')
    if (!ctx) return
    ctx.clearRect(0, 0, 420, 340)
    for (let r = 3; r < 160; r += 3.5) {
      ctx.beginPath()
      for (let i = 0; i <= 360; i++) {
        const a = i * Math.PI / 180
        const radius = r * (1 + .08 * Math.sin(a * 3 + r * .007) + .035 * Math.sin(7 * a + r * .012)) + Math.sin(a * 16 + r * .09) * r * .009
        const x = 232 + Math.cos(a) * radius * 1.35
        const y = 244 + Math.sin(a) * radius
        if (i === 0) ctx.moveTo(x,y)
        else ctx.lineTo(x,y)
      }
      ctx.closePath()
      ctx.strokeStyle = r % 2 < 1 ? 'rgba(218, 230, 250, 0.34)' : 'rgba(176, 198, 236, 0.22)'
      ctx.lineWidth = 1.05
      ctx.stroke()
    }
  }, [])
  return <canvas ref={ref} width="420" height="340" aria-hidden="true"/>
}

export default function App() {
  const { t, toggle, english } = useInterfaceLanguage()
  const c = useManuscript()
  const [ai, setAI] = useState<AIStatus>(defaultAI)
  const [dialog, setDialog] = useState<DialogName | null>(null)
  const [enableAfterSetup, setEnableAfterSetup] = useState(false)
  const [focus, setFocus] = useState(false)
  const [drawer, setDrawer] = useState(false)
  const [toast, setToast] = useState('')
  const [docMenu, setDocMenu] = useState(false)
  const [help, setHelp] = useState(false)
  const menuRef = useRef<HTMLDivElement>(null)
  const mainRef = useRef<HTMLElement>(null)
  useEffect(() => {
    fetch('/api/status').then(r => { if (!r.ok) throw Error(); return r.json() }).then(setAI).catch(() => {})
  }, [])
  useEffect(() => {
    if (!toast) return
    const timer = setTimeout(() => setToast(''), 2800)
    return () => clearTimeout(timer)
  }, [toast])
  useEffect(() => {
    mainRef.current?.scrollTo(0, 0)
  }, [c.section.id])
  useEffect(() => {
    const outside = (e: PointerEvent) => { if (!menuRef.current?.contains(e.target as Node)) setDocMenu(false) }
    const escape = (e: KeyboardEvent) => { if (e.key === 'Escape') { setDrawer(false); setDocMenu(false); setHelp(false) } }
    document.addEventListener('pointerdown', outside)
    document.addEventListener('keydown', escape)
    return () => { document.removeEventListener('pointerdown', outside); document.removeEventListener('keydown', escape) }
  }, [])
  function open(name: DialogName) { setDocMenu(false); setDrawer(false); setDialog(name) }
  const words = c.section.paragraphs.reduce((n,p) => n + (p.en.trim().match(/\S+/g)?.length || 0), 0)
  const chars = c.section.paragraphs.reduce((n,p) => n + (p.zh.match(/\p{Script=Han}/gu)?.length || 0), 0)
  const aligned = c.section.paragraphs.filter(p => !p.dirty && p.en.trim() && p.zh.trim()).length
  return <InterfaceLanguage.Provider value={t}><div className={'workspace' + (focus ? ' focus-mode' : '')}>
    <header className="masthead">
      <div className="brand"><button className="icon-btn mobile-only" aria-label={t("打开论文目录", "Open outline")} onClick={() => setDrawer(true)}><Menu size={19}/></button><img src="/icon.svg" alt="" width="34" height="34"/><span>Parallel Paper</span></div>
      <div className="top-right"><div className="breadcrumb"><AppWindow size={16}/><span>{t("工作空间", "Workspace")}</span><ChevronRight size={13}/><strong>{t("论文编辑器", "Manuscript editor")}</strong></div>
        <div className="top-actions"><button className="button language" onClick={toggle} lang={english ? "zh-CN" : "en"}>{english ? "中文" : "EN"}</button><button className="focus-button" aria-label={focus ? t("退出专注", "Exit focus") : t("专注模式", "Focus")} aria-pressed={focus} onClick={() => setFocus(!focus)}>{focus ? <PanelLeftOpen size={16}/> : <Scan size={16}/>}<span>{focus ? t("退出专注", "Exit focus") : t("专注模式", "Focus")}</span></button><button className="button primary" onClick={() => open('export')}><ArrowDownToLine size={16}/>{t("导出文稿", "Export")}</button></div>
      </div>
    </header>
    {drawer && <button className="scrim" onClick={() => setDrawer(false)} aria-label={t("收起目录", "Hide outline")}/>}
    <aside className={'sidebar' + (drawer ? ' drawer-open' : '')} aria-label={t("论文目录与设置", "Outline and settings")}>
      <div className="sidebar-scroll">
        <div className="side-caption"><span>{t("当前文稿", "Manuscript")}</span><button className="icon-btn mobile-only" onClick={() => setDrawer(false)} aria-label={t("关闭目录", "Close outline")}><X size={16}/></button></div>
        <div className="doc-holder" ref={menuRef}>
          <button className="book-cover" aria-expanded={docMenu} aria-label={t("当前文稿操作", "Manuscript actions")} onClick={() => setDocMenu(!docMenu)}>
            <GrowthRings/><span className="cover-top"><BookMarked size={18}/><Ellipsis size={18}/></span>
            <strong>{c.doc.title}</strong><span className="cover-bottom">{t("论文手稿", "Manuscript")}<ChevronDown size={12}/></span>
          </button>
          {docMenu && <div className="doc-menu">{([['rename',t("重命名文稿", "Rename manuscript"),Pencil],['new',t("新建文稿", "New manuscript"),FilePlus2],['import',t("导入文稿", "Import manuscript"),FolderOpen],['checks',t("术语与版本核对", "Manuscript checks"),BookOpen]] as const).map(([key,label,Icon]) => <button key={key} onClick={() => open(key)}><Icon size={15}/>{label}</button>)}</div>}
        </div>
        <div className="side-caption outline-title"><span><ListTree size={15}/>{t("论文目录", "Outline")}</span><button className="icon-btn" title={t("添加章节", "Add section")} aria-label={t("添加章节", "Add section")} onClick={() => open('section')}><Plus size={17}/></button></div>
        <nav className="sections">{c.doc.sections.map((s,i) => <button key={s.id} aria-current={c.section.id === s.id ? 'page' : undefined}
          onClick={() => { c.selectSection(s.id); setDrawer(false) }}><span className="sec-index">{String(i+1).padStart(2,'0')}</span><span className="sec-name">{s.titleEn || s.titleZh}</span><span className="sec-zh">{s.titleEn && s.titleZh}</span></button>)}</nav>
      </div>
      <div className="sidebar-base"><button onClick={() => open('settings')} className="settings-link"><span className="settings-icon"><Settings2 size={18}/></span><span>{t("AI 模型设置", "AI settings")}<small><i className={ai.configured ? 'dot ready' : 'dot'}/>{ai.configured ? ai.model : t("尚未配置", "Not configured")}</small></span><ChevronRight size={15}/></button></div>
    </aside>
    <main ref={mainRef} className="desk"><div className="desk-inner">
      <div className="desk-heading"><div><h1>{t("写作工作台", "Editor")}</h1></div>
        <div className={'saved' + (c.saveError ? ' warning' : '')}><i className="dot ready"/>{c.saveError ? t("本地保存异常", "Save failed") : c.saving ? t("正在保存", "Saving") : t("已保存到本机", "Saved locally")}</div>
      </div>
      {c.saveError && <div role="alert" className="save-error">{c.saveError}<button onClick={() => open('export')}>{t("导出备份", "Back up")}</button></div>}
      {c.noteSaveError && <div role="alert" className="save-error">
        {c.notes.size > 0
          ? t("批注仅在内存中，请勾选「包含批注草稿」导出备份。", "Notes are in memory only. Include drafts when exporting a backup.")
          : t("无法保存批注清除操作，刷新后旧批注可能重新出现。", "Could not save the removal of draft notes. They may reappear after reload.")}
        <button onClick={() => open('export')}>{t("导出备份", "Back up")}</button>
      </div>}
      <div className="writing-tools"><div className="modes" role="group" aria-label={t("写作模式", "Editing mode")}>
        <button aria-pressed={c.mode === 'manual'} onClick={() => c.setMode('manual')}><Pencil size={15}/>{t("手动编辑", "Edit")}</button>
        <button aria-pressed={c.mode === 'review'} onClick={() => c.setMode('review')}><MessageSquareText size={16}/>{t("AI 批注", "AI notes")}</button>
      </div><button className="sync-switch" role="switch" aria-checked={c.autoSync} onClick={() => {
        if (!c.autoSync && !ai.configured) { setEnableAfterSetup(true); open('settings'); return }
        c.setAutoSync(!c.autoSync)
      }} title={t("暂停输入后，将编辑中的段落翻译到另一栏", "Send both versions of this paragraph to the selected model to translate after you stop typing")}><ArrowLeftRight size={15}/><span>{t("自动同步", "Auto-sync")}</span><i/></button></div>
      <Editor key={c.doc.id} controller={c} onConfigureAI={() => open('settings')}/>
      <div className="paper-stats"><span><Layers size={14}/>{c.section.paragraphs.length} {t('段','paragraphs')}<span className="stat-sep">/</span>{words} {t('英文词','words')}<span className="stat-sep">/</span>{chars} {t('汉字','Han characters')}</span>
        <button onClick={() => open('edit-section')}><Pencil size={13}/>{t("编辑节名", "Edit title")}</button></div>
    </div></main>
    <footer className="statusbar"><span><BookOpen size={13}/>{t("本地工作区", "Local workspace")}</span><span className="status-section"><FileText size={13}/>{c.section.titleEn || c.section.titleZh}</span><span className="alignment"><ArrowLeftRight size={13}/>{t('本节已对齐','Aligned')} {aligned} / {c.section.paragraphs.length}{t(' 段','')}</span><button className="help-btn" onClick={() => setHelp(!help)} aria-expanded={help}><CircleHelp size={14}/>{t("写作帮助", "Help")}</button></footer>
    {help && <div className="help-pop"><button className="icon-btn" aria-label={t("关闭帮助", "Close help")} onClick={() => setHelp(false)}><X size={15}/></button><strong>{t("怎样同步一段话？", "How do I sync a paragraph?")}</strong><p>{t("在任一侧修改段落，再点击段落下方的同步按钮。配置 AI 后也可开启自动同步。", "Edit either side, then click Sync below the paragraph. Configure a model to enable automatic sync.")}</p><p>{t("切换到「AI 批注」，给一段文字留下修改意见。修订后可从段号菜单恢复旧版。", "Use AI notes to request revisions. Restore an earlier version from the paragraph number menu.")}</p></div>}
    {dialog && <Dialogs key={dialog} name={dialog} c={c} ai={ai} setAI={s => {
      setAI(s)
      if (s.configured && enableAfterSetup) c.setAutoSync(true)
    }} close={() => { setDialog(null); setEnableAfterSetup(false) }} notify={setToast}/>}
    {toast && <div className="toast" role="status"><Check size={16}/>{toast}</div>}
  </div></InterfaceLanguage.Provider>
}
