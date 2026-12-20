# AGENTS.md

Knowledge for anyone (human or agent) working on this site. Read this before changing anything.

## What this is

Rounak Bera's one-page personal website. A small voxel world floats on the screen, drawn as chunky pixel art, and can be turned and zoomed. The owner's voxel head and name hang above it, and four tall landmarks carry the links. A shuffle button beside the name swaps in another world.

- **Static, no frameworks, no build step, no runtime dependencies.** Plain HTML, CSS and vanilla JS, with a small hand-written WebGL 2 renderer. Keep it that way. The only package is Wrangler, a dev dependency used to preview and deploy.
- The one exception is the voxel mesher, also written in Rust (`wasm/`) and compiled to WebAssembly. Its output, `public/js/mesh-wasm.js`, is committed, so deploying needs no Rust; rebuild it with `wasm/build.sh` after changing `wasm/src/lib.rs`. The JavaScript mesher in `vox.js` gives exactly the same result and is used wherever WebAssembly isn't available: keep the two in step.
- No fonts, images or models are downloaded: every letter, icon and building is generated from code as voxels.
- Source lives at `github.com/rounakbera/personal-website`. The site is served on the owner's own domain (DNS on Cloudflare).
- **Branches (owner):** whenever you push a new branch, open a pull request for it too.
- The previous version, a 2D pixel-art forest behind a parchment card, is in git history up to commit `822efe4`.

## Deploying (Cloudflare Workers, static assets)

- The site is a **static-assets-only Worker**: `wrangler.jsonc` points `assets.directory` at `public/`, and there is no Worker script. Only `public/` is uploaded; `AGENTS.md`, configs and `node_modules` never are.
- First time: `npm install`, then `npx wrangler login` (opens a browser to authorise).
- **Preview:** `npm run dev` (Wrangler's local server, same behaviour as production). **Deploy:** `npm run deploy`, which serves on `personal-website.<account>.workers.dev`.
- **Domain:** the site is served at `rounakbera.com` (zone on Cloudflare). The owner set it up in the dashboard, and it's also declared in `wrangler.jsonc` under `routes` (`custom_domain: true`), so a deploy keeps it attached.
- **Deploy on push (optional):** in the Cloudflare dashboard, connect the Worker to this GitHub repo (*Workers Builds*), with deploy command `npx wrangler deploy` and no build command.
- **PR previews:** Workers Builds runs `npx wrangler preview` for non-production branches. With `preview_urls: true` (applied by a production deploy) each one is served at `<branch>-personal-website.<subdomain>.workers.dev`, which Cloudflare marks `noindex`; the build check on the PR links to it.
- `public/_headers` sets security headers on every response (nosniff, referrer policy, no framing, no camera/mic/location, HSTS for a year incl. subdomains, COOP). Unknown paths return a plain 404 (`not_found_handling: "none"`).
- **Content-Security-Policy** (on `/` only, so the PDF viewer is unaffected): scripts, styles and images from the site itself only, with no inline scripts, `<style>` blocks or `style` attributes in the markup (setting `el.style` from a script is fine). The only outside origins allowed are Cloudflare Web Analytics' (beacon from static.cloudflareinsights.com, reports to /cdn-cgi/rum on this domain; Cloudflare injects its beacon script for real browsers, not for curl). Anything new from another origin (font, embed) needs a CSP entry. `'wasm-unsafe-eval'` lets the page compile the WebAssembly mesher (it allows nothing else) and `worker-src 'self'` lets it start the helper thread.
- **Set in the Cloudflare dashboard, not the repo** (zone `rounakbera.com` → SSL/TLS): encryption mode Full (strict), *Always Use HTTPS* on (HSTS only takes effect once HTTP redirects), Minimum TLS Version 1.2. The certificate is Cloudflare's Universal SSL (auto-renewing).

## Files

```
public/                 everything served to the browser (the Worker's static assets)
  index.html            markup: the stage (canvas and real links), and the plain page
  _headers              response headers for Cloudflare
  css/site.css          all styles
  js/
    boot.js             seasonal favicon; starts main.js, or shows the plain page if it can't run
    main.js             which world to show, sky colours, camera and sizing (fit()), pointer, links, labels, the frame loop
    worlds.js           the island, ruins and alien worlds; rivers, clouds, boats; specks (snow, leaves, pollen, rain)
    ruins.js            the four styles of ruins: palettes, landmarks, boats
    city.js             the city: schemes, buildings, landmarks, cars, airships
    head.js             head, name, icons, shuffle button, hanging signs
    make.js             builds a world or the fixed models (head, name, icons, signs) and meshes them; used by main.js and worker.js
    worker.js           the helper thread: builds the next world during a shuffle
    wmesh.js            the WebAssembly mesher, with vox.js's mesh() as its fallback
    mesh-wasm.js        built by wasm/build.sh: the WebAssembly mesher's bytes. Don't edit
    vox.js              seeded rng, hashes, noise; Model (a grid of voxels) and the mesher, which bakes shade and glow
    gl.js               the renderer: shaders (world, water, sky, specks, post), the colour palette, frame order
    art.js              icon bitmaps
  rounakbera_resume.pdf the résumé, linked from the scroll icon; X-Robots-Tag noindex
  robots.txt            allow all; points at the sitemap
  sitemap.xml           the one page, with the photo as its image
  favicon.ico           summer icon, for browsers that ask for /favicon.ico
  assets/
    portrait.jpg        320 px photo: the one image meant for search, and shown on the plain page
    icons/              seasonal favicons: {spring,summer,autumn,winter}-{32,192}.png, -180.png apple-touch on parchment
wasm/                   the mesher in Rust (src/lib.rs) and build.sh, which writes public/js/mesh-wasm.js
wrangler.jsonc          Cloudflare Workers config (static assets from public/, custom domain rounakbera.com)
package.json            npm scripts `dev` / `deploy`; Wrangler as the only (dev) dependency
AGENTS.md               this file
```

The scripts are native ES modules, so the page has to be served over HTTP. `index.html` preloads every module: add new ones to that list.

## Running and checking

- **Run:** `npm run dev` (Wrangler, same headers and CSP as production), or without Node `python3 -m http.server 8000 -d public` (no headers, so it won't catch CSP mistakes).
- **URL hash:** `#city-seed21-neon` pins a world (`island`, `desert`, `alien`, `city`), a seed and a style; any part can be left out. The page never writes to the address bar.
- **Visual checks:** headless screenshots with Playwright. Chromium needs `--use-gl=angle --use-angle=swiftshader --enable-unsafe-swiftshader --ignore-gpu-blocklist`. Rendering is in software there, so it says nothing about real frame rates, and two or three pages at once is the limit.
- `window.__world` is a small hook for those checks: `calm()` (true once everything has settled), `pick(x, y)` (what's under a point), `set({ yaw, pitch, zoom })`, `w()` (the current world).
- **Check every time:** all 16 styles; a wide screen, an upright phone (390×780), a landscape phone (844×340) and a tablet; zoomed right out (0.6) and turned round; and that all four links, the head and shuffle can be picked.
- **Always look at the render after a visual change.**

## Page structure

- `h1` is the name for screen readers and the plain page. The copied email address is built from it.
- `.stage` fills the screen: the canvas, then four links and the shuffle button as real, empty `a`/`button` elements (`.hit`). Each frame `main.js` moves them over their icons and landmarks, so focus, middle-click and screen readers work. What a pointer hits is decided by `pick()`, which walks a ray through the voxels: nothing can be clicked through something in front of it.
- `.plain` is the plain page (photo, name, links), shown when scripts are off (`@media (scripting: none)`), WebGL 2 is missing or a script fails (`boot.js` adds `.flat`). The photo is lazy, so it isn't fetched otherwise.
- If the graphics context is lost (phones do this to background tabs), the page reloads when it's restored.
- The page background is the island's opening sky, so nothing flashes before the first frame. `main.js` keeps `html`'s background and `theme-color` at the top colour of the sky, because Safari and Chrome tint their bars with them.

## Accessibility

- **No hover text** (owner): no `title` attributes anywhere. Names come from `aria-label`.
- **Keyboard:** Tab goes GitHub → LinkedIn → résumé → email → shuffle, each with a dashed `:focus-visible` outline and its label shown. Arrow keys turn the world.
- `#status` is a live region: "Copied!" or "Failed" for the email, and the new world's name after a shuffle.
- Nothing respects `prefers-reduced-motion` (owner's choice).

## Search and favicon (owner's rules)

- **Search results show the name and a one-liner.** The `<title>` is "Rounak Bera". The meta description (and `og:description`) is "senior software engineer · new york city": lowercase, a tag line rather than a sentence, no employer (owner). Open Graph and Twitter tags carry the title, the description and the photo.
- **The only image meant for search is the photo** (`assets/portrait.jpg`): the plain page's `img`, `og:image`, the `image` of the Person JSON-LD, and the image in `sitemap.xml`. Favicons stay crawlable, since search engines need them for the icon next to the result.
- **Seasonal favicon:** pixel trees drawn on a 16×16 grid, one per season. The static links point at summer and `boot.js` swaps them for the current season.

## Links

- **Email rule — important:** the literal address must never appear anywhere in the repo, the HTML or any asset.
  - Clicking copies an address built at runtime from the `h1` (lowercased, letters only) plus the Gmail domain.
  - The plain page and the `aria-label` only describe it ("first name + last name @gmail.com").
  - Grep for the address before every commit.
  - Exception (owner's call): the résumé PDF contains the address, inside its compressed streams (it isn't greppable in the raw file, and the PDF is only fetched on click).
- **Résumé:** `rounakbera_resume.pdf` (the owner's PDF, at the site root), loaded only when clicked and kept out of search with `X-Robots-Tag: noindex`. To update it, replace the file under the same name.
- GitHub, LinkedIn and the résumé open in a new tab, so the world on screen isn't lost.
- **Mouse:** pointing at an icon lifts it, turns it slowly and shows its label; a click whirls it once and follows it.
- **Touch:** the first tap shows the label and spins the icon for a second; the second tap follows it. Shuffle takes one tap. Icons have a minimum tap area larger than they're drawn on small screens.

## The worlds

The page opens on the island in the current season. Shuffle picks any world, style and seed, never the world and style already showing.

| World (`key`) | Styles | Hour | Notes |
|---|---|---|---|
| Island (`island`) | spring, summer, autumn, winter | 3 pm | river on the diagonal, house or lighthouse, sea to the horizon, boat |
| Ruins (`desert`) | Egypt, Greece, Maya, Babylon | sunrise | a slab over a cave, gold, an electric blue oasis; the boat suits the country |
| Alien (`alien`) | Orchid, Lagoon, Ember, Frost | always dark | floating rock, odd-coloured water, ringed planet, asteroids, UFO |
| City (`city`) | Neon, Amber, Harbor, Dusk | night | Hong Kong × New York × Night City; animated signs and screens, skyline, rain |

- **Adding one:** a builder `build(seed, look)` in `WORLDS` returns the model, river, water cells and four `marks` (landmarks with `x, z, y, h`). Set `m.cur` to the landmark's number while drawing it, so it can be clicked.
- **Grid:** 56×70×56 voxels, y up to 37. Landmarks need to stand clear so their icon and label have room above them.
- **Colour:** the last pass snaps every pixel to one 33-colour palette (`PALETTE` in `gl.js`). Each style swaps a few slots (`palOf`). Colour a model with the real target colour, not the slot's.
- **Moving lights:** `Model.set` takes an emission, an animation mode and a phase; the modes are listed above `Model` in `vox.js`.
- **Determinism:** the same seed and style always give the same world. Use `hash` or a separate `rng(seed + n)` for new details, so existing layouts don't reshuffle.
- **Rain and snow** fill whatever can be seen with the view zoomed right out: `fit()` works out how far that is and the number of drops follows. They're drawn after the water and before the head, name and icons.

## Sizing (`fit()` in `main.js`)

- The canvas is drawn small and scaled up with hard edges. One art pixel is a whole number of the screen's own pixels.
- The head, name and icons are counted in art pixels, and the art pixel follows whichever of width and height is scarcer. That keeps them in proportion to the world on every screen. Don't give it a fixed minimum size: on landscape phones that made the head bigger than the world.
- Layout blends from upright to landscape (`wide`, 0 to 1) rather than switching at a breakpoint. The world fits between the head and the bottom edge, with room for the labels.
- **Browser toolbars:** everything is laid out in the visible area with the toolbars showing (`vw` × `vh`, `100svh`). The canvas carries on past it (`view`: rows above, visible and below, in art pixels) and shows more of the same view, through `onCanvas()`, which crops the camera off-centre. Picking and the links use the visible area only. Hiding a toolbar therefore resizes nothing. On a computer there are no extra rows.
- **Safari 26 on iPhone** draws page pixels behind its status bar and toolbar only when the page is scrolled, and never draws fixed elements there. So in that browser (`BLEED` in `main.js`, `.bleed` in the CSS) the page is `TB` (80 px) taller than the screen and parked at that scroll offset, with touch and wheel scrolling blocked. The canvas is in the page's flow, from `TB` above the visible top to `BB` (160 px) below `100lvh`. Use fixed sizes there (`svh`, `lvh`), never `dvh`.
- When nothing is being touched the page redraws ten times a second, and not at all in a hidden tab.

## Speed

Measured on a desktop Radeon with headless Chromium, before and after this work: the first frame came 98–111 ms after the page started, against 221–325 ms; a shuffle blocks the page for 3–6 ms, against 40–131 ms; a frame costs the graphics card 0.55–1.2 ms, against 0.7–1.9 ms. What makes it fast, and should stay that way:

- **Startup order** (`main.js`): the canvas is given its size before its graphics context exists (resizing it later waits for everything queued), the shaders are sent off at once (`gl.flush()` in `gl.js`) and compiled while the page builds the head and the first world, and only then does it wait for them (`R.ready()`, with `KHR_parallel_shader_compile`). Shader compiling is now the longest step.
- **Meshing in WebAssembly:** every model is meshed only once, and the JavaScript version only gets fast after it has been running a while; the WebAssembly one is about four times faster cold.
- **Shuffles** build the next world in a helper thread (`worker.js`), started half a second after the first frame, while the old world sinks away. If the thread can't start or fails, the world is built on the page instead.
- **Water** is drawn instanced: one cell shape, and a few numbers per cell.
- **Shadows** only come from the land, and the shadow map is only redrawn when the land moves (12 steps while it rises in).
- **Measuring:** a fair load test needs a real graphics card (headless Chromium with `--use-angle=gl`, not swiftshader) and a test server that doesn't stall on keep-alive: Python's `http.server` holds every response 40 ms unless `disable_nagle_algorithm` is set. WebGPU wasn't tried: it isn't available on the machine this was measured on, and the frame is already cheap.

## Owner's design decisions

Keep these unless asked otherwise.

- **Pixel art everywhere:** chunky voxels, a limited palette, no smooth scaling, no anti-aliased text. Not too detailed.
- **Head:** only the head, no neck or body. It and the name are fixed in the world and don't follow the cursor. The head spins once when clicked. **The name never spins**, and clicking it does nothing.
- **Glasses** are pale 14k gold (`#e3c172`); longer, messier hair at the back; slightly long sideburns; a flat jaw.
- **Signs** (link labels and "Copied!") are objects in the world: fixed above their icon, facing the opening view, mirrored from behind. They never turn, slide or cover the head and name. "Copied!" replaces the Email label rather than joining it.
- **Icons** are mirrored from behind and wear a white and dark outline.
- **Shuffle** is small, faint until pointed at, has no label, and sits level with the lowercase "a" in "Bera".
- **No clock and no time controls:** each world keeps the hour that suits it. Only the island has seasons.
- **The sun or planet** is visible in the opening view on every screen, and barely moves as the world turns. The ruins' sun has a bottom-to-top gradient.
- **Island:** no palm trees; darker blue water; not many clouds, and only a little pollen, snow and leaves.
- **Ruins:** sandy and drab, properly ruined, with layered sand in the cave walls. No people in the boats.
- **Alien:** drab rather than garish, but not a single colour; stars don't twinkle.
- **City:** dense, with soft wall colours and neon kept for signs and screens, so buildings stay readable. Light rain, on a slant.

## Known gaps

- Frame rate, touch and load times haven't been measured on real phones.
- The résumé and email icons overlap from some angles, such as from behind.
