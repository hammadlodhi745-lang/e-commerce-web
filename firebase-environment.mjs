export const PRODUCTION_FIREBASE_PROJECT_ID = "my-gen-z-store";
export const LOCAL_EMULATOR_PROJECT_ID = "demo-genz-security";
export const PRODUCTION_FIREBASE_CONFIG = Object.freeze({
    apiKey: "AIzaSyA6qk3rk-XTW5dZ9Reutiazfdqiw55OM3k",
    authDomain: "my-gen-z-store.firebaseapp.com",
    projectId: PRODUCTION_FIREBASE_PROJECT_ID,
    storageBucket: "my-gen-z-store.firebasestorage.app",
    messagingSenderId: "592283401890",
    appId: "1:592283401890:web:715f0ea6d7acbac1b161fb",
    measurementId: "G-BXD7PB4WX8"
});

const stagingConfigVariables = {
    apiKey: "FIREBASE_STAGING_API_KEY",
    authDomain: "FIREBASE_STAGING_AUTH_DOMAIN",
    projectId: "FIREBASE_STAGING_PROJECT_ID",
    storageBucket: "FIREBASE_STAGING_STORAGE_BUCKET",
    messagingSenderId: "FIREBASE_STAGING_MESSAGING_SENDER_ID",
    appId: "FIREBASE_STAGING_APP_ID"
};

function isCompleteFirebaseConfig(config) {
    return config && Object.keys(stagingConfigVariables)
        .every((field) => typeof config[field] === "string" && config[field].trim());
}

function isNetlifyPreviewHost(hostname) {
    return hostname.endsWith(".netlify.app")
        && (hostname.startsWith("deploy-preview-") || hostname.includes("--"));
}

export function resolveNetlifyFirebaseConfig(environment) {
    if (environment.CONTEXT === "production") {
        return {
            environment: "production",
            projectId: PRODUCTION_FIREBASE_PROJECT_ID
        };
    }

    if (environment.CONTEXT !== "deploy-preview" && environment.CONTEXT !== "branch-deploy") {
        return { environment: "preview-unconfigured" };
    }

    const config = Object.fromEntries(
        Object.entries(stagingConfigVariables)
            .map(([field, variable]) => [field, environment[variable]])
    );
    if (!isCompleteFirebaseConfig(config)
        || config.projectId === PRODUCTION_FIREBASE_PROJECT_ID
        || ["apiKey", "authDomain", "storageBucket", "messagingSenderId", "appId"]
            .some((field) => config[field] === PRODUCTION_FIREBASE_CONFIG[field])) {
        return { environment: "preview-unconfigured" };
    }

    if (typeof environment.FIREBASE_STAGING_MEASUREMENT_ID === "string"
        && environment.FIREBASE_STAGING_MEASUREMENT_ID.trim()) {
        config.measurementId = environment.FIREBASE_STAGING_MEASUREMENT_ID.trim();
    }

    return { environment: "staging", firebaseConfig: config };
}

export function resolveClientFirebaseConfiguration({
    hostname,
    runtimeConfig,
    productionConfig,
    localConfig,
    disabledConfig
}) {
    if (hostname === "localhost" || hostname === "127.0.0.1") {
        return {
            environment: "local-emulator",
            projectId: LOCAL_EMULATOR_PROJECT_ID,
            writesEnabled: true,
            connectEmulators: true,
            firebaseConfig: localConfig
        };
    }

    if (!isNetlifyPreviewHost(hostname)
        && runtimeConfig?.environment === "production"
        && runtimeConfig.projectId === PRODUCTION_FIREBASE_PROJECT_ID
        && productionConfig.projectId === PRODUCTION_FIREBASE_PROJECT_ID) {
        return {
            environment: "production",
            projectId: productionConfig.projectId,
            writesEnabled: true,
            connectEmulators: false,
            firebaseConfig: productionConfig
        };
    }

    const stagingConfig = runtimeConfig?.firebaseConfig;
    if (runtimeConfig?.environment === "staging"
        && isCompleteFirebaseConfig(stagingConfig)
        && stagingConfig.projectId !== PRODUCTION_FIREBASE_PROJECT_ID
        && ["apiKey", "authDomain", "storageBucket", "messagingSenderId", "appId"]
            .every((field) => stagingConfig[field] !== productionConfig[field])) {
        return {
            environment: "staging",
            projectId: stagingConfig.projectId,
            writesEnabled: true,
            connectEmulators: false,
            firebaseConfig: stagingConfig
        };
    }

    return {
        environment: "preview-unconfigured",
        projectId: disabledConfig.projectId,
        writesEnabled: false,
        connectEmulators: false,
        firebaseConfig: disabledConfig
    };
}

export function assertFirebaseWritesEnabled(writesEnabled) {
    if (writesEnabled) return;
    const error = new Error("Write operations are disabled until a non-production staging Firebase project is configured.");
    error.code = "firebase/writes-disabled";
    throw error;
}
