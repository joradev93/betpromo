# Extension distribution

How the BetPromoAI Chrome extension (MV3) reaches an operator's browser. Gate **G8** in
`docs/HUMAN-GATES.md`: not on the critical path, but it has lead time that is not ours to
control, so it starts on day zero.

There are three install paths. They differ in who installs, how updates arrive, and what the
operator's IT has to have in place.

| | Chrome Web Store | Unpacked (developer mode) | Managed force-install |
|---|---|---|---|
| Who installs | Each user, from the store listing | Each user, from a local folder | The operator's IT, by policy |
| Updates | Automatic, through the store | Manual: replace the folder, reload | Automatic, from our update URL (or the store) |
| Store review | Yes, every version | No | No, if self-hosted |
| Suitable for | Default production path | Our own development and the S07 human gate (G4) | Licensed operators with managed Chrome |
| Main constraint | Review queue and permission justification | Developer mode banner; not for end users | Machine must be under enterprise management |

---

## 1. Chrome Web Store

The default production path.

- **Developer account.** Register a Chrome Web Store developer account (one-time registration
  fee). Use an organisation account, not a personal one, so ownership survives staff changes.
- **Publisher limit.** The S00 brief records that a developer account defaults to a limit of two
  published extensions. *Confirm the current limit at registration* and request an increase
  early if more are planned.
- **Listing.** Name, description, screenshots, privacy policy URL, and a data-use disclosure.
- **Permission justification.** Every permission and host permission in the manifest needs a
  written justification. Broad host access (reading competitor sites) attracts manual review,
  so the justification should say exactly which pages are read and why, and that the operator
  chooses them.
- **Visibility.** The listing can be *unlisted* (installable only by link) so it is not
  publicly discoverable while still updating through the store.
- **Review time.** Each submission, including updates, enters a review queue of unpredictable
  length. This is the lead time G8 exists for.

## 2. Unpacked, developer mode

For our own development and for the human checks in S07 (G4). Not a customer path.

1. Build the extension to a folder (`apps/extension` build output).
2. Open `chrome://extensions`, switch on **Developer mode**.
3. **Load unpacked** and pick the folder.

Limits: Chrome shows a developer-mode warning; there are no automatic updates; the extension
id depends on the folder path unless a `key` is pinned in the manifest. Pin the `key` so the id
is stable across machines and matches the id used by the other two paths.

## 3. Managed force-install with a self-hosted update URL

For operators whose IT manages Chrome centrally. The extension is installed and pinned for every
user without any click, and cannot be removed by the user.

- **Policy.** `ExtensionInstallForcelist`, one entry per extension in the form
  `<extension-id>;<update-url>`. The newer `ExtensionSettings` policy can express the same with
  `installation_mode: force_installed` plus per-extension settings.
- **Update URL.** Either the Web Store update URL (the extension is still published to the store)
  or our own: an HTTPS endpoint serving an update manifest XML that points at a signed `.crx`.
  Self-hosting skips store review for operator builds but makes us responsible for signing,
  hosting and version bumps.
- **Management requirement.** On Windows and macOS, Chrome only honours force-install of an
  extension from outside the Web Store when the machine is under enterprise management:
  joined to **Active Directory**, **Azure AD / Entra ID**, enrolled in an **MDM**, or enrolled in
  **Chrome Enterprise Core** (cloud management). An unmanaged machine silently ignores it.
  Ask each operator's IT which of these they have before promising this path.
- **What we hand to the operator's IT.** The extension id, the update URL, and the policy
  snippet for their platform (GPO / ADMX on Windows, configuration profile on macOS, or the
  Chrome Enterprise Core admin console).

---

## Open items for a human

- [ ] Create the developer account under an organisation identity.
- [ ] Confirm the publisher extension limit and request an increase if needed.
- [ ] Decide store-hosted vs self-hosted updates for force-install customers.
- [ ] Generate and safely store the extension signing key; pin its public `key` in the manifest.
