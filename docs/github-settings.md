# GitHub settings (WP0.1)

What is set on `storystage/storystage2` and what the owner still needs to change. Repository settings were applied by S1 on 20 Oct 2026, with the owner's approval to create the repository. **Organisation settings are the owner's** (WP0.1: "U approves the org settings").

## Set on the repository

| Setting | Value | Why |
|---|---|---|
| Visibility | Public | Same as StoryStage 1. Secret scanning and push protection are free on public repositories |
| Merging | Squash only; title and body from the pull request; head branches deleted after merge | One workplan task per squashed commit |
| Ruleset `main` | No deletion, no force push, linear history, pull request required (0 approvals, conversations resolved), required checks `check` and `e2e` (GitHub Actions), the owner, as organisation admin, may bypass it in an emergency (decision 0029); nobody else | A pull request with a failing test can't merge (WP0 done-when, shown on #3) |
| Secret scanning and push protection | On | CLAUDE.md rule 1 |
| Dependabot alerts and security updates | On. Version updates for GitHub Actions only (`.github/dependabot.yml`) | npm and Cargo updates need a licence check and a `NOTICE` entry, so they're done by hand |
| Rust advisories | `cargo deny check advisories` in `desktop.yml`, on the platforms we ship (`deny.toml`), and weekly | Dependabot reads `Cargo.lock` for every platform, Linux included. Alert 1 (glib 0.18, RUSTSEC-2024-0429, 22 Oct 2026) is dismissed as not used: glib comes only from Tauri's Linux parts, and Tauri 2 can't take glib 0.20. Revisit if Linux is added |
| Code scanning | CodeQL in advanced setup since 28 Nov 2026 (the owner's choice), so that the iPad plugins' Swift can be built for scanning. `codeql.yml` scans Actions, Java/Kotlin, JavaScript/TypeScript, Python and Rust as default setup did (no build, the default queries, on pushes to `main`, pull requests into `main` and weekly). `codeql-swift.yml` scans Swift on macOS: it checks the two plugin crates for iPad, whose build scripts copy in `tauri-api` and compile the Swift, and it runs only when the plugins or `Cargo.lock` change, on `main` and weekly. `codeql-kotlin.yml` scans the Android plugins' Kotlin, which can't be read without a build: it compiles the two plugins and Tauri's Android library in a small Gradle project at tauri-cli's template versions, and runs only when the plugins or `Cargo.lock` change, on `main` and weekly (so `codeql.yml`'s Java/Kotlin scan covers only the Java, the Alice tools). **Default setup must stay off**, or GitHub refuses the workflows' uploads. On a pull request that doesn't touch the plugins, the `CodeQL` results check is neutral, "configuration not found", because the Swift and Kotlin workflows were skipped there. That's expected; it isn't a required check. Default setup's failed Swift configuration (17 Nov) went when default setup was turned off | Threat model, WP0.9 |
| Private vulnerability reporting | On | `SECURITY.md` |
| Actions | Only GitHub's own actions plus `pnpm/action-setup`, `dtolnay/rust-toolchain`, `Swatinem/rust-cache`, `EmbarkStudios/cargo-deny-action`, and `azure/login` at v3.1.1's commit only (`dd104cccd42cbd608de2c6d3d0c5822097a29b4e`; the owner, 26 Dec 2026), for signing the Windows release; **full-length SHA pinning required** | Supply chain (threat model, WP0.9) |
| Workflow token | Read-only by default; workflows can't approve pull requests | Least privilege |
| Wiki | Off | Docs live in `docs/` |
| GitHub Pages | On, published by Actions (`.github/workflows/spike-pages.yml`) at https://storystage.github.io/storystage2/; the `github-pages` environment accepts deployments from `main` and `lane/s1-wp1-*` | The owner's device runs of the spikes (M1). Added 21 Oct 2026 with the owner's approval. Static pages only; nothing collected |
| Labels | `wp-0` … `wp-24`, `type:bug`, `type:task`, `needs-owner`, `spike`, `critical`, `contract`, `lane:s1` … `lane:s8`, `lane:d` | Workplan section 10; the lane labels and `contract` are additions |

The required checks run on `push`, not `pull_request`. A `pull_request` trigger added skipped runs with the same names, and GitHub counts a skipped required check as passed. Pull requests from forks therefore get no CI and can't merge.

## For the owner to change (organisation `storystage`)

These need organisation-admin rights (the `admin:org` scope), which this session doesn't use. In rough order of importance:

1. ~~**Require two-factor authentication** for everyone in the organisation (currently off). Every session's pull requests and the release builds depend on these accounts.~~ **Done 21 Oct 2026:** required for everyone (checked through the API).
2. ~~**Turn on push protection and Dependabot alerts for new repositories** by default (currently off), so later repositories (website, Backstage assets) start protected.~~ **Done 21 Oct 2026:** the "GitHub recommended" security configuration is the default for new public repositories (checked through the API). For private repositories it needs the paid Secret Protection add-on.
3. ~~**Actions policy for the organisation:** allow only GitHub's actions and selected actions, and require SHA pinning, to match this repository.~~ **Done 21 Oct 2026:** set by the owner. This session can't read the organisation's Actions policy (it needs the `admin:org` scope).
4. ~~**Restrict who can create public repositories**~~ **Not available on the Team plan** (21 Oct 2026): allowing members only private repositories needs GitHub Enterprise Cloud. The only alternative is to stop members creating repositories at all. The owner is the organisation's only member, so there is nothing to restrict today. **Revisit when anyone else joins the organisation:** then untick both Public and Private under Member privileges → Repository creation, so that only owners create repositories.
5. ~~Decide whether an emergency bypass is wanted~~: done 21 Oct 2026, the owner (organisation admin) can bypass `main` (decision 0029).
6. **Later, for WP15:** environments and secrets for code signing (Windows certificate, Apple), and the repository variable `APPLE_DEVELOPMENT_TEAM`, which switches on the iOS build.

## Decisions raised as `needs-owner` issues

- [#19](https://github.com/storystage/storystage2/issues/19) StoryStage 2's own licence: the repository is public with no `LICENSE` file, so all rights are reserved.
- [#20](https://github.com/storystage/storystage2/issues/20) The app identifier `org.storystage.storystage2` in `apps/desktop/src-tauri/tauri.conf.json`, which can't change once the app is in the stores.
