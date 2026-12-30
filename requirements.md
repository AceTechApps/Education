# Qarah Digital Academy — review build

## Approved scope

Preserve the imported Arabic RTL design and four page filenames: index.html, student.html, educator.html and admin.html. Keep the owner's original Qarah artwork uncropped on the home page, the existing logo and role-entry cards, and the latest headline `نفتح آفاق التعلّم`.

Replace the standalone Arabic letter badges on the student, educator and administrator entry cards with recognizable role icons. Preserve the three card colors, Arabic role names, links and layout; icons are decorative alongside the visible role labels and must not depend on external runtime downloads.

Students can browse/follow channels, maintain channel/subject/educator favorites, register for live classes and independently access prerecorded lessons. Provide a distinct Recorded lessons tab with approved-video listings, channel filter, title search and an embedded player. Recorded access never requires live enrollment, an active broadcast, favorites or following. Channel cards link to their recorded lessons. Pending and rejected records must never be shown or playable from the student interface, including an already-open player after approval is revoked.

Educators can edit profile/EXP, control the demonstrated live topic/status and submit recorded lessons for review, with an optional real MP4/WebM/OGV, YouTube or Vimeo source URL. Administration can preview a valid source, add/update source URLs on existing records, approve/reject videos, create channels and monitor registration counts. Approval controls student visibility; absence of a source is shown honestly as awaiting a video link, not fake playback. No actual course videos have been supplied with the task; do not substitute unrelated sample footage for the named lessons.

Research Arabic-language educational videos for interview skills, AI, technology, mathematics, finance for non-finance learners, personal development and other useful subjects. Recommend download-and-reupload candidates only when a creator's explicit permission or an applicable public-domain/open license supports redistribution without contacting the creator. Record exact source and rights evidence, required attribution and download availability; free-to-watch access alone does not qualify. Keep noncommercial or unchanged-only licenses separate from broadly reusable choices. Do not import the research shortlist as approved coursework automatically.

Use `qarah_channels_v1` localStorage across pages and preserve previously saved metadata, favorites and registrations. Existing records without URLs remain valid and editable. Stored source URLs are strictly validated and normalized; arbitrary embeds, javascript/data/blob URLs, unsupported protocols, credentials and unsafe internal paths are rejected. Actual video bytes are streamed from valid owner-supplied sources, not stored in localStorage. Provider availability is external to the academy.

## Boundaries

Keep the imported visual direction. Add only the views, source fields and shared playback logic necessary for functional prerecorded access. The live classroom/chat is still a browser-local simulation. No authentication, database, server, durable file uploading or cross-device synchronization is requested. Clearly distinguish real linked-video playback from sample metadata and simulated live services.

Publish the current code to AceTechApps/Education and deploy a publicly accessible static website through GitHub Pages. Preserve the Manus-managed repository for the existing workspace; this external deployment does not switch its canonical repository or enable Manus automatic publication. GitHub Pages serves only the built pages and assets, not development files or credentials.

## Acceptance checks

- Home, all role pages, assets and route manifest return HTTP 200.
- Targeted persistent tests cover approved-only listing/playback, no live-enrollment requirement, safe source parsing, source editing/submission, channel/title filters, missing-source states, moderation revocation and old-data compatibility.
- Existing favorites, following, registration, profile/EXP, chat, moderation and channel-creation tests continue to pass.
- Student Recorded lessons view is hash-addressable and usable on desktop/mobile.
- Preserve the original Qarah artwork and the latest headline.
- Verify the public GitHub Pages home, four role pages and relative assets over HTTPS; verify the deployed content matches the built version.
- Keep review/demo limitations accurate; public hosting does not add authentication, shared student data or real live broadcasting.
