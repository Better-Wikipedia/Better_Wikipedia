# Better Wikipedia

A thoughtfully improved, desktop-first Wikipedia reader designed by a physicist. Better Wikipedia makes everyday reading, research, and navigation smoother for everyone, while adding physics-aware search, structured learning paths, first-class equation tools, and other features shaped by a deeper understanding of scientific content.

## Features

### A better everyday reader

- Tabbed browsing with back, forward, home, direct tab selection, and new-tab link handling
- Drag-to-reorder tabs, custom named and colored tab groups with collapse controls, independently scrolling side-by-side tabs, and open-tab search
- Global Spotlight-style search with `Ctrl+Shift+Space`, even while Better Wikipedia is not focused
- Live English Wikipedia search with fast general results and optional physics-aware ranking
- Curated home-page learning paths for classical mechanics, quantum physics, relativity, and thermal physics
- Curated prerequisites and related-concept maps on supported physics articles
- Automatically generated, scroll-aware table of contents
- Rainbow text highlights with inline notes, section markers, and an expandable notes navigator
- In-page find with previous/next match navigation
- Automatic offline fallback to saved article copies

### Scientific reading, without sacrificing simplicity

- Clean, sanitized Wikipedia article markup rendered as native content
- Native MathML equation display with an equation inspector and previous/next navigation
- Theme-aware theorem, proof, and equation boxes from mathematical Wikipedia articles
- Copy equations as LaTeX, MathML, or plain text
- Common physics-symbol context and keyboard-focusable equations
- Responsive, scrollable tables and expandable Wikipedia series sections
- Seven themes: Quantum, solarised Dark, solarised Light, Paper, Glass Dark, Glass Light, and Aurora
- Theme-aware logo and taskbar icon colors, with manual overrides when desired
- Custom accent colors and comfortable or compact interface density
- Adjustable article font, text size, and line spacing
- Optional animated home-page particle field that respects the system reduced-motion preference

### Research library

- Article bookmarks and categorized inline-highlight notes linked to their source pages
- Named collections for organizing articles
- Citations in plain-text, Markdown, and BibTeX formats
- IndexedDB-backed offline article copies
- Library controls for reopening, removing, and organizing saved material

### Reliability and desktop behavior

- Restores open tabs, tab history, active tab, and reading positions between launches
- Cancellable article requests and retryable article-loading errors
- Validated Electron IPC, a restricted preload bridge, sandboxed renderer processes, and sanitized image/link handling
- Single-instance application behavior
- Opens English Wikipedia article links from the Better Wikipedia browser extension
- External links opened in the system browser
- Windows MSIX, NSIS installer, and portable executable packaging

## Screenshots
### A simpler interface with useful features built in
![Sample image of starry night with notes visible in the app](image.png)
### Physicist-designed tools for equations and technical articles
![Sample image of classical mechanics with equations visible in the app](image-1.png)

## Requirements

- Windows 10 or later recommended
- [Node.js](https://nodejs.org/) and npm for development or source builds
- An internet connection for Wikipedia content and images

## Install and Run

Install dependencies and start the development build:

```powershell
npm install
npm start
```

`npm start` builds the Tailwind CSS bundle and launches the Electron app.

## Build

Create the Windows MSIX package, installer, and portable executable:

```powershell
npm run dist
```

Artifacts are written to `dist\`:

```text
BetterWikipedia.exe                    Portable application
BetterWikipedia-1.0.0-x64.msix         MSIX package
BetterWikipedia-Setup-1.0.0.exe        NSIS installer
```

The generated setup version follows the version in `package.json`.

The MSIX is unsigned when no Windows code-signing certificate is configured, which is suitable for producing a Store submission package. Its manifest uses the Microsoft Store package identity `IanCullinane.BetterWikipedia`, publisher ID `CN=34848D5A-652E-4B16-B1BC-0E1905D57BEF`, and `Ian Cullinane` as the publisher display name. It targets Windows 10 build 17763 or later. For direct installation, sign it with a certificate whose subject matches the configured publisher ID. If the package reservation changes in Partner Center, update `build.appx.identityName`, `build.appx.publisher`, and `build.appx.publisherDisplayName` with the exact assigned values before building. Electron apps require the `runFullTrust` capability, which Microsoft Store partners may need to request approval for.

The app registers the `betterwiki://` URL protocol so the Better Wikipedia browser extension can open English Wikipedia articles in the desktop reader.

See [PRIVACY_POLICY.md](PRIVACY_POLICY.md) for the privacy policy based on the application's current data handling.

## Test

```powershell
npm test
```

The test command runs unit tests for article handling, storage, physics utilities, and IPC policy, followed by an Electron startup smoke test.

To rebuild only the CSS or application icon:

```powershell
npm run css
npm run icon
```

## Keyboard Shortcuts

| Shortcut | Action |
| --- | --- |
| `Ctrl+Shift+Space` | Toggle global Spotlight search |
| `Ctrl+K` | Open Spotlight search while the app is focused |
| `Ctrl+Shift+A` | Search and switch between open tabs |
| `Ctrl+F` | Find in the current page |
| `Enter` / `Shift+Enter` in Find | Next / previous match |
| `Esc` | Close the active dialog, settings, find bar, or Spotlight |
| `Ctrl+.` | Show keyboard shortcuts |
| `Ctrl+T` | Create a new tab |
| `Ctrl+W` | Close the active tab |
| `Ctrl+Tab` | Switch to the next tab |
| `Ctrl+Shift+Tab` | Switch to the previous tab |
| `Ctrl+1` through `Ctrl+9` | Switch to a tab by position |
| `Alt+Left` / `Alt+Right` | Navigate backward / forward |
| Click or focus an equation, then press `Enter` | Open the equation inspector |
| `Up` / `Down` | Select a Spotlight search result |
| `Enter` | Open the selected result |
| `Ctrl+Enter` | Open the selected result in a new tab |
| Ctrl-click or middle-click an article link | Open the link in a new tab |

All app shortcuts can be changed in **Settings > Keyboard shortcuts**. The global
Spotlight shortcut is registered system-wide and can be changed there too.

## Project Structure

```text
main.js              Electron main process and global shortcuts
preload.js           Restricted renderer-to-main IPC bridge
ipc-policy.js        Renderer-to-main request validation
src/index.html       Main browser window
src/app.js           Tabs, navigation, dialogs, settings, and article tools
src/article.js       Article sanitization, text extraction, and equation conversion
src/physics.js        Physics ranking, learning paths, and concept relationships
src/storage.js       Local library, citations, and IndexedDB offline storage
src/spotlight.html   Spotlight search window
src/spotlight.js     Live Wikipedia search and result interaction
src/input.css        Tailwind source and application styles
src/tw.css           Generated Tailwind CSS bundle
tests/               Unit tests and Electron startup smoke test
tools/make-icon.js   Application icon generator
build/icon.png       Generated application icon
```

## How It Works

Better Wikipedia fetches article markup and search results from the English Wikipedia MediaWiki API. Search combines Wikipedia prefix matches with a physics-category query, then re-ranks the merged results with local physics topic metadata. Article HTML is sanitized before display, and remote article requests are cancelled when tab navigation changes.

Electron renderer code accesses desktop functionality only through the narrow API exposed by `preload.js`, with request validation in `ipc-policy.js`. External URLs are passed to the system browser rather than rendered inside the app.

## Local Data and Offline Use

Session state, reading preferences, bookmarks, notes, and collections are stored locally for the Electron user-data profile. Offline article copies are stored in IndexedDB. These features do not sync to a remote account.

Saving an article for offline reading is explicit: open an article, choose **Save offline**, and Better Wikipedia will store a sanitized copy. If a later online request fails, the app automatically attempts to load that saved copy. Images and other remotely hosted assets may still require a connection.

## License

ISC
