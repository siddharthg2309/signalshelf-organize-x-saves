// Queue calls until Vercel's same-origin Web Analytics tracker is ready.
// Kept in a local file so SignalShelf can retain its no-inline-script CSP.
window.va = window.va || function () {
  (window.vaq = window.vaq || []).push(arguments);
};
