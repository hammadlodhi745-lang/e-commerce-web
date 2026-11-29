import { db } from "./firebase-config.js";
import { collection, getDocs, query, where } from "https://www.gstatic.com/firebasejs/13.4.0/firebase-firestore.js";

async function loadCatalog() {
    try {
        const snapshot = await getDocs(query(collection(db, "products"), where("status", "==", "active")));
        if (!snapshot.empty) {
            window.GenZCatalog = snapshot.docs.map((productDoc) => ({ id: productDoc.id, ...productDoc.data() }));
            window.dispatchEvent(new CustomEvent("gzs:catalog-ready"));
        }
    } catch (error) {
        console.warn("Using local catalog fallback:", error.message);
    }
}

loadCatalog();
