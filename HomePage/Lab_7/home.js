// Wait until the HTML document is fully parsed before querying DOM elements or running auth checks
document.addEventListener('DOMContentLoaded', async () => {
  // Support both camelCase and UPPERCASE keys from APP_CONFIG
  const cfg = typeof APP_CONFIG !== 'undefined' ? APP_CONFIG : {};
  const tokenKey = cfg.tokenKey || cfg.TOKEN_KEY || 'authToken';
  const apiBaseUrl = cfg.apiBaseUrl || cfg.API_BASE_URL || '';

  const getStoredToken = () =>
    localStorage.getItem(tokenKey) || sessionStorage.getItem(tokenKey);

  const clearStoredToken = () => {
    localStorage.removeItem(tokenKey);
    sessionStorage.removeItem(tokenKey);
  };

  // Check if a stored auth token exists; if not, redirect immediately to login.html
  const token = getStoredToken();
  if (!token) {
    window.location.href = 'login.html';
    return;
  }

  // Verify session token with the backend when an API base URL is configured
  if (apiBaseUrl) {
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
        clearStoredToken();
        window.location.href = 'login.html';
        return;
      }
    } catch (err) {
      // Log network/request errors without forcing a redirect if the request itself threw
      console.error('Session check failed:', err);
    }
  }

  // Handle logout button click
  const logoutBtn = document.getElementById('logoutBtn');
  if (logoutBtn) {
    logoutBtn.addEventListener('click', async () => {
      // Grab the latest token value at click time
      const currentToken = getStoredToken();

      try {
        // Notify the backend logout endpoint if a token is present
        if (apiBaseUrl && currentToken) {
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
        clearStoredToken();
        window.location.href = 'login.html';
      }
    });
  }
});
