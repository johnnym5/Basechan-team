// ====================================================================
// Basechan Staff Clock — firebase-client.js
// Plain Firebase REST API wrapper (no SDK bundle needed in MV3)
// ====================================================================

const FIREBASE_API_KEY   = "AIzaSyD7reBa6N1ObYdqqeyqqIiYXU4emfsPRjs";
const FIREBASE_PROJECT_ID = "basechan";
const FIREBASE_AUTH_URL   = `https://identitytoolkit.googleapis.com/v1/accounts`;
const FIRESTORE_URL       = `https://firestore.googleapis.com/v1/projects/${FIREBASE_PROJECT_ID}/databases/(default)/documents`;

// ─── Auth ────────────────────────────────────────────────────────────

// ─── Google OAuth via launchWebAuthFlow ─────────────────────────────
// GOOGLE_WEB_CLIENT_ID: get this from Firebase Console →
//   Authentication → Sign-in method → Google → Web SDK configuration → Web client ID
// It looks like: 400303522581-xxxxxxxxxxxxxxxx.apps.googleusercontent.com
const GOOGLE_WEB_CLIENT_ID = '400303522581-loqp1b59e6v111jujf763mrmoed62gts.apps.googleusercontent.com';

/**
 * Step 1: Launch Google OAuth popup and get an access token back.
 * Works in both packed and unpacked/sideloaded extensions.
 */
export async function launchGoogleAuth() {
  const redirectUri = `https://${chrome.runtime.id}.chromiumapp.org/`;
  const nonce = Math.random().toString(36).substring(2);
  const authUrl =
    `https://accounts.google.com/o/oauth2/auth` +
    `?client_id=${encodeURIComponent(GOOGLE_WEB_CLIENT_ID)}` +
    `&response_type=token` +
    `&redirect_uri=${encodeURIComponent(redirectUri)}` +
    `&scope=${encodeURIComponent('openid email profile')}` +
    `&nonce=${nonce}`;

  return new Promise((resolve, reject) => {
    chrome.identity.launchWebAuthFlow(
      { url: authUrl, interactive: true },
      (responseUrl) => {
        if (chrome.runtime.lastError) {
          reject(new Error(chrome.runtime.lastError.message));
          return;
        }
        if (!responseUrl) { reject(new Error('No response URL from Google auth')); return; }

        // Extract access_token from fragment
        const params = new URLSearchParams(new URL(responseUrl).hash.substring(1));
        const accessToken = params.get('access_token');
        if (!accessToken) { reject(new Error('No access_token in Google response')); return; }
        resolve(accessToken);
      }
    );
  });
}

/**
 * Step 2: Exchange a Google access token for a Firebase ID token.
 */
export async function signInWithGoogleToken(googleAccessToken) {
  const res = await fetch(
    `${FIREBASE_AUTH_URL}:signInWithIdp?key=${FIREBASE_API_KEY}`,
    {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        requestUri: 'http://localhost',
        postBody: `access_token=${googleAccessToken}&providerId=google.com`,
        returnSecureToken: true,
        returnIdpCredential: true
      })
    }
  );
  const data = await res.json();
  if (!res.ok) throw new Error(data.error?.message || 'Google Firebase sign-in failed');
  return data; // { idToken, localId, email, displayName, refreshToken, ... }
}

export async function signInWithEmail(email, password) {
  const res = await fetch(
    `${FIREBASE_AUTH_URL}:signInWithPassword?key=${FIREBASE_API_KEY}`,
    {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ email, password, returnSecureToken: true })
    }
  );
  const data = await res.json();
  if (!res.ok) throw new Error(data.error?.message || 'Sign-in failed');
  return data; // { idToken, localId (uid), email, refreshToken, ... }
}

export async function refreshIdToken(refreshToken) {
  const res = await fetch(
    `https://securetoken.googleapis.com/v1/token?key=${FIREBASE_API_KEY}`,
    {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ grant_type: 'refresh_token', refresh_token: refreshToken })
    }
  );
  const data = await res.json();
  if (!res.ok) throw new Error('Token refresh failed');
  return { idToken: data.id_token, refreshToken: data.refresh_token };
}

// ─── Firestore helpers ───────────────────────────────────────────────

function toFirestoreValue(val) {
  if (val === null || val === undefined) return { nullValue: null };
  if (typeof val === 'boolean') return { booleanValue: val };
  if (typeof val === 'number')  return Number.isInteger(val)
    ? { integerValue: String(val) }
    : { doubleValue: val };
  if (typeof val === 'string')  return { stringValue: val };
  if (val instanceof Date)      return { timestampValue: val.toISOString() };
  if (Array.isArray(val))       return {
    arrayValue: { values: val.map(toFirestoreValue) }
  };
  if (typeof val === 'object')  return {
    mapValue: { fields: Object.fromEntries(
      Object.entries(val).map(([k, v]) => [k, toFirestoreValue(v)])
    )}
  };
  return { stringValue: String(val) };
}

function fromFirestoreValue(fv) {
  if ('nullValue'      in fv) return null;
  if ('booleanValue'   in fv) return fv.booleanValue;
  if ('integerValue'   in fv) return parseInt(fv.integerValue, 10);
  if ('doubleValue'    in fv) return fv.doubleValue;
  if ('stringValue'    in fv) return fv.stringValue;
  if ('timestampValue' in fv) return new Date(fv.timestampValue);
  if ('arrayValue'     in fv) return (fv.arrayValue.values || []).map(fromFirestoreValue);
  if ('mapValue'       in fv) return fromFirestoreDoc(fv.mapValue.fields || {});
  return null;
}

function fromFirestoreDoc(fields) {
  return Object.fromEntries(
    Object.entries(fields).map(([k, v]) => [k, fromFirestoreValue(v)])
  );
}

function toFirestoreFields(obj) {
  return Object.fromEntries(
    Object.entries(obj).map(([k, v]) => [k, toFirestoreValue(v)])
  );
}

/** GET a document by path */
export async function getDoc(collectionPath, docId, idToken) {
  const url = `${FIRESTORE_URL}/${collectionPath}/${docId}`;
  const res = await fetch(url, {
    headers: { 'Authorization': `Bearer ${idToken}` }
  });
  if (res.status === 404) return null;
  const data = await res.json();
  if (!res.ok) throw new Error(data.error?.message || 'Firestore read failed');
  return { id: docId, ...fromFirestoreDoc(data.fields || {}) };
}

/** QUERY a collection with simple equality filters */
export async function queryDocs(collection, filters, idToken) {
  const structuredQuery = {
    from: [{ collectionId: collection.split('/').pop() }],
    where: filters.length === 1
      ? buildFieldFilter(filters[0])
      : {
          compositeFilter: {
            op: 'AND',
            filters: filters.map(buildFieldFilter)
          }
        },
    orderBy: [{ field: { fieldPath: 'createdAt' }, direction: 'DESCENDING' }],
    limit: 1
  };

  const parentPath = collection.split('/').slice(0, -1).join('/');
  const url = `${FIRESTORE_URL.replace('/documents', '/documents:runQuery')}`;

  const res = await fetch(url, {
    method: 'POST',
    headers: {
      'Authorization': `Bearer ${idToken}`,
      'Content-Type': 'application/json'
    },
    body: JSON.stringify({ structuredQuery })
  });
  const data = await res.json();
  if (!res.ok) throw new Error(data.error?.message || 'Query failed');
  return (data || [])
    .filter(r => r.document)
    .map(r => ({
      id: r.document.name.split('/').pop(),
      ...fromFirestoreDoc(r.document.fields || {})
    }));
}

function buildFieldFilter({ field, op, value }) {
  return {
    fieldFilter: {
      field: { fieldPath: field },
      op: op || 'EQUAL',
      value: toFirestoreValue(value)
    }
  };
}

/** ADD a document (auto-ID) */
export async function addDoc(collectionPath, data, idToken) {
  const url = `${FIRESTORE_URL}/${collectionPath}`;
  const res = await fetch(url, {
    method: 'POST',
    headers: {
      'Authorization': `Bearer ${idToken}`,
      'Content-Type': 'application/json'
    },
    body: JSON.stringify({ fields: toFirestoreFields(data) })
  });
  const resp = await res.json();
  if (!res.ok) throw new Error(resp.error?.message || 'Firestore write failed');
  return resp.name.split('/').pop();
}

/** SET (upsert) a document with known ID */
export async function setDoc(collectionPath, docId, data, idToken) {
  const url = `${FIRESTORE_URL}/${collectionPath}/${docId}`;
  const fields = toFirestoreFields(data);
  const updateMask = Object.keys(fields).map(k => `updateMask.fieldPaths=${k}`).join('&');
  const res = await fetch(`${url}?${updateMask}`, {
    method: 'PATCH',
    headers: {
      'Authorization': `Bearer ${idToken}`,
      'Content-Type': 'application/json'
    },
    body: JSON.stringify({ fields })
  });
  const resp = await res.json();
  if (!res.ok) throw new Error(resp.error?.message || 'Firestore set failed');
  return docId;
}

/** MERGE-patch a document (only update provided fields) */
export async function updateDoc(collectionPath, docId, data, idToken) {
  return setDoc(collectionPath, docId, data, idToken);
}
