import { initializeApp } from 'firebase/app';
import {
  getAuth,
  GoogleAuthProvider,
  onAuthStateChanged,
  signInWithPopup,
  User,
} from 'firebase/auth';
import firebaseConfig from '../../firebase-applet-config.json';

export const SCOPES = [
  'https://www.googleapis.com/auth/spreadsheets',
  'https://www.googleapis.com/auth/drive.file',
];

const app = initializeApp(firebaseConfig);
const auth = getAuth(app);

const provider = new GoogleAuthProvider();
SCOPES.forEach((s) => provider.addScope(s));

// Cache OAuth access token strictly in memory (never in localStorage/sessionStorage).
let isSigningIn = false;
let cachedAccessToken: string | null = null;

export interface GoogleSheetLink {
  spreadsheetId: string;
  spreadsheetTitle: string;
  spreadsheetUrl: string;
  sheetName: string;
  autoSync: boolean;
  lastSyncedAt: string | null;
}

export interface AppsScriptLink {
  webhookUrl: string;
  sheetName: string;
  label: string;
  autoSync: boolean;
  lastSyncedAt: string | null;
}

const SHEET_LINK_KEY = 'kpt_pos_gsheet_link_v1';
const SALES_SHEET_LINK_KEY = 'kpt_pos_gsheet_sales_link_v1';
const PRODUCT_SCRIPT_LINK_KEY = 'hws_pos_apps_script_products_v1';
const SALES_SCRIPT_LINK_KEY = 'hws_pos_apps_script_sales_v1';

export function loadGoogleSheetLink(): GoogleSheetLink | null {
  try {
    const raw = localStorage.getItem(SHEET_LINK_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as GoogleSheetLink;
    if (parsed && parsed.spreadsheetId) return parsed;
  } catch {
    // ignore invalid JSON
  }
  return null;
}

export function saveGoogleSheetLink(link: GoogleSheetLink | null): void {
  if (!link) {
    localStorage.removeItem(SHEET_LINK_KEY);
  } else {
    localStorage.setItem(SHEET_LINK_KEY, JSON.stringify(link));
  }
}

export function loadSalesSheetLink(): GoogleSheetLink | null {
  try {
    const raw = localStorage.getItem(SALES_SHEET_LINK_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as GoogleSheetLink;
    if (parsed && parsed.spreadsheetId) return parsed;
  } catch {
    // ignore invalid JSON
  }
  return null;
}

export function saveSalesSheetLink(link: GoogleSheetLink | null): void {
  if (!link) {
    localStorage.removeItem(SALES_SHEET_LINK_KEY);
  } else {
    localStorage.setItem(SALES_SHEET_LINK_KEY, JSON.stringify(link));
  }
}

export function loadProductScriptLink(): AppsScriptLink | null {
  try {
    const raw = localStorage.getItem(PRODUCT_SCRIPT_LINK_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as AppsScriptLink;
    if (parsed && parsed.webhookUrl) return parsed;
  } catch {
    // ignore invalid JSON
  }
  return null;
}

export function saveProductScriptLink(link: AppsScriptLink | null): void {
  if (!link) {
    localStorage.removeItem(PRODUCT_SCRIPT_LINK_KEY);
  } else {
    localStorage.setItem(PRODUCT_SCRIPT_LINK_KEY, JSON.stringify(link));
  }
}

export function loadSalesScriptLink(): AppsScriptLink | null {
  try {
    const raw = localStorage.getItem(SALES_SCRIPT_LINK_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as AppsScriptLink;
    if (parsed && parsed.webhookUrl) return parsed;
  } catch {
    // ignore invalid JSON
  }
  return null;
}

export function saveSalesScriptLink(link: AppsScriptLink | null): void {
  if (!link) {
    localStorage.removeItem(SALES_SCRIPT_LINK_KEY);
  } else {
    localStorage.setItem(SALES_SCRIPT_LINK_KEY, JSON.stringify(link));
  }
}

export const initGoogleAuth = (
  onAuthSuccess?: (user: User, token: string) => void,
  onAuthFailure?: () => void
) => {
  return onAuthStateChanged(auth, (user: User | null) => {
    if (user && cachedAccessToken) {
      if (onAuthSuccess) onAuthSuccess(user, cachedAccessToken);
    } else if (!isSigningIn) {
      if (!user) cachedAccessToken = null;
      if (onAuthFailure) onAuthFailure();
    }
  });
};

export const googleSignIn = async (): Promise<{
  user: User;
  accessToken: string;
} | null> => {
  try {
    isSigningIn = true;
    const result = await signInWithPopup(auth, provider);
    const credential = GoogleAuthProvider.credentialFromResult(result);
    if (!credential?.accessToken) {
      throw new Error('Gagal mendapatkan akses token Google.');
    }
    cachedAccessToken = credential.accessToken;
    return { user: result.user, accessToken: cachedAccessToken };
  } finally {
    isSigningIn = false;
  }
};

export const getGoogleAccessToken = async (): Promise<string | null> => {
  return cachedAccessToken;
};

export const googleLogout = async (): Promise<void> => {
  cachedAccessToken = null;
  await auth.signOut();
};

export function extractSpreadsheetId(input: string): string {
  const trimmed = input.trim();
  const match = trimmed.match(/\/spreadsheets\/d\/([a-zA-Z0-9-_]+)/);
  if (match && match[1]) return match[1];
  return trimmed;
}

export interface DriveSpreadsheetFile {
  id: string;
  name: string;
  webViewLink?: string;
  modifiedTime?: string;
}

export async function listAppSpreadsheets(
  accessToken: string
): Promise<DriveSpreadsheetFile[]> {
  const q = encodeURIComponent(
    "mimeType='application/vnd.google-spreadsheet' and trashed=false"
  );
  const res = await fetch(
    `https://www.googleapis.com/drive/v3/files?q=${q}&orderBy=modifiedTime desc&pageSize=20&fields=files(id,name,webViewLink,modifiedTime)`,
    {
      headers: { Authorization: `Bearer ${accessToken}` },
    }
  );
  if (!res.ok) {
    const err = await res.json().catch(() => ({}));
    throw new Error(err.error?.message || 'Gagal membaca daftar file Google Drive.');
  }
  const data = await res.json();
  return (data.files || []) as DriveSpreadsheetFile[];
}

export async function getSpreadsheetMeta(
  accessToken: string,
  spreadsheetId: string
): Promise<{
  spreadsheetId: string;
  title: string;
  spreadsheetUrl: string;
  firstSheetName: string;
}> {
  const res = await fetch(
    `https://sheets.googleapis.com/v4/spreadsheets/${encodeURIComponent(
      spreadsheetId
    )}?fields=spreadsheetId,spreadsheetUrl,properties.title,sheets.properties.title`,
    {
      headers: { Authorization: `Bearer ${accessToken}` },
    }
  );
  if (!res.ok) {
    const err = await res.json().catch(() => ({}));
    throw new Error(
      err.error?.message ||
        'Gagal membuka Google Sheet. Pastikan ID/URL benar dan Anda memiliki izin akses.'
    );
  }
  const data = await res.json();
  return {
    spreadsheetId: data.spreadsheetId,
    title: data.properties?.title || 'Spreadsheet HWS POS',
    spreadsheetUrl:
      data.spreadsheetUrl ||
      `https://docs.google.com/spreadsheets/d/${data.spreadsheetId}/edit`,
    firstSheetName: data.sheets?.[0]?.properties?.title || 'Sheet1',
  };
}

export async function createPosSpreadsheet(
  accessToken: string,
  storeName: string,
  suffix = 'Produk & Stok',
  defaultTabName = 'Produk & Stok'
): Promise<{
  spreadsheetId: string;
  title: string;
  spreadsheetUrl: string;
  sheetName: string;
}> {
  const title = `${storeName} - ${suffix}`;
  const sheetName = defaultTabName;
  const res = await fetch('https://sheets.googleapis.com/v4/spreadsheets', {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${accessToken}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({
      properties: { title },
      sheets: [{ properties: { title: sheetName } }],
    }),
  });
  if (!res.ok) {
    const err = await res.json().catch(() => ({}));
    throw new Error(err.error?.message || 'Gagal membuat Google Sheet baru.');
  }
  const data = await res.json();
  return {
    spreadsheetId: data.spreadsheetId,
    title: data.properties?.title || title,
    spreadsheetUrl:
      data.spreadsheetUrl ||
      `https://docs.google.com/spreadsheets/d/${data.spreadsheetId}/edit`,
    sheetName: data.sheets?.[0]?.properties?.title || sheetName,
  };
}

export async function ensureSpreadsheetTab(
  accessToken: string,
  spreadsheetId: string,
  tabName: string
): Promise<void> {
  const res = await fetch(
    `https://sheets.googleapis.com/v4/spreadsheets/${encodeURIComponent(
      spreadsheetId
    )}?fields=sheets.properties.title`,
    {
      headers: { Authorization: `Bearer ${accessToken}` },
    }
  );
  if (!res.ok) {
    const err = await res.json().catch(() => ({}));
    throw new Error(err.error?.message || 'Gagal memeriksa tab Google Sheet.');
  }
  const data = await res.json();
  const existingTitles: string[] = (data.sheets || [])
    .map((s: { properties?: { title?: string } }) => s.properties?.title)
    .filter(Boolean);

  if (existingTitles.includes(tabName)) return;

  const createRes = await fetch(
    `https://sheets.googleapis.com/v4/spreadsheets/${encodeURIComponent(
      spreadsheetId
    )}:batchUpdate`,
    {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${accessToken}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        requests: [{ addSheet: { properties: { title: tabName } } }],
      }),
    }
  );
  if (!createRes.ok) {
    const err = await createRes.json().catch(() => ({}));
    throw new Error(err.error?.message || `Gagal membuat tab "${tabName}" di Google Sheet.`);
  }
}

export async function pushProductsToGoogleSheet(
  accessToken: string,
  spreadsheetId: string,
  sheetName: string,
  rows: (string | number)[][]
): Promise<void> {
  const escapedTab = `'${sheetName.replace(/'/g, "''")}'`;
  const clearRes = await fetch(
    `https://sheets.googleapis.com/v4/spreadsheets/${encodeURIComponent(
      spreadsheetId
    )}/values/${encodeURIComponent(escapedTab)}:clear`,
    {
      method: 'POST',
      headers: { Authorization: `Bearer ${accessToken}` },
    }
  );
  if (!clearRes.ok) {
    const err = await clearRes.json().catch(() => ({}));
    throw new Error(err.error?.message || 'Gagal membersihkan range Google Sheet.');
  }

  const updateRes = await fetch(
    `https://sheets.googleapis.com/v4/spreadsheets/${encodeURIComponent(
      spreadsheetId
    )}/values/${encodeURIComponent(`${escapedTab}!A1`)}?valueInputOption=USER_ENTERED`,
    {
      method: 'PUT',
      headers: {
        Authorization: `Bearer ${accessToken}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        range: `${escapedTab}!A1`,
        majorDimension: 'ROWS',
        values: rows,
      }),
    }
  );
  if (!updateRes.ok) {
    const err = await updateRes.json().catch(() => ({}));
    throw new Error(err.error?.message || 'Gagal menulis data ke Google Sheet.');
  }
}

export async function pullProductsFromGoogleSheet(
  accessToken: string,
  spreadsheetId: string,
  preferredSheetName?: string
): Promise<{ sheetName: string; rows: unknown[][] }> {
  let tabName = preferredSheetName;
  if (!tabName) {
    const meta = await getSpreadsheetMeta(accessToken, spreadsheetId);
    tabName = meta.firstSheetName;
  }
  const escapedTab = `'${tabName.replace(/'/g, "''")}'`;
  const res = await fetch(
    `https://sheets.googleapis.com/v4/spreadsheets/${encodeURIComponent(
      spreadsheetId
    )}/values/${encodeURIComponent(escapedTab)}`,
    {
      headers: { Authorization: `Bearer ${accessToken}` },
    }
  );
  if (!res.ok) {
    const err = await res.json().catch(() => ({}));
    throw new Error(err.error?.message || 'Gagal membaca data dari Google Sheet.');
  }
  const data = await res.json();
  return {
    sheetName: tabName,
    rows: (data.values || []) as unknown[][],
  };
}

export const APPS_SCRIPT_TEMPLATE = `function doGet(e) {
  var ss = SpreadsheetApp.getActiveSpreadsheet();
  var sheetName = (e && e.parameter && e.parameter.sheetName) || '';
  var sheet = sheetName ? ss.getSheetByName(sheetName) : ss.getSheets()[0];
  if (!sheet) {
    return ContentService.createTextOutput(
      JSON.stringify({ ok: false, error: 'Tab "' + sheetName + '" belum ditemukan.' })
    ).setMimeType(ContentService.MimeType.JSON);
  }
  var values = sheet.getDataRange().getValues();
  return ContentService.createTextOutput(
    JSON.stringify({ ok: true, sheetName: sheet.getName(), rows: values })
  ).setMimeType(ContentService.MimeType.JSON);
}

function doPost(e) {
  var lock = LockService.getScriptLock();
  lock.waitLock(15000);
  try {
    var payload = JSON.parse((e && e.postData && e.postData.contents) || '{}');
    var ss = SpreadsheetApp.getActiveSpreadsheet();
    var sheetName = payload.sheetName || 'Data';
    var sheet = ss.getSheetByName(sheetName) || ss.insertSheet(sheetName);
    var rows = Array.isArray(payload.rows) ? payload.rows : [];
    sheet.clearContents();
    if (rows.length > 0 && Array.isArray(rows[0]) && rows[0].length > 0) {
      var cols = rows[0].length;
      var normalized = rows.map(function (r) {
        var copy = Array.isArray(r) ? r.slice(0, cols) : [];
        while (copy.length < cols) copy.push('');
        return copy;
      });
      sheet.getRange(1, 1, normalized.length, cols).setValues(normalized);
    }
    return ContentService.createTextOutput(
      JSON.stringify({ ok: true, sheetName: sheet.getName(), rowCount: rows.length })
    ).setMimeType(ContentService.MimeType.JSON);
  } catch (err) {
    return ContentService.createTextOutput(
      JSON.stringify({ ok: false, error: String(err) })
    ).setMimeType(ContentService.MimeType.JSON);
  } finally {
    lock.releaseLock();
  }
}`;

export function isValidAppsScriptUrl(url: string): boolean {
  const trimmed = url.trim();
  return /^https:\/\/script\.google\.com\/macros\/(s|u\/\d+\/s)\/[^/]+\/exec(\?.*)?$/i.test(
    trimmed
  );
}

export async function pushRowsViaAppsScript(
  webhookUrl: string,
  sheetName: string,
  rows: (string | number)[][]
): Promise<void> {
  const res = await fetch(webhookUrl.trim(), {
    method: 'POST',
    headers: {
      'Content-Type': 'text/plain;charset=utf-8',
    },
    body: JSON.stringify({
      sheetName,
      rows,
    }),
  });
  if (!res.ok) {
    throw new Error(`Apps Script merespons HTTP ${res.status}. Pastikan akses Web App disetel ke "Anyone".`);
  }
  const data = await res.json().catch(() => null);
  if (data && data.ok === false) {
    throw new Error(data.error || 'Gagal menulis data ke Apps Script.');
  }
}

export async function pullRowsViaAppsScript(
  webhookUrl: string,
  sheetName: string
): Promise<{ sheetName: string; rows: unknown[][] }> {
  const sep = webhookUrl.includes('?') ? '&' : '?';
  const url = `${webhookUrl.trim()}${sep}sheetName=${encodeURIComponent(sheetName)}`;
  const res = await fetch(url);
  if (!res.ok) {
    throw new Error(`Apps Script merespons HTTP ${res.status}. Pastikan akses Web App disetel ke "Anyone".`);
  }
  const data = await res.json();
  if (!data || data.ok === false) {
    throw new Error(data?.error || 'Gagal membaca data dari Apps Script.');
  }
  return {
    sheetName: data.sheetName || sheetName,
    rows: (data.rows || []) as unknown[][],
  };
}

