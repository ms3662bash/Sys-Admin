//Connect Login page to backend API of Team member 2 Assighment

// login.js

// Defines the destination URL for the Back-End VM API endpoint that handles login requests
const BACKEND_URL = API_BASE + "/api/auth/login";

// Finds and stores a reference to the HTML form so JavaScript can listen for when the user clicks login
const loginForm = document.getElementById("loginForm");

// Finds and stores a reference to the message <div> tag in your HTML to display status text (errors or success)
const messageDiv = document.getElementById("message");

// Listens for the user to submit the form (clicking the login button or pressing Enter)
loginForm.addEventListener("submit", async function(event) {
    
    // STEP 1: Stops the browser from doing a default page refresh/reload on form submission
    event.preventDefault();

    // STEP 2: Grabs whatever text the user typed into the username and password input boxes
    const username = document.getElementById("username").value.trim();
    const password = document.getElementById("password").value;

    // Changes the message box text to "Logging in..." with neutral gray text while waiting for the server
    messageDiv.textContent = "Logging in...";
    messageDiv.style.color = "#555"; 

    try {
        // STEP 3: Uses fetch() to send a POST request containing the username and password 
        // as a JSON string over the network to Team Member 2's backend API
        const response = await fetch(BACKEND_URL, {
            method: "POST",
            headers: {
                "Content-Type": "application/json" // Tells the server we are sending JSON data
            },
            body: JSON.stringify({ username, password }) // Packs the data into a JSON structure
        });

        // Waits for the server to reply and parses the returned response data back into a JavaScript object
        const data = await response.json();

        // Checks if the HTTP response code is successful (200-299) AND the server JSON says success: true
        if (response.ok && data.mfaRequired) {
            // STEP 4 (PASSWORD OK): The backend emailed a 6-digit code. Keep the challenge token
            // (proof the password was right) for the verify page, then go enter the code.
            sessionStorage.setItem("mfaChallengeToken", data.challengeToken);
            sessionStorage.setItem("pendingVerifyEmail", data.email);
            sessionStorage.setItem("verifyFlow", "login");
            messageDiv.textContent = "Password accepted. Check your email for a login code...";
            messageDiv.style.color = "#5cb85c"; // Green color
            setTimeout(() => {
                window.location.href = "verify.html?flow=login&mode=mfa";
            }, 800);

        } else if (response.status === 403 && data.needsVerification) {
            // Email not verified yet: the backend sent a verification code instead
            sessionStorage.setItem("pendingVerifyEmail", data.email);
            sessionStorage.setItem("verifyFlow", "login");
            sessionStorage.removeItem("mfaChallengeToken");
            messageDiv.textContent = data.error;
            messageDiv.style.color = "#d9534f";
            setTimeout(() => {
                window.location.href = "verify.html?flow=login&mode=verify";
            }, 1500);

        } else {
            // STEP 5 (SERVER ERROR/BAD CREDENTIALS): If the username or password was wrong, 
            // display the error message sent by the server in red text
            messageDiv.textContent = data.error || "Invalid credentials.";
            messageDiv.style.color = "#d9534f"; // Red color
        }

    } catch (error) {
        // ERROR CATCHER: Triggers if the network request fails completely 
        // (e.g., if the Back-End VM is powered down, offline, or blocking requests via CORS)
        console.error("Connection error:", error);
        messageDiv.textContent = "Unable to connect to the server. Check network/CORS.";
        messageDiv.style.color = "#d9534f"; // Red color
    }
});
