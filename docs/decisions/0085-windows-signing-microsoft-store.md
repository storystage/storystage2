# 0085 Signing the Windows app, and the Microsoft Store

- **Status:** settled
- **Decided:** 4 Dec 2026, by the owner, by card in session D
- **Source:** the owner asked why StoryStage wasn't going into the Microsoft Store. No decision had ruled it out; it had never been assessed. D checked Microsoft's own pages on 4 Dec 2026 (Microsoft Store Policies 7.20, Partner Center, Intune, Azure Artifact Signing).

## Decision

1. **The Windows app is signed with Azure Artifact Signing** (formerly Trusted Signing), Microsoft's signing service (15.4).
   - **Why:** without a signature, Windows warns on every install that the app comes from an unknown publisher.
   - **Eligibility:** it's open to UK organisations.
   - **Cost:** about US$9.99 a month on the Basic plan, which covers 5,000 signatures a month.
   - **The owner signs up now, in Sensonido Limited's name.** That needs a paid Azure subscription (not a free trial) and a monitored email address on the company's own domain. Microsoft then checks the organisation, which takes 1 to 30 business days and can't be hurried.
   - **S8 wires it into CI.** It signs the MSI, the NSIS installer and every executable in them. The publisher name is "Sensonido Limited", exactly as the D-U-N-S record has it (0084).
   - **If the check isn't done by 18 Dec,** the first Windows download goes out unsigned. The Download page then says what Windows' warning means, and the next update is signed.
2. **The Microsoft Store follows in January 2027,** after the launch and before the pilot. On 18 Dec, Windows launches as the direct download from storystage.org.
   - **The Store build is an MSIX package,** which Microsoft signs itself, so Store users need no certificate of ours. The Store keeps it up to date. It runs in S mode, which suits schools' Intune deployments. Tauri doesn't make MSIX itself, so S8 adds Microsoft's `winapp` packaging step.
   - **The Store build has its own updater switched off,** so it has no pilot channel and no held version. Schools that want those keep the direct download and deploy it through Intune with the policy file.
   - **The direct download carries on** as now: signed, with its own updates, channels and version pinning (15.7).
   - **The developer account is free** for a company, from storedeveloper.microsoft.com. Microsoft checks Sensonido Limited automatically through its D-U-N-S number, and needs an email address on the company's domain.
   - **The listing:**
     - Education, UK only, like the other stores (0084).
     - The IARC age rating, which can reuse the rating from Google Play.
     - The privacy policy URL.
     - The "generative AI features" declaration, with the AI named in the description (Store policy 11.16).
   - **Before relying on a UK-only listing:** Intune's Store app search is currently fixed to the US region. Check in January that schools can find a UK-only listing there. If they can't, list it in more markets or tell schools to use the direct download.

## Consequences

- **The app:** Microsoft's Store policy 11.16 also asks for an in-app way to report AI output. That's the Report this reply already being added for Apple and Google (`docs/store-listings.md`, section 2).
- **The workplan:** 15.4 records the signing route. A new item, 15.9, covers the Microsoft Store in January (S8 the MSIX build, D the listing, the owner the account).
- **The website:** the Download page doesn't mention the Microsoft Store until the listing is live.
- **Checks still to make in January:**
  - whether an MSIX build can read the school lock's policy file in `%PROGRAMDATA%`, or a policy key in the registry;
  - whether the optional speech-model download from GitHub needs explaining to Microsoft's reviewers (it's data, not code, and needs the user's consent).
