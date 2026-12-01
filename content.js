(() => {
  const STORAGE_KEY = 'forcePasteEnabled';
  let enabled = true;

  // Load initial toggle state
  if (typeof chrome !== 'undefined' && chrome.storage?.local) {
    chrome.storage.local.get({ [STORAGE_KEY]: true }, (res) => {
      enabled = Boolean(res[STORAGE_KEY]);
    });

    chrome.storage.onChanged.addListener((changes, area) => {
      if (area === 'local' && STORAGE_KEY in changes) {
        enabled = Boolean(changes[STORAGE_KEY].newValue);
      }
    });
  }

  const NON_TEXT_INPUT_TYPES = new Set([
    'button',
    'checkbox',
    'color',
    'file',
    'hidden',
    'image',
    'radio',
    'range',
    'reset',
    'submit'
  ]);

  function isTextInput(el) {
    if (!(el instanceof HTMLInputElement)) return false;
    const type = (el.type || 'text').toLowerCase();
    return !NON_TEXT_INPUT_TYPES.has(type);
  }

  function isEditableElement(el) {
    if (!el || !(el instanceof Element)) return false;
    if (el instanceof HTMLTextAreaElement) return !el.disabled && !el.readOnly;
    if (isTextInput(el)) return !el.disabled && !el.readOnly;
    if (el instanceof HTMLElement && el.isContentEditable) return true;
    return false;
  }

  function findEditableTarget(event) {
    const path = typeof event.composedPath === 'function' ? event.composedPath() : [];
    for (const node of path) {
      if (isEditableElement(node)) return node;
    }

    let active = document.activeElement;
    while (active && active.shadowRoot && active.shadowRoot.activeElement) {
      active = active.shadowRoot.activeElement;
    }
    if (isEditableElement(active)) return active;

    if (event.target instanceof Element) {
      const closestEditable = event.target.closest(
        'input, textarea, [contenteditable="true"], [contenteditable=""], [contenteditable="plaintext-only"]'
      );
      if (isEditableElement(closestEditable)) return closestEditable;
    }

    return null;
  }

  function isPasteShortcut(e) {
    const key = (e.key || '').toLowerCase();
    const isCtrlOrCmdV = (e.ctrlKey || e.metaKey) && !e.altKey && key === 'v';
    const isShiftInsert = e.shiftKey && !e.ctrlKey && !e.metaKey && !e.altKey && e.key === 'Insert';
    return isCtrlOrCmdV || isShiftInsert;
  }

  function insertIntoInputOrTextarea(el, text) {
    const proto =
      el instanceof HTMLTextAreaElement
        ? HTMLTextAreaElement.prototype
        : HTMLInputElement.prototype;
    const nativeSetter = Object.getOwnPropertyDescriptor(proto, 'value')?.set;

    let nextValue;
    let nextCursor = null;

    let start = null;
    let end = null;
    try {
      start = el.selectionStart;
      end = el.selectionEnd;
    } catch (_) {
      // Input types like "number" or "email" may throw on selectionStart
    }

    if (typeof start === 'number' && typeof end === 'number') {
      const current = el.value || '';
      nextValue = current.slice(0, start) + text + current.slice(end);
      nextCursor = start + text.length;
    } else {
      nextValue = (el.value || '') + text;
    }

    if (nativeSetter) {
      nativeSetter.call(el, nextValue);
    } else {
      el.value = nextValue;
    }

    if (nextCursor !== null) {
      try {
        el.setSelectionRange(nextCursor, nextCursor);
      } catch (_) {
        // Ignore if selection range is unsupported for this input type
      }
    }

    el.dispatchEvent(
      new InputEvent('input', {
        bubbles: true,
        composed: true,
        inputType: 'insertFromPaste',
        data: text
      })
    );
    el.dispatchEvent(new Event('change', { bubbles: true, composed: true }));
  }

  function insertIntoContentEditable(el, text) {
    const sel = window.getSelection();
    if (!sel || sel.rangeCount === 0) {
      el.textContent = (el.textContent || '') + text;
    } else {
      const range = sel.getRangeAt(0);
      range.deleteContents();
      const textNode = document.createTextNode(text);
      range.insertNode(textNode);
      range.setStartAfter(textNode);
      range.collapse(true);
      sel.removeAllRanges();
      sel.addRange(range);
    }

    el.dispatchEvent(
      new InputEvent('input', {
        bubbles: true,
        composed: true,
        inputType: 'insertFromPaste',
        data: text
      })
    );
  }

  function forceInsertText(target, text) {
    target.focus();

    // Try execCommand('insertText') first so the browser fires native beforeinput/input
    // events and preserves undo history (works for input, textarea, and contenteditable).
    let inserted = false;
    try {
      inserted = document.execCommand('insertText', false, text);
    } catch (_) {
      inserted = false;
    }

    if (inserted) return;

    if (target instanceof HTMLInputElement || target instanceof HTMLTextAreaElement) {
      insertIntoInputOrTextarea(target, text);
    } else if (target instanceof HTMLElement && target.isContentEditable) {
      insertIntoContentEditable(target, text);
    }
  }

  // Capture-phase keydown: stop page scripts from blocking Ctrl+V / Cmd+V / Shift+Insert
  window.addEventListener(
    'keydown',
    (e) => {
      if (!enabled || !isPasteShortcut(e)) return;
      if (findEditableTarget(e)) {
        e.stopImmediatePropagation();
      }
    },
    true
  );

  // Capture-phase paste: let the page handle paste normally if it allows it;
  // only force-insert if a page listener called preventDefault().
  window.addEventListener(
    'paste',
    (e) => {
      if (!enabled) return;
      const target = findEditableTarget(e);
      if (!target) return;

      const text = e.clipboardData?.getData('text/plain');
      if (typeof text !== 'string' || text.length === 0) return;

      setTimeout(() => {
        if (e.defaultPrevented) {
          forceInsertText(target, text);
        }
      }, 0);
    },
    true
  );
})();
