const toggle = document.querySelector('.menu-toggle');
const links = document.querySelector('.nav-links');

toggle.addEventListener('click', () => {
    const open = links.classList.toggle('open');
    toggle.setAttribute('aria-expanded', open);
});

let bagCount = 0;

document.querySelectorAll('.add-button').forEach((button) => {
    button.addEventListener('click', () => {
        bagCount++;
        document.querySelector('#bagCount').textContent = bagCount;
        button.textContent = 'Added ✓';
        button.classList.add('added');

        setTimeout(() => {
            button.textContent = 'Add to bag';
            button.classList.remove('added');
        }, 900);
    });
});
