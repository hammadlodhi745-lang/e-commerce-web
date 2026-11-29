const { onCall, HttpsError } = require("firebase-functions/v2/https");
const { initializeApp, getApps } = require("firebase-admin/app");
const { getFirestore, FieldValue } = require("firebase-admin/firestore");

if (!getApps().length) initializeApp();
const db = getFirestore();

const validStatuses = new Set(["Pending", "Confirmed", "Processing", "Shipped", "Delivered", "Cancelled"]);

exports.createOrder = onCall({ region: "us-central1" }, async (request) => {
    if (!request.data) throw new HttpsError("invalid-argument", "Order data is required.");

    const { items, customer, paymentMethod, idempotencyKey } = request.data;
    if (!Array.isArray(items) || items.length === 0 || items.length > 30) {
        throw new HttpsError("invalid-argument", "Invalid cart items.");
    }
    if (!customer || typeof customer.fullName !== "string" || typeof customer.email !== "string"
        || typeof customer.phone !== "string" || typeof customer.city !== "string"
        || typeof customer.address !== "string") {
        throw new HttpsError("invalid-argument", "Complete customer information is required.");
    }
    if (paymentMethod !== "Cash on Delivery") {
        throw new HttpsError("invalid-argument", "Unsupported payment method.");
    }
    if (typeof idempotencyKey !== "string" || !/^[a-zA-Z0-9-]{16,80}$/.test(idempotencyKey)) {
        throw new HttpsError("invalid-argument", "Invalid idempotency key.");
    }

    return db.runTransaction(async (transaction) => {
        const idempotencyRef = db.collection("idempotency").doc(idempotencyKey);
        const existing = await transaction.get(idempotencyRef);
        if (existing.exists) {
            return { orderId: existing.data().orderId, idempotencyKey };
        }

        const productRefs = items.map((item) => db.collection("products").doc(item.productId));
        const productSnapshots = await Promise.all(productRefs.map((ref) => transaction.get(ref)));
        const normalizedItems = [];
        let subtotal = 0;

        for (let index = 0; index < items.length; index++) {
            const item = items[index];
            const productSnap = productSnapshots[index];
            if (!productSnap.exists) throw new HttpsError("not-found", "A product is no longer available.");

            const product = productSnap.data();
            if (product.status !== "active") throw new HttpsError("failed-precondition", "A product is unavailable.");
            if (!Number.isInteger(item.quantity) || item.quantity < 1 || item.quantity > 20) {
                throw new HttpsError("invalid-argument", "Invalid product quantity.");
            }
            if (!Array.isArray(product.sizes) || !product.sizes.includes(item.size)
                || !Array.isArray(product.colors) || !product.colors.includes(item.color)) {
                throw new HttpsError("failed-precondition", "Selected size or color is unavailable.");
            }

            const stock = Number(product.stock);
            const price = Number(product.discountPrice);
            if (!Number.isInteger(stock) || stock < item.quantity) {
                throw new HttpsError("failed-precondition", `${product.name} has insufficient stock.`);
            }
            if (!Number.isInteger(price) || price < 1) {
                throw new HttpsError("failed-precondition", "A product has an invalid price.");
            }

            transaction.update(productRefs[index], { stock: stock - item.quantity });
            normalizedItems.push({
                productId: item.productId,
                name: product.name,
                image: product.image,
                size: item.size,
                color: item.color,
                quantity: item.quantity,
                unitPrice: price,
                lineTotal: price * item.quantity
            });
            subtotal += price * item.quantity;
        }

        const shipping = subtotal >= 5000 ? 0 : 250;
        const finalTotal = subtotal + shipping;
        const orderRef = db.collection("orders").doc();
        const orderId = `GZ-${orderRef.id.slice(-8).toUpperCase()}`;
        const customerId = request.auth?.uid || null;

        transaction.set(orderRef, {
            orderId,
            customerId,
            customer,
            items: normalizedItems,
            subtotal,
            shipping,
            finalTotal,
            paymentMethod,
            status: "Pending",
            createdAt: FieldValue.serverTimestamp()
        });
        transaction.set(idempotencyRef, { orderId, orderRef: orderRef.id, createdAt: FieldValue.serverTimestamp() });

        return { orderId, idempotencyKey };
    });
});

exports.updateOrderStatus = onCall({ region: "us-central1" }, async (request) => {
    if (!request.auth?.token?.admin) throw new HttpsError("permission-denied", "Administrator access required.");
    const { orderId, status } = request.data || {};
    if (typeof orderId !== "string" || !validStatuses.has(status)) {
        throw new HttpsError("invalid-argument", "Invalid order update.");
    }
    await db.collection("orders").doc(orderId).update({ status });
    return { success: true };
});
