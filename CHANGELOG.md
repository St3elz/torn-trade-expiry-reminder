# Changelog

All notable changes to this project are documented in this file.

## [1.19.1] - Unreleased

Contains the results of a code audit of 1.19.0-dev.

### Added
- Torn PDA: the script asks once before it uses the API key of the app. A switch in the settings changes the choice later.
- Message when an API key has the wrong format. Such a key is not saved.
- If the browser blocks the sound, the alarm is played with the first tap, as long as a warning is open.
- Note about the content of the diagnostics.

### Changed
- "Restart current trade" is now **Read time again**: it reads the remaining time from the page instead of setting it to 6 hours.
- For API v2 the key is sent in the `Authorization` header instead of the address.
- Player names loaded with the API are refreshed after 30 days.

### Fixed
- A trade page that was open for a while in another tab could overwrite the correct time. Warnings then failed or were repeated every few seconds. It could also remove newer timers or bring back finished trades.
- Finished trades are removed when you open them, also if the timer came from the overview.
- The countdown is only read from the trade itself, no longer from the chat or from comments.
- Fewer API requests when a timer belongs to a trade that is no longer running.
- The page for a new trade (`userID=...`) was mistaken for an existing trade.
- After shortening the warning time, banners outside of it disappear.
- A warning time of 0 became 10 instead of the minimum 1.
- Old timers are removed when the trade overview is completely empty.

## [1.19.0] - not released (dev branch only)

Contains all changes of the test versions 1.17.2 to 1.18.1.

### Added
- Optional **Colour the trade overview**: shows the highlight colours on the Trade page itself. Off by default.
- The diagnostics show the money status of each timer and the last positions of the hourglass button.

### Changed
- New look: each timer row empties as the time runs out, a ring on the hourglass button shows the trade that expires next, switches and larger controls.
- The text colour of the banner adapts to the banner colour.
- **Read money via API** checks current trades more often: every 30 seconds on the Trade page, with details about once a minute per trade. The purpose of the API key usage is unchanged.

### Fixed
- A timer could disappear when there were two trades with the same partner.
- A timer could disappear while adding money to a trade.
- Torn PDA: the partner name was not read in the trade view.
- Torn PDA: the hourglass button moved when PDA showed an additional bar or the keyboard, and was in different places in different tabs.
- Money highlights appeared late or were lost after changing pages.
- Money that was added later was not always recognised via the API.
- A trade could get the money highlight of the trade opened before it.

## [1.17.1] - 2026-12-23

### Changed
- API key usage: the overview below the key field is now always visible and uses the categories of the Torn API terms.

### Fixed
- A key that Torn rejects (incorrect, paused or disabled) is now removed and no longer used. Before, the script kept trying it.
- After API errors the pause now applies to all pages and tabs and depends on the error.
- The script kept a second copy of the API key in the browser storage, in Torn PDA as well. This copy is no longer created and an existing one is deleted.

## [1.17.0] - 2026-12-23

### Security
- **Copy diagnostics** could contain your API key if you had entered it in the settings (since 1.9.4). The script's own panel is now left out and the key is removed from the text. If you have posted diagnostics publicly, check them for your key and create a new key in the Torn settings if necessary.

### Added
- Optional **Read money via API**: reads the money of your ongoing trades with the official Torn API, without opening them. Off by default, needs a key with Limited Access.
- Overview of the API key usage (storage, sharing, purpose, access level) below the key field.

### Documentation
- New screenshots of all functions with demo data.

## [1.16.1] - 2026-12-22

### Changed
- The coloured rows in the timer list extend beyond the X button.

## [1.16.0] - 2026-12-22

### Removed
- **Read money automatically.** The script no longer requests trades in the background, because the Torn script rules do not allow requests that you have not triggered yourself. The money status is read when you open a trade. The script now makes no requests of its own to torn.com.
- The recording of the page's own trade requests for the diagnostics.

### Added
- Tap a timer to open the trade.
- The hourglass button shows the time until the next trade expires.
- A bar shows the remaining time of each trade.
- Removed trades stay removed. "Show again" brings them back.

### Changed
- Larger text, clearer spacing and larger buttons in the panel.

### Fixed
- A tap in the timer list could get lost because the list was rebuilt every second.
- The panel was cut off at the right edge when the hourglass button was on the right side.

## [1.15.2] - 2026-12-22

### Changed
- The info (author, license, changelog) is now opened with an info symbol at the top right of the panel instead of a collapsible section at the bottom.

## [1.15.1] - 2026-12-22

### Added
- **Info** section in the panel with author, license (MIT) and the latest changes, plus a link to the full changelog.

### Fixed
- The warning banner no longer disappears when the page changes or is reloaded. It stays until you press OK or the timer is gone. A confirmed banner stays closed.
- The hourglass button no longer jumps when pages change. Its saved position is now only changed by dragging, and a slightly shaky tap no longer counts as a drag.

## [1.14.0]
- The German interface and the language selector were removed. The script is English only. Old language settings are ignored.

## [1.13.4]
- Diagnostics now list whether the Notification API exists and which `PDA_*` bridge functions are available, to find out whether Torn PDA offers a native notification handler.

## [1.13.3]
- New: the Settings show whether notifications are allowed (allowed / blocked / not allowed yet / not available in this browser or Torn PDA), with an **Allow** button and a **Send test** button.
- The diagnostics list the notification state.

## [1.13.2]
- The "Check for updates" button is now shown only in Torn PDA. On desktop Tampermonkey it is hidden, because torn.com blocks the request; Tampermonkey's own update check (`@updateURL`) is used there.

## [1.13.1]
- Fixed: the version check failed when torn.com blocks requests to GitHub. It now tries several ways (normal request, Torn PDA's own HTTP handler, GM_xmlhttpRequest if available).
- When the check still fails, a GitHub link is shown and the diagnostics state the reason.

## Documentation - 2026-12-21
- Screenshots in the README now have numbered frames that mark the area each picture is about, with a legend.

## [1.13.0] - 2026-12-21

### Added
- A "Check for updates" button next to the version number starts the version check manually and shows "Up to date" or "Check failed".

### Changed
- In the single trade view the partner name is now also read from the trade page itself (the name after "For"), independent of the sidebar or the API.

## [1.12.1] - 2026-12-21

### Changed
- The open/closed state of the timer list is saved and restored after a page reload.

## [1.12.0] - 2026-12-21

### Added
- The installed version is shown below the Manual timer section. If a newer version exists in the GitHub repository, the version is highlighted in orange and a link to the latest release is shown. The check reads the `@version` line of the script file at most every 6 hours; no data is sent.

## [1.11.2] - 2026-12-21

### Fixed
- Automatic money reading in Torn PDA: your own name could not be read there, so no money line was assigned. The names are now taken from the "Trade between A & B" line of the trade page, and the position relative to "For" is used as a fallback.

## [1.11.1] - 2026-12-21

### Fixed
- Money detection no longer relies on lines added by other userscripts (such as "Hide item values"). The owner of a money line is now found from the nearest line with your or the partner's name, and the trade log is matched even when the name is split off by markup.

### Added
- Diagnostics show, for the automatic reading, the response size, whether money markers were found and a short sample of one response.

## [1.11.0] - 2026-12-21

### Added
- **Automatic money reading:** on the Trade overview the script reads the money of each listed trade in the background, using the same request the trade page makes itself (`step=view&ID=...`). Trades no longer have to be opened one by one. Switchable under Highlighting; the diagnostics show the result of each request.

## [1.10.1] - 2026-12-21

### Added
- Diagnostics list the trade-related requests the Torn page itself makes (URL, parameter names and the structure of the response; no tokens or personal data). This is used to find where the money data of a trade comes from.

## [1.9.4] - 2026-12-21

### Changed
- The API key field is no longer a password field (it is masked with CSS instead), so password managers no longer offer to save the key as a password.

## [1.9.3] - 2026-12-21

### Fixed
- The money status is now stored separately per trade ID, so it is no longer lost when the Trade page is reloaded (F5) or a timer is rebuilt.
- A reload of the Trade page no longer deletes timers while the trade list is still loading.
- Detection of your own side in the open trade works with the current Torn sidebar markup.

### Added
- Screenshots of the highlighting in the README.

## [1.9.2] - 2026-12-21

### Fixed
- Money highlighting now reads the money line of each side of the open trade ("$N in trade" / "No money in trade") instead of the trade log, which does not always list the money. The trade log is only a fallback.

## [1.9.1] - 2026-12-21

### Changed
- Money highlighting no longer depends on text added by other userscripts. The status is now read from the trade log of the open trade ("X added $N to the trade ...") and saved on the trade's timer.
- Diagnostics show the detected own name and the money amounts of the open trade.

## [1.9.0] - 2026-12-21

### Added
- Optional highlighting of trades with money received (green, 💰) and money sent (orange, 💸); each can be enabled separately.
- New collapsible **Highlighting** section with colour pickers for Ghost Trade, money received, money sent, warning, expired and banner colours, plus a reset button.
- Diagnostics now list the status text and the money detection result of each trade row.

### Changed
- The alert banner uses the colour of the trade's highlight.

## [1.8.2] - 2026-12-20

### Added
- `@updateURL` / `@downloadURL` in the script header, so Tampermonkey can update the script automatically from this repository.
- English Torn PDA screenshots in the README.

## [1.8.1] - 2026-12-20

### Changed
- Code comments, script description and the diagnostics output are now in English (German description kept as `@description:de`).

## [1.8.0] - 2026-12-20

### Added
- English and German interface with a language selector (Automatic / Deutsch / English).

### Changed
- More spacing between the remaining time and the remove button in the timer list.

## [1.7.0] - 2026-12-20

### Added
- The hourglass button can be dragged anywhere; its position is saved.
- *Settings* and *Manual timer* are collapsible and start collapsed (good for Torn PDA).

## [1.6.1] - 2026-12-20

### Fixed
- Timers of completed trades no longer stay in the list. The trade overview is now the source of truth.
- Opening a trade directly only creates a timer if the page shows a countdown.
- No duplicate timers when a trade is already tracked from the overview.

## [1.6.0] - 2026-12-20

### Fixed
- Current and past trades share the same CSS class on Torn. Past trades are now excluded by the "Past Trades" heading and by the missing countdown.
- Remaining time is read from the countdown element and no longer drifts on repeated scans.

## [1.5.1] - 2026-12-20

### Added
- Scrollbars for the timer list and the panel.

## [1.5.0] - 2026-12-20

### Added
- Reads the trade overview (all current trades at once): partner, countdown and description.

## [1.4.0] - 2026-12-20

### Added
- Trade title shown below the partner name; Ghost Trade / GT highlighting.
- API key field is masked.
- Diagnostics button.

## [1.3.0] - 2026-12-20

### Added
- Partner name lookup by player ID via the Torn API (optional key, Torn PDA key supported).

## [1.2.0] - 2026-12-20

### Added
- Partner name instead of trade number in the timer list.

## [1.1.0] - 2026-12-20

### Added
- Reads the `Exp:` countdown from the page; 6-hour default.

## [1.0.0] - 2026-12-20

### Added
- First version: trade timer with configurable duration and warning time, banner, sound and vibration.
