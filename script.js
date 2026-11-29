const formatPKR = (value) => `Rs. ${Number(value).toLocaleString("en-PK")}`;

const getCart = () => {
    try { return JSON.parse(localStorage.getItem("gzs_cart") || "[]"); }
    catch { return []; }
};

const saveCart = (cart) => {
    localStorage.setItem("gzs_cart", JSON.stringify(cart));
    updateBagCount();
};

const updateBagCount = () => {
    const count = getCart().reduce((sum, item) => sum + item.quantity, 0);
    document.querySelectorAll("#bagCount").forEach((element) => element.textContent = count);
};

const productCard = (product) => `
    <article class="product-card">
        <a class="product-link" href="./product.html?id=${encodeURIComponent(product.id)}">
            <div class="product-image">
                <img src="${product.image}" alt="${product.name}" loading="lazy">
                ${product.featured ? '<span class="tag">BEST SELLER</span>' : ''}
                <button class="quick-add" type="button" data-add="${product.id}" aria-label="Add ${product.name} to bag">Quick add</button>
            </div>
        </a>
        <div class="product-info">
            <h3>${product.name}</h3>
            <div class="price">${product.discountPrice < product.price ? `<span class="old-price">${formatPKR(product.price)}</span>` : ""}${formatPKR(product.discountPrice)}</div>
            <p>${product.category} · ${product.stock > 0 ? "In stock" : "Out of stock"}</p>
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
    const product = window.GenZCatalog?.find((item) => item.id === productId);
    if (!product || product.stock < 1) return;
    const cart = getCart();
    const selectedSize = size || product.sizes[0];
    const selectedColor = color || product.colors[0];
    const key = `${productId}-${selectedSize}-${selectedColor}`;
    const existing = cart.find((item) => item.key === key);
    if (existing) existing.quantity = Math.min(existing.quantity + quantity, product.stock);
    else cart.push({ key, productId, size: selectedSize, color: selectedColor, quantity: Math.min(quantity, product.stock) });
    saveCart(cart);
};

updateBagCount();

document.queryListener = undefined;
document.addEventListener("click", (event) => {
    const addButton = event.target.closest("[data-add]");
    if (addButton) {
        event.preventDefault();
        addToCart(addButton.dataset.add);
        addButton.textContent = "Added ✓";
        setTimeout(() => addButton.textContent = "Quick add", 900);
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

const searchOverlay = document.querySelector("#searchOverlay");
document.querySelectorAll("[data-open-search]").forEach((button) => button.addEventListener("click", () => {
    searchOverlay.hidden = false;
    document.querySelector("#searchInput").focus();
}));
document.querySelector(".search-close")?.addEventListener("click", () => searchOverlay.hidden = true);
document.querySelector("#homeSearch")?.addEventListener("submit", (event) => {
    event.preventDefault();
    const term = document.querySelector("#searchInput").value.trim();
    window.location.href = `./shop.html?q=${encodeURIComponent(term)}`;
});
