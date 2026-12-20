# Changelog

All notable changes to this project are documented in this file.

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
