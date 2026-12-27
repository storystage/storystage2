# 0087 AR trails: printed markers first, then GPS zones

- **Status:** settled. Planned for release 1.3, not 2, since 27 Dec 2026 ([0105](0105-release-plan-of-27-december.md))
- **Decided:** 13 Dec 2026, by the owner
- **Source:** the owner's planning chat in Claude, 13 Dec 2026, handed to S1 as a change set (`trails-WP25-handover.md`, in the owner's working folder, not the repository)

## Decision

1. **A trail's stops are pinned with printed markers first** (a poster, plaque or QR code): they work indoors and out, offline, and use no location at all.
2. **GPS zones come second, for outdoor routes:** a stop's scene plays when the visitor arrives inside a circle round a point. The location is checked on the device only, never stored or shared, and there is no live tracking.
3. **Visual positioning only if the DPIA accepts it.** Google's ARCore Geospatial API and Apple's location anchors pin a scene to a building or street feature to under a metre, but they send what the camera sees to Google or Apple to be matched, and need a cloud key and a network. That conflicts with "no third party without the DPIA" (rule 2) and with keeping camera images on the device.
4. Each stop still plays at table size or life size at its spot: pinning doesn't make a scene larger than its set.

The comparison of the three ways, and how large a trail can be, is in workplan section 6b ("AR trails: what to settle first"). The spike before release 2 (schedule item WP25s) tries markers and GPS zones first.

## Options set aside (S1's reading of the change set)

- **Visual positioning first:** the most precise, but it sends camera images to a third party, needs a network, and covers only places Google's Street View or Apple's listed cities reach.
- **Location only:** GPS is several metres out outdoors and poor indoors, and Wi-Fi-only school iPads have no GPS.
