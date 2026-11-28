/// <reference types="vite/client" />

interface ImportMetaEnv {
  readonly VITE_FIREBASE_API_KEY?: string;
  readonly VITE_FIREBASE_AUTH_DOMAIN?: string;
  readonly VITE_FIREBASE_PROJECT_ID?: string;
  readonly VITE_FIREBASE_APP_ID?: string;
  /** "true" connects Auth (9099) and Firestore (8080) to the local Firebase Emulator Suite. */
  readonly VITE_USE_EMULATORS?: string;
  /** Host of the emulators. Defaults to 127.0.0.1 on localhost, else the page's host name. */
  readonly VITE_EMULATOR_HOST?: string;
  /** Emulator ports, if not the defaults (Auth 9099, Firestore 8080). */
  readonly VITE_AUTH_EMULATOR_PORT?: string;
  readonly VITE_FIRESTORE_EMULATOR_PORT?: string;
}

interface ImportMeta {
  readonly env: ImportMetaEnv;
}
