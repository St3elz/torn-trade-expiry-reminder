# Torn Trade Expiry Reminder

Userscript for [Torn](https://www.torn.com) (Tampermonkey and Torn PDA) that warns you shortly before one of your current trades expires.

Never lose a trade to the 6-hour timer again.

## Screenshots

*The pictures show the script with demo data. Numbered frames mark the area each picture is about.*

### 1. Timer list

<p align="center">
  <img src="screenshots/timer-list.png" width="330" alt="Timer list">
</p>

1. Each row empties from right to left as the time runs out. Purple = Ghost Trade, green = money received, orange = money sent. Tap a timer to open the trade.
2. Collapsible sections Settings, Highlighting and Manual timer.
3. Hourglass button: opens the list, the ring and the time show the trade that expires next. It can be dragged anywhere.

### 2. Settings

<p align="center">
  <img src="screenshots/settings.png" width="330" alt="Settings">
</p>

1. Trade duration and warning time.
2. Alerts: sound, vibration and notification, with the notification status and a Send test button.
3. Torn API key (optional) with the overview of the API key usage.
4. Read the time of the open trade again, copy diagnostics for bug reports.

### 3. Highlighting

<p align="center">
  <img src="screenshots/highlighting.png" width="330" alt="Highlighting">
</p>

1. Highlighted timers.
2. Colours for Ghost Trade, money received and money sent; the money highlights can be switched on and off.
3. Colour the trade overview: shows the same colours on the Trade page itself (off by default).
4. Read money via API: reads the money of your ongoing trades with the official Torn API (off by default, Limited Access key).
5. Colours for warning, expired and banner, and Reset colours.

### 4. Manual timer

<p align="center">
  <img src="screenshots/manual-timer.png" width="330" alt="Manual timer">
</p>

1. Enter a name and minutes, then press Add timer.
2. The new timer in the list.

### 5. Removing trades

<p align="center">
  <img src="screenshots/removed-trades.png" width="330" alt="Removing trades">
</p>

1. The X removes a trade from the list. It stays removed.
2. Show again brings removed trades back.

### 6. Warning banner

<p align="center">
  <img src="screenshots/banner.png" width="420" alt="Warning banner">
</p>

1. The banner shows partner, trade title and remaining time, with a link to the trade. It stays until you press OK or the timer is gone.
2. In the warning window the time on the hourglass turns orange, the red badge shows the number of urgent trades.

### 7. Coloured trade overview

<p align="center">
  <img src="screenshots/trade-overview.png" width="420" alt="Coloured trade overview">
</p>

Simplified demo page. With **Colour the trade overview** switched on, your current trades get the same colours as in the timer list. Past trades are not coloured.

### 8. Question about the API key (Torn PDA)

<p align="center">
  <img src="screenshots/pda-key.png" width="330" alt="Question about the API key (Torn PDA)">
</p>

1. Shown once in Torn PDA. The key of the app is only used after you press Use key. The names also work without it.

### 9. Info box

<p align="center">
  <img src="screenshots/info.png" width="330" alt="Info box">
</p>

1. Info symbol: opens and closes the box.
2. Author, license, latest changes and a link to the full changelog.

### 10. Version check (Torn PDA)

<p align="center">
  <img src="screenshots/version-check.png" width="330" alt="Version check (Torn PDA)">
</p>

1. Installed version and button to look for a newer version.

### 11. New version available (Torn PDA)

<p align="center">
  <img src="screenshots/version-check-update.png" width="330" alt="New version available (Torn PDA)">
</p>

1. The installed version turns orange and a link to the new version appears (the version numbers are examples).

In desktop Tampermonkey the **Check for updates** button is not shown (torn.com blocks the request); Tampermonkey updates the script itself via `@updateURL`. In Torn PDA the web notification API does not exist, so the notification status shows "not available" there; banner and sound still work.

## Features

- Reads your **Current Trades** on the Trade page: partner name, remaining time (`Expires in` / `Exp:`) and the trade description.
- One timer per trade. You are warned a set number of minutes before expiry (default: 10 minutes).
- Warning banner on every Torn page, plus sound, vibration and a browser notification (if your browser allows it).
- **Ghost Trade highlighting:** if the trade description contains `Ghost Trade` or `GT` (any capitalization, as a separate word), the timer is shown in purple with a ghost icon.
- **Money highlighting (optional):** when you open a trade, the script reads the money shown for both sides ("$N in trade"). If your partner has put in money, the trade is highlighted in green (💰); if you have put in money, in orange (💸). Both can be switched on separately under **Highlighting**. The status is saved when you open the trade, so it is shown in the timer list afterwards.
- **Follows the Torn script rules:** The script makes no requests of its own to torn.com. The money status is read when you open a trade yourself. Optional name lookups and the optional automatic money status use the official Torn API.
- **Tap a timer to open the trade.** Each row empties as the time runs out.
- The hourglass button shows the time until the next trade expires (for example `3h56` or `12m`), and a ring that empties with it.
- **Colour the trade overview (optional):** shows the highlight colours on the Trade page itself. It only changes the display and is off by default.
- **Version check:** the installed version is shown below the Manual timer section and highlighted when a newer version is available on GitHub (checked at most every 6 hours, no data is sent). A **Check for updates** button next to it starts the check manually.
- **All highlight colours are configurable** (Ghost Trade, money received, money sent, warning, expired, banner), with a reset button.
- **Past Trades are ignored.** Completed, cancelled or expired trades disappear from the timer list automatically after you open the Trade page or the finished trade.
- Floating hourglass button that you can **drag anywhere**, so it does not cover the chat send button. The position is saved.
- Collapsible **Settings**, **Highlighting** and **Manual timer** sections (handy on a phone).
- **Info box**, opened with the info symbol (i) at the top right of the panel: author, license and the latest changes.

## What it does not do

- It does not click anything and never accepts, cancels or changes trades. It only reads what is shown on the page and displays reminders.
- It does not send your data to any third party.

## Installation

**Desktop (Tampermonkey or similar)**

1. Install a userscript manager such as [Tampermonkey](https://www.tampermonkey.net/).
2. Open [`torn-trade-expiry-reminder.user.js`](torn-trade-expiry-reminder.user.js) in this repository and click **Raw**. Your userscript manager offers to install it. Alternatively create a new script, paste the complete code and save.
3. Open torn.com. The hourglass button appears on the screen.

**Torn PDA**

1. Open the Userscripts section in the Torn PDA settings.
2. Add a new script and paste the complete script code.
3. Make sure the script is enabled and reload Torn.

## Usage

1. Open the Trade page. The script reads the **Current Trades** list and creates a timer for each trade. A check mark next to a name means the time was read from the page.
2. Tap the hourglass button to see all timers, sorted by remaining time. Orange means inside the warning window, red means expired. Tap a timer to open the trade. Use the ✕ to remove a timer; a removed trade stays removed until you press **Show again**.
3. When a trade enters the warning window, a banner appears on whatever Torn page you are on. Tap **Open trade** in the banner to jump to it. The banner stays, also when you change or reload the page, until you press OK or the timer is gone.
4. If you open a trade directly, a timer is only created when the page shows a countdown, so completed trades are never added.
5. **Manual timer:** open the *Manual timer* section, enter a name and minutes, then press *Add timer*.

> The script can only warn you while Torn is open (browser tab or Torn PDA). It cannot run in the background.

## Settings

| Setting | Description |
| --- | --- |
| Trade duration (min) | Default length for a manual timer (default 360). |
| Warn before (min) | How long before expiry you get warned (default 10). |
| Sound / Vibration / Notification | Switch each alert on or off. Below the switch the script shows whether notifications are allowed (allowed / blocked / not allowed yet / not available). With "not allowed yet" there is an Allow button, with "allowed" a Send test button. |
| Use the Torn PDA key | Torn PDA only: use the API key of the app. The script asks once, you can change it here at any time. |
| Torn API key | Optional, see below. |
| Read time again | Reads the remaining time of the open trade from the page again. |
| Copy diagnostics | Copies a short snapshot of the page. Useful for bug reports. It contains partner names, trade descriptions and amounts, but never your API key. |

All sections start collapsed. Tap a heading to open or close it; the state is remembered.

## API usage (optional)

By default the script reads partner names directly from the page, so no API key is needed.

If you add an API key, the script uses it to look up player names by ID. In Torn PDA the script asks first whether it may use the key of the app; without your consent it is not used.

- For names only basic profile data is requested: your own ID and the partner's name.
- Optional: with "Read money via API" (Highlighting section, off by default) the script reads the money of your ongoing trades with the official Torn API, without opening them. This needs a key with Limited Access. While Torn is visible, the list is checked about once a minute (every 30 seconds on the Trade page). Details are requested for changed trades, shortly afterwards once more to be sure, and about once a minute for each current trade while you are on the Trade page. With two trades that is roughly four requests per minute.
- The key is stored locally in your browser (`localStorage` on torn.com) and is only sent to `api.torn.com`.
- For API v2 the key is sent in a header, so it does not appear in the address. If the browser does not support that, it is added to the address.
- Names are cached locally for 30 days to keep API calls low. If Torn rejects a key (incorrect, paused or disabled), the script removes it and stops using it. After other API errors it pauses all requests, from 60 seconds up to 1 hour depending on the error.

| API key usage | |
| --- | --- |
| Data storage | Only locally (in your browser): player names, your own ID, timers, money status |
| Data sharing | Nobody |
| Purpose of use | Other: show the names of your trade partners. Only if "Read money via API" is on: show whether money is in your ongoing trades |
| Key storage & sharing | Stored only locally, used only for automation / not shared. Torn PDA: not stored (supplied by the app) / not shared |
| Key access level | Public. Limited only for "Read money via API" |

If you are not comfortable with this, leave the key empty.

## Troubleshooting

- **No timers:** open the Trade page (`trade.php`) and wait a few seconds. Only trades in the *Current Trades* list with a running countdown are tracked.
- **Wrong or missing name:** add an API key, or press *Copy diagnostics* and attach the result to an issue.
- **Time is a bit off:** Torn shows the remaining time with minute precision, so the reminder can be up to a minute early or late.
- **No sound:** browsers can block sound until you have tapped the page once. The alarm is then played with your first tap, as long as the warning is still open.
- **Button in the way:** drag it to another spot. Its position is saved.
- **Money not highlighted:** switch on *Money received* / *Money sent* and open the trade, or use *Read money via API*. New money can take up to a minute to appear.
- **Broken after a Torn update:** open an issue and attach the diagnostics output.

## Notes

- This is an unofficial community script and is not affiliated with Torn.
- Page layouts can change. If Torn changes the Trade page, the script may need an update.
- Bug reports and ideas are welcome as GitHub issues.

## License

[MIT](LICENSE) © 2026 St3elz
