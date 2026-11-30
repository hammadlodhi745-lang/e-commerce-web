function renderCart() {
    const cart = getCart();
    const container = document.querySelector("#cartItems");
    const summary = document.querySelector("#cartSummary");
    if (!cart.length) {
        container.innerHTML = '<div class="catalog-empty"><h3>Your bag is empty</h3><p>Explore the latest streetwear collection.</p><br><a class="primary-button" href="./shop.html">Shop now</a></div>';
        summary.innerHTML = "";
        updateBagCount();
        return;
    }
    let subtotal = 0;
    container.innerHTML = cart.map((item) => {
        const product = window.GenZCatalog.find((entry) => entry.id === item.productId);
        if (!product) return "";
        subtotal += product.discountPrice * item.quantity;
        return `<article class="cart-item">
            <img src="${product.image}" alt="${product.name}">
            <div><h3>${product.name}</h3><p>${item.size} / ${item.color}</p><p>${formatPKR(product.discountPrice)} each</p>
            <div class="qty-control"><button type="button" data-minus="${item.key}" aria-label="Decrease quantity of ${product.name}">−</button><span>${item.quantity}</span><button type="button" data-plus="${item.key}" aria-label="Increase quantity of ${product.name}" ${item.quantity >= Math.min(product.stock, 20) ? "disabled" : ""}>+</button></div></div>
            <button class="remove-button" type="button" data-remove="${item.key}">Remove</button>
        </article>`;
    }).join("");

    const shipping = subtotal >= 5000 ? 0 : 250;
    summary.innerHTML = `<h3>Order summary</h3><div class="summary-row"><span>Subtotal</span><strong>${formatPKR(subtotal)}</strong></div><div class="summary-row"><span>Shipping</span><strong>${shipping === 0 ? "Free" : formatPKR(shipping)}</strong></div><div class="summary-row summary-total"><span>Grand total</span><strong>${formatPKR(subtotal + shipping)}</strong></div><a class="checkout-button" href="./checkout.html">Proceed to checkout</a>`;

    document.querySelectorAll("[data-minus]").forEach((button) => button.addEventListener("click", () => changeQuantity(button.dataset.minus, -1)));
    document.querySelectorAll("[data-plus]").forEach((button) => button.addEventListener("click", () => changeQuantity(button.dataset.plus, 1)));
    document.querySelectorAll("[data-remove]").forEach((button) => button.addEventListener("click", () => {
        saveCart(getCart().filter((item) => item.key !== button.dataset.remove));
        renderCart();
    }));
}

function changeQuantity(key, delta) {
    const cart = getCart();
    const item = cart.find((entry) => entry.key === key);
    if (!item) return;
    const product = window.GenZCatalog.find((entry) => entry.id === item.productId);
    if (!product || Number(product.stock) < 1) {
        saveCart(cart.filter((entry) => entry.key !== key));
        renderCart();
        return;
    }
    if (delta > 0 && item.quantity >= Math.min(Number(product.stock), 20)) {
        notify("You have reached the available stock limit.", "error");
        return;
    }
    item.quantity += delta;
    if (item.quantity < 1) item.quantity = 1;
    item.quantity = Math.min(item.quantity, Number(product.stock), 20);
    saveCart(cart);
    renderCart();
}

window.addEventListener("gzs:catalog-ready", renderCart);
renderCart();
