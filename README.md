# CFOP Trainer

An interactive, browser-based CFOP Rubik’s Cube learning and practice website.

## Learning stages

- **Cross:** intuitive white-cross lessons and state-based challenges. The trainer verifies the four bottom cross edges and their side-centre alignment without requiring a fixed algorithm.
- **F2L:** 58 verified corner-edge cases, grouped into learning folders with interactive demonstrations and practice.
- **OLL:** 57 verified cases, including a structured 2-Look learning path.
- **PLL:** 21 verified cases, including a 2-Look learning path.

## Run locally

Open `index.html` in a browser, or serve this directory with:

```bash
python -m http.server 8000
```

Then visit http://localhost:8000.

## Deploy

This repository is configured for GitHub Pages. Enable Pages in repository settings and select **GitHub Actions** as the build/deployment source, or use the included workflow.

The app is client-side. Learning and practice progress are stored in browser storage. Cross progress is stored separately from the algorithm-case stages.

## Contributing with the DESIGN and TINKERING chats

Read [CHAT-WORKFLOW.md](./CHAT-WORKFLOW.md) before making changes. DESIGN implements visual/UI changes on `design-updates`; TINKERING implements cube logic and functional changes on `feature-updates`. Both work through pull requests to `main`, and neither works directly on the deployment branch.
