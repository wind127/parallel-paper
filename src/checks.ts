import type { Manuscript, Section } from './model'

type Location = { sectionId: string; paragraphId?: string }
type TextPair = { en: string; zh: string }
export type Change = {
  label: string
  kind: '新增' | '删除' | '修改' | '移动' | '移动并修改'
  before?: TextPair
  after?: TextPair
  target?: Location
}

const normalize = (text: string) => text.normalize('NFKC').replace(/[\u00ad\u200b\ufeff]/gu, '').toLowerCase().replace(/\s+/g, ' ').trim()
type Label = (zh:string, en:string) => string
const chinese:Label = zh => zh
const title = (section: Section, t:Label) => section.titleZh || section.titleEn || t('无标题章节','Untitled section')
// Read a full Unicode code point on either side, including non-BMP letters.
const wordBefore = /[\p{L}\p{M}\p{N}_]$/u
const wordAfter = /^[\p{L}\p{M}\p{N}_]/u

function matches(text: string, term: string) {
  let offset = text.indexOf(term)
  while (offset >= 0) {
    const end = offset + term.length
    if (!wordBefore.test(text.slice(Math.max(0, offset - 2), offset)) &&
        !wordAfter.test(text.slice(end, end + 2))) return true
    offset = text.indexOf(term, offset + 1)
  }
  return false
}

export function checkTerms(doc: Manuscript, input: string, t:Label = chinese) {
  const glossary = new Map<string, string[]>()
  for (const [index, line] of input.split(/\r?\n/).entries()) {
    if (!line.trim()) continue
    const fields = line.normalize('NFKC').replace(/\p{Cf}/gu, '').split('=')
    const term = normalize(fields[0])
    const options = [...new Set((fields[1] ?? '').split('|').map(normalize))]
    if (fields.length !== 2 || !term || term.length > 120 || options.length > 8 ||
        options.some(value => !value || value.length > 120)) {
      throw new Error(t('第 ' + (index + 1) + ' 行格式有误。请填写 英文 = 中文，可用 | 分隔可接受的译法。', 'Line ' + (index + 1) + ' must use English = Chinese. Separate alternatives with |.'))
    }
    const known = glossary.get(term)
    if (known && (known.length !== options.length || options.some(value => !known.includes(value)))) {
      throw new Error(t('第 ' + (index + 1) + ' 行重复定义了同一英文术语，请合并译法。', 'Duplicate English term on line ' + (index + 1) + '. Combine the translations.'))
    }
    glossary.set(term, options)
  }
  if (glossary.size > 100) throw new Error(t('一次最多检查 100 条术语。','Use at most 100 terms per check.'))
  if (!glossary.size) throw new Error(t('请先输入一组双语术语。','Enter a bilingual term first.'))
  const issues: { label: string; term: string; missing: string; target: Location }[] = []
  let hits = 0
  for (const section of doc.sections) {
    section.paragraphs.forEach((paragraph, index) => {
      const english = normalize(paragraph.en)
      const chinese = normalize(paragraph.zh)
      for (const [term, options] of glossary) {
        const inEnglish = matches(english, term)
        const inChinese = options.some(option => chinese.includes(option))
        if (inEnglish || inChinese) hits++
        if (inEnglish === inChinese) continue
        issues.push({
          label: title(section,t) + t(' · 第 ' + (index + 1) + ' 段', ' · Paragraph ' + (index + 1)),
          term: term + ' = ' + options.join(' / '),
          missing: inEnglish ? t('中文未找到约定译法','Expected Chinese translation missing') : t('英文未找到对应术语','English term missing'),
          target: { sectionId: section.id, paragraphId: paragraph.id },
        })
      }
    })
  }
  return { issues, hits, terms: glossary.size }
}

type RiskKind = 'number' | 'polarity' | 'reference' | 'citation' | 'missing' | 'definition'
export type AlignmentRisk = { kind: RiskKind; label: string; detail: string; target: Location; previous?: Location }
export const riskNames: Record<RiskKind, string> = {
  number: '数值或百分比', polarity: '否定表达', reference: '图表编号',
  citation: '文献序号', missing: '缺少对照', definition: '跨章缩写',
}

const magnitude = /[+-]?(?:\d+(?:\.\d+)?|\.\d+)(?:e[+-]?\d+)?(?:\s*%)?/.source
// Keep both endpoints together when the paragraph's values are sorted.
// The sign in a negative endpoint belongs to the number, not the separator.
const quantity = new RegExp('(' + magnitude + ')(?:\\s*(?:[-–—~至到]|\\bto\\b)\\s*(' + magnitude + '))?', 'g')

function decimal(numericText: string) {
  // Avoid rounding long decimals through Number.
  return numericText.replace(/\s/g, '').replace(/^([+-]?)\./, (_, sign) => sign + '0.')
    .replace(/\.\d+/, part => {
      let end = part.length
      while (part[end - 1] === '0') end--
      return end > 1 ? part.slice(0, end) : ''
    })
}

function numericSignals(text: string) {
  const grouped = text.replace(/(\d),(?=\d{3}(?:\D|$))/g, '$1')
  return Array.from(grouped.matchAll(quantity), ([, low, high]) =>
    high ? decimal(low) + '–' + decimal(high) : decimal(low))
}

function signals(value: string) {
  const references: string[] = [], citations: string[] = []
  const text = normalize(value).replace(/−/g, '-')
    .replace(/(\bfig(?:ure)?\.?|\btable|图|表)\s*(\d+(?:[.-]\d+)*)(?:\s*\(([a-z])\)|([a-z])(?![a-z]))?/g, (_, type, id, part, letter) => {
      references.push((/table|表/.test(type) ? '表' : '图') + id + (part ?? letter ?? ''))
      return ' '
    })
    .replace(/\[\s*(\d+(?:\s*[,，–-]\s*\d+)*)\s*\]/g, (_, ids) => {
      citations.push(ids.replace(/\s/g, '').replace(/–/g, '-'))
      return ' '
    })
  const numbers = numericSignals(text)
  return {
    reference: references.sort(), citation: citations.sort(), number: numbers.sort(),
    polarity: /\b(?:no|not|never|without|neither|cannot)\b|n['’]t\b|未|没有|并非|无|不/.test(text) ? ['否定'] : [],
  }
}

export function checkAlignment(doc: Manuscript, t:Label = chinese): AlignmentRisk[] {
  const issues: AlignmentRisk[] = []
  const definitions = new Map<string, { section: string; phrase: string; where: Location; label: string }>()
  for (const section of doc.sections) {
    section.paragraphs.forEach(({ id, en, zh }, index) => {
      const label = title(section,t) + t(' · 第 ' + (index + 1) + ' 段', ' · Paragraph ' + (index + 1))
      const target = { sectionId: section.id, paragraphId: id }
      const left = signals(en), right = signals(zh)
      if (Boolean(en.trim()) !== Boolean(zh.trim())) {
        issues.push({ kind: 'missing', label, target, detail: en.trim() ? t('中文段落为空','Chinese paragraph empty') : t('英文段落为空','English paragraph empty') })
      } else {
        for (const kind of ['number', 'reference', 'citation', 'polarity'] as const) {
          const a = left[kind].join('、'), b = right[kind].join('、')
          if (a !== b) {
            const describe = (value:string) => t(value || '未找到', value.replace(/图/g,'Figure ').replace(/表/g,'Table ').replace(/否定/g,'negation') || 'not found')
            issues.push({ kind, label, target, detail: t('英 ', 'EN ') + describe(a) + t('　/　中 ', ' / ZH ') + describe(b) })
          }
        }
      }
      // Only compare explicit English definitions in different sections.
      const full = en.normalize('NFKC')
      for (const match of full.matchAll(/\(([A-Z][A-Z0-9-]{1,9})\)/g)) {
        const term = match[1]
        const words = full.slice(Math.max(0, match.index! - 160), match.index).match(/[A-Za-z]+(?:[- ][A-Za-z]+)*\s*$/)?.[0].trim()
        if (!words) continue
        const parts = words.split(/[- ]/)
        const tail = parts.slice(-term.length)
        const phrase = (tail.map(p => p[0]).join('').toUpperCase() === term ? tail : parts.slice(-1)).join(' ')
        const first = definitions.get(term)
        if (!first) definitions.set(term, { section: section.id, phrase, where: target, label })
        else if (first.section !== section.id && normalize(first.phrase) !== normalize(phrase)) {
          issues.push({ kind: 'definition', target, label, previous: first.where,
            detail: term + ' · ' + first.label + t(' 的 ', ' — ') + first.phrase + t(' / 本段的 ', ' / here — ') + phrase })
        }
      }
    })
  }
  return issues
}

function entries(doc: Manuscript, t:Label) {
  const rows = new Map<string, { label: string; text: TextPair; target: Location }>()
  for (const section of doc.sections) {
    rows.set(section.id, { label: title(section,t) + t(' · 章名',' · Section title'), text: { en: section.titleEn, zh: section.titleZh },
      target: { sectionId: section.id } })
    section.paragraphs.forEach((paragraph, index) => {
      rows.set(paragraph.id, { label: title(section,t) + t(' · 第 ' + (index + 1) + ' 段', ' · Paragraph ' + (index + 1)),
        text: { en: paragraph.en, zh: paragraph.zh }, target: { sectionId: section.id, paragraphId: paragraph.id } })
    })
  }
  return rows
}

// Keep a longest increasing subsequence of the original positions per section.
// An insertion or one move then leaves all unaffected neighbours in place.
function stationaryIds(previous: ReturnType<typeof entries>, current: ReturnType<typeof entries>) {
  const positions = new Map(Array.from(previous.keys(), (id, index) => [id, index] as const))
  const groups = new Map<string, string[]>()
  for (const [id, row] of current) {
    if (previous.get(id)?.target.sectionId !== row.target.sectionId) continue
    const key = row.target.paragraphId ? row.target.sectionId : ''
    const group = groups.get(key) ?? []
    group.push(id)
    groups.set(key, group)
  }

  const stationary = new Set<string>()
  for (const ids of groups.values()) {
    const tails: number[] = []
    const parent: number[] = []
    ids.forEach((id, index) => {
      let lo = 0, hi = tails.length
      while (lo < hi) {
        const mid = Math.floor((lo + hi) / 2)
        if (positions.get(ids[tails[mid]])! < positions.get(id)!) lo = mid + 1
        else hi = mid
      }
      parent[index] = lo ? tails[lo - 1] : -1
      tails[lo] = index
    })
    for (let index = tails[tails.length - 1]; index >= 0; index = parent[index]) {
      stationary.add(ids[index])
    }
  }
  return stationary
}

export function compareDocuments(previous: Manuscript, current: Manuscript, t:Label = chinese) {
  const oldRows = entries(previous,t)
  const newRows = entries(current,t)
  const changes: Change[] = []
  if (previous.title !== current.title) changes.push({
    label: t('文稿标题','Manuscript title'), kind: '修改', before: { en: '', zh: previous.title }, after: { en: '', zh: current.title },
  })
  const stationary = stationaryIds(oldRows, newRows)
  let matched = 0
  for (const [id, row] of newRows) {
    const old = oldRows.get(id)
    if (!old) {
      changes.push({ label: row.label, kind: '新增', after: row.text, target: row.target })
      continue
    }
    if (row.target.paragraphId) matched++
    const moved = !stationary.has(id)
    const edited = old.text.en !== row.text.en || old.text.zh !== row.text.zh
    if (moved || edited) changes.push({
      label: moved ? old.label + ' → ' + row.label : row.label,
      kind: moved ? edited ? '移动并修改' : '移动' : '修改',
      before: old.text, after: row.text, target: row.target,
    })
  }
  for (const [id, old] of oldRows) {
    if (!newRows.has(id)) changes.push({ label: old.label, kind: '删除', before: old.text })
  }
  return { changes, matched }
}

export function changedSpan(before: string, after: string) {
  const left = Array.from(before), right = Array.from(after)
  let start = 0, tail = 0
  while (start < left.length && left[start] === right[start]) start++
  while (tail < Math.min(left.length, right.length) - start && left.at(-tail - 1) === right.at(-tail - 1)) tail++
  return {
    prefix: left.slice(0, start).join(''), suffix: left.slice(left.length - tail).join(''),
    before: left.slice(start, left.length - tail).join(''), after: right.slice(start, right.length - tail).join(''),
  }
}
