/** A full page load, on purpose: the server needs to see the new session cookie or the fresh booking state. */
export function hardNavigate(path: string) {
  window.location.assign(path);
}
