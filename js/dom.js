// dom.js: small helpers for building page elements safely.
// Text always goes in with textContent, never innerHTML, so text from the
// user or from Claude can never run as code.

// el('p', { className: 'hint', text: 'Hello' }, child1, child2)
// Any other option becomes an attribute, for example { href: '#settings' }.
export function el(tag, options = {}, ...children) {
  const node = document.createElement(tag);
  Object.entries(options).forEach(([name, value]) => {
    if (value === undefined || value === null || value === false) return;
    if (name === 'text') node.textContent = value;
    else if (name === 'className') node.className = value;
    else node.setAttribute(name, value === true ? '' : value);
  });
  node.append(...children.filter(Boolean));
  return node;
}

// Waits until calls stop for `ms`, then runs fn once. Used for saving
// while typing, so storage is written once per pause, not per key press.
export function debounce(fn, ms) {
  let timer;
  return (...args) => {
    clearTimeout(timer);
    timer = setTimeout(() => fn(...args), ms);
  };
}

// Messages for screen readers and sighted users at once: write into an
// element with role="status" and both see the same text.
export function setText(id, text) {
  document.getElementById(id).textContent = text;
}
