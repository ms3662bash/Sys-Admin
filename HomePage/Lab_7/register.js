document.addEventListener('DOMContentLoaded', () => {
    const apiBase =
        window.APP_CONFIG?.apiBaseUrl ||
        window.APP_CONFIG?.API_BASE_URL ||
        (typeof API_BASE !== 'undefined' ? API_BASE : '');

    const BACKEND_URL = `${apiBase}/api/auth/register`;

    const registerForm =
        document.querySelector('form[action="/register"]') ||
        document.getElementById('registerForm') ||
        document.querySelector('form');

    if (!registerForm) return;

    const messageContainer = document.getElementById('message');

    registerForm.addEventListener('submit', async (e) => {
        e.preventDefault();
        if (messageContainer) {
            messageContainer.textContent = '';
            messageContainer.style.color = '';
        }

        const usernameInput = registerForm.querySelector('input[name="username"]');
        const emailInput = registerForm.querySelector('input[name="email"]');
        const passwordInput = registerForm.querySelector('input[name="password"]');

        const username = usernameInput ? usernameInput.value.trim() : '';
        const email = emailInput ? emailInput.value.trim() : '';
        const password = passwordInput ? passwordInput.value : '';

        if (!username || !email || !password) {
            showError('All fields are required.');
            return;
        }

        const emailRule = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
        if (!emailRule.test(email)) {
            showError('Please enter a valid email address.');
            return;
        }

        const passwordRule = /^(?=.*[a-z])(?=.*[A-Z])(?=.*\d)(?=.*[^a-zA-Z0-9]).{10,30}$/;
        if (!passwordRule.test(password)) {
            showError('Password must be 10-30 characters long and include at least one lower and upper case letter, one number, and one special character.');
            return;
        }

        const payload = { username, email, password };

        try {
            const response = await fetch(BACKEND_URL, {
                method: 'POST',
                headers: {
                    'Content-Type': 'application/json'
                },
                body: JSON.stringify(payload)
            });

            const data = await response.json().catch(() => ({}));

            if (response.ok) {
                showSuccess(data.message || 'Registration successful! Redirecting to verification...');
                registerForm.reset();

                sessionStorage.setItem('verifyFlow', 'register');
                sessionStorage.setItem('pendingVerifyEmail', data.email || email);
                sessionStorage.removeItem('mfaChallengeToken');
                setTimeout(() => {
                    window.location.href = 'verify.html?flow=register&email=' + encodeURIComponent(data.email || email);
                }, 2000);
            } else {
                showError(data.error || data.message || 'Registration failed. Please try again.');
            }
        } catch (err) {
            console.error('Network or server error:', err);
            showError('Unable to connect to the server. Please check your connection.');
        }
    });

    function showMessage(text, color) {
        if (!messageContainer) return;
        messageContainer.textContent = text;
        messageContainer.style.color = color;
    }
    function showError(text) { showMessage(text, '#d9534f'); }
    function showSuccess(text) { showMessage(text, '#5cb85c'); }
});
