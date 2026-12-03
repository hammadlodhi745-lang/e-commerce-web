const assert = require("node:assert/strict");
const { spawnSync } = require("node:child_process");
const { readFileSync } = require("node:fs");
const path = require("node:path");
const test = require("node:test");
const {
    initializeTestEnvironment,
    assertFails,
    assertSucceeds
} = require("@firebase/rules-unit-testing");
const {
    collection,
    doc,
    getDoc,
    getDocs,
    query,
    serverTimestamp,
    setDoc,
    updateDoc,
    where
} = require("firebase/firestore");
const { getBytes, ref, uploadString } = require("firebase/storage");
const { getFirestore } = require(require.resolve("firebase-admin/firestore", {
    paths: [path.join(__dirname, "..", "functions")]
}));
const { createOrder, updateOrderStatus } = require("../functions/index.js");
const { subscribeNewsletter } = require("../functions/index.js");
const firebaseEnvironmentTools = import("../firebase-environment.mjs");

const projectId = "demo-genz-security";
const customer = {
    fullName: "Test Customer",
    email: "customer@example.com",
    phone: "+92 300 1234567",
    city: "Lahore",
    address: "10 Test Street"
};
const item = {
    productId: "GZS-TEST",
    size: "M",
    color: "Black",
    quantity: 1
};

let environment;
let adminDb;

test.before(async () => {
    environment = await initializeTestEnvironment({
        projectId,
        firestore: {
            rules: readFileSync(path.join(__dirname, "..", "firestore.rules"), "utf8")
        },
        storage: {
            rules: readFileSync(path.join(__dirname, "..", "storage.rules"), "utf8")
        }
    });
    adminDb = getFirestore();
});

test.after(async () => {
    if (environment) await environment.cleanup();
});

test.beforeEach(async () => {
    await environment.clearFirestore();
    await environment.clearStorage();
});

async function seedProduct(overrides = {}) {
    await environment.withSecurityRulesDisabled(async (context) => {
        await setDoc(doc(context.firestore(), "products", item.productId), {
            name: "Test Product",
            image: "/test.jpg",
            status: "active",
            sizes: ["M", "L"],
            colors: ["Black", "Blue"],
            stock: 10,
            price: 1500,
            discountPrice: 1000,
            ...overrides
        });
    });
}

function orderRequest(overrides = {}) {
    return {
        data: {
            items: [item],
            customer,
            paymentMethod: "Cash on Delivery",
            idempotencyKey: "test-order-key-0001",
            ...overrides
        },
        auth: { uid: "customer-one", token: {} }
    };
}

test("Firestore protects customer profiles, private orders, and admin-only product writes", async () => {
    const owner = environment.authenticatedContext("customer-one");
    const otherCustomer = environment.authenticatedContext("customer-two");
    const admin = environment.authenticatedContext("admin-user", { admin: true });
    const anonymous = environment.unauthenticatedContext();

    await environment.withSecurityRulesDisabled(async (context) => {
        const firestore = context.firestore();
        await setDoc(doc(firestore, "products", "public-product"), { name: "Public Product" });
        await setDoc(doc(firestore, "users", "customer-one"), {
            uid: "customer-one",
            fullName: "Customer One",
            email: "one@example.com",
            role: "customer",
            createdAt: new Date()
        });
        await setDoc(doc(firestore, "orders", "owner-order"), { customerId: "customer-one" });
        await setDoc(doc(firestore, "orders", "other-order"), { customerId: "customer-two" });
    });

    await assertSucceeds(getDoc(doc(anonymous.firestore(), "products", "public-product")));
    await assertFails(setDoc(doc(owner.firestore(), "products", "new-product"), { name: "No" }));
    await assertSucceeds(setDoc(doc(admin.firestore(), "products", "admin-product"), { name: "Allowed" }));

    await assertSucceeds(getDoc(doc(owner.firestore(), "users", "customer-one")));
    await assertFails(getDoc(doc(owner.firestore(), "users", "customer-two")));
    await assertFails(updateDoc(doc(owner.firestore(), "users", "customer-one"), { role: "admin" }));
    await assertFails(updateDoc(doc(owner.firestore(), "users", "customer-one"), { admin: true }));
    await assertSucceeds(updateDoc(doc(owner.firestore(), "users", "customer-one"), { fullName: "Updated" }));

    await assertSucceeds(getDoc(doc(owner.firestore(), "orders", "owner-order")));
    await assertFails(getDoc(doc(owner.firestore(), "orders", "other-order")));
    await assertFails(getDocs(collection(owner.firestore(), "orders")));
    await assertSucceeds(getDocs(query(
        collection(owner.firestore(), "orders"),
        where("customerId", "==", "customer-one")
    )));
    await assertSucceeds(getDocs(collection(admin.firestore(), "orders")));
    await assertFails(setDoc(doc(admin.firestore(), "orders", "client-write"), { status: "Pending" }));
    await assertFails(getDoc(doc(anonymous.firestore(), "orders", "owner-order")));
});

test("Firestore profile creation rejects forged admin claims and permits normal signup", async () => {
    const owner = environment.authenticatedContext("new-customer");
    const firestore = owner.firestore();
    const profile = {
        uid: "new-customer",
        fullName: "New Customer",
        email: "new@example.com",
        role: "customer",
        createdAt: serverTimestamp()
    };

    await assertSucceeds(setDoc(doc(firestore, "users", "new-customer"), profile));
    await assertFails(setDoc(doc(firestore, "users", "forged"), { ...profile, role: "admin", uid: "forged" }));
});

test("Storage allows public product reads and verified-admin uploads only", async () => {
    const adminStorage = environment.authenticatedContext("admin-user", { admin: true }).storage();
    const customerStorage = environment.authenticatedContext("customer-one").storage();
    const publicStorage = environment.unauthenticatedContext().storage();

    await assertFails(uploadString(ref(customerStorage, "products/customer-upload.txt"), "not allowed"));
    await assertSucceeds(uploadString(ref(adminStorage, "products/admin-upload.txt"), "product image"));
    const downloaded = await assertSucceeds(getBytes(ref(publicStorage, "products/admin-upload.txt")));
    assert.equal(new TextDecoder().decode(downloaded), "product image");
});

test("createOrder totals use server prices and repeated variants decrement stock once", async () => {
    await seedProduct({ stock: 8, discountPrice: 1200 });
    const result = await createOrder.run(orderRequest({
        items: [
            { ...item, quantity: 2, price: 1, unitPrice: 1 },
            { ...item, quantity: 3, price: 1, unitPrice: 1 }
        ]
    }));

    assert.match(result.orderId, /^GZ-[A-Z0-9]+$/);
    const product = await adminDb.collection("products").doc(item.productId).get();
    assert.equal(product.data().stock, 3);
    const orders = await adminDb.collection("orders").get();
    assert.equal(orders.size, 1);
    assert.equal(orders.docs[0].data().items.length, 1);
    assert.equal(orders.docs[0].data().items[0].quantity, 5);
    assert.equal(orders.docs[0].data().subtotal, 6000);
    assert.equal(orders.docs[0].data().shipping, 0);
    assert.equal(orders.docs[0].data().finalTotal, 6000);
});

test("createOrder rejects aggregate quantities beyond stock without decrementing it", async () => {
    await seedProduct({ stock: 10 });

    await assert.rejects(createOrder.run(orderRequest({
        items: [
            { ...item, quantity: 6 },
            { ...item, quantity: 6 }
        ]
    })), (error) => error.code === "failed-precondition");

    const product = await adminDb.collection("products").doc(item.productId).get();
    assert.equal(product.data().stock, 10);
    assert.equal((await adminDb.collection("orders").get()).size, 0);
});

test("createOrder validates input and protects price, quantity, and stock", async () => {
    await seedProduct({ stock: 2, discountPrice: 1000.5 });
    await assert.rejects(createOrder.run(orderRequest()), (error) => error.code === "failed-precondition");
    await seedProduct({ stock: 2, price: 900, discountPrice: 1000 });
    await assert.rejects(createOrder.run(orderRequest({
        idempotencyKey: "test-invalid-price-001"
    })), (error) => error.code === "failed-precondition");
    await seedProduct({ stock: 2, discountPrice: 1000 });
    await assert.rejects(createOrder.run(orderRequest({
        items: [{ ...item, quantity: 0 }],
        idempotencyKey: "test-invalid-quantity-1"
    })), (error) => error.code === "invalid-argument");
    await assert.rejects(createOrder.run(orderRequest({
        items: [{ ...item, quantity: 3 }],
        idempotencyKey: "test-insufficient-stock-1"
    })), (error) => error.code === "failed-precondition");
    await assert.rejects(createOrder.run(orderRequest({
        customer: { ...customer, fullName: "x".repeat(101) },
        idempotencyKey: "test-invalid-customer-1"
    })), (error) => error.code === "invalid-argument");
});

test("createOrder is idempotent for the same customer and payload only", async () => {
    await seedProduct({ stock: 5 });
    const request = orderRequest({ items: [{ ...item, quantity: 2 }] });
    const [first, replay] = await Promise.all([
        createOrder.run(request),
        createOrder.run(request)
    ]);
    assert.equal(replay.orderId, first.orderId);
    assert.equal((await adminDb.collection("products").doc(item.productId).get()).data().stock, 3);
    assert.equal((await adminDb.collection("orders").get()).size, 1);

    await assert.rejects(createOrder.run(orderRequest({
        items: [{ ...item, quantity: 1 }]
    })), (error) => error.code === "already-exists");
    await assert.rejects(createOrder.run({
        ...request,
        auth: { uid: "customer-two", token: {} }
    }), (error) => error.code === "already-exists");
});

test("guest checkout creates an order that remains private to admins", async () => {
    await seedProduct({ stock: 2 });
    const request = orderRequest();
    request.auth = null;
    const result = await createOrder.run(request);
    const order = await adminDb.collection("orders").where("orderId", "==", result.orderId).get();
    assert.equal(order.size, 1);
    assert.equal(order.docs[0].data().customerId, null);

    await assertFails(getDoc(doc(
        environment.unauthenticatedContext().firestore(),
        "orders",
        order.docs[0].id
    )));
    await assertSucceeds(getDoc(doc(
        environment.authenticatedContext("admin-user", { admin: true }).firestore(),
        "orders",
        order.docs[0].id
    )));
});

test("only verified admins can change order status through the callable", async () => {
    await environment.withSecurityRulesDisabled(async (context) => {
        await setDoc(doc(context.firestore(), "orders", "private-order"), {
            customerId: "customer-one",
            status: "Pending"
        });
    });

    await assert.rejects(updateOrderStatus.run({
        data: { orderId: "private-order", status: "Delivered" },
        auth: { uid: "customer-one", token: {} }
    }), (error) => error.code === "permission-denied");
    await assert.rejects(updateOrderStatus.run({
        data: { orderId: "private-order", status: "Invalid" },
        auth: { uid: "admin-user", token: { admin: true } }
    }), (error) => error.code === "invalid-argument");
    await assertSucceeds(updateOrderStatus.run({
        data: { orderId: "private-order", status: "Delivered" },
        auth: { uid: "admin-user", token: { admin: true } }
    }));

    const order = await adminDb.collection("orders").doc("private-order").get();
    assert.equal(order.data().status, "Delivered");
});

test("newsletter subscriptions normalize emails and prevent duplicates", async () => {
    const request = {
        data: { email: "  Shopper@Example.com  ", website: "" },
        rawRequest: { ip: "198.51.100.10" }
    };
    const first = await subscribeNewsletter.run(request);
    const duplicate = await subscribeNewsletter.run({
        ...request,
        data: { email: "shopper@example.com", website: "" }
    });

    assert.deepEqual(first, { alreadySubscribed: false });
    assert.deepEqual(duplicate, { alreadySubscribed: true });
    const subscriptions = await adminDb.collection("newsletterSubscriptions").get();
    assert.equal(subscriptions.size, 1);
    assert.equal(subscriptions.docs[0].data().email, "shopper@example.com");
    const customerContext = environment.authenticatedContext("customer-one");
    await assertFails(getDocs(collection(customerContext.firestore(), "newsletterSubscriptions")));
    await assertFails(setDoc(doc(customerContext.firestore(), "newsletterSubscriptions", "forged"), {
        email: "attacker@example.com"
    }));
});

test("newsletter rejects invalid emails and rate-limits repeated signup attempts", async () => {
    await assert.rejects(subscribeNewsletter.run({
        data: { email: "not-an-email", website: "" },
        rawRequest: { ip: "198.51.100.11" }
    }), (error) => error.code === "invalid-argument");
    await assert.rejects(subscribeNewsletter.run({
        data: { email: "shopper@example.com", website: "bot-filled" },
        rawRequest: { ip: "198.51.100.11" }
    }), (error) => error.code === "invalid-argument");

    for (let attempt = 0; attempt < 5; attempt++) {
        await subscribeNewsletter.run({
            data: { email: `shopper${attempt}@example.com`, website: "" },
            rawRequest: { ip: "198.51.100.12" }
        });
    }
    await assert.rejects(subscribeNewsletter.run({
        data: { email: "shopper6@example.com", website: "" },
        rawRequest: { ip: "198.51.100.12" }
    }), (error) => error.code === "resource-exhausted");
});

test("the deployment entry point requires an allowlisted project and explicit confirmation", () => {
    const deployScript = path.join(__dirname, "..", "scripts", "deploy.js");
    const blockedProject = spawnSync(process.execPath, [deployScript], {
        encoding: "utf8",
        env: {
            ...process.env,
            FIREBASE_DEPLOY_PROJECT: "unexpected-project",
            CONFIRM_FIREBASE_DEPLOY: "YES"
        }
    });
    assert.equal(blockedProject.status, 1);
    assert.match(blockedProject.stderr, /allowlisted Firebase project/);

    const missingConfirmation = spawnSync(process.execPath, [deployScript], {
        encoding: "utf8",
        env: { ...process.env, FIREBASE_DEPLOY_PROJECT: "my-gen-z-store", CONFIRM_FIREBASE_DEPLOY: "" }
    });
    assert.equal(missingConfirmation.status, 1);
    assert.match(missingConfirmation.stderr, /CONFIRM_FIREBASE_DEPLOY=YES/);

    const projectOverride = spawnSync(process.execPath, [deployScript, "--project=unexpected-project"], {
        encoding: "utf8",
        env: { ...process.env, FIREBASE_DEPLOY_PROJECT: "my-gen-z-store", CONFIRM_FIREBASE_DEPLOY: "YES" }
    });
    assert.equal(projectOverride.status, 1);
    assert.match(projectOverride.stderr, /project is fixed by the deploy allowlist/);
});

test("Netlify previews require a separate non-production Firebase configuration", async () => {
    const { resolveNetlifyFirebaseConfig } = await firebaseEnvironmentTools;
    const missingConfig = resolveNetlifyFirebaseConfig({ CONTEXT: "deploy-preview" });
    assert.deepEqual(missingConfig, { environment: "preview-unconfigured" });

    const productionProjectConfig = resolveNetlifyFirebaseConfig({
        CONTEXT: "branch-deploy",
        FIREBASE_STAGING_API_KEY: "staging-key",
        FIREBASE_STAGING_AUTH_DOMAIN: "staging.example.firebaseapp.com",
        FIREBASE_STAGING_PROJECT_ID: "my-gen-z-store",
        FIREBASE_STAGING_STORAGE_BUCKET: "staging-bucket",
        FIREBASE_STAGING_MESSAGING_SENDER_ID: "123",
        FIREBASE_STAGING_APP_ID: "1:123:web:abc"
    });
    assert.deepEqual(productionProjectConfig, { environment: "preview-unconfigured" });

    const productionApiKeyConfig = resolveNetlifyFirebaseConfig({
        CONTEXT: "deploy-preview",
        FIREBASE_STAGING_API_KEY: "AIzaSyA6qk3rk-XTW5dZ9Reutiazfdqiw55OM3k",
        FIREBASE_STAGING_AUTH_DOMAIN: "staging.example.firebaseapp.com",
        FIREBASE_STAGING_PROJECT_ID: "client-supplied-staging-project",
        FIREBASE_STAGING_STORAGE_BUCKET: "staging-bucket",
        FIREBASE_STAGING_MESSAGING_SENDER_ID: "123",
        FIREBASE_STAGING_APP_ID: "1:123:web:abc"
    });
    assert.deepEqual(productionApiKeyConfig, { environment: "preview-unconfigured" });

    const stagingConfig = resolveNetlifyFirebaseConfig({
        CONTEXT: "deploy-preview",
        FIREBASE_STAGING_API_KEY: "staging-key",
        FIREBASE_STAGING_AUTH_DOMAIN: "staging.example.firebaseapp.com",
        FIREBASE_STAGING_PROJECT_ID: "client-supplied-staging-project",
        FIREBASE_STAGING_STORAGE_BUCKET: "staging-bucket",
        FIREBASE_STAGING_MESSAGING_SENDER_ID: "123",
        FIREBASE_STAGING_APP_ID: "1:123:web:abc"
    });
    assert.equal(stagingConfig.environment, "staging");
    assert.equal(stagingConfig.firebaseConfig.projectId, "client-supplied-staging-project");

    const { resolveClientFirebaseConfiguration } = await firebaseEnvironmentTools;
    const productionConfig = { projectId: "my-gen-z-store", apiKey: "production-key" };
    const stagingClient = resolveClientFirebaseConfiguration({
        hostname: "deploy-preview-123--store.netlify.app",
        runtimeConfig: stagingConfig,
        productionConfig,
        localConfig: { projectId: "demo-genz-security" },
        disabledConfig: { projectId: "demo-genz-security" }
    });
    assert.equal(stagingClient.environment, "staging");
    assert.equal(stagingClient.projectId, "client-supplied-staging-project");
    assert.equal(stagingClient.writesEnabled, true);
});

test("missing staging configuration fails closed and disables writes without production fallback", async () => {
    const { assertFirebaseWritesEnabled, resolveClientFirebaseConfiguration } =
        await firebaseEnvironmentTools;
    const productionConfig = { projectId: "my-gen-z-store", apiKey: "production-key" };
    const disabledConfig = { projectId: "demo-genz-security", apiKey: "disabled-preview" };
    const preview = resolveClientFirebaseConfiguration({
        hostname: "deploy-preview-123--store.netlify.app",
        runtimeConfig: { environment: "preview-unconfigured" },
        productionConfig,
        localConfig: { projectId: "demo-genz-security" },
        disabledConfig
    });

    assert.equal(preview.environment, "preview-unconfigured");
    assert.equal(preview.projectId, disabledConfig.projectId);
    assert.equal(preview.writesEnabled, false);
    assert.notEqual(preview.firebaseConfig.projectId, productionConfig.projectId);
    assert.throws(() => assertFirebaseWritesEnabled(preview.writesEnabled), {
        code: "firebase/writes-disabled"
    });

    const productionIdInStagingConfig = resolveClientFirebaseConfiguration({
        hostname: "deploy-preview-123--store.netlify.app",
        runtimeConfig: {
            environment: "staging",
            firebaseConfig: {
                apiKey: "production-key",
                authDomain: "my-gen-z-store.firebaseapp.com",
                projectId: "my-gen-z-store",
                storageBucket: "production-bucket",
                messagingSenderId: "123",
                appId: "1:123:web:abc"
            }
        },
        productionConfig,
        localConfig: { projectId: "demo-genz-security" },
        disabledConfig
    });
    assert.equal(productionIdInStagingConfig.writesEnabled, false);
    assert.notEqual(productionIdInStagingConfig.firebaseConfig.projectId, productionConfig.projectId);

    const productionRuntimeInPreview = resolveClientFirebaseConfiguration({
        hostname: "deploy-preview-123--store.netlify.app",
        runtimeConfig: { environment: "production", projectId: "my-gen-z-store" },
        productionConfig: { ...productionConfig, authDomain: "production-auth" },
        localConfig: { projectId: "demo-genz-security" },
        disabledConfig
    });
    assert.equal(productionRuntimeInPreview.environment, "preview-unconfigured");
    assert.equal(productionRuntimeInPreview.writesEnabled, false);
    assert.equal(productionRuntimeInPreview.firebaseConfig.projectId, disabledConfig.projectId);
});

test("local development continues to select the demo Firebase emulators", async () => {
    const { resolveClientFirebaseConfiguration } = await firebaseEnvironmentTools;
    const localConfig = { projectId: "demo-genz-security", apiKey: "local-key" };
    const selected = resolveClientFirebaseConfiguration({
        hostname: "localhost",
        runtimeConfig: { environment: "production", projectId: "my-gen-z-store" },
        productionConfig: { projectId: "my-gen-z-store" },
        localConfig,
        disabledConfig: { projectId: "disabled" }
    });

    assert.equal(selected.environment, "local-emulator");
    assert.equal(selected.projectId, "demo-genz-security");
    assert.equal(selected.writesEnabled, true);
    assert.equal(selected.connectEmulators, true);
    assert.equal(selected.firebaseConfig, localConfig);
});

test("production Netlify builds keep the existing production project selection", async () => {
    const { resolveNetlifyFirebaseConfig } = await firebaseEnvironmentTools;
    assert.deepEqual(resolveNetlifyFirebaseConfig({ CONTEXT: "production" }), {
        environment: "production",
        projectId: "my-gen-z-store"
    });
});

test("browser write handlers enforce the shared Firebase environment guard", () => {
    for (const file of ["checkout.js", "newsletter.js", "admin.js", "auth.js"]) {
        const source = readFileSync(path.join(__dirname, "..", file), "utf8");
        assert.match(source, /assertFirebaseWriteAccess/);
    }
});
