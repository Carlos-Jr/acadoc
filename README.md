<p align="center">
  <picture>
    <source media="(prefers-color-scheme: dark)" srcset="docs/assets/logo-dark.svg">
    <img src="docs/assets/logo-light.svg" alt="editMytex" width="330">
  </picture>
</p>

<p align="center">
  <strong>A web editor for academic writing.</strong><br>
  Write in a visual editor and get a PDF that follows ABNT rules (or the SBC and IEEE layouts),<br>
  without ever seeing a line of LaTeX or Markdown.
</p>

<p align="center">
  <a href="#features">Features</a> ·
  <a href="#screenshots">Screenshots</a> ·
  <a href="#getting-started">Getting started</a> ·
  <a href="#development">Development</a> ·
  <a href="#deployment">Deployment</a>
</p>

<p align="center">
  <img src="docs/screenshots/editor.png" alt="The editMytex editor with a chapter, a cross-referenced figure and the document sidebar" width="900">
</p>

---

editMytex brings together everything needed to write theses, dissertations and papers: the text
editor, the bibliography, figures, equations and PDF generation. Text lives in chapters.
Citations and cross-references update themselves. The PDF comes out of **Pandoc + LaTeX
(abnTeX2)** with a cover, title page, table of contents, lists and references.

The interface follows one rule: **everything reachable, little visible**. The screen belongs to
the text, and every action is one `Ctrl+K` away.

> The interface is available in English and Brazilian Portuguese (switch it in the user menu, on the
> sign-in page or from the command palette). Documents can be written in Portuguese or English.

## Features

### Projects and templates

- Templates for **undergraduate theses (TCC)**, **master's dissertations**, **doctoral theses**
  and **papers**. Papers come in three layouts: ABNT, **SBC** and **IEEE** (two columns).
- Starter chapters with a **guided outline**: suggested sections and writing hints that can be
  dismissed and never reach the PDF.
- Documents in **Portuguese or English**.
- Chapters, **appendices** and **annexes**: reorder, rename, delete or leave out of the PDF.
  Each chapter has its own notes and word goal.
- Project list with search, sorting, **duplicate** and delete.

### Visual editor

- Bold, italic, underline, strikethrough, superscript, subscript, highlight, text colour, links,
  alignment, lists, block quotes and separators.
- Section headings in up to four levels, numbered in the PDF.
- **Figures** with caption, label and width. PNG, JPEG, SVG and PDF are accepted; a PDF figure is
  previewed in the editor from its first page.
- **Tables** and **charts** (the ABNT *quadro*) with caption, label and their own menu.
- **Equations**, display or inline, with a visual editor (MathLive) and KaTeX preview. Every
  display equation is numbered.
- **Cross-references** to figures, tables, charts, equations and sections. The picker shows the
  thumbnail, caption or formula. Numbers update themselves.
- **Footnotes**, **acronyms** and **code blocks**. An acronym is spelled out as "Long form
  (ACRONYM)" the first time and as "ACRONYM" afterwards, with no repeat if the author already
  wrote the long form. Code blocks have a language, line numbers and colour themes.
- **Mark as pending**: highlight passages to come back to.
- **Paste LaTeX**: sections, lists, tables, equations, figures, citations, `\ref` and code
  become editor elements, with no commands left in the text.
- **Find and replace**, undo and redo, focus mode and keyboard shortcuts.
- A **command palette** (`Ctrl+K`) with smart search, a `/` menu to insert at the cursor, and
  actions on the selected text.

### Bibliography

- **Parenthetical** and **narrative** citations, with page numbers, in **ABNT author-date**,
  **ABNT numeric** and **IEEE** styles.
- **Import BibTeX**, **add by DOI** (Crossref) or enter references by hand. Export to `.bib`.
- **Attach a reference's PDF** and read it beside the text, with a shortcut to cite it.
- A citation whose key is missing from the bibliography turns red until the reference is
  added.

### PDF and export

- **Full PDF** with a cover (including the institution's logo), title page, epigraph, abstracts
  in both languages with keywords, table of contents, lists of figures, tables and charts,
  references, appendices and annexes. Page numbering follows NBR 14724.
- **Quick PDF (draft)**: the text with numbering, citations and references, without the
  front matter, and much faster.
- Document settings: font size, line spacing, A4 or Letter paper, and a configurable footer (page
  number, document title, chapter name). Also the code block theme and the cover details:
  authors, advisor, institution, city and year.
- Export to **Word (.docx)**, **Markdown (.md)**, a **source package (.zip)** and
  **references (.bib)**.
- **Compile errors, explained**: the dialog names the chapter and section where the error is,
  quotes the passage, highlights the offending character and lists every place it occurs. It
  also offers **Show in text**, the LaTeX error, the full log, *Copy error* and *Ask the
  Assistant*. Raw LaTeX output is never the main message.

### Writing Assistant (DeepSeek)

- Actions on the selection: improve clarity, make it more formal, simplify, summarise, expand,
  fix grammar and spelling, and translate (Portuguese ↔ English). It also continues the text and
  suggests a figure caption from the image.
- **Chat with tools**. The Assistant can:
  - search for references and add them (Crossref/DOI);
  - list and register acronyms, and mark them in the text;
  - read chapters and insert citations;
  - check the document and look up the last PDF error;
  - propose text changes, which only reach the document after you accept them.

  Everything can be undone with `Ctrl+Z`.
- **Send along**: choose what goes with each message: nothing, the whole document, one chapter,
  or a single section or subsection. The last PDF error can be added too.
- Formulas suggested by the Assistant (such as `$\mathrm{min}^{-1}$`) become equations in the
  editor.
- The API key is encrypted on the server and never sent to the browser. The administrator sets
  the model and an hourly request limit.

### Review and writing aids

- **Check document**: problems with settings, structure, figures and tables, references and
  cross-references, plus punctuation and capitalisation, each with a link to the spot in the
  text.
- **Style review** in the editor: long sentences, repeated words, colloquialisms, first person,
  informal language, vague words and wordy habits (Portuguese and English).
- **Phrase bank** of academic phrases by purpose (introducing the topic, stating objectives,
  justifying, citing, comparing, contrasting, methods, results, discussion, limitations,
  conclusion, transitions).
- **Writing statistics**: a daily goal, a chart of words written per day, per-chapter goals and
  a small celebration when a goal is reached.
- **Outline** of the whole document, to jump between chapters and sections.

### Collaboration and history

- **Share** a project as **editor** or **reviewer** (reviewers can read and comment only).
- **Simultaneous writing** with live presence:
  - avatars of everyone in the project;
  - a margin marker on the block each person is in;
  - a per-chapter lock, so nobody overwrites someone else's text.
- **Comments** on the text, which can be resolved and reopened.
- **History** with automatic snapshots (a pause in writing, a chapter switch, before a PDF) and
  manual ones. Compare versions and restore chapters.
- **Autosave** 3 s after you stop typing, with "Editing" and "Saving…" indicators.

### Administration

- No self-registration: the administrator creates, edits and removes users. Each user can
  change their own password.
- Assistant settings: key, model, URL and hourly limit.
- Version, commit and last update date in "About editMytex". The editor shows a notice when a new
  version is available.

## Screenshots

**The PDF.** A dissertation's cover, table of contents and chapters, generated from the editor
with no LaTeX written by hand.

<p align="center"><img src="docs/screenshots/pdf.png" alt="Pages of a generated PDF: cover, table of contents, introduction and method with figure, table and equations" width="900"></p>

**Compile errors, explained.** The error dialog shows where the error is, what the offending
character is, and how to fix it.

<p align="center"><img src="docs/screenshots/compile-error.png" alt="Compile error dialog showing the chapter, section, passage and character, with the LaTeX error expanded" width="900"></p>

**The Assistant.** Choose what goes with each message, down to a single section.

<p align="center"><img src="docs/screenshots/assistant.png" alt="The Assistant panel with a section chosen in Send along" width="900"></p>

**The command palette.** Every action, searchable with `Ctrl+K`.

<p align="center"><img src="docs/screenshots/palette.png" alt="The command palette searching for equation commands" width="900"></p>

**Projects.**

<p align="center"><img src="docs/screenshots/projects.png" alt="The project list" width="900"></p>

## Getting started

### With Docker (recommended)

The image ships Node 24, Pandoc and TeX Live with abnTeX2. During the build it compiles sample
documents and fails if any PDF is not produced.

```bash
cp .env.example .env        # set at least ADMIN_PASSWORD
docker compose up -d --build
```

Then open `http://localhost:3000` and sign in with `ADMIN_USERNAME` / `ADMIN_PASSWORD`. Data
(the SQLite database, images and PDFs) is kept in the `acadoc-data` volume.

| Variable | Purpose |
|---|---|
| `ADMIN_USERNAME`, `ADMIN_PASSWORD` | Administrator created on first start |
| `COOKIE_SECURE` | `true` behind HTTPS |
| `APP_SECRET` | Secret that encrypts the Assistant's API key; generated if missing |
| `BIND_ADDR`, `PORT` | Published interface and port (default `127.0.0.1:3000`) |
| `PDF_ENGINE` | `pdflatex` (image default), `xelatex` or `tectonic` |
| `DEEPSEEK_API_KEY`, `DEEPSEEK_MODEL`, `DEEPSEEK_BASE_URL` | Initial Assistant settings (also editable in the admin area) |
| `ASSISTANT_RATE_PER_HOUR` | Assistant requests per user per hour |

### Without Docker

Requirements: Node 24+, pnpm 10, Pandoc and a LaTeX engine (TeX Live with abnTeX2, or Tectonic).

```bash
pnpm install
cp .env.example .env
pnpm dev                    # server and frontend in development mode
```

## Development

A pnpm monorepo in TypeScript:

```
apps/web         Frontend: React 19, Vite, TipTap 3, MathLive, KaTeX
apps/server      API: Fastify 5, node:sqlite, Pandoc + LaTeX compilation, Assistant
packages/shared  Types, API contract and pure converters (editor JSON → Markdown, BibTeX, pasted LaTeX)
templates/       LaTeX templates (ABNT, SBC, IEEE, draft) and CSL styles
docker/          Image smoke test and deployment scripts
e2e/             End-to-end tests (Playwright)
```

```bash
pnpm typecheck              # type-check every package
pnpm test                   # unit and integration tests (Vitest)
pnpm test:e2e               # end-to-end tests (Playwright)
pnpm build                  # production build
pnpm i18n check             # every interface text has an English translation
```

### Translating the interface

All interface texts live in one file per language:
[`packages/shared/src/i18n/locales/en.json`](packages/shared/src/i18n/locales/en.json). The code
calls `t('Gerar PDF')`, and the Portuguese text is the key. Variables are written as `{name}`:
`t('Capítulo {0}', { 0: number })`.

- `pnpm i18n sync` adds new texts found in the code to every catalog (empty) and removes the
  ones no longer used.
- `pnpm i18n check` lists the texts that still have no translation. A unit test fails if any is
  missing.
- A new language is a new `locales/<code>.json` file plus an entry in `UI_LOCALES` in
  `packages/shared/src/i18n/index.ts`.

The chosen language is kept in the browser and sent to the server in the `editmytex_lang` cookie,
so error messages and the Assistant's replies follow it. The document language (used in the PDF)
is a separate per-project setting.

The compile pipeline, the conversion rules, simultaneous writing and the Assistant are described
in [`docs/ARQUITETURA.md`](docs/ARQUITETURA.md). The interface principles are in
[`docs/UX-PRINCIPIOS.md`](docs/UX-PRINCIPIOS.md). Both are in Portuguese.

## Deployment

Production is updated with `git push`. A hook on the server takes the steps below:

1. backs up the data;
2. builds the image while the current version keeps running;
3. swaps the container;
4. rolls back if the new container doesn't become healthy.

```bash
git push producao main
```

The initial setup (repository on the server, hook and the `producao` remote) is done by
[`docker/deploy/instalar.sh`](docker/deploy/instalar.sh).
