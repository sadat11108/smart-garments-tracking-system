/* Central frontend configuration.
 * API_BASE_URL is empty because the backend serves this frontend (same origin).
 * If you ever host the frontend separately, set the backend URL here, e.g.
 *   API_BASE_URL: 'https://smart-garments-tracking-system-production.up.railway.app'
 */
window.SG = window.SG || {};
window.SG.config = Object.freeze({
  API_BASE_URL: '',
  APP_NAME: 'Smart Garments',
  APP_SUBTITLE: 'Order & Production Tracking',
  LOCALE: 'en-GB',
  CURRENCY: 'USD'
});
