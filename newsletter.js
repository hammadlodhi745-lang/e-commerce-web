import { functions, assertFirebaseWriteAccess } from "./firebase-config.js";
import { httpsCallable } from "https://www.gstatic.com/firebasejs/13.4.0/firebase-functions.js";

const form = document.querySelector("#newsletterForm");
if (form) {
    const emailInput = form.querySelector('[name="email"]');
    const websiteInput = form.querySelector('[name="website"]');
    const submit = form.querySelector("#newsletterSubmit");
    const status = document.querySelector("#newsletterStatus");
    const subscribe = httpsCallable(functions, "subscribeNewsletter");

    form.addEventListener("submit", async (event) => {
        event.preventDefault();
        if (!form.reportValidity()) return;

        submit.disabled = true;
        form.setAttribute("aria-busy", "true");
        status.textContent = "Submitting your email...";
        status.dataset.state = "loading";

        try {
            assertFirebaseWriteAccess();
            const result = await subscribe({
                email: emailInput.value.trim(),
                website: websiteInput.value
            });
            status.textContent = result.data.alreadySubscribed
                ? "This email is already subscribed."
                : "Thanks for subscribing to the drop list.";
            status.dataset.state = "success";
            if (!result.data.alreadySubscribed) form.reset();
        } catch (error) {
            console.error("[newsletter] Subscription failed", {
                code: typeof error.code === "string" ? error.code : "unknown"
            });
            const messages = {
                "firebase/writes-disabled": "Newsletter signup is disabled until this preview is connected to its staging Firebase project.",
                "functions/invalid-argument": "Enter a valid email address.",
                "functions/resource-exhausted": "Too many attempts. Please try again later.",
                "functions/unavailable": "Signup is temporarily unavailable. Please try again later."
            };
            status.textContent = messages[error.code]
                || "We could not subscribe you right now. Please try again later.";
            status.dataset.state = "error";
        } finally {
            submit.disabled = false;
            form.removeAttribute("aria-busy");
        }
    });
}
