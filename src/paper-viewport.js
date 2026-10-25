const MIN_ZOOM = .5;
const MAX_ZOOM = 3;
const interactive = 'button, a, input, textarea, select';

// View-only state: never written to the workspace or used by print/PDF.
export class PaperViewport {
  zoom = 1;
  x = 0;
  y = 0;

  disconnect() {
    this.events?.abort();
    this.canvas = null;
    this.holder = null;
  }

  mount(holder, key) {
    this.disconnect();
    if (this.key !== key) { this.zoom = 1; this.x = 0; this.y = 0; }
    this.key = key;
    this.holder = holder;
    this.canvas = holder.parentElement;
    this.button = this.canvas.querySelector('[data-action="reset-paper"]');
    this.events = new window.AbortController();
    const { signal } = this.events;
    const canvas = this.canvas;
    let drag = null;
    let dragged = false;
    const finish = () => {
      if (drag && canvas.hasPointerCapture(drag.id)) canvas.releasePointerCapture(drag.id);
      drag = null;
      canvas.classList.remove('is-panning');
    };
    canvas.classList.add('paper-viewport');
    canvas.tabIndex = 0;
    canvas.setAttribute('role', 'region');
    canvas.setAttribute('aria-label', 'Foglio A4: rotella per zoomare, trascina per spostare. Da tastiera usa + e −, frecce e Home per ripristinare.');
    canvas.addEventListener('wheel', event => {
      if (!event.target.closest('.paper') || event.target.closest(interactive) || event.ctrlKey) return;
      event.preventDefault();
      this.interrupt();
      const unit = event.deltaMode === 1 ? 16 : event.deltaMode === 2 ? canvas.clientHeight : 1;
      this.setZoom(this.zoom * Math.exp(-Math.max(-300, Math.min(300, event.deltaY * unit)) * .002), event.clientX, event.clientY);
    }, { passive: false, signal });
    canvas.addEventListener('pointerdown', event => {
      if (event.button !== 0 || !event.isPrimary || event.pointerType === 'touch' || !event.target.closest('.paper') || event.target.closest(interactive)) return;
      this.interrupt();
      dragged = false;
      drag = { id: event.pointerId, x: event.clientX, y: event.clientY, startX: this.x, startY: this.y };
      canvas.setPointerCapture(event.pointerId);
      canvas.focus({ preventScroll: true });
      event.preventDefault();
    }, { signal });
    canvas.addEventListener('pointermove', event => {
      if (!drag || drag.id !== event.pointerId) return;
      const dx = event.clientX - drag.x, dy = event.clientY - drag.y;
      if (!dragged && Math.hypot(dx, dy) < 4) return;
      dragged = true;
      canvas.classList.add('is-panning');
      this.x = drag.startX + dx;
      this.y = drag.startY + dy;
      this.paint();
    }, { signal });
    for (const type of ['pointerup', 'pointercancel', 'lostpointercapture']) canvas.addEventListener(type, finish, { signal });
    window.addEventListener('blur', finish, { signal });
    canvas.addEventListener('click', event => {
      if (!dragged) return;
      dragged = false;
      event.preventDefault();
      event.stopPropagation();
    }, { capture: true, signal });
    canvas.addEventListener('dragstart', event => { if (event.target.closest('.paper')) event.preventDefault(); }, { signal });
    canvas.addEventListener('keydown', event => {
      if (event.target !== canvas || event.ctrlKey || event.metaKey || event.altKey) return;
      if (!['+', '=', '-', 'Home', 'ArrowLeft', 'ArrowRight', 'ArrowUp', 'ArrowDown'].includes(event.key)) return;
      event.preventDefault();
      if (event.key === 'Home') { this.reset(); return; }
      this.interrupt();
      if (['+', '=', '-'].includes(event.key)) this.setZoom(this.zoom * (event.key === '-' ? 1 / 1.15 : 1.15));
      else {
        this.x += event.key === 'ArrowLeft' ? -40 : event.key === 'ArrowRight' ? 40 : 0;
        this.y += event.key === 'ArrowUp' ? -40 : event.key === 'ArrowDown' ? 40 : 0;
        this.paint();
      }
    }, { signal });
    holder.addEventListener('transitionend', () => holder.classList.remove('is-recentering'), { signal });
    this.paint();
  }

  interrupt() {
    if (!this.holder?.classList.contains('is-recentering')) return;
    const matrix = new DOMMatrixReadOnly(getComputedStyle(this.holder).transform);
    this.zoom = matrix.a;
    this.x = matrix.e;
    this.y = matrix.f;
    this.holder.classList.remove('is-recentering');
    this.paint();
  }

  setZoom(value, clientX, clientY) {
    const next = Math.max(MIN_ZOOM, Math.min(MAX_ZOOM, value));
    if (clientX !== undefined) {
      const rect = this.holder.getBoundingClientRect();
      const ratio = next / this.zoom;
      this.x += (clientX - rect.left - rect.width / 2) * (1 - ratio);
      this.y += (clientY - rect.top - rect.height / 2) * (1 - ratio);
    }
    this.zoom = next;
    this.paint();
  }

  reset() {
    if (!this.holder) return;
    this.holder.classList.add('is-recentering');
    this.zoom = 1; this.x = 0; this.y = 0;
    if (document.activeElement === this.button) this.canvas.focus({ preventScroll: true });
    this.paint();
  }

  paint() {
    this.holder.style.transform = `translate(${this.x}px, ${this.y}px) scale(${this.zoom})`;
    this.button.hidden = Math.abs(this.x) < .5 && Math.abs(this.y) < .5 && Math.abs(this.zoom - 1) < .001;
  }
}
