/* Login page */
(function () {
  'use strict';
  const { auth } = window.SG;
  const { brandMark, alertBox, setBusy } = window.SG.ui;

  document.getElementById('brand-mark').replaceWith(brandMark());

  const form = document.getElementById('login-form');
  const email = document.getElementById('email');
  const password = document.getElementById('password');
  const btn = document.getElementById('login-btn');
  const errorBox = document.getElementById('login-error');
  const toggle = document.getElementById('toggle-password');

  // Already signed in? Go straight to the workspace.
  auth.me({ redirect: false }).then((u) => location.replace(nextUrl(u))).catch(() => {});

  function nextUrl(user) {
    const next = new URLSearchParams(location.search).get('next');
    // Only allow local paths to prevent open redirects.
    if (next && next.startsWith('/') && !next.startsWith('//') && !next.startsWith('/login')) {
      const buyerPage = next.startsWith('/buyer-portal');
      if ((user.role === 'BUYER') === buyerPage) return next;
    }
    return auth.homeFor(user);
  }

  toggle.addEventListener('click', () => {
    const show = password.type === 'password';
    password.type = show ? 'text' : 'password';
    toggle.textContent = show ? 'Hide' : 'Show';
    toggle.setAttribute('aria-pressed', String(show));
    toggle.setAttribute('aria-label', show ? 'Hide password' : 'Show password');
  });

  function setFieldError(input, message) {
    const err = document.getElementById(input.id + '-error');
    err.textContent = message || '';
    input.setAttribute('aria-invalid', message ? 'true' : 'false');
  }

  function validate() {
    let ok = true;
    setFieldError(email, '');
    setFieldError(password, '');
    if (!email.value.trim()) { setFieldError(email, 'Enter your email address.'); ok = false; }
    else if (!email.validity.valid) { setFieldError(email, 'Enter a valid email address.'); ok = false; }
    if (!password.value) { setFieldError(password, 'Enter your password.'); ok = false; }
    if (!ok) (email.getAttribute('aria-invalid') === 'true' ? email : password).focus();
    return ok;
  }

  form.addEventListener('submit', async (e) => {
    e.preventDefault();
    if (btn.disabled) return;
    errorBox.replaceChildren();
    if (!validate()) return;
    setBusy(btn, true, 'Signing in...');
    try {
      const user = await auth.login(email.value.trim(), password.value);
      location.replace(nextUrl(user));
    } catch (err) {
      errorBox.replaceChildren(alertBox(err.message || 'Could not sign in.'));
      password.value = '';
      password.focus();
      setBusy(btn, false, 'Signing in...');
    }
  });
})();
