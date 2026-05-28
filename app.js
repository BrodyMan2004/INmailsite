const loginBtn = document.getElementById('loginBtn');
const refreshBtn = document.getElementById('refreshBtn');
const autoScanBtn = document.getElementById('autoScanBtn');
const mailList = document.getElementById('mailList');
const accountName = document.getElementById('accountName');
const messageView = document.getElementById('messageView');
const summaryBtn = document.getElementById('summaryBtn');
const replyBtn = document.getElementById('replyBtn');
const priorityBtn = document.getElementById('priorityBtn');
const categorizeBtn = document.getElementById('categorizeBtn');
const eventsBtn = document.getElementById('eventsBtn');
const sentimentBtn = document.getElementById('sentimentBtn');
const followupBtn = document.getElementById('followupBtn');
const translateBtn = document.getElementById('translateBtn');
const languageSelect = document.getElementById('languageSelect');
const voiceBtn = document.getElementById('voiceBtn');
const voiceStatus = document.getElementById('voiceStatus');
const scanStatus = document.getElementById('scanStatus');
const aiOutput = document.getElementById('aiOutput');
const toast = document.getElementById('toast');

let activeMessage = null;
let autoScanEnabled = false;
let autoScanTimer = null;
let recognition = null;
let voiceActive = false;

function showToast(text) {
  toast.textContent = text;
  toast.classList.remove('hidden');
  setTimeout(() => toast.classList.add('hidden'), 3000);
}

async function fetchJson(url, options = {}) {
  const res = await fetch(url, options);
  const body = await res.json();
  if (!res.ok) throw new Error(body.error || 'Request failed');
  return body;
}

function escapeHtml(text) {
  return text
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;');
}

function updateScanStatus() {
  scanStatus.textContent = autoScanEnabled ? 'Auto scan ON' : 'Auto scan OFF';
}

async function loadProfile() {
  try {
    const data = await fetchJson('/api/profile');
    accountName.textContent = data.email || data.name || 'Connected';
    document.getElementById('connectPanel').innerHTML = '<div class="connected-pill">Connected</div>';
    return true;
  } catch (err) {
    accountName.textContent = 'Not connected';
    return false;
  }
}

async function loadInbox(selectFirst = false) {
  try {
    const data = await fetchJson('/api/messages');
    mailList.innerHTML = '';
    if (!data.messages.length) {
      mailList.innerHTML = '<div class="placeholder">No recent emails found.</div>';
      return;
    }

    data.messages.forEach((item, index) => {
      const row = document.createElement('button');
      row.className = 'mail-item';
      row.dataset.messageId = item.id;
      row.innerHTML = `<strong>${item.subject}</strong><span>${item.from}</span><p>${item.snippet}</p>`;
      row.addEventListener('click', () => selectMessage(item.id));
      mailList.appendChild(row);
      if (selectFirst && index === 0) {
        row.classList.add('selected');
        selectMessage(item.id);
      }
    });

    if (!selectFirst) showToast('Inbox refreshed');
  } catch (err) {
    console.error(err);
    showToast('Unable to load inbox');
  }
}

async function selectMessage(id) {
  try {
    document.querySelectorAll('.mail-item.selected').forEach((item) => item.classList.remove('selected'));
    const selectedRow = document.querySelector(`.mail-item[data-message-id='${id}']`);
    if (selectedRow) selectedRow.classList.add('selected');

    const message = await fetchJson(`/api/message/${encodeURIComponent(id)}`);
    activeMessage = message;
    messageView.innerHTML = `
      <div class="message-header">
        <div>
          <div class="subject">${message.subject}</div>
          <div class="meta">${message.from}</div>
        </div>
      </div>
      <div class="message-body"><pre>${escapeHtml(message.body || message.snippet || '(No text)')}</pre></div>
    `;
  } catch (err) {
    console.error(err);
    showToast('Unable to load message');
  }
}

async function requireConnection() {
  const connected = await loadProfile();
  if (!connected) {
    const authRes = await fetchJson('/api/auth-url');
    window.location.href = authRes.url;
    return false;
  }
  return true;
}

async function handleAction(endpoint, payload = {}) {
  if (!activeMessage) {
    showToast('Select an email first');
    return null;
  }
  try {
    const data = await fetchJson(`/api/${endpoint}`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ body: activeMessage.body || activeMessage.snippet, ...payload })
    });
    const key = Object.keys(data).find((k) => k !== 'error');
    if (key) aiOutput.value = data[key];
    return data;
  } catch (err) {
    console.error(err);
    showToast(`${endpoint} failed`);
    return null;
  }
}

function toggleAutoScan() {
  autoScanEnabled = !autoScanEnabled;
  if (autoScanEnabled) {
    autoScanBtn.textContent = 'Auto Scan ON';
    startAutoScan();
    showToast('Auto scanning enabled');
  } else {
    autoScanBtn.textContent = 'Auto Scan';
    stopAutoScan();
    showToast('Auto scanning paused');
  }
  updateScanStatus();
}

function startAutoScan() {
  if (autoScanTimer) return;
  autoScanTimer = setInterval(() => {
    loadInbox(false);
  }, 45000);
}

function stopAutoScan() {
  clearInterval(autoScanTimer);
  autoScanTimer = null;
}

function setupVoiceRecognition() {
  const SpeechRecognition = window.SpeechRecognition || window.webkitSpeechRecognition;
  if (!SpeechRecognition) {
    voiceStatus.textContent = 'Voice commands not supported';
    voiceBtn.disabled = true;
    return;
  }

  recognition = new SpeechRecognition();
  recognition.lang = 'en-US';
  recognition.interimResults = false;
  recognition.continuous = false;

  recognition.addEventListener('result', (event) => {
    const transcript = event.results[0][0].transcript.toLowerCase();
    voiceStatus.textContent = `Heard: ${transcript}`;
    handleVoiceCommand(transcript);
  });

  recognition.addEventListener('end', () => {
    voiceActive = false;
    voiceBtn.textContent = 'Start Voice Command';
  });
}

function handleVoiceCommand(command) {
  if (command.includes('summary')) summaryBtn.click();
  else if (command.includes('reply') || command.includes('draft')) replyBtn.click();
  else if (command.includes('priority')) priorityBtn.click();
  else if (command.includes('categorize')) categorizeBtn.click();
  else if (command.includes('event')) eventsBtn.click();
  else if (command.includes('sentiment')) sentimentBtn.click();
  else if (command.includes('translate')) translateBtn.click();
  else if (command.includes('follow up') || command.includes('follow-up')) followupBtn.click();
  else showToast('Command not recognized');
}

loginBtn.addEventListener('click', async () => {
  await requireConnection();
});

refreshBtn.addEventListener('click', () => loadInbox(false));
autoScanBtn.addEventListener('click', toggleAutoScan);
summaryBtn.addEventListener('click', () => handleAction('summary'));
replyBtn.addEventListener('click', () => handleAction('reply'));
priorityBtn.addEventListener('click', () => handleAction('priority'));
categorizeBtn.addEventListener('click', () => handleAction('categorize'));
eventsBtn.addEventListener('click', () => handleAction('events'));
sentimentBtn.addEventListener('click', () => handleAction('sentiment'));
followupBtn.addEventListener('click', () => handleAction('followup'));
translateBtn.addEventListener('click', () => handleAction('translate', { language: languageSelect.value }));
voiceBtn.addEventListener('click', () => {
  if (!recognition) return;
  if (voiceActive) {
    recognition.stop();
    voiceActive = false;
    voiceBtn.textContent = 'Start Voice Command';
  } else {
    recognition.start();
    voiceActive = true;
    voiceBtn.textContent = 'Listening...';
    voiceStatus.textContent = 'Speak a command now';
  }
});

(async () => {
  setupVoiceRecognition();
  const connected = await loadProfile();
  if (connected) {
    await loadInbox(true);
    toggleAutoScan();
  }
})();
