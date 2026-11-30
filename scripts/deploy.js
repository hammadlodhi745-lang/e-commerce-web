const { spawnSync } = require("node:child_process");

const allowedProjectId = "my-gen-z-store";
const projectId = process.env.FIREBASE_DEPLOY_PROJECT;
if (projectId !== allowedProjectId) {
    console.error(`Set FIREBASE_DEPLOY_PROJECT to the allowlisted Firebase project (${allowedProjectId}).`);
    process.exit(1);
}
if (process.env.CONFIRM_FIREBASE_DEPLOY !== "YES") {
    console.error("Set CONFIRM_FIREBASE_DEPLOY=YES to confirm this deployment.");
    process.exit(1);
}
if (process.argv.slice(2).some((argument) =>
    argument === "--project" || argument === "-P" || argument.startsWith("--project="))) {
    console.error("Pass deployment options only; the Firebase project is fixed by the deploy allowlist.");
    process.exit(1);
}

const firebaseCli = require.resolve("firebase-tools/lib/bin/firebase.js");
const result = spawnSync(process.execPath, [
    firebaseCli,
    "deploy",
    ...process.argv.slice(2),
    "--project",
    projectId
], { stdio: "inherit" });

if (result.error) {
    console.error(`Firebase deployment could not be started: ${result.error.message}`);
    process.exit(1);
}
process.exit(result.status === null ? 1 : result.status);
