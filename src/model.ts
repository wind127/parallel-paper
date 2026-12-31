export type Language = 'en' | 'zh'
export type Dirty = Language | 'both' | null
export type Mode = 'manual' | 'review'

export interface Passage {
  en: string
  zh: string
  dirty: Dirty
}

export interface Revision extends Passage {
  id: string
  at: number
  label: string
}

export interface Paragraph extends Passage {
  id: string
  history: Revision[]
}

export interface Section {
  id: string
  titleEn: string
  titleZh: string
  paragraphs: Paragraph[]
}

export interface Manuscript {
  version: 1
  id: string
  title: string
  updatedAt: number
  sections: Section[]
}

export function uid(): string {
  return crypto.randomUUID()
}

export function paragraph(en = '', zh = ''): Paragraph {
  return { id: uid(), en, zh, dirty: null, history: [] }
}

export function createDocument(title: string): Manuscript {
  return {
    version: 1, id: uid(), title: title.trim() || '未命名论文', updatedAt: Date.now(),
    sections: [{ id: uid(), titleEn: 'Introduction', titleZh: '引言', paragraphs: [paragraph()] }],
  }
}

export function exampleDocument(): Manuscript {
  function section(id: string, titleEn: string, titleZh: string, pairs: [string, string][]): Section {
    return { id, titleEn, titleZh, paragraphs: pairs.map(([en, zh]) => paragraph(en, zh)) }
  }
  return {
    version: 1,
    id: uid(),
    title: 'Urban tree canopies and summer heat',
    updatedAt: Date.now(),
    sections: [
      section('abstract', 'Abstract', '摘要', [
        ['Street trees offer shade during hot summers, yet access to that shade varies across a city. This study outlines a way to compare canopy cover with the heat people encounter on everyday walking routes.',
         '行道树在炎热的夏季提供遮阴，但城市各处可获得的树荫并不均等。本研究提出一种方法，将树冠覆盖情况与人们在日常步行路线上承受的热暴露进行比较。'],
      ]),
      section('introduction', 'Introduction', '引言', [
        ['On a summer afternoon, two streets a block apart can offer very different walking conditions. A continuous tree canopy shelters pedestrians from direct sunlight, while an exposed pavement can retain heat well into the evening.',
         '夏日午后，相隔一个街区的两条街道可能有着截然不同的步行环境。连片的树冠为行人遮挡直射阳光，而无遮阴的路面到了夜间仍可能蓄积着热量。'],
        ['Citywide measures of green cover describe the total area occupied by vegetation. They reveal less about where shade falls at the hours when residents walk to work, wait for a bus, or collect children from school.',
         '全市绿化覆盖率反映了植被所占的总面积。然而，当居民步行上班、等候公交或接孩子放学时，这一指标很难说明哪些地方恰好有树荫。'],
        ['We therefore ask how the arrangement of street trees relates to heat exposure along daily walking routes. We distinguish the amount of canopy in a neighborhood from the continuity of shade along a particular street.',
         '因此，我们关注行道树的空间分布与日常步行路线上的热暴露有何关系。我们将街区内的树冠覆盖总量与具体街道上的遮阴连续性区分开来。'],
      ]),
      section('methods', 'Methods', '研究方法', [
        ['The proposed sampling design pairs shaded and exposed walking routes within the same neighborhood. Repeated observations at matched times would help distinguish local differences from changes in the weather.',
         '拟采用的采样设计在同一街区内将有遮阴和无遮阴的步行路线配对。在相同时段进行重复观测，有助于区分局地差异与天气变化的影响。'],
      ]),
      section('results', 'Results', '结果', [
        ['For each route, the analysis will report the duration of direct sun exposure alongside canopy cover. Paired route summaries will make it possible to compare streets within a neighborhood.',
         '分析将同时报告各条路线上的阳光直射时长与树冠覆盖率。通过汇总配对路线的数据，可以比较同一街区内不同街道的情况。'],
      ]),
      section('discussion', 'Discussion', '讨论', [
        ['A route-based measure can show where interruptions in shade matter for pedestrians. Building shadows, walking speed, and time of day should also be considered when interpreting differences between streets.',
         '以路线为单位的指标可以体现遮阴中断在何处影响行人。在解释街道之间的差异时，还应考虑建筑阴影、步行速度和一天中的具体时段。'],
      ]),
      section('conclusion', 'Conclusion', '结论', [
        ['Connecting canopy maps to walking routes offers a way to study shade at the scale of an everyday journey. Future field observations can test how well this approach captures the conditions pedestrians experience.',
         '将树冠分布图与步行路线结合起来，有助于从日常出行的尺度研究遮阴情况。未来可通过实地观测检验这一方法能否准确反映行人所处的环境。'],
      ]),
    ],
  }
}

export function getParagraph(doc: Manuscript, id: string): Paragraph | undefined {
  for (const section of doc.sections) {
    const found = section.paragraphs.find(p => p.id === id)
    if (found) return found
  }
}

export function replaceParagraph(doc: Manuscript, id: string, update: (p: Paragraph) => Paragraph): Manuscript {
  return {
    ...doc,
    sections: doc.sections.map(section => {
      const index = section.paragraphs.findIndex(p => p.id === id)
      if (index < 0) return section
      const paragraphs = [...section.paragraphs]
      paragraphs[index] = update(paragraphs[index])
      return { ...section, paragraphs }
    }),
  }
}

export function markEdited(dirty: Dirty, lang: Language): Dirty {
  return dirty === null || dirty === lang ? lang : 'both'
}

export function withSnapshot(p: Paragraph, label: string): Paragraph {
  const { en, zh, dirty } = p
  const last = p.history[0]
  if (last && last.en === en && last.zh === zh && last.dirty === dirty) return p
  const revision = { id: uid(), at: Date.now(), label, en, zh, dirty }
  return { ...p, history: [revision, ...p.history].slice(0, 30) }
}

type JsonObject = Record<string, unknown>
const object = (v: unknown): v is JsonObject => !!v && typeof v === 'object' && !Array.isArray(v)
const validId = (v: unknown): v is string =>
  typeof v === 'string' && /^[a-zA-Z0-9_-]{1,100}$/.test(v) && !Object.prototype.hasOwnProperty.call(Object.prototype, v)
const timestamp = (v: unknown) => typeof v === 'number' && Number.isFinite(new Date(v).getTime()) && v >= 0
const validPassage = (v: JsonObject) => typeof v.en === 'string' && typeof v.zh === 'string' &&
  (v.dirty === null || v.dirty === 'en' || v.dirty === 'zh' || v.dirty === 'both')

/** Blob.text() silently replaces undecodable bytes, even inside valid JSON strings. */
export async function readManuscriptText(file: Blob, invalid = '文件不是有效的 UTF-8 文本，当前稿件已保留。') {
  const bytes = await file.arrayBuffer()
  try {
    return new TextDecoder('utf-8', { fatal: true }).decode(bytes)
  } catch {
    throw new Error(invalid)
  }
}

/** Validate the entire backup before replacing any part of the current document. */
export function parseBackup(raw: string): Manuscript {
  let doc: unknown
  try { doc = JSON.parse(raw) } catch { throw new Error('文件不是有效的 JSON 备份。') }
  return validateDocument(doc)
}

function validateDocument(doc: unknown): Manuscript {
  const invalid = () => new Error('备份内容不完整或格式不受支持，当前稿件已保留。')
  if (!object(doc) || doc.version !== 1 || !validId(doc.id) || typeof doc.title !== 'string' ||
      !timestamp(doc.updatedAt) || !Array.isArray(doc.sections) || !doc.sections.length) throw invalid()
  const ids = new Set<string>()
  function takeId(item: JsonObject) {
    if (!validId(item.id) || ids.has(item.id)) throw invalid()
    ids.add(item.id)
  }
  for (const s of doc.sections) {
    if (!object(s) || typeof s.titleEn !== 'string' || typeof s.titleZh !== 'string' || !Array.isArray(s.paragraphs)) throw invalid()
    takeId(s)
    for (const p of s.paragraphs) {
      if (!object(p) || !validPassage(p) || !Array.isArray(p.history)) throw invalid()
      takeId(p)
      for (const r of p.history) {
        if (!object(r) || !validPassage(r) || !timestamp(r.at) || typeof r.label !== 'string') throw invalid()
        takeId(r)
      }
    }
  }
  const { version, id, title, updatedAt, sections } = doc
  return { version, id, title, updatedAt, sections } as Manuscript
}

export function serializeBackup(doc: Manuscript, notes?: ReadonlyMap<string, string>): string {
  if (!notes?.size) return JSON.stringify(doc, null, 2)
  return JSON.stringify({ version: 2, manuscript: doc, notes: Object.fromEntries(notes) }, null, 2)
}

export function readBackupFile(raw: string) {
  let data: unknown
  try { data = JSON.parse(raw) } catch { throw new Error('文件不是有效的 JSON 备份。') }
  const notes = new Map<string, string>()
  if (!object(data) || data.version !== 2) return { doc: validateDocument(data), notes }
  const doc = validateDocument(data.manuscript)
  const invalid = () => new Error('备份的批注草稿无效或不属于当前文稿，原稿已保留。')
  if (!object(data.notes)) throw invalid()
  const paragraphs = new Set(doc.sections.flatMap(section => section.paragraphs.map(item => item.id)))
  for (const [id, text] of Object.entries(data.notes)) {
    if (!paragraphs.has(id) || typeof text !== 'string' || !text.length) throw invalid()
    notes.set(id, text)
  }
  return { doc, notes }
}

const academicHeadings = [
  ['Abstract', '摘要'], ['Introduction', '引言'], ['Background', '研究背景'],
  ['Related Work', '相关工作'], ['Literature Review', '文献综述'],
  ['Methods', '研究方法'], ['Methodology', '方法论'], ['Materials and Methods', '材料与方法'],
  ['Results', '结果'], ['Discussion', '讨论'], ['Results and Discussion', '结果与讨论'],
  ['Conclusion', '结论'], ['Conclusions', '结论'], ['Limitations', '局限性'],
  ['Acknowledgments', '致谢'], ['Acknowledgements', '致谢'], ['References', '参考文献'],
  ['Appendix', '附录'],
]

function proseSection(name: string, lang: Language): Section {
  const normalized = name.replace(/^\d+(?:\.\d+)*[.、)]?\s+/, '').trim().toLowerCase()
  const pair = academicHeadings.find(([en, zh]) => normalized === (lang === 'en' ? en.toLowerCase() : zh))
  return {
    id: uid(),
    titleEn: lang === 'en' ? name : pair?.[0] ?? '',
    titleZh: lang === 'zh' ? name : pair?.[1] ?? '',
    paragraphs: [],
  }
}

/** Import one language of prose. Heading levels become a flat manuscript outline. */
export function importProse(raw: string, lang: Language, filename: string): Manuscript {
  if (!raw.trim()) throw new Error('文件中没有正文或标题，请选择包含文字的文件。')
  const sections: Section[] = []
  const isMarkdown = /\.(md|markdown)$/i.test(filename)
  let title = ''
  let lines: string[] = []
  let fence = ''

  function currentSection(): Section {
    if (!sections.length) sections.push({ id: uid(), titleEn: 'Main text', titleZh: '正文', paragraphs: [] })
    return sections[sections.length - 1]
  }
  function flushParagraph() {
    if (!lines.length) return
    const text = lines.join('\n')
    currentSection().paragraphs.push({ ...paragraph(), [lang]: text, dirty: lang })
    lines = []
  }

  for (const line of raw.replace(/^\uFEFF/, '').split(/\r\n?|\n/)) {
    const marker = isMarkdown && /^ {0,3}([\x60]{3,}|~{3,})(.*)$/.exec(line)
    if (fence || marker) {
      lines.push(line)
      if (!fence && marker) fence = marker[1]
      else if (marker && marker[1].startsWith(fence) && !marker[2].trim()) fence = ''
      continue
    }
    const heading = isMarkdown && /^ {0,3}(#{1,6})[ \t]+(.+)$/.exec(line)
    const name = heading && heading[2].replace(/[ \t]+#+\s*$/, '').trim()
    if (heading && name) {
      flushParagraph()
      if (heading[1] === '#' && !title) title = name
      else sections.push(proseSection(name, lang))
    } else if (line.trim()) lines.push(line)
    else flushParagraph()
  }
  flushParagraph()
  currentSection()
  const fileStem = filename.split(/[\\/]/).at(-1)?.replace(/\.[^.]+$/, '').trim()
  return { version: 1, id: uid(), title: title || fileStem || '未命名论文', updatedAt: Date.now(), sections }
}

export function markdown(doc: Manuscript, lang: Language | 'both'): string {
  const blocks = ['# ' + doc.title]
  for (const s of doc.sections) {
    const title = lang === 'both' ? [s.titleEn, s.titleZh].filter(Boolean).join(' / ') :
      lang === 'en' ? s.titleEn || s.titleZh : s.titleZh || s.titleEn
    blocks.push('## ' + title)
    for (const p of s.paragraphs) {
      if (lang !== 'zh' && p.en) blocks.push(p.en)
      if (lang !== 'en' && p.zh) blocks.push(p.zh)
    }
  }
  return blocks.join('\n\n') + '\n'
}
