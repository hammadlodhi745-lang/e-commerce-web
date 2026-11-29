import { auth, functions } from "./firebase-config.js";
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
        try {
            const createOrder = httpsCallable(functions, "createOrder");
            const result = await createOrder({
                items: cart.map((item) => ({
                    productId: item.productId,
                    size: item.size,
                    color: item.color,
                    quantity: item.quantity
                })),
                customer,
                paymentMethod: "Cash on Delivery",
                idempotencyKey: sessionStorage.getItem("gzs_order_key") || crypto.randomUUID()
            });
            sessionStorage.setItem("gzs_order_key", result.data.idempotencyKey);
            saveCart([]);
            document.querySelector("#checkoutLayout").innerHTML = `<div class="confirmation"><p class="eyebrow">Order confirmed</p><h2>Thank you, ${customer.fullName}.</h2><p>Order ID: <strong>${result.data.orderId}</strong></p><br><p>Status: Pending</p><br><a class="primary-button" href="./account.html">Track order</a></div>`;
        } catch (requestError) {
            error.textContent = requestError.message || "Could not place the order. Please try again.";
            button.disabled = false;
            button.textContent = "Place order";
        }
    });
}
