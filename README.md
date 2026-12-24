# linjiw.github.io

Website of [Linji (Joey) Wang](https://linjiw.github.io/), a Computer Science
Ph.D. researcher at George Mason University's RobotiXX Lab who builds training
methods that adapt to the robot.

## Pages

- `/`: a playable scene with a simulated G1, and the whole person below it
- `/research/`: one idea, three methods, all papers
- `/cv/`: the resume, also as [a one-page PDF](https://linjiw.github.io/assets/pdf/resume.pdf)
  and [a two-page CV](https://linjiw.github.io/assets/pdf/cv.pdf)
- `/os/` and `/canvas/`: earlier front pages
- `/kimonav/` and `/research/program/`: research notebooks
- `/assets/papers.bib`: the papers as BibTeX, without the LUCID preprint

Older addresses lead to the place that replaced them.

## What is edited here, and what is not

`index.html`, `404.html`, `research/`, `cv/`, the folders with redirects,
`assets/arena/`, `assets/sheet/`, `assets/papers.bib` and the two resume PDFs are
the output of a separate build. Do not edit them: they are copied in as a whole.

Edited here: `_bibliography/papers.bib` (the source of every paper entry),
`_pages/os.html`, `_pages/canvas.html`, the post in `_posts/`, and `_config.yml`.

Every result on the site comes from a paper and stands beside its baseline.
`CLAUDE.md` has the content and authorship rules.

## Local development

```bash
bundle install
JEKYLL_ENV=production bundle exec jekyll build
bundle exec jekyll serve
```

Open `http://localhost:4000`. GitHub Actions builds and deploys every push to `main`.

## Theme and licenses

The blog post uses [al-folio](https://github.com/alshedivat/al-folio) for
[Jekyll](https://jekyllrb.com/). The licenses of the robot model, the 3D library
and the fonts are linked from the foot of the front page.
