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
| 2 | Runs consistently and works as shown in the video and description | ✅ | `docs/verification.md` (324 fast + 34 slow tests, 15 e2e checks) |
| 3 | New project made during the submission period; disclose pre-existing code | ✅ | Git history starts 2026-11-19; third-party libraries listed in README and `devpost-description.md` |
| 4 | Text description of features and functionality | 🟡 | `docs/devpost-description.md`, in Devpost's section order; owner pastes it |
| 5 | URL to the working app, free for judges | 🟡 | Publishing step 4 below |
| 6 | Demo video < 3 minutes, public on YouTube, showing the app running on its platform | ⬜ | Owner records it with `docs/demo-script.md`. No third-party trademarks or copyrighted music |
| 7 | Public GitHub repository (not GitLab or Bitbucket) with all source, assets and instructions | 🟡 | Ready locally; publishing steps 1–2 |
| 8 | Open-source license detectable in GitHub's About section | 🟡 | `LICENSE` (MIT) at the root; check that GitHub shows "MIT license" after pushing |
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

1. **GitHub repository:** create a public repository (for example `tapeshift`) with no README, license or
   `.gitignore` (the repo already has them).
2. **Push:** add it as `origin` and push `main`. GitHub then runs `ci.yml` (`npm run verify` on Node 22) for the
   first time.
3. **Pages:** Settings → Pages → Source: **GitHub Actions**.
4. **Deploy:** Actions → **Deploy to GitHub Pages** → Run workflow. The site appears at
   `https://<user>.github.io/<repo>/`. Then put the URL into README ("Live demo") and the Devpost draft.
5. **Check the live site** in a private window: the 60-second demo end to end, and a WAV downloaded from the live site
   decoded in a second browser.
6. **Video:** record with `docs/demo-script.md`, upload to YouTube as public, check it plays signed out and runs under
   3:00.
7. **Devpost:** fill in every field from the table above and submit before the internal deadline.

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

- [ ] All commands pass on the final commit
- [ ] The GitHub Actions run of `ci.yml` is green
- [ ] The deployed URL works in a private window
- [ ] README "Live demo" line updated with the real URL
- [ ] Video is public and plays without signing in; its length is under 3:00
- [ ] Devpost fields complete, category and bonus selected
- [ ] No personal data in the repo or in commit metadata you do not want public (`git log --format='%an <%ae>'`)

## Agent boundaries

The agent does not push, deploy, publish, upload or submit anything without the owner's explicit approval for that
step.
