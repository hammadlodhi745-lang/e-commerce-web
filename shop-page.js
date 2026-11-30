const params = new URLSearchParams(window.location.search);
const grid = document.querySelector("#catalogGrid");
const search = document.querySelector("#shopSearch");
const category = document.querySelector("#categoryFilter");
const size = document.querySelector("#sizeFilter");
const sort = document.querySelector("#sortFilter");
const minPrice = document.querySelector("#minPrice");
const maxPrice = document.querySelector("#maxPrice");

search.value = params.get("q") || "";
category.value = params.get("category") || "";

function newestValue(product) {
    const createdAt = product.createdAt;
    const timestamp = createdAt && typeof createdAt.toMillis === "function"
        ? createdAt.toMillis()
        : Date.parse(createdAt || "");
    if (Number.isFinite(timestamp)) return timestamp;
    const idNumber = Number(String(product.id).match(/\d+$/)?.[0] || 0);
    return idNumber;
}

function updateSizeOptions(products) {
    const selected = size.value;
    const availableSizes = [...new Set(products.flatMap((product) => product.sizes || []))].sort();
    size.innerHTML = '<option value="">All sizes</option>' +
        availableSizes.map((value) => `<option value="${value}">${value}</option>`).join("");
    size.value = availableSizes.includes(selected) ? selected : "";
}

function renderCatalog() {
    const allProducts = window.GenZCatalog.filter((product) => product.status === "active");
    updateSizeOptions(allProducts);
    let result = allProducts.slice();
    const term = search.value.trim().toLowerCase();
    if (term) result = result.filter((product) => `${product.name} ${product.description || ""} ${product.category}`.toLowerCase().includes(term));
    if (category.value) result = result.filter((product) => product.category === category.value);
    if (size.value) result = result.filter((product) => (product.sizes || []).includes(size.value));
    const minimum = minPrice.value === "" ? null : Number(minPrice.value);
    const maximum = maxPrice.value === "" ? null : Number(maxPrice.value);
    if (minimum !== null) result = result.filter((product) => Number(product.discountPrice) >= minimum);
    if (maximum !== null) result = result.filter((product) => Number(product.discountPrice) <= maximum);

    if (sort.value === "price-low") result.sort((a, b) => Number(a.discountPrice) - Number(b.discountPrice));
    if (sort.value === "price-high") result.sort((a, b) => Number(b.discountPrice) - Number(a.discountPrice));
    if (sort.value === "newest") result.sort((a, b) => newestValue(b) - newestValue(a));
    if (sort.value === "featured") result.sort((a, b) => Number(b.featured) - Number(a.featured));

    document.querySelector("#shopTitle").textContent = category.value || (term ? "Search results" : "Shop all");
    document.querySelector("#resultsCount").textContent = `${result.length} ${result.length === 1 ? "product" : "products"}`;
    grid.innerHTML = result.length ? result.map(productCard).join("") : '<div class="catalog-empty"><h3>No products found</h3><p>Try adjusting your filters or search term.</p></div>';
}

[search, category, size, sort, minPrice, maxPrice].forEach((control) => {
    control.addEventListener("input", renderCatalog);
    control.addEventListener("change", renderCatalog);
});
document.querySelector("#clearFilters").addEventListener("click", () => {
    search.value = "";
    category.value = "";
    size.value = "";
    sort.value = "featured";
    minPrice.value = "";
    maxPrice.value = "";
    renderCatalog();
});
window.addEventListener("gzs:catalog-ready", renderCatalog);
renderCatalog();
