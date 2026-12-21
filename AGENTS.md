# AGENTS.md

Knowledge for anyone (human or agent) working on this site. Read this before changing anything.

## What this is

Rounak Bera's one-page personal website. A small voxel world floats on the screen, drawn as chunky pixel art, and can be turned and zoomed. The owner's voxel head and name hang above it, and four tall landmarks carry the links. A shuffle button beside the name swaps in another world.

- **Static, no frameworks, no runtime dependencies.** Plain HTML, CSS and vanilla JS, with a small hand-written WebGL 2 renderer. Keep it that way.
- **One build step, whose output is committed.** The scripts and the stylesheet are written in `src/`; `build.mjs` bundles the scripts with esbuild into `public/js/` (minified, the head and each style's sky baked in), copies the styles to `public/css/`, names every file after a hash of its content, and rewrites `index.html` to load them. The built files are committed, so Cloudflare builds nothing and deploying needs only Wrangler. **After changing anything in `src/`, run `npm run build` and commit `public/` with it**; `npm run check` fails if they disagree (`npm run deploy` runs it first).
- The voxel mesher is also written in Rust (`wasm/`) and compiled to WebAssembly. Its output, `src/mesh-wasm.js`, is committed too, so building needs no Rust; rebuild it with `wasm/build.sh` after changing `wasm/src/lib.rs`. The JavaScript mesher in `vox.js` gives exactly the same result and is used wherever WebAssembly isn't available: keep the two in step (`node perf/mesh.mjs` checks).
- The packages are dev dependencies only: Wrangler (preview, deploy) and esbuild (build).
- No fonts, images or models are downloaded: every letter, icon and building is generated from code as voxels.
- Source lives at `github.com/rounakbera/personal-website`. The site is served on the owner's own domain (DNS on Cloudflare).
- **Branches (owner):** whenever you push a new branch, open a pull request for it too.
- The previous version, a 2D pixel-art forest behind a parchment card, is in git history up to commit `822efe4`.

## Deploying (Cloudflare Workers, static assets)

- The site is a **static-assets-only Worker**: `wrangler.jsonc` points `assets.directory` at `public/`, and there is no Worker script. Only `public/` is uploaded; `AGENTS.md`, configs and `node_modules` never are.
- First time: `npm install`, then `npx wrangler login` (opens a browser to authorise).
- **Preview:** `npm run dev` (Wrangler's local server, same behaviour as production). **Deploy:** `npm run deploy`, which serves on `personal-website.<account>.workers.dev`.
- **Domain:** the site is served at `rounakbera.com` (zone on Cloudflare). The owner set it up in the dashboard, and it's also declared in `wrangler.jsonc` under `routes` (`custom_domain: true`), so a deploy keeps it attached.
- **Deploy on push (optional):** in the Cloudflare dashboard, connect the Worker to this GitHub repo (*Workers Builds*), with deploy command `npx wrangler deploy` and no build command (the built files are in the repo).
- **PR previews:** Workers Builds runs `npx wrangler preview` for non-production branches. With `preview_urls: true` (applied by a production deploy) each one is served at `<branch>-personal-website.<subdomain>.workers.dev`, which Cloudflare marks `noindex`; the build check on the PR links to it.
- **Caching:** `/js/*` and `/css/*` are kept by browsers for a year (`immutable`), which is safe because their names change with their content. Everything else (the page, icons, the résumé) is Cloudflare's default, checked every visit.
- `public/_headers` sets security headers on every response (nosniff, referrer policy, no framing, no camera/mic/location, HSTS for a year incl. subdomains, COOP). Unknown paths return a plain 404 (`not_found_handling: "none"`).
- **Content-Security-Policy** (on `/` only, so the PDF viewer is unaffected): scripts, styles and images from the site itself only, with no inline scripts, `<style>` blocks or `style` attributes in the markup (setting `el.style` from a script is fine). The only outside origins allowed are Cloudflare Web Analytics' (beacon from static.cloudflareinsights.com, reports to /cdn-cgi/rum on this domain; Cloudflare injects its beacon script for real browsers, not for curl). Anything new from another origin (font, embed) needs a CSP entry. `'wasm-unsafe-eval'` lets the page compile the WebAssembly mesher (it allows nothing else) and `worker-src 'self'` lets it start the helper thread.
- **Set in the Cloudflare dashboard, not the repo** (zone `rounakbera.com` → SSL/TLS): encryption mode Full (strict), *Always Use HTTPS* on (HSTS only takes effect once HTTP redirects), Minimum TLS Version 1.2. The certificate is Cloudflare's Universal SSL (auto-renewing).

## Files

```
src/                    the scripts and styles, as written (bundled into public/js/ and public/css/ by build.mjs)
  site.css              all styles
  boot.js               picks the first world (choose.js) and gives the page its sky; starts main.js, or shows the plain page if it can't run
  choose.js             what to show first, from the hash and random numbers; no imports, so boot.js can use it early
  start.js              null as written; the build puts each world's styles and each style's opening sky here, for boot.js
  sky.js                the sky's colours by the hour, per world and style
  main.js               which world to show, startup order, sky colours, camera and sizing (fit()), pointer, links, labels, the frame loop
  make.js               builds and meshes the fixed models (head, name, sun, planet, icons, signs); what to show first
  world.js              builds and meshes a world, ready to upload; runs in the helper (and on the page only if that fails)
  worker.js             the helper thread, started by boot.js: builds every world, the first while the page sets up
  styles.js             what the page needs of each world without the code that builds it: styles, palettes, framing, water colours,
                        the sun and planet, and where specks fall (snow, leaves, pollen, rain)
  worlds.js             the builders: the island, ruins and alien worlds; rivers, clouds, boats
  ruins.js              the ruins' landmarks and boats
  city.js               the city: buildings, landmarks, cars, airships
  head.js               head, name, icons, shuffle button, hanging signs
  baked.js              null as written; the build puts the baked head here
  wmesh.js              the WebAssembly mesher, with vox.js's mesh() as its fallback
  mesh-wasm.js          built by wasm/build.sh: the WebAssembly mesher's bytes. Don't edit
  vox.js                seeded rng, hashes, noise; Model (a grid of voxels) and the mesher, which bakes shade and glow
  gl.js                 the renderer: shaders (world, water, sky, specks, bloom, final pass), the colour palette, frame order
  art.js                icon bitmaps
public/                 everything served to the browser (the Worker's static assets)
  index.html            markup: the stage (canvas and real links), and the plain page
  _headers              response headers for Cloudflare
  css/                  built by build.mjs, don't edit: site-<hash>.css
  js/                   built by build.mjs, don't edit: boot-, main- and worker-<hash>.js, and <hash>.js chunks of code they share
  rounakbera_resume.pdf the résumé, linked from the scroll icon; X-Robots-Tag noindex
  robots.txt            allow all; points at the sitemap
  sitemap.xml           the one page, with the photo as its image
  favicon.ico           the head icon (32 px), for browsers that ask for /favicon.ico
  assets/
    portrait.jpg        320 px photo: the one image meant for search, and shown on the plain page
    icons/              favicons, drawn by icons.mjs: head-{32,192}.png, head-180.png the apple-touch icon, on the island's sky
perf/                   the performance suite: run.mjs (loads in Chromium), mesh.mjs (the two meshers agree), serve.mjs (its test server)
wasm/                   the mesher in Rust (src/lib.rs) and build.sh, which writes src/mesh-wasm.js
build.mjs               the build (see above)
icons.mjs               draws the favicons from the head model (run by hand; its output is committed)
wrangler.jsonc          Cloudflare Workers config (static assets from public/, custom domain rounakbera.com)
package.json            npm scripts: build, check, perf, dev, deploy
AGENTS.md               this file
```

The built scripts are ES modules, so the page has to be served over HTTP. The sources in `src/` also run unbuilt in Node (the tests and `build.mjs` import them), so keep them free of anything only a browser has at the top level.

## Running and checking

- **Run:** `npm run dev` (builds, then Wrangler, same headers and CSP as production), or `python3 -m http.server 8000 -d public` after `npm run build` (no headers, so it won't catch CSP mistakes).
- **URL hash:** `#city-seed21-neon` pins a world (`island`, `desert`, `alien`, `city`), a seed and a style; any part can be left out, and `-open2` picks the opening move. The page never writes to the address bar.
- **Visual checks:** headless screenshots with Playwright. Chromium needs `--use-gl=angle --use-angle=swiftshader --enable-unsafe-swiftshader --ignore-gpu-blocklist`. Rendering is in software there, so it says nothing about real frame rates, and two or three pages at once is the limit.
- `window.__world` is a small hook for those checks: `calm()` (true once everything has settled), `pick(x, y)` (what's under a point), `set({ yaw, pitch, zoom })`, `w()` (the current world), `bench(n)` (milliseconds per frame, drawing n back to back).
- **Check every time:** all 16 styles; a wide screen, an upright phone (390×780), a landscape phone (844×340) and a tablet; zoomed right out (0.6) and turned round; and that all four links, the head and shuffle can be picked.
- **Always look at the render after a visual change.**

## Page structure

- `h1` is the name for screen readers and the plain page. The copied email address is built from it.
- `.stage` fills the screen: the canvas, then four links and the shuffle button as real, empty `a`/`button` elements (`.hit`). Each frame `main.js` moves them over their icons and landmarks, so focus, middle-click and screen readers work. What a pointer hits is decided by `pick()`, which walks a ray through the voxels: nothing can be clicked through something in front of it.
- `.plain` is the plain page (photo, name, links), shown when scripts are off (`@media (scripting: none)`), WebGL 2 is missing or a script fails (`boot.js` adds `.flat`). The photo is lazy, so it isn't fetched otherwise.
- If the graphics context is lost (phones do this to background tabs), the page reloads when it's restored.
- The stylesheet's background is the island's opening sky, for the plain page. `boot.js`, the first script to run, picks the first world and paints the page in that style's sky (`start.js`, baked by the build), and the canvas stays hidden until its first frame (before that it's black), so nothing flashes. `main.js` keeps `html`'s background and `theme-color` at the top colour of the sky, because Safari and Chrome tint their bars with them.

## Accessibility

- **No hover text** (owner): no `title` attributes anywhere. Names come from `aria-label`.
- **Keyboard:** Tab goes GitHub → LinkedIn → résumé → email → shuffle, each with a dashed `:focus-visible` outline and its label shown. Arrow keys turn the world.
- `#status` is a live region: "Copied!" or "Failed" for the email, and the new world's name after a shuffle.
- Nothing respects `prefers-reduced-motion` (owner's choice).

## Search and favicon (owner's rules)

- **Search results show the name and a one-liner.** The `<title>` is "Rounak Bera". The meta description (and `og:description`) is "software engineer · new york city": lowercase, a tag line rather than a sentence, no employer (owner). Open Graph and Twitter tags carry the title, the description and the photo.
- **The only image meant for search is the photo** (`assets/portrait.jpg`): the plain page's `img`, `og:image`, the `image` of the Person JSON-LD, and the image in `sitemap.xml`. Favicons stay crawlable, since search engines need them for the icon next to the result.
- **Favicon:** the voxel head, three-quarters on, facing right and a little from above, with its pale outline (owner; it replaced seasonal trees). `icons.mjs` draws it from the head model; run it after changing the head.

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

The page opens on a random world, style and seed (each of the sixteen styles as likely; owner's call, replacing the island in the current season). A style in the hash alone means its own world (`#frost` is the alien world). Shuffle always picks another world (owner), in any of its styles, with any seed. The camera rotates in on one of four opening moves at random (`OPEN` in `main.js`), each settling at or a little to the left of the opening view, never to the right, which would take the sun off a phone's screen; `-open0` to `-open3` in the hash picks one.

| World (`key`) | Styles | Hour | Notes |
|---|---|---|---|
| Island (`island`) | spring, summer, autumn, winter | 3 pm | river on the diagonal, house or lighthouse, sea to the horizon, boat |
| Ruins (`desert`) | Egypt, Greece, Maya, Babylon | sunrise | a slab over a cave, gold, an electric blue oasis; the boat suits the country |
| Alien (`alien`) | Orchid, Lagoon, Ember, Frost | always dark | floating rock, odd-coloured water, ringed planet, asteroids, UFO |
| City (`city`) | Neon, Amber, Harbor, Dusk | night | Hong Kong × New York × Night City; animated signs and screens, set in a bigger plain city to the horizon, skyline, rain |

- **Adding one:** a builder `build(seed, look)` in `WORLDS` returns the model, river, water cells and four `marks` (landmarks with `x, z, y, h`). Set `m.cur` to the landmark's number while drawing it, so it can be clicked.
- **Grid:** 56×70×56 voxels, y up to 37. Landmarks need to stand clear so their icon and label have room above them.
- **Colour:** the last pass snaps every pixel to one 33-colour palette (`PALETTE` in `gl.js`). Each style swaps a few slots (`palOf`). Colour a model with the real target colour, not the slot's.
- **Moving lights:** `Model.set` takes an emission, an animation mode and a phase; the modes are listed above `Model` in `vox.js`.
- **Determinism:** the same seed and style always give the same world. Use `hash` or a separate `rng(seed + n)` for new details, so existing layouts don't reshuffle.
- **Rain and snow** fill whatever can be seen with the view zoomed right out: `fit()` works out how far that is and the number of drops follows. Over the land they're a disc round the middle and stop on the roofs; over the sea or the city's ground they're also a box that the shader repeats round the camera (`uBox`, as games do), each drop starting just above the top of the view (`uTop`), so they reach the bottom of the screen. Drops nearer the camera than 75 are drawn no bigger than at 75. They're drawn after the water and before the head, name and icons.

## Sizing (`fit()` in `main.js`)

- The canvas is drawn small and scaled up with hard edges. One art pixel is a whole number of the screen's own pixels.
- The head, name and icons are counted in art pixels, and the art pixel follows whichever of width and height is scarcer. That keeps them in proportion to the world on every screen. Don't give it a fixed minimum size: on landscape phones that made the head bigger than the world.
- Layout blends from upright to landscape (`wide`, 0 to 1) rather than switching at a breakpoint. The world fits between the head and the bottom edge, with room for the labels; upright screens frame it about 8% further out (owner).
- **Browser toolbars:** everything is laid out in the visible area with the toolbars showing (`vw` × `vh`, `100svh`). The canvas carries on past it (`view`: rows above, visible and below, in art pixels) and shows more of the same view, through `onCanvas()`, which crops the camera off-centre. Picking and the links use the visible area only. Hiding a toolbar therefore resizes nothing. On a computer there are no extra rows.
- **Safari 26 on iPhone** draws page pixels behind its status bar and toolbar only when the page is scrolled, and never draws fixed elements there. So in that browser (`BLEED` in `main.js`, `.bleed` in the CSS) the page is `TB` (80 px) taller than the screen and parked at that scroll offset, with touch and wheel scrolling blocked. The canvas is in the page's flow, from `TB` above the visible top to `BB` (160 px) below `100lvh`. Use fixed sizes there (`svh`, `lvh`), never `dvh`.
- When nothing is being touched the page redraws ten times a second, and not at all in a hidden tab.

## Speed

**Measure with `npm run perf`** (`perf/run.mjs`; its header lists the options). It loads the site again and again in Chromium and reports, per world, the median of when the first frame is drawn and when it's on screen, when the world was in, the longest stall between frames after the first and during a shuffle, the cost of a frame, and how much is downloaded. The test server caches and compresses as Cloudflare does, and can play a slow network (`--net`); `--visit return` measures a returning visitor, `--cold` compiles every shader from scratch, `--cpu` slows the page. `--against <git ref or folder>` runs an older version alongside, load for load, so a change can be judged against what it replaces. Use a real graphics card (`--gpu hw`, or `--gpu wsl` on Windows' Linux subsystem; `soft` says nothing about speed) and run nothing else meanwhile. Without `--cold`, compiled shaders are cached from one load to the next (by the browser and by Mesa), as for someone coming back. On a local server the network costs nothing, so try `--net 150,1600` before claiming a load-time change.

Measured on a desktop Radeon (`--gpu wsl`, an upright phone's screen), against the commit before any of this work (`511f67c`): first frame 88–97 ms (was 280–408), longest stall while loading ~40 ms (was 250–380), during a shuffle one frame (was 67–100 ms), a frame ~1 ms of graphics card time, 58 KB downloaded (was 63).

Then, against `69d2e03` (island and city, medians of 5 to 7 loads): a returning visitor on a slow network (`--net 150,1600 --visit return`) sees the first frame at 232–248 ms (was 396–416), because nothing is checked again; a first visit on it, 596–616 (was 704–720), with the land in at 659–670 (was 703–720); cold shaders, 180–208 (was 200–224); with the page 4× slower, the land in at 228–239 (was 266–268) and no stall after the first frame (was 100 ms). On a fast local network the first visit is about the same, with the first frame on screen at 108–136 ms. The page's own scripts are 39 KB gzipped (were 57), and the helper's 19 KB are fetched alongside at low priority.

What makes it fast, and should stay that way:

- **The page loads little.** World building (`worlds.js`, `ruins.js`, `city.js`, `world.js`) is in the helper's bundle, not the page's: the page only knows the worlds through `styles.js`. Keep the builders out of anything `main.js` imports; esbuild splits by file, so one import pulls in a whole file.
- **The first frame waits for little.** The land starts far below and rises in, and the portrait, icons and signs grow in later, so the first frame only needs the sky, the final pass and the shader the sun and head use, plus the fixed models. `main.js` waits for just those (`PROGS`), draws, and only after handing that frame over asks for the rest (`WORLD_PROGS`), so their compiling doesn't hold it up. The world is built meanwhile in the helper, which `boot.js` started on it before `main.js` arrived. If the world isn't ready when the intro reaches `HOLD`, still with nothing of it in view, the intro waits there. Until then a stand-in world (`stub()`) carries the sky and the light, and the view is framed from `TALL`, the most each world's landmarks ever need, so it doesn't move when the world arrives.
- **Shaders:** compiling them is the longest wait. Programs are only made when asked for (`want()`, `ready()` and `done()` in `gl.js`) and sent off at once (`gl.flush()`). The city has its own versions of the world and sky shaders (`TOWN`) with its moving lights and far towers, so the other worlds compile less; bloom is a program of its own, skipped when there's no glow (the island's afternoon). Shadows take one sample of the shadow map, whose own filtering softens the edge.
- **The graphics context** is made with no depth buffer for the canvas (everything is drawn off it first), the canvas sized first (resizing it later waits for everything queued), and the default power preference, so a laptop needn't wake a second graphics chip.
- **The head is baked** by the build: generating it twice (eyes open and blinking) took ~17 ms. The other fixed models are cheap and still made from code.
- **Meshing in WebAssembly:** every model is meshed once, and the JavaScript version only gets fast after it has been running a while; the WebAssembly one is about three times faster cold.
- **The helper thread** (`worker.js`) builds every world: the first while the page compiles its shaders, the next during a shuffle. If it can't start or fails, the page loads `world.js` and builds it itself.
- **Water** is drawn instanced: one cell shape, and a few numbers per cell. On the WSL graphics layer used for measuring, the water costs ~.4 ms a frame more once its `uIn` has been changed between its draws during an intro, though every frame after looks the same; it isn't worth contorting the code for one driver. Cells are grouped by how many sides they have, and each group draws only that many, so the open sea (two sides a cell) costs 12 vertices a cell rather than 20. **Shadows** only come from the land, in a 512² map (2048² looked the same), redrawn only when the land moves.
- **The final pass** compiles about a third quicker with its palette search bounded by a uniform (`uN`), so it isn't unrolled, and the icons' outline as a list of twelve offsets.
- **Tried and left out:** a lookup texture for the final pass's palette snap (removing the search entirely changed neither frame cost nor first frame measurably, and building one per style costs more on the page than the search costs to compile); shortening the shaders' source (no faster to compile); WebGPU (not available where this was measured, and a frame already costs ~1 ms).
- **Test servers:** Python's `http.server` holds every keep-alive response 40 ms (Nagle), which hides real differences; `perf/serve.mjs` doesn't.

## Owner's design decisions

Keep these unless asked otherwise.

- **Pixel art everywhere:** chunky voxels, a limited palette, no smooth scaling, no anti-aliased text. Not too detailed.
- **Head:** only the head, no neck or body, with a pale outline in every world. It and the name are fixed in the world and don't follow the cursor. The head spins once when clicked. **The name never spins**, and clicking it does nothing.
- **Glasses** are pale 14k gold (`#e3c172`); longer, messier hair at the back; slightly long sideburns; a flat jaw.
- **Signs** (link labels and "Copied!") are objects in the world: fixed above their icon, facing the opening view, mirrored from behind. They never turn, slide or cover the head and name. "Copied!" replaces the Email label rather than joining it.
- **Icons** are mirrored from behind and wear a white and dark outline.
- **Shuffle** is small, faint until pointed at, has no label, and sits level with the lowercase "a" in "Bera".
- **No clock and no time controls:** each world keeps the hour that suits it. Only the island has seasons.
- **The sun or planet** is visible in the opening view on every screen, and barely moves as the world turns. The ruins' sun has a bottom-to-top gradient.
- **Horizons behave as if endless** (owner): the sea and the city's ground are flat, and end in a straight line some way below level (`dip()` in `main.js`): at the opening tilt a little above the middle of the screen (more on wider screens), and, as on a small planet, dipping more the higher the camera is, so it moves alike as the camera tips either way; never nearer than `CUT` beyond the middle. So, as with a real horizon, only turning or tilting moves it, never zooming or the land rising. The sun, the planet and the stars keep their height above it (`rise()`), so the whole far view moves as one; the water shader cuts at the distance that angle gives (`uCut`). A dithered haze softens the edge, as fog does in game engines, in the final pass, which knows the sea's pixels by their alpha of .9: on the island it carries on the sky's own dithered bands, in the city it's the colour of the nearest towers (`uHzC`). The sun is drawn before everything else and then left out of the depth test, as if endlessly far, so the sea covers it when the horizon passes it. They don't rise in: they fade in, and the land rises up through them (they're drawn with `uIn` at 1), with a lid over the hole it leaves (cells with shore -1) until it is up.
- **Island:** no palm trees; darker blue water; not many clouds, and only a little pollen, snow and leaves.
- **Ruins:** sandy and drab, properly ruined, with layered sand in the cave walls. No people in the boats.
- **Alien:** drab rather than garish, but not a single colour; stars don't twinkle. Stars (in any world) fade in with the world and out as it goes.
- **City:** dense, with soft wall colours and neon kept for signs and screens, so buildings stay readable. Light rain, on a slant. The block is part of a bigger city (owner): low, plain, nearly grey blocks and streets all round to the horizon, the canal running on through them, out to a straight horizon like the sea's. They're water cells (`sea: 2`, `groundCells()` in `worlds.js`), drawn by the water's shader, so they cost no program of their own; the camera can't look from below, as on the island. The canal is sunk between walls and goes under at both ends of the block, into sewer pipes; the bridge over it is a flat, worn road. The far towers in the sky stand on the horizon where that ground meets the sky (`uHz`, worked out each frame by `horizon()` in `main.js`), so they rise and fall with the view, and stand on rings round the city, the far rows bigger rings (`uEyeH`, `uDL`, `uDR`: each column of the screen looks along a ray and meets each ring at a tower), so they turn, tilt and near as real towers would: turning, they slide the opposite way to the near buildings, the far rows the most; they rise up with the world (far rows first) and sink as it goes.

## Known gaps

- Frame rate, touch and load times haven't been measured on real phones.
- The résumé and email icons overlap from some angles, such as from behind.
