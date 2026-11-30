// ====================================================================
// Basechan Staff Clock — background.js (MV3 Service Worker)
// ====================================================================

const FIREBASE_CONFIG = {
  apiKey: "AIzaSyD7reBa6N1ObYdqqeyqqIiYXU4emfsPRjs",
  authDomain: "basechan-90fb9.firebaseapp.com",
  projectId: "basechan",
  storageBucket: "basechan.firebasestorage.app",
  messagingSenderId: "400303522581",
  appId: "1:400303522581:web:2b082f65e0b8c325535f1c"
};

const CLOCK_IN_START_HOUR = 8;
const CLOCK_IN_START_MIN  = 45;
const CLOCK_IN_CUTOFF_HOUR = 9;
const CLOCK_IN_CUTOFF_MIN  = 15;
const CLOCK_OUT_HOUR = 17;
const CLOCK_OUT_MIN  = 0;
const HUD_HOURS = [10, 11, 16]; // o'clock milestones for "X hrs left" HUD

// ─── Helpers ────────────────────────────────────────────────────────

function isWeekday(date) {
  const d = date.getDay();
  return d !== 0 && d !== 6;
}

/** Returns ms until next weekday occurrence of HH:MM from now */
function msUntilNext(hour, min) {
  const now = new Date();
  const target = new Date(now);
  target.setHours(hour, min, 0, 0);
  if (target <= now) target.setDate(target.getDate() + 1);
  // Skip weekends
  while (!isWeekday(target)) target.setDate(target.getDate() + 1);
  return target.getTime() - now.getTime();
}

function getTodayDateStr() {
  return new Date().toISOString().split('T')[0];
}

// ─── Alarm scheduling ───────────────────────────────────────────────

function scheduleAlarms() {
  chrome.alarms.clearAll(() => {
    // Clock-in reminder: fires at 08:45 every weekday (repeating daily)
    chrome.alarms.create('clock-in-reminder', {
      when: Date.now() + msUntilNext(CLOCK_IN_START_HOUR, CLOCK_IN_START_MIN),
      periodInMinutes: 24 * 60   // reschedule daily; we'll skip weekends in handler
    });

    // Clock-in cutoff: 09:15 — stop reminders
    chrome.alarms.create('clock-in-cutoff', {
      when: Date.now() + msUntilNext(CLOCK_IN_CUTOFF_HOUR, CLOCK_IN_CUTOFF_MIN),
      periodInMinutes: 24 * 60
    });

    // Clock-out / EOD: 17:00
    chrome.alarms.create('clock-out-eod', {
      when: Date.now() + msUntilNext(CLOCK_OUT_HOUR, CLOCK_OUT_MIN),
      periodInMinutes: 24 * 60
    });

    // HUD milestones
    HUD_HOURS.forEach(h => {
      chrome.alarms.create(`hud-${h}`, {
        when: Date.now() + msUntilNext(h, 0),
        periodInMinutes: 24 * 60
      });
    });
  });
}

// ─── Notifications ──────────────────────────────────────────────────

function notify(id, title, message, requireInteraction = false) {
  chrome.notifications.create(id, {
    type: 'basic',
    iconUrl: 'icons/icon48.png',
    title,
    message,
    priority: requireInteraction ? 2 : 0,
    requireInteraction
  });
}

function hrsUntilClockOut() {
  const now = new Date();
  const co = new Date(now);
  co.setHours(CLOCK_OUT_HOUR, CLOCK_OUT_MIN, 0, 0);
  const diff = (co - now) / 3600000;
  return diff > 0 ? diff.toFixed(1) : '0';
}

// ─── Alarm handler ──────────────────────────────────────────────────

chrome.alarms.onAlarm.addListener((alarm) => {
  const now = new Date();
  if (!isWeekday(now)) return; // skip weekends

  chrome.storage.local.get(['clockedIn', 'clockInTime', 'clockedInDate', 'reminderSuppressed'], (data) => {
    const clockedIn = data.clockedIn === true;
    const todayStr  = getTodayDateStr();
    const sameDay   = data.clockedInDate === todayStr;

    switch (alarm.name) {
      case 'clock-in-reminder':
        if (!clockedIn || !sameDay) {
          notify('clock-in-reminder', '🕗 Basechan — Time to Clock In!',
            'Work starts at 09:00. Please clock in before 09:15 to avoid lateness.', true);
        }
        break;

      case 'clock-in-cutoff':
        // Suppress any further clock-in notifications for today
        chrome.storage.local.set({ reminderSuppressed: true });
        if (!clockedIn || !sameDay) {
          notify('clock-in-late', '⚠️ Basechan — You Are Late',
            'It is now past 09:15. Please clock in and provide a reason for lateness.', true);
        }
        break;

      case 'clock-out-eod':
        if (clockedIn && sameDay) {
          notify('clock-out-eod', '🏁 Basechan — Shift Ending',
            'It is 17:00. Please clock out and submit your End-of-Day report.', true);
          // Open popup automatically
          chrome.action.openPopup().catch(() => {
            // openPopup() may fail if no focused window; notification click handles it
          });
        }
        break;

      default:
        if (alarm.name.startsWith('hud-')) {
          if (clockedIn && sameDay) {
            const hrs = hrsUntilClockOut();
            notify(`hud-${alarm.name}`, '⏱ Basechan HUD',
              `${hrs} hrs remaining until clock-out (17:00).`);
          }
        }
        break;
    }
  });
});

// ─── Notification click → open popup ────────────────────────────────

chrome.notifications.onClicked.addListener((notifId) => {
  chrome.notifications.clear(notifId);
  chrome.action.openPopup().catch(() => {});
});

// ─── On install / startup ───────────────────────────────────────────

chrome.runtime.onInstalled.addListener(() => {
  scheduleAlarms();
  chrome.storage.local.set({ clockedIn: false, clockInTime: null, clockedInDate: null });
});

chrome.runtime.onStartup.addListener(() => {
  scheduleAlarms();
});

// ─── Message bus from popup ─────────────────────────────────────────

chrome.runtime.onMessage.addListener((msg, _sender, sendResponse) => {
  if (msg.type === 'CLOCKED_IN') {
    chrome.storage.local.set({
      clockedIn: true,
      clockInTime: msg.clockInTime,
      clockedInDate: getTodayDateStr(),
      userId: msg.userId,
      orgId: msg.orgId,
      userName: msg.userName
    });
    // Silence clock-in notifications for today
    chrome.notifications.clear('clock-in-reminder');
    chrome.notifications.clear('clock-in-late');
    chrome.storage.local.set({ reminderSuppressed: true });
    sendResponse({ ok: true });
  }

  if (msg.type === 'CLOCKED_OUT') {
    chrome.storage.local.set({
      clockedIn: false,
      clockInTime: null,
      clockedInDate: null
    });
    sendResponse({ ok: true });
  }

  if (msg.type === 'GET_STATE') {
    chrome.storage.local.get(
      ['clockedIn', 'clockInTime', 'clockedInDate', 'userId', 'orgId', 'userName'],
      (data) => sendResponse(data)
    );
    return true; // async
  }

  return true;
});
