# Qarah Digital Academy — review import

## Approved scope

Import `/home/ubuntu/upload/qarah_academy_multipage.zip` into a working, unpublished review build. Preserve the supplied Arabic RTL design, exact four page filenames, embedded academy logo, Channels structure, content and responsive layouts. Keep index.html as the role entry point linking student.html, educator.html and admin.html.

Students can browse channels, follow channels, maintain channel/subject/educator favorites and register for live classes. The live-class screen and chat remain browser-local demonstrations, not video streaming. Educators can edit their profile and EXP, control the demonstrated live status/topic and submit recorded-video metadata for administrative review. Administration can approve/reject video records, create channels and monitor demonstration sessions and registration counts.

Use the existing `qarah_channels_v1` localStorage key across pages. Preserve valid existing data and refresh other open tabs when shared state changes. No server, database, real account authentication, durable file storage or cross-device synchronization is requested for this review import. Display clear Arabic review/demo context rather than implying these production services exist.

## Implementation boundaries

Preserve the original visual direction. Local asset bundling and small correctness fixes necessary for reliable navigation, safe text rendering and coherent channel-scoped interactions are allowed. No redesign or speculative production features. Preserve the supplied video metadata submission model rather than silently adding a real upload system.

Display the owner's supplied `QarahRoundaboutwithSyriaHologobe.png` prominently on the academy home page above the role-entry cards. Use the original artwork unchanged and without cropping at its 4:3 aspect ratio, with responsive sizing, Arabic alternative text and a direct link to role selection. Preserve the logo and all role workflows.

Keep publication disabled. Verify GitHub authentication and access to AceTechApps/Education separately; do not overwrite, publish or push into that repository as part of this request. Keep the review project in Manus-managed storage. The delivered Preview is for the owner's review and approval.

## Acceptance checks

- HTTP 200 for home and all three role pages and a valid route manifest.
- Locally bundled styles and supplied logo load without Tailwind CDN dependency.
- Persistent tests exercise page scripts, shared state, favorites/following, registration, channel-scoped chat, educator profile/EXP, metadata submission, administrative approval/rejection and channel creation.
- Cross-page mutations preserve previously saved data and refresh on storage events.
- Inputs render as text, not executable HTML; whitespace-only form values do not create records.
- Clearly disclose sample data, local-only persistence and simulated broadcast/upload features.
- Keep publication off and do not change Education's live site.
