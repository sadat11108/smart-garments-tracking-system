/* Entry page: send signed-in users to their workspace, everyone else to sign in. */
(function () {
  'use strict';
  window.SG.auth.me({ redirect: false })
    .then((user) => location.replace(window.SG.auth.homeFor(user)))
    .catch(() => location.replace('/login.html'));
})();
