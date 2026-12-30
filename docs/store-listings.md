# App store listings: App Store (iPad) and Google Play (15.5)

- **Status:** draft, 4 Dec 2026, by session D, for the owner to paste into App Store Connect and the Play Console. Not submitted.
- **Category:** **Education** on both stores (the owner's choice, 4 Dec 2026). The app is **not** in Apple's Kids category, and doesn't opt into Google's Teacher Approved.
- **Rules checked:** each store's own pages, on 4 Dec 2026. The sources are at the end. Stores change their forms often, so check each answer against the form as you fill it in.
- **Feeds from:** the DPIA's section 6.3 (the privacy labels), the privacy notice (`docs/privacy.md`), decision 0080 (iPad only on Apple, launching 18 Dec) and decision 0084 (Education; **the UK stores only at launch**; the accounts).

## 1. Before submitting: the owner

These are the slow steps. Apple and Google both review a new app before it appears, and Google's review of an app aimed at children can take 7 days or more.

- [ ] **Developer accounts in Sensonido Limited's name** (0084). **Google Play is open** (identity, website and phones verified, 16 Dec 2026). Apple's enrolment is still being processed, and the Microsoft Store account is in review. An organisation account on either store needs the company's **D-U-N-S number**, which Sensonido Limited already has (the owner, 4 Dec). Enter the name exactly as the D-U-N-S record and Companies House have it: **Sensonido Limited**, not "Ltd". On Google Play, the payments profile's legal name and address must match the D-U-N-S record exactly, and the website must be verified in Google Search Console.
- [x] **Store regions: the UK only at launch** (0084, changing 0043 for the launch). In App Store Connect › Pricing and Availability, and the Play Console's countries, choose the United Kingdom only.
- [ ] **A Claude key for the reviewers.** Both stores reject an app whose features can't be tested. Make a key on the pilot Claude account with a low spending limit, and type it **only** into App Store Connect's App Review notes and the Play Console's App access section. Never put it in the repo, an email or a chat. Delete it once both apps are approved.
- [ ] **Release by hand.** Set Apple's release to "Manually release this version", and Google's to managed publishing, so both apps go live together on 18 Dec.
- [ ] **The app changes in section 2** are built and in the submitted build.

## 2. Changes the app needs first (for S1 to route)

The stores' rules ask for these, and the app doesn't have them yet:

1. **A link to the privacy notice inside the app.** Apple (guideline 5.1.1) and Google (User Data policy) both require one. **In hand (S5, #994):** "Privacy notice" in Settings › About StoryStage, beside Credits…, opening `https://storystage.org/privacy-policy/` in the device's browser. That address is now fixed (#997).
2. **A way to report a Prompter reply.** Apple's guideline 1.2 now covers apps that "generate" content with AI, and Google's AI-Generated Content policy asks for in-app reporting of offensive output without leaving the app. Each covers the Prompter only arguably, as it's an optional helper. Either way, a **Report this reply** on each Prompter reply closes the question. **Specified (S7, #1011; spec 04 section 4.6):** the learner picks a reason and the reply is hidden at once, in the app, and the conversation starts afresh, so the reported words are never sent back to Claude. A grown-up can then email it to feedback@storystage.org from the device's own email (**Email it to StoryStage**), or Copy it on a device with no email. Nothing is sent by itself. **In hand:** S5 builds the panel's dialog, and S8's mail call is #1015. Check it on the submitted build.
3. **The build targets.**
   - **Apple:** apps must be built with Xcode 26 and the iPadOS 26 SDK (since 28 Apr 2026).
   - **Google:** new apps must target API level 36, Android 16 (since 31 Aug 2026). **Done (S8, #995):** the app targets 37, and a check fails if it drops below 36. CI's iOS runner is checked for Xcode 26 and the iPadOS 26 SDK.
4. **The microphone's purpose string on iPad,** in plain words (S8, #995): "StoryStage uses the microphone only for Talk to type. Your voice is turned into words on this iPad, then the recording is deleted." Recording sounds isn't built, so only Talk to type uses the microphone. Android declares the microphone too (#995).

**Already right:**
- **Links open outside the app.** The help guides and credits use the device's own browser (`LinkOut`, spec 07 section 9.6a), never a browser inside the app. That matters: on Apple, a browser inside the app counts as "unrestricted web access", which makes the rating 16+.
- **The Prompter's switch-on text names Anthropic** and says what's sent.
- **No pictures are sent:** the Prompter sends only text (DPIA, "Scene pictures").

## 3. App Store (iPad)

Apple says an app outside the Kids category **must not suggest in its name, subtitle, icon, screenshots or description that its main audience is children** (guidelines 5.1.4 and 2.3.8). So this listing talks about learners, classrooms, clubs and families, and gives no ages.

### The text

| Field | Limit | Text |
|---|---|---|
| **Name** | 30 | StoryStage |
| **Subtitle** | 30 | Storyboard, code and screen |
| **Category** | | Education. Secondary: Photo & Video |
| **Promotional text** | 170 | Plan a film on the storyboard, bring it to life with code in 3D, and screen it. Or make a story your viewers can play. Free, with no accounts and no adverts. |
| **Keywords** | 100 bytes | storyboard,animation,coding,blocks,film,movie,3D,computing,classroom,teacher,lesson,scene,camera |
| **Support URL** | | The site's Contact page (from `website/feedback.md`), which gives feedback@storystage.org. Use its live address |
| **Marketing URL** | | https://storystage.org |
| **Privacy policy URL** | | https://storystage.org/privacy-policy/ |
| **Copyright** | | 2026 Sensonido Limited |

**[Open: the name.]** The trade mark search (17.6) is still open, and a US application for STORY STAGE exists (decision 0043). If the owner launches in the US, the attorney's advice on the name comes first. The subtitle doesn't use the strapline, "Picture it. Code it. Screen it.", which is also waiting for clearance, and is 31 characters, one too many.

**Description** (up to 4,000 characters, plain text):

> StoryStage is a free app for making 3D films the way film-makers do: plan it on a storyboard, bring each scene to life with code, then screen it.
>
> PLAN IT
> Start on the Storyboard. Write a logline, choose a story shape, and sketch each frame with the characters, the shot and the script. The code waits until the scene is planned.
>
> CODE IT
> In the Production stage, put characters, props and sets on the stage from Backstage's library, then make them walk, fly, talk and change, with blocks. Choose between two code editors, Blocks and Tiles, and see the same program as text, in a style like Python. Rehearse plays each frame and lights up every block as it runs.
>
> SCREEN IT
> In the Screening room, watch the rough cut, and run the automatic check: it compares each frame with the storyboard, and says in plain words where they differ. When it's ready, export the film as an MP4, with captions, voices, music, sound effects and end credits.
>
> STORIES YOU CAN PLAY
> Make a film that plays straight through, or one that waits for its viewer and answers: a choose-your-path story, a click-and-find mystery, a quiz or a game.
>
> SEVEN STORY STARTERS
> Open a finished film, see how it was made, then change it: The Owl and the Key, The Balloon or the Boat?, Who Took the Apple?, Granny’s Visitor, The Longship Comes Home, Splashdown and Under the Waves.
>
> MADE FOR CLASSROOMS
> • No accounts, no adverts, no in-app purchases, and no tracking.
> • Work stays on the device, or in the school's own storage. There is no StoryStage server.
> • Schools can lock settings through their device management.
> • A free teacher guide and teacher pack, mapped to the curricula of England, Scotland, Wales and Northern Ireland.
> • Captions, talk to type, read aloud and full keyboard use.
>
> THE PROMPTER (OPTIONAL)
> The Prompter is an AI helper that explains, coaches and, when asked, builds, using Claude from Anthropic. It is off until an adult switches it on with their own Claude account, which is charged separately by Anthropic. It always shows a plan before it changes anything, and it never writes the story: that's the learner's.
>
> StoryStage is a not-for-profit initiative of Sensonido Limited. Its code is open source under the Apache License 2.0.
>
> Privacy: https://storystage.org/privacy-policy/
> Help and guides: https://storystage.org/teacher-guide/

**Check before pasting:**
- **The feature list matches the submitted build.** For example: read aloud, voices and music, and the seven starters.
- **The Balloon or the Boat?** and **A blank interactive film:** if they aren't in the build, take out what the listing says about them.

### Age rating (App Store Connect › App Information › Age Ratings)

Apple's ratings are now 4+, 9+, 13+, 16+ and 18+. Answer:

| Section | Answer |
|---|---|
| **Features:** in-app controls | **Parental Controls: Yes.** An adult switches the Prompter on, and schools can lock it off through device management. **Age Assurance: No** (unless section 6 adds it) |
| **Capabilities:** Unrestricted Web Access | **No.** Links open in Safari, outside the app |
| **Capabilities:** User-Generated Content | **No.** Films stay on the device; nothing is shared through the app |
| **Capabilities:** Messaging and Chat; Social Media; Advertising | **No** |
| **Violence:** Guns or Other Weapons | **Infrequent.** Backstage has six weapons from Alice 3 (a bow, an arrow, a bunch of arrows, a quiver, a spear and Thor's hammer) and the Good Knight, who wears a sword and a shield (decision 0102). It also has a cartoon bomb with a face, arms and legs. Apple counts showing a weapon, not only using one, so "None" would be untrue |
| **Violence:** the other three (cartoon or fantasy; realistic; graphic) | **None.** Nothing in StoryStage's own films or models shows anyone being hurt |
| **Mature themes:** Horror/Fear Themes | **Infrequent.** Backstage has cartoon ghosts, skeletons, a skull and a witch, and some story villains. It's a cautious answer, and doesn't change the rating once the weapons are declared |
| **Mature themes:** Alcohol, Tobacco, or Drug Use or References | **None.** Alice's snowman (`alice/Biped/snow-man`) had a pipe in his mouth, and Apple puts even "Infrequent" at **13+**, so the owner chose on 25 Dec 2026 to take it off. True only for a build that passes the check below |
| **The other mature themes; medical or wellness; sexuality or nudity; gambling, contests** | **None** |
| **Shared Location; Dating and Relationships** (new questions, Nov 2026) | **No** |
| **"Made for Kids"** | **Don't tick it.** It puts the app in the Kids category, and Apple won't undo it once it's approved |

The expected rating is **9+**, not the 4+ this page gave before 0102. Apple's table puts "Infrequent guns or other weapons" at 9+, and "Frequent" at 13+. Apple doesn't say where infrequent ends.

**What 9+ means for schools and families:** StoryStage is for learners aged 6 to 13. An iPad whose content limits are set for under-9s may hide the app or block it, so an adult has to allow it. Say so on the Download and IT requirements pages when the iPad app is out.

**Before sending a build to any store, check these models in it.** The owner chose S4's cleaned versions of them on 25 Dec 2026, and "None" for language, alcohol, tobacco and drugs is true only with those. They come in with #1353. Look at each from the front and the back:

- **The snowman** (`alice/Biped/snow-man`) has no pipe.
- **Math Book** (`osa/Biped/math-book`) has no swearing on its covers, back or sleeves, and no cigarette.
- **Mr** (`osa/Biped/mr`, a till receipt) has ordinary shopping on him, with no drugs, and no QR codes.
- **Lil Teddy** (`osa/Biped/lil-teddy`) has no knives and no words on its chest, no teardrop under its eye, and nothing on its back. The ice cream on its cheek is fine.
- **The mug** (`kaykit/Prop/mug`) holds hot chocolate with marshmallows, and doesn't look like beer.
- **The rune stone** (`sketchfab-history/Prop/rune-stone`, in the starter The Longship Comes Home) has three thin runes that spell "rún", with no red like blood, no handprints, and no runes that are used as hate symbols.

**Decided (0102):** the owner chose on 25 Dec 2026 to keep Alice's six models in, rated 9+, and the same day to keep the Good Knight as he is.

**Checked (S4, 25 Dec 2026):** no other character carries a weapon, those coming in under 0102 included, and the pirate ship has empty gun ports and no cannons. S4 looked at every character's picture, and at 23 of them from the back and sides too, so something small on another's back could have been missed. Also in Backstage, and not listed above as weapons: the Viking longship's shields, the Stone Age hand axe and axehead (history models), and Alice's two staffs. If the form's words would count them, the answer is still Infrequent. The eight children in costume (#1353) carry no weapons: one pirate has a telescope in her belt, and one a skull and crossbones on his hat (D, from their pictures and descriptions).

### App Privacy (the privacy "nutrition label")

From the DPIA's section 6.3, checked against Apple's definitions:

- **Data collected:** **User Content › Other User Content.** That's what a learner types to the Prompter, sent with the film's code, storyboard, script and what's in its scenes, as text. Anthropic keeps it for a time under its own terms, so Apple counts it as collected, even though StoryStage never sees it.
  - **Used for:** App Functionality.
  - **Linked to the user's identity:** No. StoryStage holds no identifier; the key belongs to the adult's own Anthropic account.
  - **Used for tracking:** No.
- **Nothing else:**
  - **Speech:** Talk to type runs on the device, and the recording is deleted.
  - **Films:** exported films stay on the device.
  - **Pictures:** none are sent.
  - **Other data:** there are no analytics, crash reports or identifiers.

### App Review notes (up to 4,000 bytes)

> StoryStage is a free education app for schools, clubs and families: learners plan a film on a storyboard, code it in 3D with blocks, and export it as a film. There are no accounts, no purchases and no server of ours.
>
> To try it: choose New film, then The Owl and the Key. Open the Screening room to watch it, and Production stage › Code to see its code.
>
> The optional AI helper, the Prompter, uses the Claude API from Anthropic with a key that the school or parent adds; it is billed by Anthropic, not by us, and nothing is sold in the app. It is off until an adult switches it on. To test it: in the Production stage, open the Prompter panel, choose Set up…, and paste this key when asked: [the owner types the review key here, in App Store Connect only]. Then ask "How do I make the owl say hello?". Each reply has Report this reply: the learner picks a reason and the reply is hidden at once, in the app; a grown-up can then email it to us.
>
> What a learner types to the Prompter goes to Anthropic, as the set-up screen says and our privacy notice explains: https://storystage.org/privacy-policy/. Speech-to-text runs on the device.
>
> Contact: feedback@storystage.org

**Check before pasting:** the set-up steps' button names, against the submitted build.

### Screenshots

- **Required:** the 13-inch iPad size only, **2064 × 2752** or **2048 × 2732**, portrait or landscape, 1 to 10 pictures. StoryStage needs a screen held sideways, so use landscape (2752 × 2064).
- **Suggested set of six, from the real app on the reference iPad (#6):**
  1. The Storyboard, with The Owl and the Key's frames.
  2. The Production stage, with the owl on stage and its blocks.
  3. Tiles, with the same code.
  4. Rehearse, a block lit as it runs.
  5. The Screening room, with the automatic check's "Every frame matches its storyboard".
  6. A story to play: The Balloon or the Boat? in the Screening room, with the whale in the sea scene.
- **No picture may show one of Alice's models** until Carnegie Mellon University's written agreement comes (0096). The Balloon or the Boat?'s beach and party are on one, and so is its card in New film.
- **No faces or names of real children,** and no text that calls the app "for kids".

## 4. Google Play

### The text

| Field | Limit | Text |
|---|---|---|
| **App name** | 30 | StoryStage: 3D stories & code |
| **Package name** | | org.storystage.storystage2. Set when the app was created, 16 Dec 2026; it can never change. It matches the Windows app's identifier |
| **Default language** | | English (United Kingdom) |
| **Short description** | 80 | A 3D storytelling and coding studio: plan a film, code each scene, screen it. |
| **Category** | | Education |
| **Tags** | | Choose from Google's list in the Console: education, animation, coding, creativity |
| **Email** | | feedback@storystage.org |
| **Website** | | https://storystage.org |
| **Privacy policy** | | https://storystage.org/privacy-policy/ |

The app name is the owner's choice of 16 Dec 2026, when the app was created in the Play Console (it replaces "StoryStage: film and code"). It is 29 characters. The short description opens with the owner's phrase "3D storytelling and coding studio" (the owner's choice, 17 Dec), and is 77 characters. The App Store's name stays **StoryStage**.

**Full description** (up to 4,000 characters): the App Store's description above, with one more line after the first paragraph, since Google allows a listing that states its audience when the target audience says so:

> It's made for learners aged 6 to 13, in schools, clubs and at home, with a free teacher guide for their teachers.

On Android it runs on **10-inch tablets or larger, and Chromebooks** that can run Android apps. The description should say so. Phones aren't offered: the app needs a window 1024 pixels wide, and S8's manifest switches small and normal screens off (#995). In the Play Console, keep Android TV unticked.

### Target audience and content (Play Console › Policy › App content)

- **Age groups:** **6–8, 9–12, 13–15 and 18 and over.** The 18-and-over group covers teachers and parents. That makes StoryStage a **mixed-audience app** under the Families policy.
  - **The Families policy applies anyway,** because children are a target audience. No opting in is needed.
  - **It requires:**
    - no advertising ID or hardware identifiers sent;
    - no location;
    - no ads SDKs (StoryStage has none);
    - content suitable for children;
    - honest answers in this form, Data safety and the content rating.
- **A neutral age screen** is needed only if the app has ads, or uses an API not approved for children's services. The Prompter uses Anthropic's API:
  - Anthropic allows its API in products used by under-18s when the organisation adds safeguards: an adult's set-up, filtering, telling users it's an AI, and a way to report.
  - The Prompter only works after an adult switches it on with their own account.

  Say both in **App access**, and link Anthropic's guidelines. **[Open: Google's reviewers may still ask for an age screen before the Prompter's set-up. If they do, the set-up's adult gate (17.5) is the place for it.]**
- **Appeal to children:** Yes.
- **Teacher Approved:** not now.

### Data safety

- **Data collected and shared:** **App activity › Other user-generated content.** That's what a learner types to the Prompter, with the film's code, storyboard, script and what's in its scenes, as text.
  - **Optional:** Yes. The Prompter is off unless an adult switches it on.
  - **Shared with a third party:** Yes, with Anthropic. Anthropic works under the adult's own account, not as StoryStage's processor, so declare it as shared. That's the safer reading.
  - **Purpose:** App functionality.
  - **Encrypted in transit:** Yes.
  - **Users can ask for it to be deleted:** through the key holder's Anthropic account.
- **Not collected:**
  - **Audio:** the app asks for the microphone (RECORD_AUDIO) for Talk to type only. The audio is turned into words on the device and deleted; it isn't collected or shared.
  - **Files and documents:** films and productions stay on the device.
  - **Other data:** no identifiers, location, analytics or crash reports.
- **Committed to follow the Play Families Policy:** Yes.
- **The speech model download** (optional, 78 MB from StoryStage's releases on GitHub) is a download, not data collection. It is model data, not code, which Google's Device and Network Abuse policy allows.

### Content rating (IARC questionnaire)

- **Category:** Education, or "Reference, news or educational".
- **Answer for the build being sent.** If the form was answered for a build without the six weapons from Alice 3 (decision 0102), answer it again before a build that has them. The Good Knight is in every build already. Google can reject or remove an app whose answers don't match it.
- **Weapons:** if the form asks whether the app shows weapons, answer **Yes**, for a few models among about 1,600: a bow, an arrow, a bunch of arrows, a quiver, a spear, Thor's hammer, a knight who wears a sword and a shield, and a cartoon bomb with a face. If the words would cover history models too, add the Viking longship's shields and the Stone Age hand axe and axehead. None of them does anything by itself, and nothing in StoryStage's own films uses them.
- **Violence:** none in StoryStage's own films or models. If a question asks what users can make, say that learners make their own films, which stay on the device.
- **Fear:** if it's asked about, say that there are cartoon ghosts, skeletons and a witch, and nothing meant to frighten.
- **Tobacco:** none, as long as the build passes the check of six models in section 3.
- **Language, alcohol and drugs:** none, on the same condition.
- **Sexuality, gambling:** none.
- **The questions can be read only inside the Console,** so these answers may not fit their exact words. If one doesn't, stop and check rather than guess.
- **Users interact or share content:** No. There's no chat, and nothing is shared through the app.
- **Shares location:** No. **Digital purchases:** No.
- **Online or generated content:** if the form asks about AI-generated text, answer **Yes**. The Prompter's replies are generated by Claude, filtered by its child-safety instructions, and each can be reported in the app (Report this reply). That may raise the rating in some countries, but a true answer matters more.
- **The rating:** not known until the form is answered. PEGI's public descriptions are about violence, and don't say how it treats a weapon that nobody uses. The AI answer may count too. Tell the owner what the form works out before it's submitted.

### Graphics

- **The icon:** 512 × 512 PNG, at most 1 MB. It's in `apps/desktop/src-tauri/icons/`.
- **A feature graphic:** 1024 × 500, JPEG or 24-bit PNG, with no transparency. It's required. Make it from the brand pack's logo on a frame of The Owl and the Key.
- **Screenshots:**
  - **Tablet:** 4 to 8 pictures, each side 1,080 to 7,680 pixels, 16:9. The same six as the iPad set, taken on an Android tablet or a Chromebook.
  - **Chromebook:** optional, but worth adding.
  - **Phone:** none. The app isn't offered on phones (#995), so check that the Console accepts tablet and Chromebook screenshots only.

## 5. Both stores: answers that must agree

The privacy notice, Apple's label, Google's Data safety form and the app's own words must say the same thing:
- **What's sent:** what the learner types, with the film's code, storyboard, script and what's in its scenes, as text.
- **Who to:** Anthropic.
- **When:** only once an adult has switched the Prompter on.
- **Nothing else leaves the device:**
  - **Updates:** iPad and Android apps are updated by the stores.
  - **The speech model:** an optional download only.
  - **Problem reports and reported Prompter replies:** the user sends them by email, if they choose.

If any one of these changes, change all four.

## 6. If the US stores are included (decision 0043)

From 2026, some US states require app stores to check ages, and to get a parent's consent for under-18s:
- **Texas:** for new accounts from 4 Jun 2026, including consent again after a "significant change" to an app.
- **Utah:** for new accounts from 6 May 2026.
- **Louisiana:** for new accounts from 1 Jul 2026.

Apple gives apps the Declared Age Range and Significant Change APIs for this, and doesn't exempt free apps. The UK has no such store rule. The ICO's Children's code applies to StoryStage whatever the stores say, and the DPIA covers it.

**Decided (0084): the UK stores only at launch.** The US is added once:
- the age tools are built (S8);
- the US review the DPIA asks for (decision 0043) is done;
- the trade mark question is answered.


## Sources (checked 4 Dec 2026; the age ratings again on 25 Dec 2026)

- **Apple:**
  - App Store Connect help: [app information](https://developer.apple.com/help/app-store-connect/reference/app-information/app-information), [age ratings](https://developer.apple.com/help/app-store-connect/reference/app-information/age-ratings-values-and-definitions), [screenshot sizes](https://developer.apple.com/help/app-store-connect/reference/app-information/screenshot-specifications)
  - [App Review Guidelines](https://developer.apple.com/app-store/review/guidelines/) (1.2, 1.3, 2.3.8, 3.1.1, 5.1.1, 5.1.2, 5.1.4)
  - [App privacy details](https://developer.apple.com/app-store/app-privacy-details/)
  - [Age assurance](https://developer.apple.com/support/age-assurance/)
  - [Upcoming requirements](https://developer.apple.com/news/upcoming-requirements/)
- **Google Play Console help:**
  - [Families policy](https://support.google.com/googleplay/android-developer/answer/9893335)
  - [Target audience and content](https://support.google.com/googleplay/android-developer/answer/9867159)
  - [Data safety](https://support.google.com/googleplay/android-developer/answer/10787469)
  - [AI-generated content](https://support.google.com/googleplay/android-developer/answer/13985936)
  - [Content ratings](https://support.google.com/googleplay/android-developer/answer/9898843)
  - [Preview assets](https://support.google.com/googleplay/android-developer/answer/9866151)
  - [Target API level](https://support.google.com/googleplay/android-developer/answer/11926878)
  - [Device and Network Abuse](https://support.google.com/googleplay/android-developer/answer/9888379)
- **Android:** [developer verification](https://developer.android.com/developer-verification/guides/google-play-console)
- **Anthropic:** [guidelines for organisations serving minors](https://support.claude.com/en/articles/9307344-responsible-use-of-anthropic-s-models-guidelines-for-organizations-serving-minors)
