# Kiroween 2026 submission checklist

Source: [official rules](https://kiroween.devpost.com/rules), read on 2026-11-19. Re-read them before submitting in
case they change.

## Key dates (from the rules)

| Event | Pacific Time | Türkiye (UTC+3) |
| --- | --- | --- |
| Submission period opens | Oct 30, 2026, 9:00 am | Oct 30, 19:00 |
| **Submission deadline** | **Dec 4, 2026, 2:00 pm (PST)** | **Dec 5, 01:00** |
| Judging | Dec 16, 2026 – Jan 29, 2027 | |
| Winners announced | around Feb 3, 2027 | |

Suggested internal deadline: everything uploaded by **Dec 3**.

## Requirements

Status key: ✅ done in the repo · 🟡 prepared, needs owner action · ⬜ not started

| # | Requirement (rules) | Status | Evidence / owner action |
| --- | --- | --- | --- |
| 1 | Working software application built with Kiro, in a category | ✅ | App in `src/`; category **Resurrection** |
| 2 | Runs consistently and works as shown in the video and description | ✅ | `docs/verification.md` (238 + 28 tests, 6 e2e journeys) |
| 3 | New project made during the submission period; disclose pre-existing code | ✅ | Git history starts 2026-11-19; third-party libraries listed in README and `devpost-description.md` |
| 4 | Text description of features and functionality | 🟡 | Draft in `docs/devpost-description.md`; owner pastes it into Devpost |
| 5 | URL to the functional app, free for judges | 🟡 | Owner: push the repo, enable GitHub Pages (source "GitHub Actions"), run **Deploy to GitHub Pages**, then put the URL in README and Devpost |
| 6 | Demo video < 3 minutes, public on YouTube, showing the app running on its platform | ⬜ | Owner records it using `docs/demo-script.md`. No third-party trademarks or copyrighted music |
| 7 | Public GitHub repository (not GitLab or Bitbucket) with all source, assets and instructions | 🟡 | Ready locally; owner creates the public repo and pushes `main` |
| 8 | Open-source license detectable in GitHub's About section | ✅/🟡 | `LICENSE` (MIT) at the root; owner checks that GitHub shows "MIT license" after pushing |
| 9 | `/.kiro` directory at the repo root, **not** gitignored | ✅ | 19 files tracked (`git ls-files .kiro`); `.gitignore` has a note not to ignore it |
| 10 | Kiro usage write-up (specs, hooks, steering, agents, MCP, powers) | ✅ | `docs/kiro-development-story.md`; paste the summary into the Devpost field |
| 11 | Identify category and bonus category | 🟡 | Owner selects Resurrection + Best Student Project in the form |
| 12 | Everything in English | ✅ | Repo, UI and drafts are in English |
| 13 | Original work, no infringing material | ✅ | All assets created for the project (`public/samples/README.md`) |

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
- **Bonus Blog:** a public blog post about Kiro and this build, published during the submission period, stating it
  was written for the Kiroween 2026 hackathon. Submit its URL.

## Pre-submission run (do this on the final commit)

```bash
npm ci
npm run verify
npm run test:e2e
npm run bench        # refresh docs/robustness-report.md if the codec changed
```

- [ ] All commands pass on the final commit
- [ ] The deployed URL works in a private window: run the 60-second demo end to end
- [ ] Decode a WAV downloaded from the deployed site in a second browser
- [ ] README "Live demo" line updated with the real URL
- [ ] Video is public and plays without signing in; its length is under 3:00
- [ ] Devpost fields: description, Kiro write-up, URLs (app, repo, video), category, bonus category, student details
- [ ] No personal data in the repo (`git grep` your name, email, school)

## Agent boundaries

The agent has not pushed, deployed, published, uploaded or submitted anything. Those steps need the owner.
