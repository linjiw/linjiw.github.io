# CLAUDE.md

This file provides guidance to Claude Code (claude.ai/code) when working with this repository.

## Repository Overview

Personal website of Linji (Joey) Wang, Computer Science Ph.D. researcher at
George Mason University's RobotiXX Lab.

**Website URL**: https://linjiw.github.io/
**Repository**: https://github.com/linjiw/linjiw.github.io

A push to `main` deploys at once (`.github/workflows/deploy.yml`, GitHub Actions
with Jekyll). There is no staging step.

## Architecture: one sheet, one record

The site is one printed sheet: a playable scene with the whole person below it,
a research page and the resume. These pages, the PDFs and the redirects are the
**output of a separate build**. They are copied into this repository as plain
files without front matter, and Jekyll passes them on byte for byte. **Never edit
them here**: the next copy would undo it, and the resume, the pages and the PDFs
would no longer say the same.

| Address | File | Made by |
|---|---|---|
| `/` | `index.html`, `assets/arena/<hash>/`, `assets/sheet/<hash>/` | separate build |
| `/research/` | `research/index.html`, `assets/sheet/<hash>/` | separate build |
| `/cv/` | `cv/index.html`, `assets/sheet/<hash>/` | separate build |
| `/assets/research/social-card.png` | same path: today's share card at the address that old links ask for | separate build |
| `/404.html` | `404.html`, `assets/sheet/<hash>/` | separate build |
| `/assets/pdf/resume.pdf` (one page), `/assets/pdf/cv.pdf` (two) | same path | separate build |
| `/assets/papers.bib` | same path, made from `_bibliography/papers.bib` | separate build |
| old addresses | `blog/`, `classic/`, `news/`, `projects/`, `publications/`: one small page each that leads to the new address | separate build |
| `/os/`, `/canvas/` | `_pages/os.html`, `_pages/canvas.html` | by hand, here |
| `/kimonav/` and 13 sub-pages | `_pages/kimonav*.html`, `assets/kimonav/` | by hand, here |
| `/research/program/` | `_data/research_program.json`, `_pages/research-program.html`, `assets/research-program/` | by hand, here |
| `/blog/2025/zelda-claude-code/` | `_posts/`, with the al-folio layouts | by hand, here |
| `/feed.xml`, `/sitemap.xml` | `feed.xml`, jekyll-sitemap | Jekyll |

- `<hash>` is made from the files in the folder, so a visitor never gets a mix of
  two versions. Keep the `assets/arena/` and `assets/sheet/` folders of the release
  before the current one, because somebody may have the old page open.
- The bar of every page: Research, Papers, Resume, Email. The blog post has the
  same four words in `_includes/header.liquid`.
- `/os/` and `/canvas/` are linked only from the foot of the front page, and link
  back to `/`.
- An old address must never answer 404: links to them stand in applications and
  papers. The folders with redirects are kept out of the sitemap by the
  `defaults:` in `_config.yml`.

## Local build

```bash
bundle install
JEKYLL_ENV=production bundle exec jekyll build     # Ruby 3.2, about two minutes
```

## Content rules (important)

- **Every number must come from a published paper, the LUCID preprint or a
  verifiable source.** Beside each result stand its baseline, whose baseline it
  is, and "simulation" or "physical". The results on this site:

| Ours vs baseline | Where | Baseline | Source |
|---|---|---|---|
| 38 of 60 vs 23 of 60 trials | Physical G1, 40 ms added delay | the same scheduler on filtered joint error | LUCID, Table VII |
| 88.9% vs 79.8% completion | Simulation, full randomization | DORAEMON | LUCID, Table III |
| 73.8% vs 54.6% completion | Simulation, unseen 60 ms delay | DORAEMON | LUCID, Table III |
| 81.9% vs 76.7% success | Simulation, wheeled navigation | CLUTR | GACL, Table II |
| 79.2% vs 74.7% success | Simulation, quadruped | CLUTR | GACL, Table II |
| 5 of 5 vs 2 of 5 trials | Physical 1/10-scale vehicle | fixed expert-designed rewards | RTW, Table III |
| 76.7% vs 34.4% success | Simulation, off-road | fixed expert-designed rewards | RTW, Table II |

- Moving Through Clutter: 348 trajectories across 145 scenes. The RobotiXX team
  took 2nd place in both phases of the 2025 BARN Challenge with DDP; it is the
  team's award.
- LUCID is a 2026 preprint (`assets/pdf/lucid-preprint.pdf`), not an accepted
  paper. Its author list is withheld: do not invent an author order, a BibTeX
  entry or a personal part in it.
- Authorship: GACL first author; RTW co-first with Tong Xu; Moving Through Clutter
  and DDP 3rd, ADP 4th, II-NVM and ColorMap-VIO 5th.
- GACL adapts tasks, Reward Training Wheels adapts auxiliary rewards, LUCID paces
  domain randomization. They support one research idea; they were not evaluated
  together as one system. RTW weights need not fade monotonically. LUCID uses a
  frozen temporal encoder and a bounded PI scheduler with return-based backoff,
  not an RL teacher policy; both are parts of training. The G1 residual/base
  inference is a separate simulation prototype.
- **Private material never enters this repository** (it is public on every branch
  and served verbatim): no tailored resumes, no employer-internal notes, no
  job-search files, no unpublished work, no phone number. See `.gitignore`.

## Publications (`_bibliography/papers.bib`)

Seven entries: GACL, RTW, DDP, II-NVM, Adaptive Dynamics Planning, ColorMap-VIO
and Moving Through Clutter. The separate build reads this file for the paper list,
the resume and `/assets/papers.bib`, so correct a paper here and then build again.
Do not put submission numbers in `note=`.

## Config facts

- `title: blank` in `_config.yml` is the al-folio sentinel meaning "use the full
  name". Do not change it to an empty string: that breaks the `<title>` of the post.
- `assets/arena/*` and `assets/sheet/*` are kept out of the minifier.
- CLAUDE.md, AGENTS.md and README.md are in the `exclude:` list, so they are not
  served.
- Most of `_layouts/`, `_includes/`, `_sass/` and `assets/js/` is al-folio. Only the
  blog post still uses it.
