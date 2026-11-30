// ====================================================================
// Basechan Staff Clock — popup.js
// ====================================================================

import {
  signInWithEmail,
  refreshIdToken,
  getDoc,
  addDoc,
  updateDoc,
  queryDocs,
  launchGoogleAuth,
  signInWithGoogleToken
} from './firebase-client.js';

// ─── Constants ───────────────────────────────────────────────────────
const LATE_HOUR = 9;
const LATE_MIN  = 15;   // lateness starts at 09:15
const ORG_COLLECTION    = 'organizations';
const ATTEND_COLLECTION = 'attendance';
const REPORT_COLLECTION = 'daily_reports';

// ─── Utility ────────────────────────────────────────────────────────

function $(id) { return document.getElementById(id); }

function todayStr() {
  return new Date().toISOString().split('T')[0];
}

function isLateNow() {
  const now = new Date();
  return now.getHours() > LATE_HOUR ||
    (now.getHours() === LATE_HOUR && now.getMinutes() >= LATE_MIN);
}

function formatTime(date) {
  return date.toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit' });
}

function hrsUntilFive() {
  const now = new Date();
  const co  = new Date(now);
  co.setHours(17, 0, 0, 0);
  const diff = (co - now) / 3600000;
  if (diff <= 0) return '0h 0m';
  const h = Math.floor(diff);
  const m = Math.round((diff - h) * 60);
  return `${h}h ${m}m`;
}

function showAlert(elId, msg, type = 'error') {
  const el = $(elId);
  el.textContent = msg;
  el.className = `alert ${type}`;
  el.classList.remove('hidden');
}
function hideAlert(elId) { $(elId).classList.add('hidden'); }

// ─── Token management ────────────────────────────────────────────────

async function getValidToken() {
  const { idToken, refreshToken, tokenExpiry } = await chrome.storage.local.get(
    ['idToken', 'refreshToken', 'tokenExpiry']
  );
  if (!idToken) return null;
  if (tokenExpiry && Date.now() < tokenExpiry - 60_000) return idToken;
  // Refresh
  try {
    const r = await refreshIdToken(refreshToken);
    await chrome.storage.local.set({
      idToken: r.idToken,
      refreshToken: r.refreshToken,
      tokenExpiry: Date.now() + 3600_000
    });
    return r.idToken;
  } catch {
    return null;
  }
}

// ─── Resolve orgId from userId via Firestore ──────────────────────

async function resolveOrgId(uid, idToken) {
  // users collection typically has orgId field
  const user = await getDoc('users', uid, idToken).catch(() => null);
  if (user?.orgId) return user.orgId;
  // fallback: check staff_profiles
  const sp = await getDoc('staff_profiles', uid, idToken).catch(() => null);
  if (sp?.orgId) return sp.orgId;
  return null;
}

// ─── UI state ────────────────────────────────────────────────────────

let elapsedTimer = null;

function setClockInUI(clockedIn, clockInTime) {
  const badge     = $('status-badge');
  const statusTxt = $('status-text');
  const btnIn     = $('btn-clock-in');
  const btnOut    = $('btn-clock-out');
  const lateBox   = $('late-box');
  const hudBar    = $('hud-bar');
  const elapsed   = $('time-elapsed');
  const eodSec    = $('eod-section');
  const locTog    = $('loc-toggle');

  if (clockedIn && clockInTime) {
    badge.className     = 'badge clocked-in';
    statusTxt.textContent = `Clocked in at ${formatTime(new Date(clockInTime))}`;
    btnIn.disabled      = true;
    btnOut.disabled     = false;
    lateBox.classList.add('hidden');
    locTog.style.display = 'none';
    hudBar.classList.remove('hidden');
    $('hud-countdown').textContent = hrsUntilFive() + ' left';
    elapsed.classList.remove('hidden');

    // Live elapsed counter
    clearInterval(elapsedTimer);
    elapsedTimer = setInterval(() => {
      const diff = (Date.now() - new Date(clockInTime)) / 3600000;
      const h = Math.floor(diff);
      const m = Math.round((diff - h) * 60);
      elapsed.textContent = `${h}h ${m}m elapsed`;
      $('hud-countdown').textContent = hrsUntilFive() + ' left';
    }, 30_000);

  } else {
    badge.className     = 'badge clocked-out';
    statusTxt.textContent = 'Not Clocked In';
    btnIn.disabled      = false;
    btnOut.disabled     = true;
    hudBar.classList.add('hidden');
    elapsed.classList.add('hidden');
    locTog.style.display = '';
    clearInterval(elapsedTimer);

    // Show late warning if applicable
    if (isLateNow()) {
      lateBox.classList.remove('hidden');
    } else {
      lateBox.classList.add('hidden');
    }

    eodSec.style.display = 'none';
  }
}

// ─── Clock In ───────────────────────────────────────────────────────

async function handleClockIn() {
  const idToken = await getValidToken();
  if (!idToken) { showAlert('main-alert', 'Session expired — please sign in again.'); return; }

  const { userId, orgId, userName } = await chrome.storage.local.get(['userId', 'orgId', 'userName']);
  if (!orgId) { showAlert('main-alert', 'Could not find your organization. Contact admin.'); return; }

  const location  = $('loc-office').classList.contains('active') ? 'OFFICE' : 'REMOTE';
  const lateReason = $('late-reason').value.trim();
  const isLate    = isLateNow();
  const now       = new Date();
  const remarks   = [];
  if (isLate) remarks.push('LATE');

  const doc = {
    orgId,
    userId,
    userName,
    date:      todayStr(),
    clockIn:   now.toISOString(),
    clockOut:  null,
    location,
    status:    'PENDING',
    remarks,
    lateReason: isLate ? lateReason : '',
    source:    'chrome-extension',
    createdAt: now.toISOString()
  };

  try {
    $('btn-clock-in').disabled = true;
    $('btn-clock-in').innerHTML = '<span class="spinner"></span>';

    const docId = await addDoc(`${ATTEND_COLLECTION}`, doc, idToken);
    await chrome.storage.local.set({
      clockedIn: true,
      clockInTime: now.toISOString(),
      clockedInDate: todayStr(),
      attendanceDocId: docId
    });

    // Notify background
    chrome.runtime.sendMessage({
      type: 'CLOCKED_IN',
      clockInTime: now.toISOString(),
      userId, orgId, userName
    });

    setClockInUI(true, now.toISOString());
    showAlert('main-alert', `✅ Clocked in at ${formatTime(now)}${isLate ? ' — late arrival recorded' : ''}`, 'success');
    setTimeout(() => hideAlert('main-alert'), 3000);
  } catch (e) {
    $('btn-clock-in').disabled = false;
    $('btn-clock-in').textContent = '↗ CLOCK IN';
    showAlert('main-alert', `Clock-in failed: ${e.message}`);
  }
}

// ─── Clock Out + EOD ────────────────────────────────────────────────

async function handleClockOutRequest() {
  // Show EOD form
  $('eod-section').style.display = 'block';
  $('eod-section').scrollIntoView({ behavior: 'smooth' });
}

async function handleEodSubmit() {
  const idToken = await getValidToken();
  if (!idToken) { showAlert('eod-alert', 'Session expired.'); return; }

  const { userId, orgId, userName, clockInTime, attendanceDocId } = await chrome.storage.local.get(
    ['userId', 'orgId', 'userName', 'clockInTime', 'attendanceDocId']
  );

  const accomplishments = $('eod-report').value.trim();
  if (!accomplishments) { showAlert('eod-alert', 'Please describe your accomplishments before submitting.'); return; }

  const now = new Date();

  try {
    $('btn-eod').disabled = true;
    $('btn-eod').innerHTML = '<span class="spinner"></span> Submitting…';

    // 1. Update attendance doc with clockOut
    if (attendanceDocId) {
      await updateDoc(ATTEND_COLLECTION, attendanceDocId, {
        clockOut: now.toISOString(),
        status: 'PENDING'
      }, idToken);
    }

    // 2. Write daily_report
    await addDoc(REPORT_COLLECTION, {
      orgId,
      userId,
      userName,
      reportDate:      todayStr(),
      accomplishments,
      clockInTime:     clockInTime || null,
      clockOutTime:    now.toISOString(),
      source:          'chrome-extension',
      createdAt:       now.toISOString()
    }, idToken);

    // 3. Clear local state
    await chrome.storage.local.set({
      clockedIn: false, clockInTime: null, clockedInDate: null, attendanceDocId: null
    });
    chrome.runtime.sendMessage({ type: 'CLOCKED_OUT' });

    $('eod-section').style.display = 'none';
    setClockInUI(false, null);
    showAlert('main-alert', '✅ EOD report submitted & shift ended. Great work today!', 'success');
    $('eod-report').value = '';
    setTimeout(() => hideAlert('main-alert'), 4000);
  } catch (e) {
    $('btn-eod').disabled = false;
    $('btn-eod').textContent = '📋 SUBMIT EOD & CLOCK OUT';
    showAlert('eod-alert', `Submission failed: ${e.message}`);
  }
}

// ─── Location toggle ─────────────────────────────────────────────────

function setupLocToggle() {
  $('loc-office').addEventListener('click', () => {
    $('loc-office').classList.add('active');
    $('loc-remote').classList.remove('active');
  });
  $('loc-remote').addEventListener('click', () => {
    $('loc-remote').classList.add('active');
    $('loc-office').classList.remove('active');
  });
}

// ─── Sign In (email/password) ─────────────────────────────────────

async function handleLogin() {
  const email = $('email-input').value.trim();
  const pass  = $('pass-input').value;
  if (!email || !pass) { showAlert('login-error', 'Please enter email and password.'); return; }

  $('btn-login').disabled = true;
  $('btn-login').innerHTML = '<span class="spinner"></span> Signing In…';
  hideAlert('login-error');

  try {
    const auth = await signInWithEmail(email, pass);
    await persistAuthAndEnter(auth);
  } catch (e) {
    $('btn-login').disabled = false;
    $('btn-login').textContent = 'SIGN IN';
    showAlert('login-error', e.message || 'Sign-in failed. Check credentials.');
  }
}

// ─── Sign In (Google) ─────────────────────────────────────────────

async function handleGoogleLogin() {
  const btn = $('btn-google');
  btn.disabled = true;
  btn.innerHTML = '<span class="spinner" style="border-top-color:#4285F4;"></span> &nbsp;Connecting to Google…';
  hideAlert('login-error');

  try {
    const googleToken = await launchGoogleAuth();
    const auth = await signInWithGoogleToken(googleToken);
    await persistAuthAndEnter(auth);
  } catch (e) {
    btn.disabled = false;
    btn.innerHTML = `<svg width="18" height="18" viewBox="0 0 48 48">
      <path fill="#EA4335" d="M24 9.5c3.54 0 6.71 1.22 9.21 3.6l6.85-6.85C35.9 2.38 30.47 0 24 0 14.62 0 6.51 5.38 2.56 13.22l7.98 6.19C12.43 13.72 17.74 9.5 24 9.5z"/>
      <path fill="#4285F4" d="M46.98 24.55c0-1.57-.15-3.09-.38-4.55H24v9.02h12.94c-.58 2.96-2.26 5.48-4.78 7.18l7.73 6c4.51-4.18 7.09-10.36 7.09-17.65z"/>
      <path fill="#FBBC05" d="M10.53 28.59c-.48-1.45-.76-2.99-.76-4.59s.27-3.14.76-4.59l-7.98-6.19C.92 16.46 0 20.12 0 24c0 3.88.92 7.54 2.56 10.78l7.97-6.19z"/>
      <path fill="#34A853" d="M24 48c6.48 0 11.93-2.13 15.89-5.81l-7.73-6c-2.18 1.48-4.97 2.31-8.16 2.31-6.26 0-11.57-4.22-13.47-9.91l-7.98 6.19C6.51 42.62 14.62 48 24 48z"/>
    </svg> Continue with Google`;
    showAlert('login-error', e.message || 'Google sign-in failed. See setup instructions.');
  }
}

// ─── Shared auth persistence after any sign-in method ────────────

async function persistAuthAndEnter(auth) {
  const uid = auth.localId;

  await chrome.storage.local.set({
    idToken:      auth.idToken,
    refreshToken: auth.refreshToken,
    tokenExpiry:  Date.now() + 3_600_000,
    userId:       uid,
    userEmail:    auth.email
  });

  const orgId = await resolveOrgId(uid, auth.idToken);
  if (!orgId) throw new Error('Your account has no organization. Contact admin.');

  const userDoc  = await getDoc('users', uid, auth.idToken).catch(() => null);
  const userName = auth.displayName
    || userDoc?.displayName
    || userDoc?.name
    || (auth.email || '').split('@')[0];

  await chrome.storage.local.set({ orgId, userName });
  showMainView(userName);
  await syncAttendanceFromFirestore(uid, auth.idToken);
  loadPendingActivity(uid, auth.idToken);
}

// ─── Sync live clock-in state from Firestore ─────────────────────────

async function syncAttendanceFromFirestore(uid, idToken) {
  try {
    const docs = await queryDocs(
      ATTEND_COLLECTION,
      [
        { field: 'userId', op: 'EQUAL', value: uid },
        { field: 'date',   op: 'EQUAL', value: todayStr() }
      ],
      idToken,
      10
    );

    const active = docs.find(d => !d.clockOut);
    if (active) {
      const clockInIso = active.clockIn instanceof Date
        ? active.clockIn.toISOString()
        : (active.clockIn || new Date().toISOString());

      await chrome.storage.local.set({
        clockedIn: true,
        clockInTime: clockInIso,
        clockedInDate: todayStr(),
        attendanceDocId: active.id
      });
      chrome.runtime.sendMessage({
        type: 'CLOCKED_IN',
        clockInTime: clockInIso,
        userId: uid,
        orgId: active.orgId || '',
        userName: active.userName || ''
      });
      setClockInUI(true, clockInIso);
    } else {
      await chrome.storage.local.set({
        clockedIn: false,
        clockInTime: null,
        clockedInDate: null,
        attendanceDocId: null
      });
      setClockInUI(false, null);
    }
  } catch (e) {
    console.warn('Attendance sync failed:', e);
  }
}

// ─── Load pending tasks, messages & notifications ───────────────────

function setBadgeCount(elId, count) {
  const el = $(elId);
  if (!el) return;
  el.textContent = count;
  el.className = count > 0 ? 'activity-count' : 'activity-count zero';
}

async function loadPendingActivity(uid, idToken) {
  // 1. Open tasks assigned to user
  queryDocs('tasks', [{ field: 'assignedTo', op: 'EQUAL', value: uid }], idToken, 50)
    .then(tasks => {
      const open = tasks.filter(t => t.status !== 'COMPLETED' && t.status !== 'DONE').length;
      setBadgeCount('count-tasks', open);
    })
    .catch(() => setBadgeCount('count-tasks', 0));

  // 2. Unread notifications
  queryDocs('notifications', [{ field: 'userId', op: 'EQUAL', value: uid }], idToken, 50)
    .then(notifs => {
      const unread = notifs.filter(n => !n.read).length;
      setBadgeCount('count-notifs', unread);
    })
    .catch(() => setBadgeCount('count-notifs', 0));

  // 3. Unread chat messages
  queryDocs('chats', [{ field: 'participants', op: 'ARRAY_CONTAINS', value: uid }], idToken, 30)
    .then(chats => {
      const unreadChats = chats.filter(c => {
        const count = c.unreadCount && c.unreadCount[uid];
        return typeof count === 'number' && count > 0;
      }).length;
      setBadgeCount('count-messages', unreadChats);
    })
    .catch(() => setBadgeCount('count-messages', 0));
}

// ─── Sign Out ────────────────────────────────────────────────────────

async function handleSignOut() {
  await chrome.storage.local.clear();
  location.reload();
}

// ─── View switchers ──────────────────────────────────────────────────

function showMainView(name) {
  $('login-view').classList.add('hidden');
  $('main-view').classList.remove('hidden');
  $('user-name-display').textContent = name || 'Staff Member';
}

// ─── Init ────────────────────────────────────────────────────────────

async function init() {
  setupLocToggle();

  // Wire events
  $('btn-login').addEventListener('click', handleLogin);
  $('btn-google').addEventListener('click', handleGoogleLogin);
  $('pass-input').addEventListener('keydown', e => { if (e.key === 'Enter') handleLogin(); });
  $('btn-signout').addEventListener('click', handleSignOut);
  $('btn-clock-in').addEventListener('click', handleClockIn);
  $('btn-clock-out').addEventListener('click', handleClockOutRequest);
  $('btn-eod').addEventListener('click', handleEodSubmit);

  // Show late-reason box if already past 09:15
  if (isLateNow()) {
    $('late-box').classList.remove('hidden');
  }

  // Check persisted auth
  const { idToken, userId, orgId, userName, clockedIn, clockInTime } =
    await chrome.storage.local.get(['idToken', 'userId', 'orgId', 'userName', 'clockedIn', 'clockInTime']);

  if (!idToken || !userId) {
    // Show login
    return;
  }

  showMainView(userName);
  setClockInUI(!!clockedIn, clockInTime || null);

  // Sync live state from Firestore
  const validToken = await getValidToken();
  if (validToken) {
    await syncAttendanceFromFirestore(userId, validToken);
    loadPendingActivity(userId, validToken);
  }
}

document.addEventListener('DOMContentLoaded', init);
