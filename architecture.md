# Architecture and preserved design

## Structure

This is a static Arabic RTL multi-page application imported from the owner's ZIP, not a framework rewrite. Keep `index.html`, `student.html`, `educator.html`, `admin.html` at the public root. Share browser-side state helpers in `assets/state.js` using the existing `qarah_channels_v1` storage key. Page-specific rendering and form functions remain in their original pages. Browser-local state is the only runtime data service.

Bundle Tailwind 3.4.17 utility styles into a committed local CSS asset; preserve every original utility class and literal. Reuse the supplied base64 JPEG logo as a committed asset for platform branding. Vendor the original Tajawal font if accessible. Serve meaningful pages on 0.0.0.0:3000 with a managed static development command, and export a `dist` directory containing only public assets/pages for future approved publication. No backend or database is enabled. Tests use Node's built-in test runner and VM execution of real page scripts with a minimal DOM/storage fixture; no browser run during initial implementation.

## Design direction from the supplied pages

The approved design is preserved: Arabic educational civic dashboard, navy role-entry page, pale canvas panels, rounded white cards, subtle borders and short fades. Sky blue denotes student controls, amber denotes educator controls and emerald denotes administration. Tajawal weights 400–900 supply the original Arabic hierarchy. Keep role-specific header/footer colors, channel cards, responsive one-/two-/three-column layouts, compact badges, logo and microcopy.

The home page additionally features the owner's original Qarah roundabout/education artwork at `assets/qarah-roundabout.png`. Display the entire 1448×1086 image with natural responsive height, without cropping or text over the artwork. A navy-and-amber accompanying text panel sits beside it on desktop and beneath it on mobile; the original three role cards remain below. The image loads eagerly with intrinsic dimensions and Arabic alternative text.

Changes must support reliability rather than invent a new aesthetic. Any review/demo notices are small inline Arabic text using the existing palette. Preserve the original 0.22-second entrance fade, with a reduced-motion override. Follow and favorite actions give immediate state-dependent button feedback. Navigation retains stable HTML URLs with optional hash-addressable sections.

## State and constraints

Shared state contains channels, video metadata, favorites, enrolledLive and liveMessages. Any added following state is backward compatible. Read-modify-write reloads storage for each mutation. All user-supplied text is HTML-escaped before template rendering; opaque entity IDs are generated, not interpolated raw into handler text. Storage events refresh open role pages. Empty or invalid values fail visibly rather than silently creating malformed records.

This build is demonstrative: no authentication/access enforcement, no uploaded video bytes, no streaming, and no independent-user or cross-device shared storage. Public Education repository access was verified read-only. Do not connect the review project's canonical repository to that public repository or alter it without a later instruction. `publishing.auto_publish` remains false.
