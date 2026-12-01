# Kiroween 2026 submission checklist

Sources: the [official rules](https://kiroween.devpost.com/rules), read on 2026-11-19, and the hackathon overview page,
re-read during the redesign. The rules page refused the agent's later fetch (HTTP 403), so re-read it in a browser
before submitting in case anything changed.

## Key dates (from the rules)

| Event | Pacific Time | Türkiye (UTC+3) |
| --- | --- | --- |
| Submission period opens | Oct 30, 2026, 9:00 am | Oct 30, 19:00 |
| **Submission deadline** | **Dec 4, 2026, 2:00 pm (PST)** | **Dec 5, 01:00** |
| Judging | Dec 16, 2026 – Jan 29, 2027 | |
| Winners announced | around Feb 3, 2027 | |

Suggested internal deadline: everything uploaded by **Dec 3**.

## Category

**Resurrection:** "Bring your favorite dead technology back to life." Here the dead technology is cassette data
storage (Kansas City Standard, 1975). Bonus: **Best Student Project: Resurrection**.
`docs/devpost-description.md` explains the fit in "Why it is a Resurrection".

The haunted interface was designed with Costume Contest in mind, and entering both categories was considered. The
overview page asks for one category per submission ("into one of the following categories"), so the owner kept
Resurrection on 2026-12-01. The interface stays as the app's design. Do not enter a second copy of the project in
another category.

## Requirements

Status key: ✅ done in the repo · 🟡 prepared, needs an owner action · ⬜ not started

| # | Requirement (rules) | Status | Evidence / owner action |
| --- | --- | --- | --- |
| 1 | Working software application built with Kiro, in a category | ✅ | App in `src/`; category **Resurrection** |
| 2 | Runs consistently and works as shown in the video and description | ✅ | `docs/verification.md` (324 fast + 34 slow tests, 16 e2e checks) |
| 3 | New project made during the submission period; disclose pre-existing code | ✅ | Git history starts 2026-11-19; third-party libraries listed in README and `devpost-description.md` |
| 4 | Text description of features and functionality | 🟡 | `docs/devpost-description.md`, in Devpost's section order; owner pastes it |
| 5 | URL to the working app, free for judges | ✅ | https://gratefultogod.github.io/tapeshift/ (GitHub Pages, deployed and smoke-tested on 2026-12-01) |
| 6 | Demo video < 3 minutes, public on YouTube, showing the app running on its platform | ⬜ | Owner records it with `docs/demo-script.md`. No third-party trademarks or copyrighted music |
| 7 | Public GitHub repository (not GitLab or Bitbucket) with all source, assets and instructions | ✅ | https://github.com/gratefultoGOD/tapeshift (public, `main` pushed; CI passed) |
| 8 | Open-source license detectable in GitHub's About section | ✅ | GitHub detects `LICENSE` as MIT |
| 9 | `/.kiro` directory at the repo root, **not** gitignored | ✅ | 23 files (`git ls-files .kiro` after the last commit); `.gitignore` has a note not to ignore it |
| 10 | Kiro usage write-up | ✅ | `docs/kiro-development-story.md`, with a section for each topic the rules list (IDE/CLI/Web/Crew, custom agents, hooks, specs, steering, MCP, PBT, powers) |
| 11 | Identify category and bonus prizes | 🟡 | Owner selects Resurrection and Best Student Project: Resurrection in the form |
| 12 | Everything in English | ✅ | Repo, UI and drafts are in English |
| 13 | Original work, no infringing material | ✅ | All assets created for the project (`public/samples/README.md`, SVG and CSS artwork) |

## Devpost form: where each field comes from

| Field | Source |
| --- | --- |
| Project name and tagline | `docs/devpost-description.md` (top) |
| About the project (story) | `docs/devpost-description.md`, from "Inspiration" to "What's next for TapeShift" |
| Built with | "Built with" line in `docs/devpost-description.md` |
| Kiro usage write-up | `docs/kiro-development-story.md` ("At a glance" table plus the sections it links) |
| Gallery images | `docs/screenshots/devpost/` (3:2) |
| Try it out links | live app URL, GitHub URL |
| Video | YouTube URL |
| Category, bonus prizes, student details | owner, in the form only |

## Publishing steps

Steps 1–5 were done on 2026-12-01 with the owner's approval (GitHub CLI signed in as the owner).

1. ✅ **GitHub repository:** https://github.com/gratefultoGOD/tapeshift (public, with description, topics and the live
   URL in the About section).
2. ✅ **Push:** `main` pushed. The first `ci.yml` run (`npm run verify` on Node 22) passed.
3. ✅ **Pages:** enabled with GitHub Actions as the source.
4. ✅ **Deploy:** **Deploy to GitHub Pages** ran and passed. To redeploy after a change: Actions → Deploy to GitHub
   Pages → Run workflow (or `gh workflow run deploy-pages.yml`).
5. ✅ **Live site checked** in Chrome: encode → download → decode in a fresh browser context; the recovered file's
   SHA-256 equals the original. The bundled worn sample decodes. No console errors.
6. ⬜ **Video:** record with `docs/demo-script.md` against the live URL, upload to YouTube as public, check it plays
   signed out and runs under 3:00.
7. ⬜ **Devpost:** fill in every field from the table above and submit before the internal deadline.

## Best Student Project: Resurrection (bonus)

Entered by the owner **only in the Devpost form**, never in the repository:

- [ ] LinkedIn profile
- [ ] Student email
- [ ] Year and degree
- [ ] School name
- [ ] Be ready to provide proof of enrollment if the organizers ask

## Optional bonus prizes (owner's choice)

- **Social Blitz:** a post on any platform that **starts with** `#KiroweenHackathon26` and shares a favorite thing
  about Kiro. Submit its URL.
- **Bonus Blog:** a public blog post about Kiro and this build on a third-party blog platform, published during the
  submission period, stating it was written for the Kiroween 2026 hackathon. Submit its URL.
- **Best Demo:** no extra step; all eligible submissions are considered.

## Pre-submission run (on the final commit)

```bash
npm ci
npm run verify
npm run test:e2e
npm run bench        # refresh docs/robustness-report.md if the codec changed
```

- [x] All commands pass on the final commit (local run and CI)
- [x] The GitHub Actions run of `ci.yml` is green
- [x] The deployed URL works (checked in fresh browser contexts)
- [x] README "Live demo" line updated with the real URL
- [ ] Video is public and plays without signing in; its length is under 3:00
- [ ] Devpost fields complete, category and bonus selected
- [ ] No personal data in the repo or in commit metadata you do not want public (`git log --format='%an <%ae>'`)

## Agent boundaries

The agent does not push, deploy, publish, upload or submit anything without the owner's explicit approval for that
step. The owner approved the repository, push and Pages deployment on 2026-12-01. The video upload and the Devpost
submission stay with the owner.
