import { initializeApp } from "https://www.gstatic.com/firebasejs/13.4.0/firebase-app.js";
import { getAuth, connectAuthEmulator } from "https://www.gstatic.com/firebasejs/13.4.0/firebase-auth.js";
import { getFirestore, connectFirestoreEmulator } from "https://www.gstatic.com/firebasejs/13.4.0/firebase-firestore.js";
import { getStorage, connectStorageEmulator } from "https://www.gstatic.com/firebasejs/13.4.0/firebase-storage.js";
import { getFunctions, connectFunctionsEmulator } from "https://www.gstatic.com/firebasejs/13.4.0/firebase-functions.js";
import {
    assertFirebaseWritesEnabled,
    PRODUCTION_FIREBASE_CONFIG,
    resolveClientFirebaseConfiguration
} from "./firebase-environment.mjs";

const localDevelopment = ["localhost", "127.0.0.1"].includes(window.location.hostname);

const productionConfig = PRODUCTION_FIREBASE_CONFIG;

const localConfig = { ...productionConfig, projectId: "demo-genz-security" };
const disabledConfig = {
    apiKey: "disabled-preview",
    authDomain: "demo-genz-security.firebaseapp.com",
    projectId: "demo-genz-security",
    storageBucket: "demo-genz-security.appspot.com",
    appId: "disabled-preview"
};

let runtimeConfig = null;
if (!localDevelopment) {
    try {
        const response = await fetch(new URL("./firebase-runtime-config.json", import.meta.url), {
            cache: "no-store"
        });
        if (response.ok) runtimeConfig = await response.json();
    } catch {
        // Missing or unreadable deployment configuration must fail closed.
    }
}

const firebaseEnvironment = resolveClientFirebaseConfiguration({
    hostname: window.location.hostname,
    runtimeConfig,
    productionConfig,
    localConfig,
    disabledConfig
});
const firebaseConfig = firebaseEnvironment.firebaseConfig;

export const app = initializeApp(firebaseConfig);
export const auth = getAuth(app);
export const db = getFirestore(app);
export const storage = getStorage(app);
export const functions = getFunctions(app);
export const firebaseProjectId = firebaseEnvironment.projectId;
export const firebaseEnvironmentName = firebaseEnvironment.environment;
export const firebaseWritesEnabled = firebaseEnvironment.writesEnabled;
export const assertFirebaseWriteAccess = () => assertFirebaseWritesEnabled(firebaseWritesEnabled);

window.__GENZ_FIREBASE_STATUS__ = Object.freeze({
    environment: firebaseEnvironment.environment,
    projectId: firebaseEnvironment.projectId,
    writesEnabled: firebaseEnvironment.writesEnabled
});
document.documentElement.dataset.firebaseEnvironment = firebaseEnvironment.environment;
document.documentElement.dataset.firebaseProjectId = firebaseEnvironment.projectId || "unconfigured";
document.documentElement.dataset.firebaseWrites = firebaseEnvironment.writesEnabled ? "enabled" : "disabled";
console.info("[firebase] environment status", window.__GENZ_FIREBASE_STATUS__);

if (firebaseEnvironment.connectEmulators) {
    connectAuthEmulator(auth, "http://127.0.0.1:9099", { disableWarnings: true });
    connectFirestoreEmulator(db, "127.0.0.1", 8080);
    connectStorageEmulator(storage, "127.0.0.1", 9199);
    connectFunctionsEmulator(functions, "127.0.0.1", 5001);
}
