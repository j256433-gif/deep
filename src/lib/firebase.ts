import { initializeApp } from 'firebase/app';
import {
  getAuth,
  GoogleAuthProvider,
  onAuthStateChanged,
  signInWithPopup,
  signOut,
  type User,
} from 'firebase/auth';
import { doc, getDocFromServer, initializeFirestore } from 'firebase/firestore';
import firebaseConfig from '../../firebase-applet-config.json';
import { translateFormulaToGoogleSheets } from './formulaEngine';
import type { StudySpreadsheet } from '../types/study';

const app = initializeApp(firebaseConfig);
const databaseId = (firebaseConfig as { firestoreDatabaseId?: string }).firestoreDatabaseId;
export const db = databaseId
  ? initializeFirestore(app, { experimentalAutoDetectLongPolling: true }, databaseId)
  : initializeFirestore(app, { experimentalAutoDetectLongPolling: true });
export const auth = getAuth(app);

const googleProvider = new GoogleAuthProvider();
googleProvider.addScope('https://www.googleapis.com/auth/spreadsheets');

// Strictly in-memory OAuth access token cache (cleared on sign-out, never stored in localStorage)
let cachedAccessToken: string | null = null;

onAuthStateChanged(auth, (user) => {
  if (!user) {
    cachedAccessToken = null;
  }
});

export enum OperationType {
  CREATE = 'create',
  UPDATE = 'update',
  DELETE = 'delete',
  LIST = 'list',
  GET = 'get',
  WRITE = 'write',
}

export interface FirestoreErrorInfo {
  error: string;
  operationType: OperationType;
  path: string | null;
  authInfo: {
    userId?: string | null;
    email?: string | null;
    emailVerified?: boolean | null;
    isAnonymous?: boolean | null;
    tenantId?: string | null;
    providerInfo?: {
      providerId?: string | null;
      email?: string | null;
    }[];
  };
}

export function handleFirestoreError(
  error: unknown,
  operationType: OperationType,
  path: string | null
): never {
  const errInfo: FirestoreErrorInfo = {
    error: error instanceof Error ? error.message : String(error),
    authInfo: {
      userId: auth.currentUser?.uid,
      email: auth.currentUser?.email,
      emailVerified: auth.currentUser?.emailVerified,
      isAnonymous: auth.currentUser?.isAnonymous,
      tenantId: auth.currentUser?.tenantId,
      providerInfo:
        auth.currentUser?.providerData?.map((provider) => ({
          providerId: provider.providerId,
          email: provider.email,
        })) || [],
    },
    operationType,
    path,
  };
  console.error('Firestore Error: ', JSON.stringify(errInfo));
  throw new Error(JSON.stringify(errInfo));
}

export async function testFirestoreConnection(): Promise<boolean> {
  try {
    await getDocFromServer(doc(db, 'test', 'connection'));
    return true;
  } catch (error) {
    if (error instanceof Error && error.message.includes('the client is offline')) {
      console.error('Verifique a configuração do Firebase: cliente offline.');
      return false;
    }
    return true;
  }
}

export async function signInWithGoogle(): Promise<User> {
  const result = await signInWithPopup(auth, googleProvider);
  const credential = GoogleAuthProvider.credentialFromResult(result);
  if (credential?.accessToken) {
    cachedAccessToken = credential.accessToken;
  }
  return result.user;
}

export async function ensureSheetsAccessToken(): Promise<string> {
  if (cachedAccessToken) return cachedAccessToken;
  const result = await signInWithPopup(auth, googleProvider);
  const credential = GoogleAuthProvider.credentialFromResult(result);
  if (!credential?.accessToken) {
    throw new Error('Não foi possível obter autorização para o Google Sheets.');
  }
  cachedAccessToken = credential.accessToken;
  return cachedAccessToken;
}

export function hasSheetsAccessToken(): boolean {
  return Boolean(cachedAccessToken);
}

export async function signOutUser(): Promise<void> {
  cachedAccessToken = null;
  await signOut(auth);
}

export async function exportSpreadsheetToGoogleSheets(
  sheet: StudySpreadsheet,
  options?: { frozenRows?: number; frozenCols?: number }
): Promise<{ spreadsheetId: string; spreadsheetUrl: string }> {
  const accessToken = await ensureSheetsAccessToken();

  // 1. Create spreadsheet in user's Google account
  const createRes = await fetch('https://sheets.googleapis.com/v4/spreadsheets', {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${accessToken}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({
      properties: {
        title: `${sheet.title} — DEEP DEEP DEEP`,
      },
    }),
  });

  if (!createRes.ok) {
    if (createRes.status === 401) {
      cachedAccessToken = null;
    }
    const errBody = await createRes.text();
    throw new Error(`Erro ao criar planilha no Google Sheets (${createRes.status}): ${errBody}`);
  }

  const created = (await createRes.json()) as {
    spreadsheetId: string;
    spreadsheetUrl: string;
    sheets?: Array<{ properties?: { sheetId?: number; title?: string } }>;
  };

  // Discover real first sheet tab name dynamically (never hardcode "Sheet1")
  const firstSheetId = created.sheets?.[0]?.properties?.sheetId ?? 0;
  const firstTabTitle = created.sheets?.[0]?.properties?.title || 'Página1';

  // Shift row numbers in formulas by +1 because row 1 in Google Sheets is the header row!
  const shiftFormulaRowsByOne = (val: string) => {
    const translated = translateFormulaToGoogleSheets(val);
    if (!translated.startsWith('=')) return translated;
    return translated.replace(/(\$?[A-Z]+)(\$?)(\d+)/g, (_m, col, dollar, num) => {
      return `${col}${dollar}${parseInt(num, 10) + 1}`;
    });
  };

  const values: string[][] = [
    sheet.columns.map((c) => c.name),
    ...sheet.rows.map((r) =>
      sheet.columns.map((c) => shiftFormulaRowsByOne(r.cells[c.id]?.value ?? ''))
    ),
  ];

  const writeRes = await fetch(
    `https://sheets.googleapis.com/v4/spreadsheets/${created.spreadsheetId}/values/${encodeURIComponent(
      `${firstTabTitle}!A1`
    )}?valueInputOption=USER_ENTERED`,
    {
      method: 'PUT',
      headers: {
        Authorization: `Bearer ${accessToken}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        range: `${firstTabTitle}!A1`,
        majorDimension: 'ROWS',
        values,
      }),
    }
  );

  if (!writeRes.ok) {
    const errText = await writeRes.text();
    throw new Error(`Planilha criada, mas falha ao preencher células: ${errText}`);
  }

  // Apply header styling + freeze panes (always freeze row 1 headers + any user frozenRows / frozenCols)
  const frozenRowCount = Math.min(sheet.rows.length + 1, 1 + Math.max(0, options?.frozenRows ?? 0));
  const frozenColumnCount = Math.min(sheet.columns.length, Math.max(0, options?.frozenCols ?? 0));

  await fetch(
    `https://sheets.googleapis.com/v4/spreadsheets/${created.spreadsheetId}:batchUpdate`,
    {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${accessToken}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        requests: [
          {
            updateSheetProperties: {
              properties: {
                sheetId: firstSheetId,
                gridProperties: {
                  frozenRowCount,
                  frozenColumnCount,
                },
              },
              fields: 'gridProperties.frozenRowCount,gridProperties.frozenColumnCount',
            },
          },
        ],
      }),
    }
  ).catch(() => {
    // Non-fatal if freeze metadata fails
  });

  return {
    spreadsheetId: created.spreadsheetId,
    spreadsheetUrl: created.spreadsheetUrl,
  };
}
