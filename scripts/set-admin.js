const { initializeApp, applicationDefault } = require("firebase-admin/app");
const { getAuth } = require("firebase-admin/auth");

const email = process.argv[2];
if (!email) {
    console.error("Usage: npm run set-admin -- admin@example.com");
    process.exit(1);
}

initializeApp({ credential: applicationDefault(), projectId: "my-gen-z-store" });

(async () => {
    const user = await getAuth().getUserByEmail(email);
    await getAuth().setCustomUserClaims(user.uid, { admin: true });
    console.log(`Admin access enabled for ${email}. The user must log out and log in again.`);
})();
