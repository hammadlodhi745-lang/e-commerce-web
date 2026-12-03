import { auth, assertFirebaseWriteAccess } from "./firebase-config.js";
import {
    createUserWithEmailAndPassword,
    signInWithEmailAndPassword,
    sendPasswordResetEmail,
    updateProfile,
    onAuthStateChanged
} from "https://www.gstatic.com/firebasejs/13.4.0/firebase-auth.js";
import { db } from "./firebase-config.js";
import { doc, setDoc, serverTimestamp } from "https://www.gstatic.com/firebasejs/13.4.0/firebase-firestore.js";

let mode = "login";
const title = document.querySelector("#authTitle");
const nameField = document.querySelector("#nameField");
const submit = document.querySelector("#authSubmit");
const message = document.querySelector("#authMessage");

document.querySelector("#loginTab").addEventListener("click", () => setMode("login"));
document.querySelector("#signupTab").addEventListener("click", () => setMode("signup"));

function setMode(nextMode) {
    mode = nextMode;
    document.querySelector("#loginTab").classList.toggle("active", mode === "login");
    document.querySelector("#signupTab").classList.toggle("active", mode === "signup");
    nameField.hidden = mode !== "signup";
    title.textContent = mode === "login" ? "Welcome back" : "Create account";
    submit.textContent = mode === "login" ? "Login" : "Sign up";
    message.textContent = "";
}

document.querySelector("#authForm").addEventListener("submit", async (event) => {
    event.preventDefault();
    submit.disabled = true;
    const email = document.querySelector("#email").value.trim();
    const password = document.querySelector("#password").value;
    try {
        if (mode === "signup") {
            assertFirebaseWriteAccess();
            const credential = await createUserWithEmailAndPassword(auth, email, password);
            const fullName = document.querySelector("#fullName").value.trim();
            await updateProfile(credential.user, { displayName: fullName });
            await setDoc(doc(db, "users", credential.user.uid), {
                uid: credential.user.uid,
                fullName,
                email,
                role: "customer",
                createdAt: serverTimestamp()
            });
        } else {
            await signInWithEmailAndPassword(auth, email, password);
        }
        window.location.href = "./account.html";
    } catch (error) {
        message.textContent = error.code === "auth/email-already-in-use"
            ? "This email is already registered."
            : error.message.replace("Firebase:", "").trim();
    } finally {
        submit.disabled = false;
    }
});

document.querySelector("#forgotPassword").addEventListener("click", async () => {
    const email = document.querySelector("#email").value.trim();
    if (!email) {
        message.textContent = "Enter your email first.";
        return;
    }
    try {
        assertFirebaseWriteAccess();
        await sendPasswordResetEmail(auth, email);
        message.textContent = "Password reset email sent.";
    } catch (error) {
        message.textContent = error.message;
    }
});
