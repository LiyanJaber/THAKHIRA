import fs from 'fs';
import { initializeApp, getApps } from 'firebase-admin/app';
import { getAuth, type Auth } from 'firebase-admin/auth';

interface FirebaseAppletConfig {
  projectId?: string;
}

function loadFirebaseConfig(): FirebaseAppletConfig | null {
  try {
    const configUrl = new URL('../../firebase-applet-config.json', import.meta.url);
    if (!fs.existsSync(configUrl)) {
      return null;
    }
    const raw = fs.readFileSync(configUrl, 'utf8');
    const parsed = JSON.parse(raw) as FirebaseAppletConfig;
    if (!parsed?.projectId || parsed.projectId === 'remixed-project-id') {
      return null;
    }
    return parsed;
  } catch (error) {
    console.warn('Unable to read firebase-applet-config.json:', error);
    return null;
  }
}

let resolvedAdminAuth: Auth | null = null;
const firebaseConfig = loadFirebaseConfig();

if (firebaseConfig?.projectId) {
  if (!getApps().length) {
    initializeApp({
      projectId: firebaseConfig.projectId,
    });
  }
  resolvedAdminAuth = getAuth();
}

export const adminAuth = resolvedAdminAuth;
