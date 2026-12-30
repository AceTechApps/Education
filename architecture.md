# Architecture and preserved design

## Structure

Static Arabic RTL multi-page application: index.html, student.html, educator.html and admin.html. Shared state and playback/source helpers reside in assets/state.js, using the existing qarah_channels_v1 localStorage key. Existing page-specific rendering remains in each HTML file. Tailwind 3.4.17 compiles local CSS; Tajawal fonts and logo are local assets. The managed static runtime serves dist on port 3000 and export includes all four pages and assets.

## Preserved design

Keep navy role-entry styling, pale white dashboard cards, sky student controls, amber educator controls and emerald admin controls. The owner's entire 1448×1086 Qarah artwork remains unchanged in the responsive home hero; headline is نفتح آفاق التعلّم. Keep the three role cards, original fades and reduced-motion support.

Use one consistent outline icon style inside the existing role badge backgrounds: a graduation cap for students, a presentation/teaching symbol for educators and a shield/check symbol for administration. Embed the SVGs in the home page with currentColor and aria-hidden, keeping the visible Arabic role headings and the original page links. Preserve the applicable icon-source license in the repository.

The student Recorded lessons section uses the existing sky/navy palette and card style, with channel and title filtering, clear approval/source badges and a separate responsive player area. The player uses a native controls-enabled video element for validated direct MP4/WebM/OGV URLs, or a restricted privacy-enhanced YouTube/Vimeo embed. Do not autoplay. Add Arabic accessible labels and inline source errors. Do not iframe arbitrary supplied webpages.

## Recorded media and state

Video records may add sourceUrl; legacy metadata remains intact. A central pure source parser accepts HTTPS public direct-media sources, recognized YouTube watch/short/embed URLs, Vimeo numeric URLs and safe same-origin /assets or assets media paths. Reject executable/opaque protocols, URL credentials, unsupported provider URLs and malformed IDs. Normalize recognized providers to safe embed destinations. Source URLs do not contain upload credentials.

Student approvedVideo helpers gate listings and playback by status and a currently existing channel. Live enrollment/status/favorites/following never gate recorded viewing. Missing source records show a disabled awaiting-link state. The current student player is stopped/removed when navigating away, closing it or losing approval; same-player renders must not restart an in-progress video. Player errors give useful Arabic feedback rather than imply playback succeeded. Source editing is available to educators for submission and administrators for existing records.

Each mutation reloads localStorage before writing and preserves unrelated fields. Cross-tab storage and pageshow events refresh views. Escape all user content in HTML templates and assign validated media URLs through DOM properties. Persistent tests use jsdom and real page scripts; browser checks may be used for this follow-up to inspect layout and runtime interactions.

## Service boundaries

No backend, authentication, durable media uploads or cross-device data sync. Linked media is fetched from its original provider; real videos have not been supplied. No unrelated footage is substituted for course titles. Live broadcasting and chat remain simulations. Public GitHub Pages hosting does not change these boundaries; educator and administrator pages are demonstration interfaces, not protected accounts.

## Public deployment

AceTechApps/Education contains the current source on main. Build the four-page static export with pnpm build and publish only dist to a dedicated gh-pages branch. Include an empty .nojekyll file to serve the prepared assets without Jekyll processing. GitHub Pages uses the branch root, serves the site over HTTPS and preserves the /Education/ project prefix through relative page and asset URLs. The existing Manus-managed repository remains canonical for the workspace, with publishing.auto_publish false; GitHub Pages is the separately authorized public host.
