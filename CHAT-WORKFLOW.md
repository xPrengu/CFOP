# CFOP Chat Collaboration Workflow

This file is the source of truth for how the DESIGN and TINKERING chats work on this repository.

## Core rule

Both chats are repository contributors. DESIGN must implement approved visual changes in the actual website source; it must not stop after producing recommendations or visual specifications. TINKERING implements functional and cube-engine changes. Keep `main` stable and never have both chats push to the same branch.

## Ownership

### DESIGN — visual implementation

DESIGN owns the website's presentation and user experience. It is expected to:

- Inspect the current live site and repository before changing anything.
- Decide the visual direction and implement it in the real codebase.
- Directly edit visual styles, responsive layouts, spacing, typography, hierarchy, navigation appearance, cards, panels, buttons, states, and visual feedback.
- Own `style.css`, visual markup in `index.html`, and presentation/template portions of `ui.js`.
- Make UI-level interaction changes when they are necessary to deliver the design (for example, collapsible category presentation or responsive navigation), while preserving existing cube behavior.
- Preview and test the actual website at desktop and mobile sizes.
- Commit and push completed work to `design-updates`, then open a pull request targeting `main`.
- Report changed files, commit/PR links, checks performed, and anything not verified.

A design specification is useful as a planning step, but it is not the deliverable by itself. The deliverable is the implemented, committed website change.

### TINKERING — functional implementation

TINKERING owns:

- Cube engine and state logic.
- Algorithms, case data, notation parsing, move execution and cube validation.
- Functional learning/practice flows, timers, answer checking, persistence and technical bug fixes.
- Animations when they alter cube behavior, timing, move execution or other functional logic.

TINKERING works on `feature-updates` and opens a pull request targeting `main`. Avoid broad visual restyling; coordinate with DESIGN for presentation changes.

## Branch and synchronization rules

1. `main` is the stable deployment branch. Neither chat should work directly on it.
2. DESIGN uses `design-updates`. TINKERING uses `feature-updates`.
3. Before editing, each chat must inspect the current GitHub branch, latest commit, and working-tree status. Never assume the local checkout is current.
4. Use separate local clones or Git worktrees for simultaneous OpenCode sessions. Do not point two sessions at one working directory.
5. Never overwrite uncommitted work, force-push, or reset another chat's branch.
6. Both chats may need to edit `ui.js`. Before doing so, check for an open PR or recent commits affecting it. If the other branch has an active change to the same file, coordinate and let one branch finish/merge first.
7. Merge only one PR at a time. After a PR is merged into `main`, update the remaining branch from the new `main` before continuing; resolve conflicts deliberately.
8. Do not merge a PR automatically unless the repository owner asks for it. A PR updates GitHub, but the public GitHub Pages site deploys from `main` only.

## Required workflow for every task

1. **Inspect:** Open the live site, inspect the relevant repository files and current branch, and understand existing behavior before editing.
2. **Plan:** Identify the intended change, files likely to be touched, and any overlap with the other chat's work.
3. **Branch:** Confirm the correct branch (`design-updates` or `feature-updates`). Never commit to `main`.
4. **Implement:** Make the actual source changes. Preserve existing algorithms, case data, cube controls and working features unless the task explicitly requires changing them.
5. **Validate:** Run syntax/build checks where available; test changed controls and responsive layouts. Do not claim a test passed unless it was actually run.
6. **Commit and push:** Commit to the assigned branch and verify the remote branch head contains the commit.
7. **Pull request:** Open or update a PR targeting `main`. Summarize changed files, behavior, checks, risks and remaining work.
8. **Handoff:** Tell the other chat which branch, files and behavior changed so it can avoid conflicting edits.

## GitHub Pages deployment

The repository's Pages workflow deploys on pushes to `main`. Changes pushed only to `design-updates` or `feature-updates` are safely stored in GitHub but are not yet visible on the public website. They become live after their PR is reviewed and merged into `main` and the Pages workflow completes.

## Non-negotiable

Do not merely describe changes that you are responsible for implementing. Make the changes in the repository, verify what you can, push them to the correct branch, and provide the PR link. Be explicit about any part that could not be tested or completed.
