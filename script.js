const formatPKR = (value) => `Rs. ${Number(value).toLocaleString("en-PK")}`;

const getCart = () => {
    try {
        const cart = JSON.parse(localStorage.getItem("gzs_cart") || "[]");
        return Array.isArray(cart) ? cart.filter((item) =>
            item && typeof item.key === "string" && typeof item.productId === "string"
            && Number.isInteger(item.quantity) && item.quantity > 0)
            .map((item) => ({ ...item, quantity: Math.min(item.quantity, 20) })) : [];
    } catch (error) {
        console.error("Could not read the shopping bag:", error);
        return [];
    }
};

const saveCart = (cart) => {
    try {
        localStorage.setItem("gzs_cart", JSON.stringify(cart));
        updateBagCount();
        return true;
    } catch (error) {
        console.error("Could not save the shopping bag:", error);
        notify("Your bag could not be saved. Check your browser storage and try again.", "error");
        return false;
    }
};

const updateBagCount = () => {
    const count = getCart().reduce((sum, item) => sum + Number(item.quantity || 0), 0);
    document.querySelectorAll("#bagCount").forEach((element) => element.textContent = count);
};

const notify = (message, type = "success") => {
    let toast = document.querySelector("#storeToast");
    if (!toast) {
        toast = document.createElement("div");
        toast.id = "storeToast";
        toast.className = "store-toast";
        toast.setAttribute("role", "status");
        toast.setAttribute("aria-live", "polite");
        document.body.append(toast);
    }
    toast.textContent = message;
    toast.dataset.type = type;
    toast.classList.add("visible");
    clearTimeout(notify.timeout);
    notify.timeout = setTimeout(() => toast.classList.remove("visible"), 3000);
};

const escapeHTML = (value) => String(value ?? "").replace(/[&<>"']/g, (character) => ({
    "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;"
})[character]);

const productCard = (product) => `
    <article class="product-card">
        <div class="product-image">
            <a class="product-link" href="./product.html?id=${encodeURIComponent(product.id)}" aria-label="View ${escapeHTML(product.name)}">
                <img src="${escapeHTML(product.image)}" alt="${escapeHTML(product.name)}" loading="lazy">
            </a>
            <div class="product-badges">
                ${product.newArrival ? '<span class="tag tag-new">NEW</span>' : ""}
                ${product.featured ? '<span class="tag tag-best">BEST SELLER</span>' : ""}
                ${Number(product.discountPrice) < Number(product.price) ? `<span class="tag tag-sale">${Math.round((1 - Number(product.discountPrice) / Number(product.price)) * 100)}% OFF</span>` : ""}
            </div>
        </div>
        <div class="product-info">
            <div class="product-info-heading">
                <h3>${escapeHTML(product.name)}</h3>
                <div class="price">${Number(product.discountPrice) < Number(product.price) ? `<span class="old-price">${formatPKR(product.price)}</span>` : ""}${formatPKR(product.discountPrice)}</div>
            </div>
            <p class="product-meta">${escapeHTML(product.category)} · ${Number(product.stock) > 0 ? "In stock" : "Out of stock"}</p>
            <p class="product-sizes">Sizes: ${escapeHTML((product.sizes || []).join(" · ") || "Check details")}</p>
            <div class="product-card-actions">
                <button class="quick-add-toggle" type="button" data-quick-add="${escapeHTML(product.id)}" aria-expanded="false" ${Number(product.stock) < 1 ? "disabled" : ""}>${Number(product.stock) > 0 ? "Quick add" : "Sold out"}</button>
                <a class="details-button" href="./product.html?id=${encodeURIComponent(product.id)}">View details</a>
            </div>
            <div class="quick-add-panel" data-quick-panel="${escapeHTML(product.id)}" hidden>
                <label>Size
                    <select data-card-size required aria-label="Choose size for ${escapeHTML(product.name)}">
                        <option value="">Select size</option>
                        ${(product.sizes || []).map((size) => `<option value="${escapeHTML(size)}">${escapeHTML(size)}</option>`).join("")}
                    </select>
                </label>
                <label>Color
                    <select data-card-color required aria-label="Choose color for ${escapeHTML(product.name)}">
                        <option value="">Select color</option>
                        ${(product.colors || []).map((color) => `<option value="${escapeHTML(color)}">${escapeHTML(color)}</option>`).join("")}
                    </select>
                </label>
                <button class="quick-add-submit" type="button" data-add="${escapeHTML(product.id)}">Add to bag</button>
            </div>
        </div>
    </article>`;

document.querySelectorAll(".menu-toggle").forEach((toggle) => {
    toggle.addEventListener("click", () => {
        const links = document.querySelector(".nav-links");
        const open = links.classList.toggle("open");
        toggle.setAttribute("aria-expanded", open);
    });
});

const addToCart = (productId, size = null, color = null, quantity = 1) => {
    const product = window.GenZCatalog?.find((item) => item.id === productId && item.status === "active");
    if (!product) {
        notify("This product is no longer available.", "error");
        return false;
    }
    if (Number(product.stock) < 1) {
        notify("This product is out of stock.", "error");
        return false;
    }
    if (!(product.sizes || []).includes(size) || !(product.colors || []).includes(color)) {
        notify("Choose an available size and color first.", "error");
        return false;
    }
    if (!Number.isInteger(quantity) || quantity < 1) {
        notify("Choose a valid quantity.", "error");
        return false;
    }
    const cart = getCart();
    const key = `${productId}-${size}-${color}`;
    const existing = cart.find((item) => item.key === key);
    const currentQuantity = existing ? existing.quantity : 0;
    const availableQuantity = Math.min(quantity, Number(product.stock), 20);
    if (existing) existing.quantity = Math.min(currentQuantity + availableQuantity, Number(product.stock), 20);
    else cart.push({ key, productId, size, color, quantity: availableQuantity });
    if (!saveCart(cart)) return false;
    notify(`${product.name} added to your bag.`);
    return true;
};

updateBagCount();

document.addEventListener("click", (event) => {
    const target = event.target;
    if (!(target instanceof Element)) return;
    const toggleButton = target.closest("[data-quick-add]");
    if (toggleButton) {
        const panel = [...document.querySelectorAll("[data-quick-panel]")]
            .find((item) => item.dataset.quickPanel === toggleButton.dataset.quickAdd);
        if (panel) {
            const open = panel.hidden;
            panel.hidden = !open;
            toggleButton.setAttribute("aria-expanded", String(open));
            if (open) panel.querySelector("select")?.focus();
        }
        return;
    }

    const addButton = target.closest("[data-add]");
    if (addButton) {
        if (addButton.matches(".quick-add-submit")) {
            const panel = addButton.closest(".quick-add-panel");
            const size = panel.querySelector("[data-card-size]").value;
            const color = panel.querySelector("[data-card-color]").value;
            addToCart(addButton.dataset.add, size, color);
            return;
        }
        const size = document.querySelector("#sizeOptions .selected")?.dataset.value;
        const color = document.querySelector("#colorOptions .selected")?.dataset.value;
        if (addToCart(addButton.dataset.add, size, color)) {
            addButton.textContent = "Added ✓";
        }
    }
});

const newProducts = document.querySelector("#newProducts");
if (newProducts) {
    newProducts.innerHTML = window.GenZCatalog.slice(0, 8).map(productCard).join("");
}
const bestProducts = document.querySelector("#bestProducts");
if (bestProducts) {
    bestProducts.innerHTML = window.GenZCatalog.filter((product) => product.featured).slice(0, 4).map(productCard).join("");
}

window.addEventListener("gzs:catalog-ready", () => {
    if (newProducts) newProducts.innerHTML = window.GenZCatalog.slice(0, 8).map(productCard).join("");
    if (bestProducts) bestProducts.innerHTML = window.GenZCatalog.filter((product) => product.featured).slice(0, 4).map(productCard).join("");
});

window.addEventListener("storage", (event) => {
    if (event.key === "gzs_cart") updateBagCount();
});

const searchOverlay = document.querySelector("#searchOverlay");
document.querySelectorAll("[data-open-search]").forEach((button) => button.addEventListener("click", () => {
    if (!searchOverlay) return;
    searchOverlay.hidden = false;
    document.querySelector("#searchInput")?.focus();
}));
document.querySelector(".search-close")?.addEventListener("click", () => {
    if (searchOverlay) searchOverlay.hidden = true;
});
document.querySelector("#homeSearch")?.addEventListener("submit", (event) => {
    event.preventDefault();
    const term = document.querySelector("#searchInput").value.trim();
    window.location.href = `./shop.html?q=${encodeURIComponent(term)}`;
});

document.querySelector("#newsletterForm")?.addEventListener("submit", (event) => {
    event.preventDefault();
    notify("Newsletter sign-ups are not connected yet.", "error");
});
