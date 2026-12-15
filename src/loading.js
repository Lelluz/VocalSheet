export const loadingWave = '<span class="loading-wave" aria-hidden="true"><i></i><i></i><i></i><i></i><i></i></span>';

// Aggiorna solo il testo durante i trasferimenti, senza riavviare l’animazione.
export function setStatus(element, message, loading = false) {
  if (!loading) {
    element.textContent = message;
    return;
  }
  if (!element.firstElementChild?.classList.contains('loading-wave')) {
    element.innerHTML = loadingWave + '<span></span>';
  }
  const label = element.lastElementChild;
  if (label.textContent !== message) label.textContent = message;
}

export function bindSearchStatus({ status, results, cancel, field, submit }) {
  return function setSearchStatus(source, message = '') {
    const searching = Boolean(source);
    results.setAttribute('aria-busy', String(searching));
    if (searching) submit.setAttribute('aria-disabled', 'true');
    else submit.removeAttribute('aria-disabled');
    if (!searching && document.activeElement === cancel) field.focus();
    cancel.hidden = !searching;
    setStatus(status, searching ? `Ricerca su ${source}…` : message, searching);
    if (searching) status.parentElement.scrollIntoView({ block: 'nearest' });
  };
}

export function loadingButton(button, message) {
  const content = [...button.childNodes];
  const disabled = button.disabled;
  button.disabled = true;
  button.setAttribute('aria-busy', 'true');
  setStatus(button, message, true);
  return () => {
    button.replaceChildren(...content);
    button.removeAttribute('aria-busy');
    button.disabled = disabled;
  };
}
