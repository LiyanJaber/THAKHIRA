import { initializeApp, type FirebaseOptions } from 'firebase/app';
import { getAuth, GoogleAuthProvider, type Auth } from 'firebase/auth';

const configModules = import.meta.glob('../../firebase-applet-config.json', {
  eager: true,
}) as Record<string, { default?: FirebaseOptions }>;

const loadedConfig = Object.values(configModules)[0]?.default;
const hasValidConfig = Boolean(
  loadedConfig &&
    loadedConfig.apiKey &&
    loadedConfig.projectId &&
    loadedConfig.projectId !== 'remixed-project-id'
);

let resolvedAuth: Auth | null = null;
let resolvedGoogleProvider: GoogleAuthProvider | null = null;

if (hasValidConfig && loadedConfig) {
  const app = initializeApp(loadedConfig);
  resolvedAuth = getAuth(app);
  resolvedGoogleProvider = new GoogleAuthProvider();
  resolvedGoogleProvider.setCustomParameters({ prompt: 'select_account' });
}

export const auth = resolvedAuth;
export const googleAuthProvider = resolvedGoogleProvider;
