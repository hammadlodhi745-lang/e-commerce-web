import { writeFile } from "node:fs/promises";
import { resolve } from "node:path";
import { resolveNetlifyFirebaseConfig } from "../firebase-environment.mjs";

const runtimeConfig = resolveNetlifyFirebaseConfig(process.env);
const outputPath = resolve(process.cwd(), "firebase-runtime-config.json");

await writeFile(outputPath, `${JSON.stringify(runtimeConfig, null, 2)}\n`, { flag: "w" });

if (runtimeConfig.environment === "preview-unconfigured") {
    console.warn("Firebase preview is fail-closed: staging configuration is missing or invalid; write operations will be disabled.");
} else {
    console.log(`Firebase build environment configured: ${runtimeConfig.environment}.`);
}
