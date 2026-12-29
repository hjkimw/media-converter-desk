# AGENTS.md

Media Convert Board: a Next.js dashboard that compresses and converts images and short videos **entirely in the browser**. No file ever leaves the client. User-facing docs, measurements and format trade-offs are in `README.md` (Korean).

## Commands

```bash
npm ci
npm run dev                                    # Turbopack, http://localhost:3000
npm run typecheck
npm test                                       # vitest run (jsdom)
npx vitest run lib/media/resize.test.ts        # one file
npx vitest run -t "part of the test name"      # by name
npm run build                                  # webpack, not Turbopack
```

There is no lint script or ESLint config.

Run `features/media/media-workspace.test.tsx` as a whole file. Some of its tests rely on `URL` stubs installed by the first `describe`, so they fail when isolated with `-t`.

## Data flow

`app/page.tsx` only renders `features/media/media-workspace.tsx`, which orchestrates everything:

1. `FileUploader` → `validateMediaFile` → metadata extraction → `addItem`. Unsupported files are still added, as `failed` items with error code `unsupported_file_type`, and are excluded from counts and conversion.
2. `processMediaItem` converts checked items **one at a time**, and skips any that already have a `result`. Changing settings does not invalidate existing results.
   - Image: `lib/image/process-image.ts` decodes and resizes on the main thread (the decoder fallback needs the DOM), then `encode-client.ts` sends `ImageData` to `workers/image.worker.ts`.
   - Video: `getBrowserVideoDecision` enforces size/duration limits, then `lib/ffmpeg/client.ts` runs a lazily loaded FFmpeg.wasm singleton. It uses fixed virtual filenames, so runs must not overlap.
3. Both return a `ProcessResult`. One result downloads as a file, several as a ZIP that keeps folder paths.

## State

- `stores/media-store.ts` (Zustand) holds the items, the conversion options and the naming templates. Options are global per media type, not per item.
- `selectedId` (store) is the item being previewed. `checkedIds` (local state in `MediaWorkspace`) is the set to convert or download. They are independent.
- The store revokes object URLs in `removeItem`, `clearItems` and `setResult`. Remove items only through those actions, or URLs leak.
- Folder grouping lives in non-enumerable properties defined on the `File` object (`lib/media/folders.ts`). Copying a `File` loses its group. Subfolder sections inside a group come from the relative path (`groupItemsBySubfolder`), sorted by name.

`types/media.ts` is the shared domain model; defaults, supported formats and limits are in `constants/media.ts`. Pure logic goes in `lib/`, and `features/*` panels other than `MediaWorkspace` take props rather than reading the store.

## Constraints that are easy to break

- **Worker fallback:** `workers/image.worker.ts` and `encodeOnMainThread` in `lib/image/encode-client.ts` implement the same logic. Change both together.
- **COOP/COEP:** `next.config.mjs` sends `require-corp`, so any new cross-origin resource must send CORP/CORS headers. The only one today is the FFmpeg core from unpkg.
- **Video formats:** output is MP4/H.264 only. WEBM output crashes and H.265 is unusably slow in FFmpeg.wasm, and the multithreaded core crashes in this bundle. See README section 7 and the comment in `lib/ffmpeg/client.ts` before retrying any of them.
- **No-gain rule:** `shouldKeepOriginal` returns the original bytes when format and resolution are unchanged and the output is not smaller.
- **Hydration:** read `localStorage`, cookies and browser feature support in an effect after mount, never during render.
- **Stubs:** every `app/api/*` route returns 501 through `lib/server/adapters.ts`, and `workers/video.worker.ts` is unused.

## UI conventions

- Use the tokens in `app/globals.css` (exposed by `tailwind.config.ts`), not raw colors. Dark is the default on `:root`; light overrides it with `:root.light`. Design rules are in README section 5. The `DESIGN-vercel.md` it cites was deleted; recover it with `git show e4ebe86^:DESIGN-vercel.md`.
- `components/ui/` is hand-maintained. `Select`, `Switch` and `Separator` are plain elements, not Radix. `zod`, `react-hook-form` and several `@radix-ui/*` packages are installed but not imported anywhere.
- Destructive bulk actions go through `ConfirmDialog`.
- The layout switches at `xl` (1280px): stacked with a fixed bottom action bar below it, three-pane above it.
- UI copy, comments and newer test names (`~해야 한다`) are Korean; many `aria-label`s are English. Tests query those labels and assert some Tailwind classes, so copy and layout edits can break them.
