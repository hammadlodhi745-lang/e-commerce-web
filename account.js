import { auth } from "./firebase-config.js";
import { onAuthStateChanged, signOut } from "https://www.gstatic.com/firebasejs/13.4.0/firebase-auth.js";
import { db } from "./firebase-config.js";
import { collection, getDocs, query, where, orderBy } from "https://www.gstatic.com/firebasejs/13.4.0/firebase-firestore.js";

onAuthStateChanged(auth, async (user) => {
    if (!user) {
        window.location.href = "./auth.html";
        return;
    }
    document.querySelector("#accountName").textContent = user.displayName || "My account";
    document.querySelector("#accountEmail").textContent = user.email;
    try {
        const ordersRef = collection(db, "orders");
        const ordersQuery = query(ordersRef, where("customerId", "==", user.uid), orderBy("createdAt", "desc"));
        const snapshot = await getDocs(ordersQuery);
        const container = document.querySelector("#ordersList");
        if (snapshot.empty) {
            container.innerHTML = "<p>You have no orders yet.</p>";
            return;
        }
        container.innerHTML = snapshot.docs.map((orderDoc) => {
            const order = orderDoc.data();
            return `<article class="order-card"><h3>${order.orderId || orderDoc.id}</h3><p>Status: ${order.status}</p><p>Total: Rs. ${(order.finalTotal || 0).toLocaleString("en-PK")}</p></article>`;
        }).join("");
    } catch (error) {
        document.querySelector("#ordersList").innerHTML = `<p>Could not load orders: ${error.message}</p>`;
    }
});

document.querySelector("#logoutButton").addEventListener("click", async () => {
    await signOut(auth);
    window.location.href = "./index.html";
});
