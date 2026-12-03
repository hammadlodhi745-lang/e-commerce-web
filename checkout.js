import { auth, functions, assertFirebaseWriteAccess } from "./firebase-config.js";
import { httpsCallable } from "https://www.gstatic.com/firebasejs/13.4.0/firebase-functions.js";
import { onAuthStateChanged } from "https://www.gstatic.com/firebasejs/13.4.0/firebase-auth.js";

const cart = getCart();
if (!cart.length) {
    document.querySelector("#checkoutLayout").innerHTML = '<div class="confirmation"><h2>Your bag is empty</h2><br><a class="primary-button" href="./shop.html">Return to shop</a></div>';
} else {
    let subtotal = 0;
    cart.forEach((item) => {
        const product = window.GenZCatalog.find((entry) => entry.id === item.productId);
        if (product) subtotal += product.discountPrice * item.quantity;
    });
    const shipping = subtotal >= 5000 ? 0 : 250;
    document.querySelector("#checkoutSummary").innerHTML = `<h3>Order summary</h3><div class="summary-row"><span>Subtotal</span><strong>${formatPKR(subtotal)}</strong></div><div class="summary-row"><span>Shipping</span><strong>${shipping ? formatPKR(shipping) : "Free"}</strong></div><div class="summary-row summary-total"><span>Grand total</span><strong>${formatPKR(subtotal + shipping)}</strong></div>`;

    onAuthStateChanged(auth, (user) => {
        if (user?.email) document.querySelector('[name="email"]').value = user.email;
    });

    document.querySelector("#checkoutForm").addEventListener("submit", async (event) => {
        event.preventDefault();
        const button = document.querySelector("#placeOrder");
        const error = document.querySelector("#checkoutError");
        button.disabled = true;
        button.textContent = "Processing...";
        error.textContent = "";

        const form = new FormData(event.currentTarget);
        const customer = Object.fromEntries(form.entries());
        const orderRequest = {
            items: cart.map((item) => ({
                productId: item.productId,
                size: item.size,
                color: item.color,
                quantity: item.quantity
            })),
            customer,
            paymentMethod: "Cash on Delivery"
        };
        const fingerprint = JSON.stringify(orderRequest);
        let idempotencyKey;
        try {
            const previousRequest = JSON.parse(sessionStorage.getItem("gzs_order_key") || "null");
            if (previousRequest?.fingerprint === fingerprint
                && typeof previousRequest.key === "string"
                && /^[a-zA-Z0-9-]{16,80}$/.test(previousRequest.key)) {
                idempotencyKey = previousRequest.key;
            }
        } catch {
            // Replace invalid or legacy session data with a fresh request key.
        }
        if (!idempotencyKey) idempotencyKey = crypto.randomUUID();

        try {
            assertFirebaseWriteAccess();
            const createOrder = httpsCallable(functions, "createOrder");
            sessionStorage.setItem("gzs_order_key", JSON.stringify({ fingerprint, key: idempotencyKey }));
            const result = await createOrder({ ...orderRequest, idempotencyKey });
            sessionStorage.removeItem("gzs_order_key");
            saveCart([]);
            const layout = document.querySelector("#checkoutLayout");
            layout.innerHTML = '<div class="confirmation"><p class="eyebrow">Order confirmed</p><h2 id="confirmationName"></h2><p>Order ID: <strong id="confirmationOrderId"></strong></p><br><p>Status: Pending</p><br><a class="primary-button" href="./account.html">Track order</a></div>';
            layout.querySelector("#confirmationName").textContent = `Thank you, ${customer.fullName}.`;
            layout.querySelector("#confirmationOrderId").textContent = result.data.orderId;
        } catch (requestError) {
            console.error("[checkout] Order creation failed", {
                code: typeof requestError.code === "string" ? requestError.code : "unknown"
            });
            error.textContent = requestError.code === "firebase/writes-disabled"
                ? "Checkout is disabled until this preview is connected to its staging Firebase project."
                : requestError.code === "functions/failed-precondition"
                ? "A product's availability or price changed. Review your bag and try again."
                : "We could not place your order. Please try again or contact support.";
            button.disabled = false;
            button.textContent = "Place order";
        }
    });
}
