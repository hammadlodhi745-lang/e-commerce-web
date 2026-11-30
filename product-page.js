const id = new URLSearchParams(window.location.search).get("id");
const product = window.GenZCatalog.find((item) => item.id === id && item.status === "active");
const detail = document.querySelector("#productDetail");
if (!product) {
    detail.innerHTML = '<div class="catalog-empty"><h2>Product not found</h2><a class="primary-button" href="./shop.html">Back to shop</a></div>';
} else {
    const images = [...new Set([...(product.images || []), product.image].filter(Boolean))];
    const sizes = product.sizes || [];
    const colors = product.colors || [];
    const available = Number(product.stock) > 0;
    document.title = `${product.name} | Gen Z Store`;
    detail.innerHTML = `
        <section class="product-detail">
            <div class="detail-gallery">
                <div class="detail-main-image"><img id="detailImage" src="${images[0] || product.image}" alt="${product.name}"></div>
                ${images.length > 1 ? `<div class="detail-thumbnails" aria-label="Product images">${images.map((image, index) => `<button type="button" class="${index === 0 ? "active" : ""}" data-gallery-image="${image}" aria-label="View product image ${index + 1}"><img src="${image}" alt=""></button>`).join("")}</div>` : ""}
            </div>
            <div class="detail-copy">
                <p class="eyebrow">${product.category} · ${product.id}</p>
                <h1>${product.name}</h1>
                <p class="detail-description">${product.description}</p>
                <div class="detail-price">${Number(product.discountPrice) < Number(product.price) ? `<span class="old-price">${formatPKR(product.price)}</span>` : ""}<strong>${formatPKR(product.discountPrice)}</strong>${Number(product.discountPrice) < Number(product.price) ? `<span class="detail-discount">${Math.round((1 - Number(product.discountPrice) / Number(product.price)) * 100)}% off</span>` : ""}</div>
                <p class="stock-status ${available ? "" : "out-of-stock"}" id="stockStatus">${available ? `${product.stock} in stock` : "Currently unavailable"}</p>
                <div class="option-group"><div class="option-label"><span>Size</span><span id="selectedSize">Choose a size</span></div><div class="option-values" id="sizeOptions">${sizes.map((value) => `<button type="button" data-option="size" data-value="${value}" aria-pressed="false">${value}</button>`).join("")}</div></div>
                <div class="option-group"><div class="option-label"><span>Color</span><span id="selectedColor">Choose a color</span></div><div class="option-values" id="colorOptions">${colors.map((value) => `<button type="button" data-option="color" data-value="${value}" aria-pressed="false">${value}</button>`).join("")}</div></div>
                <div class="quantity-group"><label for="detailQuantity">Quantity</label><div class="quantity-picker"><button id="quantityMinus" type="button" aria-label="Decrease quantity">−</button><input id="detailQuantity" type="number" min="1" max="${Math.min(Number(product.stock) || 1, 20)}" value="1" inputmode="numeric" ${available ? "" : "disabled"}><button id="quantityPlus" type="button" aria-label="Increase quantity">+</button></div></div>
                <p class="detail-validation" id="detailValidation" role="status" aria-live="polite"></p>
                <div class="detail-actions"><button class="primary" id="addDetail" type="button" ${available ? "" : "disabled"}>Add to bag</button><button class="secondary" id="buyNow" type="button" ${available ? "" : "disabled"}>Buy now</button></div>
            </div>
        </section>`;

    document.querySelectorAll(".option-values").forEach((group) => {
        group.addEventListener("click", (event) => {
            if (!(event.target instanceof Element) || !event.target.matches("button")) return;
            group.querySelectorAll("button").forEach((button) => button.classList.remove("selected"));
            group.querySelectorAll("button").forEach((button) => button.setAttribute("aria-pressed", "false"));
            event.target.classList.add("selected");
            event.target.setAttribute("aria-pressed", "true");
            document.querySelector(`#selected${event.target.dataset.option === "size" ? "Size" : "Color"}`).textContent = event.target.dataset.value;
        });
    });

    document.querySelectorAll("[data-gallery-image]").forEach((button) => button.addEventListener("click", () => {
        document.querySelector("#detailImage").src = button.dataset.galleryImage;
        document.querySelectorAll("[data-gallery-image]").forEach((item) => item.classList.toggle("active", item === button));
    }));

    const quantity = document.querySelector("#detailQuantity");
    const changeQuantity = (delta) => {
        const max = Math.min(Number(product.stock), 20);
        quantity.value = String(Math.max(1, Math.min(max, Number(quantity.value || 1) + delta)));
    };
    document.querySelector("#quantityMinus").addEventListener("click", () => changeQuantity(-1));
    document.querySelector("#quantityPlus").addEventListener("click", () => changeQuantity(1));
    quantity.addEventListener("change", () => {
        quantity.value = String(Math.max(1, Math.min(Number(quantity.max), Number(quantity.value || 1))));
    });

    function selectedOptions() {
        const size = document.querySelector("#sizeOptions .selected")?.dataset.value;
        const color = document.querySelector("#colorOptions .selected")?.dataset.value;
        if (!size || !color) {
            document.querySelector("#detailValidation").textContent = "Choose a size and color to continue.";
            return null;
        }
        document.querySelector("#detailValidation").textContent = "";
        return { size, color, quantity: Number(quantity.value) };
    }

    document.querySelector("#addDetail").addEventListener("click", () => {
        const selection = selectedOptions();
        if (selection) addToCart(product.id, selection.size, selection.color, selection.quantity);
    });
    document.querySelector("#buyNow").addEventListener("click", () => {
        const selection = selectedOptions();
        if (selection && addToCart(product.id, selection.size, selection.color, selection.quantity)) {
            window.location.href = "./cart.html";
        }
    });
}
