/**
 * Opens the connection a scan will use, and sends nothing on it, so the scan does not wait for one.
 * A new link each time, because React's `preconnect` connects once per page and never again after
 * the browser drops that connection.
 */
export function preconnectToGemini() {
  const link = document.createElement('link');
  link.rel = 'preconnect';
  link.href = 'https://generativelanguage.googleapis.com';
  // A scan sends no cookies, and the browser keeps those connections apart from the others.
  link.crossOrigin = 'anonymous';
  document.head.append(link);
  link.remove();
}
