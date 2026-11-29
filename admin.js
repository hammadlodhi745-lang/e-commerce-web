import { auth } from "./firebase-config.js";
import { onAuthStateChanged } from "https://www.gstatic.com/firebasejs/13.4.0/firebase-auth.js";
import { db } from "./firebase-config.js";
import { collection, getDocs, doc, updateDoc } from "https://www.gstatic.com/firebasejs/13.4.0/firebase-firestore.js";

onAuthStateChanged(auth, async (user) => {
    if (!user) {
        window.location.href = "./auth.html";
        return;
    }
    const token = await user.getIdTokenResult(true);
    if (token.claims.admin !== true) {
        document.querySelector("#adminApp").innerHTML = '<div class="admin-access"><div><p class="eyebrow">Access denied</p><h2>Administrator permission required</h2><br><a href="./index.html">Return to store</a></div></div>';
        return;
    }

    document.querySelector("#adminApp").innerHTML = `
        <div class="admin-shell">
            <aside class="admin-sidebar"><h2>Gen Z Admin</h2><a href="./admin.html">Dashboard</a><a href="./shop.html" target="_blank">View store</a><a href="./index.html">Home</a></aside>
            <section class="admin-main"><p class="eyebrow">Store overview</p><h1>Dashboard</h1><div class="stats-grid" id="statsGrid"></div><h2 style="margin-top:35px">Orders</h2><table class="admin-table"><thead><tr><th>Order ID</th><th>Customer</th><th>Total</th><th>Status</th><th>Date</th></tr></thead><tbody id="orderRows"></tbody></table></section>
        </div>`;

    const [productsSnap, ordersSnap] = await Promise.all([getDocs(collection(db, "products")), getDocs(collection(db, "orders"))]);
    const orders = ordersSnap.docs.map((item) => ({ id: item.id, ...item.data() }));
    const delivered = orders.filter((order) => order.status === "Delivered").length;
    const pending = orders.filter((order) => order.status === "Pending").length;
    const revenue = orders.filter((order) => order.status !== "Cancelled").reduce((sum, order) => sum + Number(order.finalTotal || 0), 0);

    document.querySelector("#statsGrid").innerHTML = `
        <article class="stat-card"><span>Total products</span><strong>${productsSnap.size}</strong></article>
        <article class="stat-card"><span>Total orders</span><strong>${orders.length}</strong></article>
        <article class="stat-card"><span>Pending orders</span><strong>${pending}</strong></article>
        <article class="stat-card"><span>Delivered / Revenue</span><strong>${delivered} / Rs. ${revenue.toLocaleString("en-PK")}</strong></article>`;

    document.querySelector("#orderRows").innerHTML = orders.map((order) => `
        <tr><td>${order.orderId || order.id}</td><td>${order.customer?.fullName || "-"}</td><td>Rs. ${Number(order.finalTotal || 0).toLocaleString("en-PK")}</td>
        <td><select data-status="${order.id}">${["Pending","Confirmed","Processing","Shipped","Delivered","Cancelled"].map((status) => `<option ${order.status === status ? "selected" : ""}>${status}</option>`).join("")}</select></td>
        <td>${order.createdAt?.toDate ? order.createdAt.toDate().toLocaleDateString() : "-"}</td></tr>`).join("");

    document.querySelectorAll("[data-status]").forEach((select) => select.addEventListener("change", async () => {
        await updateDoc(doc(db, "orders", select.dataset.status), { status: select.value });
    }));
});
