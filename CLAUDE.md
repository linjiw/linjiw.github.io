# CLAUDE.md

This file provides guidance to Claude Code (claude.ai/code) when working with this repository.

## Repository Overview

Personal academic website for Linji Wang (robotics Ph.D. student, RobotiXX Lab,
George Mason University), built with Jekyll using the al-folio theme.

**Website URL**: https://linjiw.github.io/
**Repository**: https://github.com/linjiw/linjiw.github.io

## Quick Commands

```bash
bundle install               # install dependencies
bundle exec jekyll serve     # local server
bundle exec jekyll build     # production build
```

Deployment is automatic via GitHub Actions on push to `main`
(`.github/workflows/deploy.yml`). The resume PDF is rebuilt automatically from
`resume.tex` by `.github/workflows/build-resume.yml`.

## Content architecture — one source of truth per artifact

**Four "worlds", one site.** The front door (`/`) is the playable resume
(`_pages/arena.html` + `assets/arena/`). Both are the output of a separate
build, copied in whole: never edit them by hand. **linji OS** (`_pages/os.html`) is at
`/os/`, the infinite research map at `/canvas/`, and the conventional al-folio
site at `/classic/` (`_pages/about.md`). A bottom-center pill
(`_includes/world_nav.liquid`) switches between them in order **01 arena · 02 os
· 03 canvas · 04 classic**. It floats on the OS and canvas views and sits
beneath the footer in the classic view; the arena page links to the other three
from its own footer. The al-folio navbar (brand + About link) points at
`/classic/`, not `/`.

| Artifact | Source of truth | Renders as |
|---|---|---|
| Front door (arena) | `_pages/arena.html` + `assets/arena/` (copied build output, do not edit) | / (layout: none; has its own SEO/OG/JSON-LD) |
| linji OS | `_pages/os.html` | /os/ (layout: none; has its own SEO/OG/JSON-LD) |
| Publications | `_bibliography/papers.bib` | /publications/, classic selected papers |
| Site CV | `assets/json/resume.json` | /cv/ (via `_layouts/cv.liquid`) |
| PDF resume | `resume.tex` | `assets/pdf/resume.pdf` (built by CI) |
| Interactive research story | `_pages/research.html` + `assets/research/` | /research/ |
| Research program review | `_data/research_program.json` + `_pages/research-program.html` | /research/program/; JSON export generated from the same data |
| Classic bio | `_pages/about.md` | /classic/ |
| News | `_news/*.md` | classic announcements |
| Projects | `_projects/*.md` | /projects/ |

There is intentionally **no** `_data/cv.yml` (removed — it was dead code) and
**no** publication-sync script. When publications change, update `papers.bib`,
`resume.json`, and `resume.tex` by hand — all three are small.

Note: on /cv/, the `volunteer` key of resume.json renders under the heading
"Teaching" and `work` renders as "Experience" (mapped in `_layouts/cv.liquid`).

## Content rules (important)

- **Every quantitative claim must come from a published paper's abstract or a
  verifiable source.** Current canonical numbers: GACL +6.8%/+6.1% success;
  RTW +2.35% navigation, +122.62% off-road mobility, 3× faster training, 5/5 vs
  2/5 physical trials; MTC: 348 trajectories across 145 scenes; DDP/RobotiXX:
  2nd place in both simulation and physical phases of the 2025 BARN Challenge.
- Wang's published research is **navigation and locomotion** (wheeled UGV,
  quadruped, off-road, and scene-aware humanoid locomotion). LUCID humanoid domain-randomization research is a candidate-confirmed 2026
  preprint (`assets/pdf/lucid-preprint.pdf`), not an accepted ICRA paper. Attribute
  its results to the study; do not invent author order or personal component ownership.
- Authorship matters: GACL is first-author; RTW is co-first-author with Tong Xu;
  MTC and DDP are 3rd-author, ADP is 4th-author, and II-NVM/ColorMap-VIO are
  5th-author collaborations.
- **Private material never enters this repo** (it is public and served verbatim):
  no tailored resumes, no employer-internal notes, no job-search artifacts.
  See `.gitignore` for the private paths.
- Google Scholar ID is `VURUgFMAAAAJ` (in `_data/socials.yml`).

## Publications (papers.bib)

Seven bibliography entries (LUCID is linked from the research page and CV as a
preprint; do not invent a BibTeX author list from its anonymous PDF): GACL, RTW, DDP, II-NVM, Adaptive Dynamics Planning,
ColorMap-VIO, and Moving Through Clutter. DDP carries the corrected BARN
Challenge `award`/`award_name`; II-NVM has the real open-source repository. Do
not add `code=`/`slides=` fields pointing at PDFs, and do not put submission
numbers in `note=`.

## Key config facts

- `title: blank` in `_config.yml` is the al-folio sentinel meaning "use the full
  name" — do NOT change it to an empty string (that breaks every `<title>`).
- `max_author_limit` is intentionally blank so "Wang, Linji" is always visible.
- Working files (CLAUDE.md, AGENTS.md, PLAN.md, resume.tex) are in the Jekyll
  `exclude:` list so they are not served on the live site.

## Overhaul plan

`PLAN.md` tracks the phased website/resume overhaul (content accuracy → resume
consolidation → publications presentation → visual identity → SEO). Check items
off as they are completed.

## Adaptive-training story

Keep GACL task selection, RTW auxiliary-weight adaptation, and LUCID domain
randomization distinct. They support one research agenda, not a jointly evaluated
three-axis system. RTW weights need not fade monotonically. LUCID uses a frozen
temporal encoder and bounded PI scheduler with return-based backoff, not an RL
teacher policy. Its encoder/scheduler are training components. Preserve baseline,
sample size, simulation/physical boundaries, and preprint status in results.

The research-page animations and scheduler demo are explanatory, not experimental
trajectories. Keep motion controls, reduced-motion support, keyboard operation,
and small-screen layout working. The G1 residual/base integration remains a
separate prototype until direct evidence establishes its hardware validation.
