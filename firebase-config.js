import { initializeApp } from "https://www.gstatic.com/firebasejs/13.4.0/firebase-app.js";
import { getAuth } from "https://www.gstatic.com/firebasejs/13.4.0/firebase-auth.js";
import { getFirestore } from "https://www.gstatic.com/firebasejs/13.4.0/firebase-firestore.js";
import { getStorage } from "https://www.gstatic.com/firebasejs/13.4.0/firebase-storage.js";
import { getFunctions } from "https://www.gstatic.com/firebasejs/13.4.0/firebase-functions.js";

const firebaseConfig = {
    apiKey: "AIzaSyA6qk3rk-XTW5dZ9Reutiazfdqiw55OM3k",
    authDomain: "my-gen-z-store.firebaseapp.com",
    projectId: "my-gen-z-store",
    storageBucket: "my-gen-z-store.firebasestorage.app",
    messagingSenderId: "592283401890",
    appId: "1:592283401890:web:715f0ea6d7acbac1b161fb",
    measurementId: "G-BXD7PB4WX8"
};

export const app = initializeApp(firebaseConfig);
export const auth = getAuth(app);
export const db = getFirestore(app);
export const storage = getStorage(app);
export const functions = getFunctions(app);
