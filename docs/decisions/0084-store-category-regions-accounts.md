# 0084 The app stores: Education category, the UK only at launch, and the accounts

- **Status:** settled. Point 4 was settled on 17 Dec 2026
- **Decided:** 4 Dec 2026, by the owner, by card in session D
- **Source:** drafting the store listings (15.5, `docs/store-listings.md`, #993). Both stores' rules were checked on their own pages on 4 Dec 2026.
- **Changes:** decision 0043 (the UK and US stores), for the launch
- **Changed on 27 Dec 2026 ([0105](0105-release-plan-of-27-december.md)):** Google Play opens to everyone with the bigger release, and the iPad app and the Microsoft Store come in 1.1. The Windows app has been on the website since 27 Dec 2026

## Decision

1. **Category: Education, on both stores.**
   - **Apple:** not the Kids category. Its rules forbid sending personal data to a third party, which would rule out the Prompter, and need an adult check before every link out of the app.
   - **Google:** not Teacher Approved for now.
   - **Google's Families policy still applies,** because children are among the app's target audiences. StoryStage meets it: no ads, no identifiers, no location.
   - **The App Store listing doesn't name children as its main audience,** as Apple requires of an app outside the Kids category. It speaks of learners, classrooms, clubs and families.
2. **The UK stores only at launch.**
   - **Why not the US:** since 2026, Texas, Utah and Louisiana require app stores to check ages and get a parent's consent for under-18s, and apps to use the stores' age tools.
   - **The US is added later,** once:
     - S8 has built those tools;
     - the DPIA's US review (0043) is done;
     - the trade mark question about a US filing for STORY STAGE (17.6) is answered.
3. **The developer accounts don't exist yet.** The owner opens them in Sensonido Limited's name, on both stores, starting now:
   - **Sensonido Limited already has a D-U-N-S number** (the owner, 4 Dec), so there's no wait for one. The accounts use the company's registered name, **Sensonido Limited**, exactly as the D-U-N-S record has it.
   - **On Google Play,** the payments profile's legal name and address must match the D-U-N-S record exactly, and storystage.org must be verified in Google Search Console.
   - **Where they stand, 16 Dec 2026:** the Google Play account is open (identity, website and both phones verified), and the app is created as **StoryStage: 3D stories & code** (`org.storystage.storystage2`, Education, free). Apple's enrolment is still being processed. The Microsoft Store account (0085) is in review.
4. **What launches on 18 Dec if the stores aren't ready: the browser version, now; the apps from Christmas 2026** (the owner, 17 Dec 2026, by card in session D):
   - **The browser version, `app.storystage.org`, is public** from 17 Dec 2026, for anyone, with no password (S8 took the password off).
   - **Films are never saved on a StoryStage server.** They stay in the browser on the learner's device until saved as a file.
   - **The apps** (Windows, iPad, and Android for Chromebooks) **are "Available from Christmas 2026."** The website says so on Download, the home page, How it works and For families (edited live, 17 Dec).
   - **The choices it settles:** the browser version and the Windows app on 18 Dec, with the iPad and Chromebook apps "coming soon"; or moving the launch for every device.

## Consequences

- **Decision 0080's launch changes for the apps.** 0080 has the iPad only on Apple, and the launch on 18 Dec. After point 4, the browser version is public from 17 Dec, and the apps follow at Christmas 2026.
- **The store listings** (`docs/store-listings.md`) use the Education category and the UK stores.
- **The app needs four changes first.** S1 routes them:
  - a privacy-notice link in the app;
  - Report this reply on the Prompter's replies;
  - Xcode 26 and Android API 36;
  - the iPad's microphone wording.
- **The website** doesn't promise a store date for the iPad or Chromebook apps until the accounts are open.
- **The "still to decide" row** "Buy code-signing certificates; open Apple and Google developer accounts" stays open for the certificates. The accounts are now in hand (point 3).
