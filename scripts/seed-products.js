const { initializeApp, applicationDefault } = require("firebase-admin/app");
const { getFirestore } = require("firebase-admin/firestore");
const products = require("../catalog.js");

initializeApp({ credential: applicationDefault(), projectId: "my-gen-z-store" });
const db = getFirestore();

(async () => {
    const batch = db.batch();
    for (const product of products) {
        batch.set(db.collection("products").doc(product.id), product, { merge: true });
    }
    await batch.commit();
    console.log(`Seeded ${products.length} products.`);
})();
