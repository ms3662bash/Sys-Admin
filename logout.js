const LOGOUT_ENDPOINT = "http://<BACKEND_VM_IP>:3000/api/auth/logout";

async function handleLogout(redirectTo = "login.html") {
    const token = localStorage.getItem("authToken");

    // Remove the token first so the client session is cleared immediately
    localStorage.removeItem("authToken");

    // Optional: notify the back-end if Charles implemented a logout route
    if (token) {
        try {
            await fetch(LOGOUT_ENDPOINT, {
                method: "POST",
                headers: {
                    "Authorization": `Bearer ${token}`
                }
            });
        } catch (error) {
            // Keep logging out on the client even if the network call fails
            console.warn("Back-end logout request skipped/failed:", error);
        }
    }

    window.location.href = redirectTo;
}

document.addEventListener("DOMContentLoaded", () => {
    const logoutBtn = document.getElementById("logoutBtn");
    if (logoutBtn) {
        logoutBtn.addEventListener("click", (event) => {
            event.preventDefault();
            handleLogout("login.html");
        });
    }
});