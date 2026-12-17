# CHM Assistant

> A cross-platform desktop application for reading CHM files, creating Markdown documents, and compiling them into CHM files with a single click.

[CI](https://github.com/tagecode/chm-assistant/actions/workflows/ci.yml)
[License: MIT](LICENSE)
[Release](https://github.com/tagecode/chm-assistant/releases)
[Electron](https://www.electronjs.org/)
[pnpm](https://pnpm.io/)

[中文](README.md) · [Install](#install) · [Features](#features) · [Development](#development) · [Docs](#docs) · [Contributing](#contributing) · [License](#license)

---

## Overview

**CHM Assistant** (中文名：**CHM 助手**) combines CHM reading and Markdown authoring in one desktop app: open `.chm` files, maintain help projects in Markdown, compile with one click, and preview builds in the built-in reader.

The latest release is **v0.3.0**, focused on an interaction overhaul (command palette, full keyboard shortcuts, immersive reader, undoable deletes, warm brand). See [docs/feature.md](docs/feature.md) for scope and [CHANGELOG.md](CHANGELOG.md) for changes.

---

## Features

- **CHM reading** — TOC / index navigation, back/forward, full-text search, in-page find, GBK / UTF-8 encoding, multiple themes
- **Markdown authoring** — Monaco editor, project tree, asset management, live preview, jump to line from compile logs
- **CHM to Markdown** — use “Import Project from CHM…” on the home page (also in the File menu and command palette) with a `.chm` file and an empty folder to convert pages, TOC and referenced assets into an editable Markdown project
- **One-click compile** — Generates `.hhp` / `.hhc` / `.hhk`, invokes platform compilers to produce `.chm`, opens the result in the built-in reader
- **Cross-platform** — Consistent experience on macOS, Windows, and Linux; installers bundle `chmcmd` so no extra compiler setup is usually needed

Stack: [Electron](https://www.electronjs.org/) · [React](https://react.dev/) · [TypeScript](https://www.typescriptlang.org/) · [Vite](https://vite.dev/) · [Tailwind CSS](https://tailwindcss.com/) · [shadcn/ui](https://ui.shadcn.com/)

CHM parsing is based on [CHMLib](https://github.com/jedwing/CHMLib) (LGPL-2.1), wrapped via a Node native module (N-API).

---

## Platform support


| Platform | Architectures | Formats                 |
| -------- | ------------- | ----------------------- |
| macOS    | arm64, x64    | `.dmg`, `.zip`          |
| Windows  | x64           | NSIS installer (`.exe`) |
| Linux    | x64, arm64    | AppImage, `.deb`        |


---

## Install

Download the latest release (currently **v0.3.0**) from [GitHub Releases](https://github.com/tagecode/chm-assistant/releases/latest):

| Platform | Arch | Asset |
| --- | --- | --- |
| macOS | Apple Silicon | `CHM-Assistant-v0.3.0-mac-arm64.dmg` (or `.zip`) |
| macOS | Intel | `CHM-Assistant-v0.3.0-mac-x64.dmg` (or `.zip`) |
| Windows | x64 | `CHM-Assistant-v0.3.0-win-x64.exe` (installer) / `-portable.exe` |
| Linux | x64 | `CHM-Assistant-v0.3.0-linux-x86_64.AppImage` / `-amd64.deb` |
| Linux | arm64 | `CHM-Assistant-v0.3.0-linux-arm64.AppImage` / `-arm64.deb` |

Asset naming: `CHM-Assistant-v{version}-{os}-{arch}.{ext}`, e.g. `CHM-Assistant-v0.3.0-win-x64.exe`.

### Quick start

1. Install and launch CHM Assistant
2. **Read CHM** — Choose “Open CHM file” on the home screen, or drag a `.chm` onto the window
3. **Author & compile** — Create or open a project, write Markdown, then compile; the output opens in the built-in reader

> ⚠️ This is a personal open-source project: installers are **not code-signed or notarized**. The OS may warn about an unknown developer, and updates are mostly manual. See [docs/UNSIGNED_BUILD.md](docs/UNSIGNED_BUILD.md) for first-launch steps and how to upgrade.

> **Notes**
>
> - Reading CHM **does not** require any compiler
> - For authoring, official installers bundle `chmcmd`; on Windows you can also point to `hhc.exe` (HTML Help Workshop) in settings
> - macOS install steps: [docs/mac-install.md](docs/mac-install.md)

Compiler details: [docs/compiler-setup.md](docs/compiler-setup.md)

---

## Development

### Requirements


| Dependency         | Version / notes                                                                                        |
| ------------------ | ------------------------------------------------------------------------------------------------------ |
| Node.js            | **24** (matches CI)                                                                                    |
| pnpm               | **9**                                                                                                  |
| Native build tools | macOS: Xcode CLT · Windows: VS Build Tools (C++) · Linux: see `scripts/ci-install-linux-build-deps.sh` |


### Run locally

```bash
git clone https://github.com/tagecode/chm-assistant.git
cd chm-assistant
pnpm install
pnpm run native:rebuild   # after first clone or native code changes
pnpm run dev
```

### Common commands


| Command               | Description                                        |
| --------------------- | -------------------------------------------------- |
| `pnpm run build`      | Typecheck + build renderer / main                  |
| `pnpm run lint`       | ESLint                                             |
| `pnpm run test:mvp`   | Build + static checks + Electron native smoke test |
| `pnpm run dist:mac`   | Package macOS installer                            |
| `pnpm run dist:win`   | Package Windows installer                          |
| `pnpm run dist:linux` | Package Linux installer                            |


Packaging runs `compilers:stage` to bundle `chmcmd`. CI and release flow: [docs/ci.md](docs/ci.md).

Release: bump `version` in `package.json`, push a matching tag (e.g. `v0.1.0`) to trigger the Release workflow.

---

## Docs


| Document                                                             | Description                        |
| -------------------------------------------------------------------- | ---------------------------------- |
| [docs/prd.md](docs/prd.md)                                           | Product requirements (PRD)         |
| [docs/feature.md](docs/feature.md)                                   | Feature roadmap                    |
| [docs/mvp.md](docs/mvp.md)                                           | MVP task list                      |
| [docs/compiler-setup.md](docs/compiler-setup.md)                     | CHM compiler setup & licensing     |
| [docs/ci.md](docs/ci.md)                                             | GitHub Actions packaging & release |
| [docs/UNSIGNED_BUILD.md](docs/UNSIGNED_BUILD.md)                     | Unsigned builds & upgrades         |
| [docs/mvp-acceptance-checklist.md](docs/mvp-acceptance-checklist.md) | MVP acceptance checklist           |
| [public/NOTICES.md](public/NOTICES.md)                               | Third-party licenses               |


---

## Contributing

Issues and feature discussion: [GitHub Issues](https://github.com/tagecode/chm-assistant/issues). Improvements via Pull Requests are welcome.

1. Fork the repo and branch from `main`
2. Run `pnpm run lint` and `pnpm run test:mvp` locally
3. Open a PR describing changes and how you tested

For larger changes, please open an Issue first to align scope.

---

## License


| Component                                   | License                                    |
| ------------------------------------------- | ------------------------------------------ |
| Application code in this repo               | [MIT](LICENSE) · Copyright © 2026 TageCode |
| [CHMLib](https://github.com/jedwing/CHMLib) | LGPL-2.1                                   |
| Bundled `chmcmd` in installers              | GPL-2                                      |


Full third-party notices: [public/NOTICES.md](public/NOTICES.md).