# Parallel Paper · A bilingual writing workspace

**English** · [简体中文](README.zh-CN.md) · **[Set up the workspace](#set-up-the-workspace)** · [Preview](docs/workspace.png) · [Reproduce both mismatches](#check-both-languages-across-chapters) · [Back up and export](#save-back-up-and-submit)

**Figure 3 says 24% in English. The Chinese draft still says Figure 2 and 42%.**

Writing in English and revising with your advisor in Chinese? Align both drafts paragraph by paragraph, check figures, numbers and citations across chapters, and jump straight to each mismatch.

[![The conclusion says Figure 3 and 24% in English, but Figure 2 and 42% in Chinese. Open the comparison panel.](docs/two-drafts.svg)](docs/alignment.png)

**[Reproduce both mismatches](#check-both-languages-across-chapters)** by adding two short sentences to the sample conclusion. The original sample doesn't contain these errors. Manual editing, checks, backup and export work offline without a key. Two-way translation and comment-based revision use a model and may incur charges.

<a id="set-up-the-workspace"></a>

## Quick start

Paste this prompt into a coding assistant with local terminal access.

```text
Run https://github.com/wind127/parallel-paper locally in a separate browser profile, add the two sample sentences without calling a model, verify both mismatches and persistence after a refresh, then return the URL.
```

### Run locally

You'll need Git and Node.js 22.17+. For an existing project, start in its directory and preserve `.env`.

```sh
git clone https://github.com/wind127/parallel-paper.git
cd parallel-paper
npm ci
npm run build
npm start
```

Open [127.0.0.1:4173](http://127.0.0.1:4173). Press Ctrl+C to stop. Run `npm start` in the same directory next time. Manuscripts live in the current browser, so keep the same address and port. If you're moving from the development build on port 5173, export a full JSON backup at the old address before importing it at the new one.

**Verify with the sample.** In a separate browser profile, edit a sample paragraph, refresh and confirm the change survives. Export a backup. [Check both languages](#check-both-languages-across-chapters) before connecting a model.

![The sample introduction, with chapter navigation on the left and aligned Chinese and English paragraphs in one row](docs/workspace.png)

The walkthrough below uses the built-in sample. Bilingual sync sends both versions of the selected paragraph and the relevant comments to the service you choose.

### Personal setup

1. Preserve the current manuscript, address and configuration. Use the manuscript menu to create a document or [import Markdown or TXT](#write-and-review-one-paragraph-at-a-time).
2. Check [model status](http://127.0.0.1:4173/api/status) first. Reuse the user's chosen compatible service. If needed, follow [Connect a model](#connect-a-model) and ask only for the missing URL, model name or key. Enter keys locally and keep them out of chat. Skip this step for manual writing.
3. With an approved service, sync one sentence containing no sensitive information. Check that the other column receives a nonempty translation. Remote requests may cost money. If the service is unavailable, deliver the working editor and explain that sync still needs configuration. Provide the actual URL, storage location, restart command and [backup instructions](#save-back-up-and-submit).

## Check both languages across chapters

Choose **EN** in the toolbar to switch the main controls, manuscript checks, exports and AI settings to English. **中文** switches back. The choice is saved in this browser when storage is available. It leaves the manuscript, notes and export language unchanged. Some editing messages and server errors are still in Chinese.

Open **Conclusion** in the sample manuscript. Append this sentence to the English paragraph.

```text
See Figure 3 (24%).
```

Append this sentence to the Chinese paragraph in the same row.

```text
见图 2（42%）。
```

Click the manuscript cover on the left. Choose **Manuscript checks** (术语与版本核对) → **Alignment** (双语与跨章). Find `EN Figure 3 / ZH Figure 2` and `EN 24% / ZH 42%` among the results. The sample also flags differences in negation. For example, “varies” and “并不均等” express a similar idea, but only the Chinese phrase contains a negative marker. Review such flags in context before editing. Click a result to return to the paragraph. Refresh and confirm both sentences are still there.

The synthetic manuscript below also has different citation numbers, a missing negation and an abbreviation with conflicting meanings across chapters. When an abbreviation conflicts, you can jump to its first definition.

![Five issues in a synthetic manuscript. Click a figure number or percentage to locate its paragraph.](docs/alignment.png)

Number comparisons preserve signs and the order of range endpoints while ignoring trailing decimal zeros. The checker treats `Fig. 3(b)` and `图 3b` as the same panel, but flags `图 3a` versus `图 3b`. It also checks bracketed reference numbers, empty paragraphs on one side, common negations and English abbreviations in parentheses. It flags possible problems and leaves your text unchanged. Check unit conversions, the scope of a negation in a long sentence, unusual citations and expanded abbreviations yourself.

**导出复查清单** (Export review list) produces a local text file with chapters and potentially mismatched words or values. Review it before sharing.

## Write and review one paragraph at a time

**Import a draft.** Open the manuscript menu on the left, select Import, upload UTF-8 Markdown (`.md`) or plain text (`.txt`) and choose the source language. Each paragraph can sync independently. Blank lines separate paragraphs. The first level-one Markdown heading becomes the title. Other hash headings create sections. Common headings like Abstract, Introduction and Methods receive matching bilingual titles. To start from Word, save the body as UTF-8 plain text.

**Edit either side.** Add a sentence about your motivation in the Chinese introduction. Click **同步到英文** (Sync to English) below it and compare the translation. Edit the English side to sync back to Chinese. With automatic sync enabled, requests start about 1.4 seconds after you pause. If both sides changed before a sync, pick a direction or choose **标记为已对齐** (Mark as aligned) to keep both versions.

**Revise from comments.** Switch to comment mode and choose **添加批注** (Add comment) on the paragraph. Try “Split the first sentence in two. Keep the definition of heat exposure and the citation numbers.” Click **按批注修订** (Revise from comments) or press Ctrl / ⌘ + Enter. The model revises both languages. Editing the text while a request is in progress invalidates that request.

**Restore an earlier draft.** Click the number to the left of a paragraph and open **修订记录** (Revision history). Compare both languages before restoring a version. Each paragraph retains its latest 30 snapshots.

## Connect a model

Open **AI 模型设置** (AI model settings) and enter the API base URL, model name and API key. The service must support OpenAI-compatible Chat Completions and the model must return JSON on request. Keep required prefixes such as `/v1` in the base URL. The workspace appends `/chat/completions`.

Choose a remote HTTPS endpoint or a compatible service running on your computer. If your local service listens at `http://127.0.0.1:11434/v1`, enter that URL and the name of the loaded model. A local service can use an empty key. Each sync or revision sends both versions of the target paragraph and any associated comments to the selected service.

Settings entered in the interface last for the current Node process. To keep them across restarts, configure `.env` in the project root and restart. Copy `.env.example` only if `.env` doesn't already exist.

| Variable | Purpose |
| --- | --- |
| `OPENAI_BASE_URL` | Base URL of the model API |
| `OPENAI_MODEL` | Model name as offered by the service |
| `OPENAI_API_KEY` | Key for a remote service, optional for local services |
| `PORT` | Local port used by `npm start`, default 4173 |

## Save, back up and submit

The editor saves automatically in the current browser's local storage. Keep using the same browser and address. Changing ports, clearing site data or closing a private window may make local drafts unavailable.

- **Keep writing or switch devices.** Under **导出文稿** (Export manuscript), choose **完整备份** (Full backup). Import that JSON on the other device to restore chapters, bilingual text, pending sync status and paragraph history. Each workspace holds one current manuscript. Creating or importing a manuscript downloads a JSON copy of the current one first.
- **Send a draft to your advisor.** Export English, Chinese or bilingual Markdown. Markdown contains the body and section headings. JSON backups retain the revision history.
- **Unsubmitted comments** live only in the current tab. Before switching devices, select **完整备份包含批注草稿** (Include draft comments) under Export manuscript, then choose Full backup. The resulting `.notes.parallel.json` contains plaintext comments. Keep it private. Importing opens a chapter with comments without submitting anything to a model. You must also opt in to include comments in copies downloaded before creating or importing a manuscript or removing a chapter.
- Default backups use the original v1 JSON format and omit unsubmitted comments. The v2 format with comments requires this version or a newer one. Each import gets a fresh workspace manuscript ID and retains the paragraph and revision IDs. Markdown always contains just headings and text. If another tab saves while this one has comments, export a backup with comments before refreshing to check.

## Terminology and version checks

Move one paragraph to the end of a chapter and the comparison won't flag every paragraph that shifted forward. It preserves the longest sequence that stayed in order. When several explanations fit, it shows one requiring the fewest moves. The actual editing sequence cannot be reconstructed.

Click the manuscript cover on the left and select **术语与版本核对** under **当前文稿操作**. On a narrow screen, first open the table of contents. Both checks run entirely in the browser, without a model call or edits to the manuscript.

- **Terminology.** Enter one group per line, such as `tree canopy = 树冠 | 林冠`. Click **检查全文** (Check full text), then select a result to jump to a paragraph. Up to 100 groups are checked for paired occurrences. English uses case-insensitive whole phrases and Chinese uses literal matches. The checker may miss synonyms and flag untranslated passages. Terms stay in page memory only. Save them separately before refreshing or changing documents.
- **Compare an earlier backup.** Choose a full v1 or v2 JSON backup up to 10 MiB. The comparison checks the title, chapters and paragraphs by ID for additions, removals, moves and edits. Highlighting covers the changed span between the common prefix and suffix. The old draft stays outside the workspace. Comments and history are excluded. Reimporting Markdown or plain text generates new IDs, so use backups from the same manuscript.
- **Paragraph history.** Expand an earlier version to see the changes against the current text before restoring it.

## Build and test

```sh
npm test
npm run build
npm start
```

`npm run build` runs TypeScript checks and generates the frontend. `npm start` serves the workspace and AI endpoints locally at [http://127.0.0.1:4173](http://127.0.0.1:4173) by default. Development and production builds use different default ports. Move manuscripts between them with JSON backups.

Automated tests use a local mock model service to cover two-way sync, request and response handling, revision history and backup formats. Translation quality depends on your chosen model. Try a translation and a comment on a sample paragraph before using your own paper.

The [offline evaluation and replay guide](evals/QUALITY.md) uses synthetic examples to test whether the checker locates missing translations of bilingual terms.

Built with React, TypeScript and Node.js. [MIT license](LICENSE)

---

![privacy](https://img.shields.io/badge/privacy-local--first-007f72?style=flat-square) ![stack](https://img.shields.io/badge/stack-React%20%7C%20TypeScript-3265bc?style=flat-square) [![license](https://img.shields.io/badge/license-MIT-536579?style=flat-square)](LICENSE) [![CI](https://github.com/wind127/parallel-paper/actions/workflows/ci.yml/badge.svg)](https://github.com/wind127/parallel-paper/actions/workflows/ci.yml)
