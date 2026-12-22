# Torn Trade Expiry Reminder

Userscript for [Torn](https://www.torn.com) (Tampermonkey and Torn PDA) that warns you shortly before one of your current trades expires.

Never lose a trade to the 6-hour timer again.

## Screenshots

<p align="center">
  <img src="screenshots/timer-list.png" width="300" alt="Warning banner and timer list with a purple Ghost Trade highlight">
  <img src="screenshots/settings.png" width="300" alt="Expanded settings and manual timer sections">
</p>

*Left: the timer list. The Ghost Trade ("GT #3") is highlighted in purple and shows the trade description under the partner name. Right: the collapsible Settings and Manual timer sections. Screenshots are from Torn PDA (English interface). Player names are partly obscured.*

1. Timer list: partner, time left and trade title
2. Hourglass button (can be dragged anywhere)
3. Collapsible sections Settings and Manual timer

On the right image: (1) timer list, (2) Settings with language, trade duration, warning time, alerts and API key, (3) Manual timer.

### Highlighting

<p align="center">
  <img src="screenshots/highlights-1.png" width="300" alt="Timer list with Ghost Trade (purple) and money received (green) highlights, and the Highlighting settings with colour pickers">
  <img src="screenshots/highlights-2.png" width="300" alt="Timer list with Ghost Trade (purple), money received (green) and money sent (orange)">
</p>

*Ghost Trade (purple), money received (green) and money sent (orange), plus the Highlighting section where every colour can be changed. Desktop browser with Tampermonkey. Player names are partly obscured.*

Left image: (1) highlighted timers, purple = Ghost Trade, green = money received; (2) Highlighting section with the on/off switches and a colour picker for every highlight. Right image: (1) the three highlights, with orange = money sent; (2) the colour settings.

<p align="center">
  <img src="screenshots/read-money-auto.png" width="300" alt="Timer list with money highlights and the Highlighting section with the option Read money automatically">
</p>

*With **Read money automatically** switched on, the money status of every trade in the overview is read without opening the trades. Desktop browser with Tampermonkey. Player names are partly obscured.*

(1) Money status of all listed trades, read without opening them; (2) the option **Read money automatically**.

### Version check

<p align="center">
  <img src="screenshots/version-check.png" width="300" alt="Version line with the Check for updates button in Torn PDA">
  <img src="screenshots/version-check-update.png" width="300" alt="Version highlighted in orange with a link to the new version">
</p>

*(1) The version line at the bottom of the panel (Torn PDA, German interface). Left: installed version with the **Check for updates** button. Right: a newer version exists, so the installed version turns orange and a link to the release appears. In desktop Tampermonkey the button is not shown (torn.com blocks the request); Tampermonkey updates the script itself via `@updateURL`. Player names are partly obscured.*

### Notification status

<p align="center">
  <img src="screenshots/notification.png" width="300" alt="Settings with the notification status and the Send test button">
</p>

*(1) Below the Notification checkbox the script shows whether notifications are allowed, with an **Allow** button (if not asked yet) or a **Send test** button (if allowed). Desktop browser. In Torn PDA the web notification API does not exist, so "not available" is shown there; banner and sound still work.*

## Features

- Reads your **Current Trades** on the Trade page: partner name, remaining time (`Expires in` / `Exp:`) and the trade description.
- One timer per trade. You are warned a set number of minutes before expiry (default: 10 minutes).
- Warning banner on every Torn page, plus sound, vibration and a browser notification (if your browser allows it).
- **Ghost Trade highlighting:** if the trade description contains `Ghost Trade` or `GT` (any capitalization, as a separate word), the timer is shown in purple with a ghost icon.
- **Money highlighting (optional):** when you open a trade, the script reads the money shown for both sides ("$N in trade"). If your partner has put in money, the trade is highlighted in green (💰); if you have put in money, in orange (💸). Both can be switched on separately under **Highlighting**. The status is saved when you open the trade, so it is shown in the timer list afterwards.
- **Automatic money reading:** while the Trade overview is open, the script reads the money of each listed trade in the background, so you do not have to open every trade. It sends the same request the trade page sends itself (one trade at a time, at most once every 2 minutes per trade). Can be switched off under **Highlighting**.
- **Version check:** the installed version is shown below the Manual timer section and highlighted when a newer version is available on GitHub (checked at most every 6 hours, no data is sent). A **Check for updates** button next to it starts the check manually.
- **All highlight colours are configurable** (Ghost Trade, money received, money sent, warning, expired, banner), with a reset button.
- **Past Trades are ignored.** Completed, cancelled or expired trades disappear from the timer list automatically a few seconds after you open the Trade page.
- Floating hourglass button that you can **drag anywhere**, so it does not cover the chat send button. The position is saved.
- Collapsible **Settings**, **Highlighting** and **Manual timer** sections (handy on a phone).
- English and German (Automatic / Deutsch / English).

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
2. Tap the hourglass button to see all timers, sorted by remaining time. Orange means inside the warning window, red means expired. Use the ✕ to remove a timer.
3. When a trade enters the warning window, a banner appears on whatever Torn page you are on. Tap **Open trade** in the banner to jump to it.
4. If you open a trade directly, a timer is only created when the page shows a countdown, so completed trades are never added.
5. **Manual timer:** open the *Manual timer* section, enter a name and minutes, then press *Add timer*.

> The script can only warn you while Torn is open (browser tab or Torn PDA). It cannot run in the background.

## Settings

| Setting | Description |
| --- | --- |
| Language | Automatic, Deutsch or English. |
| Trade duration (min) | Fallback length (default 360) used only if no countdown can be read. |
| Warn before (min) | How long before expiry you get warned (default 10). |
| Sound / Vibration / Notification | Switch each alert on or off. Below the checkbox the script shows whether notifications are allowed (allowed / blocked / not allowed yet / not available). With "not allowed yet" there is an Allow button, with "allowed" a Send test button. |
| Torn API key | Optional, see below. |
| Restart current trade | Resets the timer of the trade you have open. |
| Copy diagnostics | Copies a short snapshot of the page structure. Useful for bug reports. |

*Settings* and *Manual timer* start collapsed. Tap a heading to open or close it; the state is remembered.

## API usage (optional)

By default the script reads partner names directly from the page, so no API key is needed.

If you add an API key (Torn PDA fills it in automatically), the script uses it to look up player names by ID:

- Only basic profile data is requested: your own ID and the partner's name.
- The key is stored locally in your browser (`localStorage` on torn.com) and is only sent to `api.torn.com`.
- Names are cached locally to keep API calls low. After an API error the script pauses lookups for 60 seconds.

If you are not comfortable with this, leave the key empty.

## Troubleshooting

- **No timers:** open the Trade page (`trade.php`) and wait a few seconds. Only trades in the *Current Trades* list with a running countdown are tracked.
- **Wrong or missing name:** add an API key, or press *Copy diagnostics* and attach the result to an issue.
- **Time is a bit off:** Torn shows the remaining time with minute precision, so the reminder can be up to a minute early or late.
- **Button in the way:** drag it to another spot. Its position is saved.
- **Broken after a Torn update:** open an issue and attach the diagnostics output.

## Notes

- This is an unofficial community script and is not affiliated with Torn.
- Page layouts can change. If Torn changes the Trade page, the script may need an update.
- Bug reports and ideas are welcome as GitHub issues.

## License

[MIT](LICENSE) © 2026 St3elz
