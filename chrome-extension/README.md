# Basechan Staff Clock — Chrome Extension

A Manifest V3 Chrome extension for Basechan staff to clock in/out, submit End-of-Day reports, and receive smart shift reminders.

## Features

| Feature | Detail |
|---|---|
| **Clock-in reminder** | Pop-up notification at **08:45** every weekday |
| **Late threshold** | Lateness starts at **09:15** (reason required) |
| **Cutoff notification** | At 09:15, a "You are late" notification fires if not yet clocked in |
| **HUD milestones** | Small "X hrs left" notification at **10:00, 11:00, 16:00** when clocked in |
| **Clock-out + EOD** | At **17:00** a notification fires; popup shows EOD report form |
| **Location** | Office / Remote toggle on clock-in |
| **Firestore** | Writes directly to the same `attendance` and `daily_reports` collections as the main app |
| **Auth** | Email + password Firebase Auth (same project) |
| **Distribution** | Internal `.crx` — no Chrome Web Store needed |

## File Structure

```
chrome-extension/
├── manifest.json        MV3 manifest
├── background.js        Service Worker — alarms & notifications
├── firebase-client.js   Firebase REST API client (no SDK bundle)
├── popup.html           Extension popup UI
├── popup.js             Popup logic
├── icons/
│   ├── icon16.png
│   ├── icon48.png
│   └── icon128.png
└── README.md
```

## Installation (Load Unpacked — for testing)

1. Open Chrome and go to `chrome://extensions`
2. Enable **Developer mode** (top-right toggle)
3. Click **Load unpacked**
4. Select this `chrome-extension/` folder
5. The Basechan icon appears in the toolbar

## Installation (Pack as .crx — for internal distribution)

1. Open `chrome://extensions`
2. Enable Developer mode
3. Click **Pack Extension**
4. Choose this `chrome-extension/` folder as "Extension root directory"
5. Leave "Private key file" blank for the first pack (Chrome generates a `.pem` key)
6. Click **Pack Extension** — Chrome produces:
   - `chrome-extension.crx` (share this with staff)
   - `chrome-extension.pem` (**keep this safe** — needed for future updates)

> **To distribute:** Send staff the `.crx` file. They drag-and-drop it onto `chrome://extensions` (Developer mode must be on).  
> For subsequent updates, re-pack using the same `.pem` key so Chrome recognises it as the same extension.

## How It Works

### Sign-in
Staff sign in with their Basechan email/password. The token is stored in `chrome.storage.local` and auto-refreshed.

### Clock-in
- Select **Office** or **Remote**
- If clocking in after **09:15**, a reason box appears (required)
- Writes a document to the `attendance` Firestore collection (same schema as main app)

### HUD
- At **10:00**, **11:00**, and **16:00**, a small notification shows "X hrs left till 17:00"
- Only fires when you are clocked in

### Clock-out + EOD
- Click **Clock Out** → EOD report form appears
- Fill in accomplishments and click **Submit EOD & Clock Out**
- Updates the `attendance` doc with `clockOut` timestamp
- Writes a new doc to `daily_reports` Firestore collection

### Alarms
All timing is handled by Chrome's `chrome.alarms` API (MV3-safe, works even when Chrome is running in background). The Service Worker wakes up only when an alarm fires — zero battery drain.

## Firestore Schema

### `attendance` collection
```json
{
  "orgId": "...",
  "userId": "...",
  "userName": "...",
  "date": "2026-11-30",
  "clockIn": "2026-11-30T08:56:00.000Z",
  "clockOut": "2026-11-30T17:00:00.000Z",
  "location": "OFFICE",
  "status": "PENDING",
  "remarks": ["LATE"],
  "lateReason": "Traffic delay",
  "source": "chrome-extension",
  "createdAt": "2026-11-30T08:56:00.000Z"
}
```

### `daily_reports` collection
```json
{
  "orgId": "...",
  "userId": "...",
  "userName": "...",
  "reportDate": "2026-11-30",
  "accomplishments": "Completed the PDF viewer feature and fixed 3 bugs.",
  "clockInTime": "2026-11-30T08:56:00.000Z",
  "clockOutTime": "2026-11-30T17:00:00.000Z",
  "source": "chrome-extension",
  "createdAt": "2026-11-30T17:00:12.000Z"
}
```
