// Wait until the HTML document is fully parsed before querying DOM elements or running auth checks
document.addEventListener('DOMContentLoaded', async () => {
  // Read configuration values from global APP_CONFIG if defined, with safe fallbacks
  const tokenKey = (typeof APP_CONFIG !== 'undefined' && APP_CONFIG.TOKEN_KEY) || 'token';
  const apiBaseUrl = (typeof APP_CONFIG !== 'undefined' && APP_CONFIG.API_BASE_URL) || '';

  // Check if a stored auth token exists; if not, redirect immediately to login.html
  const token = localStorage.getItem(tokenKey);
  if (!token) {
    window.location.href = 'login.html';
    return;
  }

  // Verify session token with the backend
  try {
    // Send the Bearer token to /api/auth/me to confirm the session is still valid
    const meResponse = await fetch(`${apiBaseUrl}/api/auth/me`, {
      method: 'GET',
      headers: {
        'Authorization': `Bearer ${token}`,
      },
    });

    // If the token is invalid, expired, or rejected, clear storage and send user to login.html
    if (!meResponse.ok) {
      localStorage.removeItem(tokenKey);
      sessionStorage.removeItem(tokenKey);
      window.location.href = 'login.html';
      return;
    }
  } catch (err) {
    // Log network/request errors without forcing a redirect if the request itself threw
    console.error('Session check failed:', err);
  }

  // Handle logout button click
  const logoutBtn = document.getElementById('logoutBtn');
  if (logoutBtn) {
    logoutBtn.addEventListener('click', async () => {
      // Grab the latest token value at click time
      const currentToken = localStorage.getItem(tokenKey);

      try {
        // Notify the backend logout endpoint if a token is present
        if (currentToken) {
          await fetch(`${apiBaseUrl}/api/auth/logout`, {
            method: 'POST',
            headers: {
              'Authorization': `Bearer ${currentToken}`,
              'Content-Type': 'application/json',
            },
          });
        }
      } catch (err) {
        // Log errors if the backend logout request fails
        console.error('Logout request failed:', err);
      } finally {
        // Always clear client-side stored tokens and redirect to login.html
        localStorage.removeItem(tokenKey);
        sessionStorage.removeItem(tokenKey);
        window.location.href = 'login.html';
      }
    });
  }

  // Filter note cards by title, description, or tags when typing in #searchInput
  const searchInput = document.getElementById('searchInput');
  const cards = document.querySelectorAll('.cards-grid .card');
  if (searchInput && cards.length > 0) {
    searchInput.addEventListener('input', () => {
      // Normalize the search query to lowercase without leading/trailing whitespace
      const query = searchInput.value.trim().toLowerCase();

      // Show cards whose text matches the query and hide non-matching cards
      cards.forEach((card) => {
        const text = card.textContent.toLowerCase();
        card.style.display = text.includes(query) ? '' : 'none';
      });
    });
  }
});
