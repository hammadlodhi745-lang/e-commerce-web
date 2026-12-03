import { auth } from "./firebase-config.js";
import { onAuthStateChanged } from "https://www.gstatic.com/firebasejs/13.4.0/firebase-auth.js";
import { db, functions, assertFirebaseWriteAccess, firebaseWritesEnabled } from "./firebase-config.js";
import { httpsCallable } from "https://www.gstatic.com/firebasejs/13.4.0/firebase-functions.js";
import { collection, getDocs } from "https://www.gstatic.com/firebasejs/13.4.0/firebase-firestore.js";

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
            <section class="admin-main"><p class="eyebrow">Store overview</p><h1>Dashboard</h1><div class="stats-grid" id="statsGrid"></div><h2 style="margin-top:35px">Orders</h2><p id="adminFeedback" role="status" aria-live="polite"></p><table class="admin-table"><thead><tr><th>Order ID</th><th>Customer</th><th>Total</th><th>Status</th><th>Date</th></tr></thead><tbody id="orderRows"></tbody></table></section>
        </div>`;

    try {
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

    const statuses = ["Pending", "Confirmed", "Processing", "Shipped", "Delivered", "Cancelled"];
    const orderRows = document.querySelector("#orderRows");
    if (!firebaseWritesEnabled) {
        document.querySelector("#adminFeedback").textContent =
            "Order updates are disabled until this preview is connected to its staging Firebase project.";
    }
    const updateOrderStatus = httpsCallable(functions, "updateOrderStatus");
    orders.forEach((order) => {
        const row = document.createElement("tr");
        const orderIdCell = document.createElement("td");
        orderIdCell.textContent = order.orderId || order.id;
        const customerCell = document.createElement("td");
        customerCell.textContent = typeof order.customer?.fullName === "string" ? order.customer.fullName : "-";
        const totalCell = document.createElement("td");
        const total = Number(order.finalTotal);
        totalCell.textContent = Number.isFinite(total) ? `Rs. ${total.toLocaleString("en-PK")}` : "-";
        const statusCell = document.createElement("td");
        const statusSelect = document.createElement("select");
        statusSelect.dataset.orderId = order.id;
        statuses.forEach((status) => {
            const option = document.createElement("option");
            option.value = status;
            option.textContent = status;
            statusSelect.append(option);
        });
        statusSelect.value = statuses.includes(order.status) ? order.status : "";
        statusSelect.disabled = !firebaseWritesEnabled;
        let savedStatus = statusSelect.value;
        statusSelect.addEventListener("change", async () => {
            const feedback = document.querySelector("#adminFeedback");
            try {
                assertFirebaseWriteAccess();
                await updateOrderStatus({ orderId: statusSelect.dataset.orderId, status: statusSelect.value });
                savedStatus = statusSelect.value;
                feedback.textContent = "";
            } catch (error) {
                statusSelect.value = savedStatus;
                console.error("[admin] Order status update failed", {
                    code: typeof error.code === "string" ? error.code : "unknown"
                });
                feedback.textContent = "Unable to update order status. Please try again.";
            }
        });
        statusCell.append(statusSelect);
        const dateCell = document.createElement("td");
        dateCell.textContent = order.createdAt?.toDate ? order.createdAt.toDate().toLocaleDateString() : "-";
        row.append(orderIdCell, customerCell, totalCell, statusCell, dateCell);
        orderRows.append(row);
    });
    } catch (error) {
        console.error("[admin] Dashboard data could not be loaded", {
            code: typeof error.code === "string" ? error.code : "unknown"
        });
        document.querySelector("#adminFeedback").textContent =
            "Dashboard data could not be loaded. Please try again later.";
    }
});
