# Spike 23.10: MapMap as well as, or instead of, Pixera

- **Status:** decided: **go** (owner, 2 Dec 2026). Proposed by S1 on 2 Dec 2026.
- **Evidence:** `docs/spikes/REPORT.md`, section 23.10; code in `spikes/23.10-mapmap/`.

## Proposal

Go, as an addition to Pixera, once MapMap 1.0 is out. StoryStage can write a MapMap project that opens with every face the projector sees already mapped: on the owner's PC, MapMap's dev build opened the spike's project with the box's top and front in place from one video, where 23.1's virtual projector sees them, and played H.264, VP9 and HAP. No other destination starts the operator from a mapped show: Pixera's API can't import a surface or place a projector (23.2). It needs only a file and a video, so every version could write it, and MapMap is free on Windows, macOS and Linux.

Not yet: MapMap 1.0.0-beta.1 draws nothing on Windows (its dev build does), and its project format changes before 1.0.

For S3's exports (23.6, 23.7, 23.9), from the findings:
- an **Export for MapMap** in every version: a MapMap project and one video per projector, holding every face that projector lights and the soundtrack, with a layer per face mapped from the virtual projector (23.4);
- H.264 in MP4 for that video; VP9 and HAP play too;
- write MapMap 1.0's documented format (relative paths, the output size), and test it on the reference Windows PC and a Mac before release;
- a page in the operator guide: open the project, put the output on the projector (`-F`), press Play, nudge corners to fit;
- MapMap in 23.9's pathway guide, linked to its GitHub page, not its old domain.

**For the owner:** whether 23.5 (classroom projection) stays as planned, becomes a whole-output corner-pin with per-face mapping left to MapMap, or becomes "Open in MapMap".

## Owner decision

Go, as an addition to Pixera, with two changes: Export for MapMap ships in the first release's first update after the release candidate, built against MapMap's documented format (1.0's, or beta.2's until 1.0 is out) and tested on Windows; and 23.5 stays as planned. S1 builds it ([0078](0078-export-for-mapmap.md)).

Recorded by S1 from the owner's answers in the S1 session, 2 Dec 2026.
