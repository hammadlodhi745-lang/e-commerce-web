const { createHash } = require("node:crypto");
const { onCall, HttpsError } = require("firebase-functions/v2/https");
const logger = require("firebase-functions/logger");
const { initializeApp, getApps } = require("firebase-admin/app");
const { getFirestore, FieldValue, Timestamp } = require("firebase-admin/firestore");

if (!getApps().length) initializeApp();
const db = getFirestore();

const validStatuses = new Set(["Pending", "Confirmed", "Processing", "Shipped", "Delivered", "Cancelled"]);
const maxQuantityPerProduct = 20;
const newsletterWindowMs = 60 * 60 * 1000;
const newsletterMaxAttemptsPerWindow = 5;

function hashValue(value) {
    return createHash("sha256").update(value).digest("hex");
}

function invalidArgument(message) {
    throw new HttpsError("invalid-argument", message);
}

function normalizeCustomer(customer) {
    if (!customer || typeof customer !== "object" || Array.isArray(customer)) {
        invalidArgument("Complete customer information is required.");
    }

    const limits = { fullName: 100, email: 254, phone: 30, city: 100, address: 500 };
    const normalized = {};
    for (const [field, maxLength] of Object.entries(limits)) {
        const value = customer[field];
        if (typeof value !== "string") invalidArgument("Complete customer information is required.");
        const trimmed = value.trim();
        if (!trimmed || trimmed.length > maxLength || /[\u0000-\u001f\u007f]/.test(trimmed)) {
            invalidArgument(`Invalid customer ${field}.`);
        }
        normalized[field] = trimmed;
    }

    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(normalized.email)) {
        invalidArgument("Invalid customer email.");
    }
    if (!/^[+0-9(). -]{7,30}$/.test(normalized.phone)) {
        invalidArgument("Invalid customer phone.");
    }
    return normalized;
}

function normalizeItems(items) {
    if (!Array.isArray(items) || items.length === 0 || items.length > 30) {
        invalidArgument("Invalid cart items.");
    }

    const variants = new Map();
    const productQuantities = new Map();
    for (const item of items) {
        if (!item || typeof item !== "object" || Array.isArray(item)
            || typeof item.productId !== "string" || !/^[A-Za-z0-9_-]{1,128}$/.test(item.productId)
            || typeof item.size !== "string" || item.size.length < 1 || item.size.length > 64
            || typeof item.color !== "string" || item.color.length < 1 || item.color.length > 64
            || !Number.isInteger(item.quantity) || item.quantity < 1 || item.quantity > maxQuantityPerProduct) {
            invalidArgument("Invalid cart item.");
        }

        const productQuantity = (productQuantities.get(item.productId) || 0) + item.quantity;
        if (productQuantity > maxQuantityPerProduct) {
            invalidArgument("The total quantity for a product cannot exceed 20.");
        }
        productQuantities.set(item.productId, productQuantity);

        const key = JSON.stringify([item.productId, item.size, item.color]);
        const existing = variants.get(key);
        if (existing) {
            existing.quantity += item.quantity;
        } else {
            variants.set(key, {
                productId: item.productId,
                size: item.size,
                color: item.color,
                quantity: item.quantity
            });
        }
    }

    return {
        items: [...variants.values()],
        productQuantities,
        fingerprintItems: [...variants.values()].sort((a, b) =>
            a.productId.localeCompare(b.productId)
            || a.size.localeCompare(b.size)
            || a.color.localeCompare(b.color))
    };
}

function fingerprintOrder(customer, items, paymentMethod) {
    const canonical = JSON.stringify({ customer, items, paymentMethod });
    return createHash("sha256").update(canonical).digest("hex");
}

async function createOrderHandler(request) {
    if (!request.data || typeof request.data !== "object" || Array.isArray(request.data)) {
        invalidArgument("Order data is required.");
    }

    const customer = normalizeCustomer(request.data.customer);
    const { items, productQuantities, fingerprintItems } = normalizeItems(request.data.items);
    const { paymentMethod, idempotencyKey } = request.data;
    if (paymentMethod !== "Cash on Delivery") {
        invalidArgument("Unsupported payment method.");
    }
    if (typeof idempotencyKey !== "string" || !/^[a-zA-Z0-9-]{16,80}$/.test(idempotencyKey)) {
        invalidArgument("Invalid idempotency key.");
    }

    const customerId = request.auth?.uid || null;
    const fingerprint = fingerprintOrder(customer, fingerprintItems, paymentMethod);

    return db.runTransaction(async (transaction) => {
        const idempotencyRef = db.collection("idempotency").doc(idempotencyKey);
        const existing = await transaction.get(idempotencyRef);
        if (existing.exists) {
            const record = existing.data();
            if (record.customerId !== customerId || record.fingerprint !== fingerprint) {
                throw new HttpsError("already-exists", "This order request key has already been used.");
            }
            return { orderId: record.orderId };
        }

        const productIds = [...productQuantities.keys()];
        const productRefs = productIds.map((productId) => db.collection("products").doc(productId));
        const productSnapshots = await Promise.all(productRefs.map((ref) => transaction.get(ref)));
        const products = new Map();

        for (let index = 0; index < productIds.length; index++) {
            const productSnap = productSnapshots[index];
            if (!productSnap.exists) throw new HttpsError("not-found", "A product is no longer available.");

            const product = productSnap.data();
            const productId = productIds[index];
            const quantity = productQuantities.get(productId);
            if (product.status !== "active") {
                throw new HttpsError("failed-precondition", "A product is unavailable.");
            }
            if (!Array.isArray(product.sizes) || !Array.isArray(product.colors)) {
                throw new HttpsError("failed-precondition", "A product has invalid options.");
            }
            if (!Number.isSafeInteger(product.stock) || product.stock < quantity) {
                throw new HttpsError("failed-precondition", `${product.name || "A product"} has insufficient stock.`);
            }

            const price = product.discountPrice;
            if (!Number.isSafeInteger(product.price) || product.price < 1
                || !Number.isSafeInteger(price) || price < 1 || price > product.price) {
                throw new HttpsError("failed-precondition", "A product has an invalid price.");
            }
            products.set(productId, { product, price, ref: productRefs[index] });
        }

        const normalizedItems = [];
        let subtotal = 0;
        for (const item of items) {
            const { product, price } = products.get(item.productId);
            if (!product.sizes.includes(item.size) || !product.colors.includes(item.color)) {
                throw new HttpsError("failed-precondition", "Selected size or color is unavailable.");
            }

            const lineTotal = price * item.quantity;
            if (!Number.isSafeInteger(lineTotal) || !Number.isSafeInteger(subtotal + lineTotal)) {
                throw new HttpsError("failed-precondition", "The order total is invalid.");
            }
            subtotal += lineTotal;
            normalizedItems.push({
                productId: item.productId,
                name: product.name,
                image: product.image,
                size: item.size,
                color: item.color,
                quantity: item.quantity,
                unitPrice: price,
                lineTotal
            });
        }

        const shipping = subtotal >= 5000 ? 0 : 250;
        const finalTotal = subtotal + shipping;
        if (!Number.isSafeInteger(finalTotal)) {
            throw new HttpsError("failed-precondition", "The order total is invalid.");
        }

        const orderRef = db.collection("orders").doc();
        const orderId = `GZ-${orderRef.id.slice(-8).toUpperCase()}`;
        for (const [productId, quantity] of productQuantities) {
            const { product, ref } = products.get(productId);
            transaction.update(ref, { stock: product.stock - quantity });
        }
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
        transaction.set(idempotencyRef, {
            orderId,
            orderRef: orderRef.id,
            customerId,
            fingerprint,
            createdAt: FieldValue.serverTimestamp()
        });

        return { orderId };
    });
}

exports.createOrder = onCall({ region: "us-central1" }, async (request) => {
    try {
        return await createOrderHandler(request);
    } catch (error) {
        if (error.code !== "invalid-argument") {
            logger.error("Order creation failed.", {
                errorCode: typeof error.code === "string" ? error.code : "internal"
            });
        }
        throw error;
    }
});

exports.subscribeNewsletter = onCall({ region: "us-central1" }, async (request) => {
    try {
        const data = request.data;
        if (!data || typeof data !== "object" || Array.isArray(data)) {
            invalidArgument("A valid email address is required.");
        }
        if (typeof data.website === "string" && data.website.trim()) {
            invalidArgument("Unable to process this subscription.");
        }

        const email = typeof data.email === "string" ? data.email.trim().toLowerCase() : "";
        if (email.length > 254 || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
            invalidArgument("Enter a valid email address.");
        }

        const requestIp = request.rawRequest?.ip || request.rawRequest?.socket?.remoteAddress;
        const ipAddress = requestIp || (process.env.FUNCTIONS_EMULATOR === "true" ? "local-emulator" : undefined);
        if (typeof ipAddress !== "string" || !ipAddress) {
            throw new HttpsError("unavailable", "Newsletter signup is temporarily unavailable.");
        }

        const emailHash = hashValue(email);
        const ipHash = hashValue(ipAddress);
        const subscriptionRef = db.collection("newsletterSubscriptions").doc(emailHash);
        const rateLimitRef = db.collection("newsletterRateLimits").doc(ipHash);

        const result = await db.runTransaction(async (transaction) => {
            const [subscription, rateLimit] = await Promise.all([
                transaction.get(subscriptionRef),
                transaction.get(rateLimitRef)
            ]);
            const now = Date.now();
            const previous = rateLimit.exists ? rateLimit.data() : {};
            const windowStartedAt = Number(previous.windowStartedAt);
            const withinWindow = Number.isFinite(windowStartedAt) && now - windowStartedAt < newsletterWindowMs;
            const start = withinWindow ? windowStartedAt : now;
            const attempts = withinWindow ? Number(previous.attempts || 0) : 0;

            if (attempts >= newsletterMaxAttemptsPerWindow) {
                throw new HttpsError("resource-exhausted", "Too many signup attempts. Please try again later.");
            }

            transaction.set(rateLimitRef, {
                attempts: attempts + 1,
                windowStartedAt: start,
                expiresAt: Timestamp.fromMillis(start + 24 * newsletterWindowMs)
            });

            if (subscription.exists) return { alreadySubscribed: true };

            transaction.create(subscriptionRef, {
                email,
                subscribedAt: FieldValue.serverTimestamp(),
                source: "website"
            });
            return { alreadySubscribed: false };
        });

        return result;
    } catch (error) {
        if (error.code !== "invalid-argument" && error.code !== "resource-exhausted") {
            logger.error("Newsletter subscription failed.", {
                errorCode: typeof error.code === "string" ? error.code : "internal"
            });
        }
        throw error;
    }
});

exports.updateOrderStatus = onCall({ region: "us-central1" }, async (request) => {
    if (request.auth?.token?.admin !== true) {
        throw new HttpsError("permission-denied", "Administrator access required.");
    }
    const { orderId, status } = request.data || {};
    if (typeof orderId !== "string" || !/^[A-Za-z0-9_-]{1,128}$/.test(orderId)
        || !validStatuses.has(status)) {
        invalidArgument("Invalid order update.");
    }

    const orderRef = db.collection("orders").doc(orderId);
    await db.runTransaction(async (transaction) => {
        const order = await transaction.get(orderRef);
        if (!order.exists) throw new HttpsError("not-found", "Order not found.");
        transaction.update(orderRef, { status });
    });
    return { success: true };
});
