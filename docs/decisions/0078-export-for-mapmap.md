# 0078 Export for MapMap, in the first update after the release candidate

- **Status:** settled. Point 2 changed on 27 Dec 2026: it ships in release 1.2, with the rest of the projection work ([0105](0105-release-plan-of-27-december.md))
- **Decided:** 2 Dec 2026, by the owner
- **Source:** the owner's answers in the S1 session, after spike 23.10 (`docs/spikes/REPORT.md`, section 23.10; [spike-23.10-mapmap](spike-23.10-mapmap.md))

## Decision

1. **Every version gets an Export for MapMap (23.11), as well as Export to Pixera.** It writes a MapMap project and one video per projector. The video holds every face that projector lights and the soundtrack. The project has a layer for each face, mapped from where the virtual projector sees it, so the show opens in MapMap already mapped, and the operator nudges corners to fit the real surface. Pixera stays the flagship destination ([0072](0072-export-to-pixera-from-the-windows-app.md)).
2. **It ships in the first release's first update after the release candidate,** not in the release candidate itself, so the release candidate keeps its date. This is an exception to "Not before the release candidate" for WP23: 23.11 comes before the rest of WP23.
3. **It brings a first projection stage with it:** a box and a wall as surfaces, one virtual projector, and the bake from spike 23.1. The rest of 23.3 and 23.4 (more templates, Set models as surfaces, several projectors, the projector preview) stays after the release candidate.
4. **It's built against MapMap's documented project format:** MapMap 1.0's if it's out by then, otherwise beta.2's (`docs/project-format.md`), and checked again at 1.0. It's tested on the reference Windows PC before release.
5. **S1 builds it,** having run spikes 23.1 and 23.10; S3, who owns the Projection stage after the release candidate, reviews the stage parts.
6. **Classroom projection (23.5) stays as planned:** warping inside the desktop app, nothing else to install. MapMap is the next step, for mapping each face of a model.

## Options set aside

- **In the release candidate.** About three weeks of work: the release candidate would move from 14 Dec to between 24 Dec and 1 Jan, and the pilot's end from 1 Feb to about 12 Feb (the forecast of 2 Dec).
- **A smaller export in the release candidate** (a box only, one fixed projector): still moves the release candidate to about 17 Dec, for less.
- **MapMap only in the pathway guide,** or **MapMap instead of Pixera on some versions.** Neither uses the one thing MapMap gives that Pixera can't: a show that opens already mapped.
- **23.5 cut down to a whole-output corner-pin, or to "Open in MapMap".** In-app warping keeps the first classroom step free of other software.
