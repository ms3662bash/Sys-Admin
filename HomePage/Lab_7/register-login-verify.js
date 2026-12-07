// ============================================================================
// 1. API CONFIGURATION & FLOW CONTEXT
// Reads the Back-End VM base URL from APP_CONFIG and determines whether the
// user arrived from registration or login (and whether MFA or email verification
// is required), pre-filling any known email address.
// ============================================================================
const VERIFY_API_BASE = window.APP_CONFIG?.apiBaseUrl || "";

const params = new URLSearchParams(window.location.search);
const flow = params.get("flow") || sessionStorage.getItem("verifyFlow") || "register";
const mode = params.get("mode") || "verify";
const queryEmail = params.get("email") || sessionStorage.getItem("pendingVerifyEmail") || "";

// ============================================================================
// 2. DOM REFERENCES & DYNAMIC PAGE COPY
// Grabs the form, inputs, buttons, and feedback banner from verify.html, then
// updates the heading and subtitle to match the active verification scenario.
// ============================================================================
const verifyTitle = document.getElementById("verify-title");
const verifySubtitle = document.getElementById("verify-subtitle");
const verifyForm = document.getElementById("verify-form");
const emailInput = document.getElementById("verify-email");
const codeInput = document.getElementById("verify-code");
const verifyBtn = document.getElementById("verify-btn");
const resendBtn = document.getElementById("resend-btn");
const resendTimer = document.getElementById("resend-timer");
const feedbackBox = document.getElementById("verify-feedback");

if (queryEmail) {
  emailInput.value = queryEmail;
}

if (flow === "login" && mode === "mfa") {
  verifyTitle.textContent = "Multi-Factor Authentication";
  verifySubtitle.textContent = "Enter the 6-digit MFA code to finish signing in.";
} else if (flow === "login") {
  verifyTitle.textContent = "Verify Email Before Login";
  verifySubtitle.textContent = "Your account needs email verification before signing in.";
} else {
  verifyTitle.textContent = "Verify Your Registration";
  verifySubtitle.textContent = "Enter the 6-digit code sent after registration to activate your account.";
}

// ============================================================================
// 3. FEEDBACK & RESEND COOLDOWN HELPERS
// Manages status/error banner visibility and runs a 30-second countdown timer
// after a resend request so users can't spam the resend endpoint.
// ============================================================================
let cooldownInterval = null;

function showFeedback(message, type = "error") {
  feedbackBox.textContent = message;
  feedbackBox.className = `feedback-banner feedback-${type}`;
  feedbackBox.hidden = false;
}

function clearFeedback() {
  feedbackBox.textContent = "";
  feedbackBox.hidden = true;
}

function startResendCooldown(seconds = 30) {
  clearInterval(cooldownInterval);
  let remaining = seconds;
  resendBtn.disabled = true;
  resendTimer.textContent = `Resend available in ${remaining}s`;

  cooldownInterval = setInterval(() => {
    remaining -= 1;
    if (remaining <= 0) {
      clearInterval(cooldownInterval);
      resendBtn.disabled = false;
      resendTimer.textContent = "";
    } else {
      resendTimer.textContent = `Resend available in ${remaining}s`;
    }
  }, 1000);
}

// ============================================================================
// 4. VERIFICATION CODE SUBMISSION
// Validates email format and a 6-digit numeric code on the client, posts to
// the MFA or account verification endpoint, clears temporary session keys,
// stores any issued auth token/user info, and redirects to home.html or login.html.
// ============================================================================
verifyForm.addEventListener("submit", async (event) => {
  event.preventDefault();
  clearFeedback();

  const email = emailInput.value.trim().toLowerCase();
  const code = codeInput.value.trim();

  const emailPattern = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
  if (!emailPattern.test(email)) {
    showFeedback("Please enter a valid email address.", "error");
    return;
  }

  if (!/^\d{6}$/.test(code)) {
    showFeedback("Please enter a valid 6-digit numeric verification code.", "error");
    return;
  }

  verifyBtn.disabled = true;
  verifyBtn.textContent = "Verifying...";

  const endpoint =
    flow === "login" && mode === "mfa"
      ? `${VERIFY_API_BASE}/api/auth/mfa/verify`
      : `${VERIFY_API_BASE}/api/auth/verify`;

  const payload = {
    email,
    code,
    flow,
    challengeToken: sessionStorage.getItem("mfaChallengeToken") || undefined,
    verificationToken: sessionStorage.getItem("verificationToken") || undefined
  };

  try {
    const response = await fetch(endpoint, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(payload)
    });

    const data = await response.json().catch(() => ({}));

    if (!response.ok) {
      showFeedback(data.message || "Invalid or expired verification code.", "error");
      return;
    }

    sessionStorage.removeItem("pendingVerifyEmail");
    sessionStorage.removeItem("pendingVerifyIdentifier");
    sessionStorage.removeItem("verifyFlow");
    sessionStorage.removeItem("mfaChallengeToken");
    sessionStorage.removeItem("verificationToken");

    if (data.token) {
      localStorage.setItem(window.APP_CONFIG?.TOKEN_KEY || "token", data.token);
    }
    if (data.user) {
      sessionStorage.setItem("currentUser", JSON.stringify(data.user));
    }

    if (data.token) {
      showFeedback("Verification complete! Redirecting to SysAdmin Notes...", "success");
      setTimeout(() => {
        window.location.href = "index.html";
      }, 600);
    } else {
      showFeedback("Email verified! You can now log in.", "success");
      setTimeout(() => {
        window.location.href = "login.html";
      }, 900);
    }
  } catch (err) {
    showFeedback("Unable to reach the server. Please try again.", "error");
  } finally {
    verifyBtn.disabled = false;
    verifyBtn.textContent = "Verify Code";
  }
});

// ============================================================================
// 5. RESEND VERIFICATION / MFA CODE HANDLER
// Checks that an email is entered, sends a resend request to the back-end,
// displays confirmation or error feedback, and starts the resend cooldown.
// ============================================================================
resendBtn.addEventListener("click", async () => {
  clearFeedback();
  const email = emailInput.value.trim().toLowerCase();

  if (!email) {
    showFeedback("Enter your email address first so we can resend the code.", "error");
    return;
  }

  resendBtn.disabled = true;
  resendBtn.textContent = "Sending...";

  try {
    const response = await fetch(`${VERIFY_API_BASE}/api/auth/resend-code`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        email,
        flow,
        challengeToken: sessionStorage.getItem("mfaChallengeToken") || undefined
      })
    });

    const data = await response.json().catch(() => ({}));

    if (!response.ok) {
      showFeedback(data.message || "Could not resend verification code.", "error");
      resendBtn.disabled = false;
      return;
    }

    showFeedback(data.message || "A new verification code has been sent.", "success");
    startResendCooldown(30);
  } catch (err) {
    showFeedback("Network error while resending code.", "error");
    resendBtn.disabled = false;
  } finally {
    resendBtn.textContent = "Resend Code";
  }
});
