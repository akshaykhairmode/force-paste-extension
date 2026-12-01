const STORAGE_KEY = 'forcePasteEnabled';
const toggle = document.getElementById('toggle');
const statusEl = document.getElementById('status');

function render(enabled) {
  toggle.checked = enabled;
  statusEl.textContent = enabled
    ? 'Active: paste is forced on blocked fields.'
    : 'Paused: pages handle paste normally.';
}

chrome.storage.local.get({ [STORAGE_KEY]: true }, (res) => {
  render(Boolean(res[STORAGE_KEY]));
});

toggle.addEventListener('change', () => {
  const enabled = toggle.checked;
  chrome.storage.local.set({ [STORAGE_KEY]: enabled }, () => {
    render(enabled);
  });
});
