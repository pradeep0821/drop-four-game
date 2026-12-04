const STORE_KEY = 'dropfour_game_chat_v1';
const MAX_MESSAGES = 40;

function readMessages(gameId) {
  try {
    const all = JSON.parse(localStorage.getItem(STORE_KEY) || '{}');
    return Array.isArray(all[gameId]) ? all[gameId] : [];
  } catch {
    return [];
  }
}

function writeMessage(gameId, message) {
  try {
    const all = JSON.parse(localStorage.getItem(STORE_KEY) || '{}');
    const messages = Array.isArray(all[gameId]) ? all[gameId] : [];
    if (message.id && messages.some((item) => item.id === message.id)) return false;
    all[gameId] = [...messages, message].slice(-MAX_MESSAGES);
    localStorage.setItem(STORE_KEY, JSON.stringify(all));
    return true;
  } catch {
    return false;
  }
}

export function mountGameChat(root, gameId = 'drop-four', playerName = 'Player', { onSend } = {}) {
  if (!root) return { destroy() {} };
  const mobile = window.matchMedia('(max-width: 700px)');
  let unread = 0;
  root.innerHTML = `
    <section class="game-chat" aria-label="Chat and reactions">
      <div class="game-chat-head"><div class="game-chat-title"><h3>Game chat</h3><p>Chat with your room</p></div>
        <button class="game-chat-toggle" type="button" aria-expanded="false"><span class="game-chat-dot" aria-hidden="true"></span><span class="game-chat-toggle-label">Chat</span></button></div>
      <div class="game-chat-content">
        <div class="game-chat-content-head"><span>Messages</span><button class="game-chat-close" type="button" aria-label="Close chat">×</button></div>
        <ol class="game-chat-messages" aria-live="polite" aria-label="Chat messages"></ol>
        <form class="game-chat-form"><label class="sr-only" for="game-chat-input">Message</label>
          <input id="game-chat-input" maxlength="160" placeholder="Write a message…" autocomplete="off">
          <button class="btn sm" type="button" data-chat-send>Send</button>
        </form>
      </div>
    </section>`;
  const list = root.querySelector('.game-chat-messages');
  const form = root.querySelector('.game-chat-form');
  const input = root.querySelector('#game-chat-input');
  const content = root.querySelector('.game-chat-content');
  const toggle = root.querySelector('.game-chat-toggle');
  const toggleLabel = root.querySelector('.game-chat-toggle-label');
  const dot = root.querySelector('.game-chat-dot');
  const panel = root.querySelector('.game-chat');
  const closeButton = root.querySelector('.game-chat-close');
  const sendButton = root.querySelector('[data-chat-send]');
  const setOpen = (open) => {
    panel.classList.toggle('is-open', open);
    content.setAttribute('aria-hidden', String(!open));
    content.inert = !open;
    toggle.setAttribute('aria-expanded', String(open));
    toggleLabel.textContent = open ? 'Close' : 'Chat';
    if (open) unread = 0;
    dot.classList.toggle('has-unread', unread > 0);
    dot.classList.toggle('is-active', open);
  };
  const render = () => {
    list.innerHTML = '';
    for (const item of readMessages(gameId).filter((entry) => entry.type !== 'reaction').slice(-MAX_MESSAGES)) {
      const row = document.createElement('li');
      row.className = 'game-chat-item';
      const who = document.createElement('strong');
      who.textContent = item.name || 'Player';
      const text = document.createElement('span');
      text.textContent = item.text;
      row.append(who, text);
      list.append(row);
    }
    list.scrollTop = list.scrollHeight;
  };
  const post = (text) => {
    const clean = String(text).trim();
    if (!clean || sendButton.disabled) return false;
    const name = String(playerName || 'Player').slice(0, 24);
    const message = { id: `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 9)}`, name, text: clean.slice(0, 160), type: 'message', at: Date.now() };
    if (!writeMessage(gameId, message)) return false;
    if (typeof onSend === 'function') onSend(message);
    render();
    return true;
  };
  const sendCurrentMessage = () => {
    if (!input.value.trim()) return;
    if (post(input.value)) input.value = '';
  };
  const onSubmit = (event) => { event.preventDefault(); sendCurrentMessage(); };
  const onSendPointerDown = (event) => { event.preventDefault(); sendCurrentMessage(); };
  const onSendClick = (event) => { if (event.detail === 0) sendCurrentMessage(); };
  const onToggle = () => setOpen(!panel.classList.contains('is-open'));
  const onClose = () => setOpen(false);
  const onClosePointerDown = (event) => {
    event.preventDefault();
    setOpen(false);
  };
  const onStorage = (event) => {
    if (event.key !== STORE_KEY) return;
    const incoming = readMessages(gameId);
    const previousCount = Number(root.dataset.messageCount || 0);
    if (incoming.length > previousCount) {
      const fresh = incoming.slice(previousCount);
      if (!panel.classList.contains('is-open')) unread += fresh.length;
    }
    render();
    root.dataset.messageCount = String(incoming.length);
    dot.classList.toggle('has-unread', unread > 0);
  };
  const onRemoteChat = (event) => {
    const message = event.detail;
    if (!message || message.gameId !== gameId || !message.text) return;
    if (writeMessage(gameId, { ...message, type: 'message' })) {
      if (!panel.classList.contains('is-open')) unread += 1;
      render();
      root.dataset.messageCount = String(readMessages(gameId).length);
      dot.classList.toggle('has-unread', unread > 0);
    }
  };
  form.addEventListener('submit', onSubmit);
  sendButton.addEventListener('pointerdown', onSendPointerDown);
  sendButton.addEventListener('click', onSendClick);
  toggle.addEventListener('click', onToggle);
  closeButton.addEventListener('pointerdown', onClosePointerDown);
  closeButton.addEventListener('click', onClose);
  window.addEventListener('storage', onStorage);
  window.addEventListener('dropfour:chat', onRemoteChat);
  setOpen(!mobile.matches);
  render();
  root.dataset.messageCount = String(readMessages(gameId).length);
  return { destroy() { form.removeEventListener('submit', onSubmit); sendButton.removeEventListener('pointerdown', onSendPointerDown); sendButton.removeEventListener('click', onSendClick); toggle.removeEventListener('click', onToggle); closeButton.removeEventListener('pointerdown', onClosePointerDown); closeButton.removeEventListener('click', onClose); window.removeEventListener('storage', onStorage); window.removeEventListener('dropfour:chat', onRemoteChat); root.innerHTML = ''; } };
}
