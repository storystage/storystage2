# 0079 The storystage.org site plan: structure, sign-ups, analytics and films

- **Status:** settled
- **Decided:** 2 Dec 2026, by the owner
- **Source:** the owner's site plan of 2 Dec 2026 (site architecture, homepage and Elementor build, kept outside the repo), reviewed in session D; the owner's answers on four points, by card

## Decision

1. **The site plan is the design for `storystage.org`.** Its structure:
   - six menu items, then one filled **Download** button: How it works, For schools, For families, Screening room, **Resources**, About;
   - policy pages linked from the footer: privacy, cookies, accessibility, safeguarding, terms, IT requirements, open source and licences, media kit;
   - a homepage that walks through the three stages of making a film, with **Download** first and **Try it in your browser** second;
   - built in Elementor on the Hello Elementor theme, with Flexbox containers and a global kit from the brand pack.

   Decision 0046 (hosting) still stands, and so do the website's rules (`website/README.md`), as changed in points 3 and 4 below.

2. **The menu item for lesson plans, tutorials and the FAQ is "Resources", not "Learn",** because in the app Learn is the guided films. The teacher guide and the teacher pack appear under it in the menu. They stay **top-level WordPress pages at their fixed addresses**, `/teacher-guide/` and `/teacher-pack/` (decision 0077), since a parent page would change their addresses.

3. **Sign-ups use a mailing-list service.** This covers Join the pilot, news, and "tell me when it's out" on the Download page.
   - Signing up is for adults only.
   - The site links to the service's own sign-up page rather than embedding its form, so no third-party script or cookie loads on `storystage.org`.
   - The privacy notice (17.4) and the DPIA (17.3) name the service as a processor, with what it keeps and for how long, and the data-transfer check.
   - The owner chooses the service.

4. **The site counts visitors with cookieless analytics,** in place of the rule "no analytics".
   - It is self-hosted on the site, with no cookies and no identifier carried across visits or sites.
   - Visitors' IP addresses are not stored, and nothing is sent to a third party.
   - The privacy notice says what is counted. Because there are no non-essential cookies, the site needs no cookie banner, and the cookie page is a short statement.

5. **The Screening room is a curated YouTube playlist, not a gallery the site hosts.**
   - Learners publish their films to their own or their school's YouTube channel, with the permission of their parents or guardians and their teachers. YouTube's own age rules apply: a child under 13 can't have a channel of their own, so a school's or a parent's channel is used.
   - If they send the project the video's link, the project may add it to a StoryStage playlist that the project curates.
   - The website links to the playlist. It doesn't embed videos, since an embedded player loads YouTube and its cookies.
   - There is no upload or submission form on the site.

## What follows

- **The workplan's WP19** gets the site build (19.9), the policy pages (19.10), the mailing list (19.11) and the Screening room playlist (19.12). Its 19.1 page list now follows the site plan.
- **`website/README.md`:** its rules change for analytics (point 4) and sign-ups (point 3), and it gains the menu and the fixed addresses (point 2).
- **The privacy notice and the DPIA** add the mailing-list service, the cookieless analytics, and the playlist (point 5): what the project holds when someone sends a link, and how a film comes off the playlist on request.
- **Honest labels on the site:** films are in the first release. Export for MapMap comes sooner than the rest of projection mapping, in the first update after the release candidate (0078), though the site plan labels it release 1.1. AR and the rest of projection mapping come in release 1.1.
- **The legal line in the footer** (who provides StoryStage, and a registered office if it's a company) waited for the decision on who releases StoryStage. **Updated by 0080 (2 Dec 2026):** it is "StoryStage is a not-for-profit initiative of Sensonido Limited. Company registered in England number: 03929456. Registered office: 73 Redesdale Gardens, Isleworth, TW7 5JE."
- **The strapline** "Picture it. Code it. Screen it." joins the trade mark clearance (17.6) before launch.

## Options set aside

- **Email links in place of sign-up forms**, which would have kept the site collecting nothing. The owner chose a mailing-list service.
- **No analytics.** The owner chose cookieless analytics.
- **A gallery the site hosts, with a submission form.** It would mean holding children's films and consent records on the site. A playlist of films that schools and families publish themselves keeps that with them.
- **"Learn" as the menu name,** which clashes with the app's Learn.
