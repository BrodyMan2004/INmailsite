const express = require('express');
const cors = require('cors');
const session = require('express-session');
const path = require('path');
const { google } = require('googleapis');
const { Configuration, OpenAIApi } = require('openai');
require('dotenv').config();

const app = express();
const PORT = process.env.PORT || 3000;
const CLIENT_ID = process.env.GOOGLE_CLIENT_ID;
const CLIENT_SECRET = process.env.GOOGLE_CLIENT_SECRET;
const REDIRECT_URI = process.env.GOOGLE_REDIRECT_URI || `http://localhost:${PORT}/api/oauth2callback`;
const OPENAI_API_KEY = process.env.OPENAI_API_KEY;

if (!CLIENT_ID || !CLIENT_SECRET || !OPENAI_API_KEY) {
  console.warn('Missing GOOGLE_CLIENT_ID, GOOGLE_CLIENT_SECRET, or OPENAI_API_KEY in .env');
}

const oauth2Client = new google.auth.OAuth2(CLIENT_ID, CLIENT_SECRET, REDIRECT_URI);
const openai = new OpenAIApi(new Configuration({ apiKey: OPENAI_API_KEY }));

app.use(cors());
app.use(express.json());
app.use(session({
  secret: process.env.SESSION_SECRET || 'gmail-ai-secret',
  resave: false,
  saveUninitialized: true,
  cookie: { secure: false }
}));

function authenticated(req, res, next) {
  if (req.session.tokens) {
    oauth2Client.setCredentials(req.session.tokens);
    next();
  } else {
    res.status(401).json({ error: 'Not authenticated' });
  }
}

function parseMessage(message) {
  const headers = message.payload.headers || [];
  const find = (name) => headers.find((h) => h.name.toLowerCase() === name.toLowerCase());
  return {
    subject: find('Subject')?.value || '(No subject)',
    from: find('From')?.value || '(Unknown sender)',
    to: find('To')?.value || '',
    snippet: message.snippet || '',
    body: extractBody(message.payload)
  };
}

function extractBody(payload) {
  if (!payload) return '';
  if (payload.mimeType === 'text/plain' && payload.body?.data) {
    return Buffer.from(payload.body.data, 'base64').toString('utf-8');
  }
  if (payload.parts) {
    const part = payload.parts.find((p) => p.mimeType === 'text/plain');
    if (part && part.body?.data) {
      return Buffer.from(part.body.data, 'base64').toString('utf-8');
    }
    const htmlPart = payload.parts.find((p) => p.mimeType === 'text/html');
    if (htmlPart && htmlPart.body?.data) {
      return Buffer.from(htmlPart.body.data, 'base64').toString('utf-8').replace(/<[^>]*>/g, '');
    }
  }
  return '';
}

app.get('/api/auth-url', (req, res) => {
  const scopes = [
    'https://www.googleapis.com/auth/gmail.readonly',
    'https://www.googleapis.com/auth/userinfo.email',
    'https://www.googleapis.com/auth/userinfo.profile'
  ];
  const authUrl = oauth2Client.generateAuthUrl({ access_type: 'offline', scope: scopes, prompt: 'consent' });
  res.json({ url: authUrl });
});

app.get('/api/oauth2callback', async (req, res) => {
  const code = req.query.code;
  if (!code) return res.status(400).send('Missing authorization code');
  try {
    const { tokens } = await oauth2Client.getToken(code);
    req.session.tokens = tokens;
    res.redirect('/');
  } catch (err) {
    console.error('OAuth callback error', err);
    res.status(500).send('Authentication failed');
  }
});

app.get('/api/profile', authenticated, async (req, res) => {
  try {
    const oauth2 = google.oauth2({ version: 'v2', auth: oauth2Client });
    const profile = await oauth2.userinfo.get();
    res.json(profile.data);
  } catch (err) {
    console.error(err);
    res.status(500).json({ error: 'Unable to load profile' });
  }
});

app.get('/api/messages', authenticated, async (req, res) => {
  try {
    const gmail = google.gmail({ version: 'v1', auth: oauth2Client });
    const list = await gmail.users.messages.list({ userId: 'me', maxResults: 20, q: 'is:inbox' });
    const messages = list.data.messages || [];
    const results = [];

    for (const msg of messages.slice(0, 12)) {
      const full = await gmail.users.messages.get({ userId: 'me', id: msg.id, format: 'metadata', metadataHeaders: ['Subject', 'From', 'Date'] });
      results.push({ id: msg.id, snippet: full.data.snippet, subject: full.data.payload.headers.find((h) => h.name === 'Subject')?.value || '(No subject)', from: full.data.payload.headers.find((h) => h.name === 'From')?.value || '(Unknown sender)' });
    }

    res.json({ messages: results });
  } catch (err) {
    console.error('Messages error', err);
    res.status(500).json({ error: 'Could not load messages' });
  }
});

app.get('/api/message/:id', authenticated, async (req, res) => {
  try {
    const gmail = google.gmail({ version: 'v1', auth: oauth2Client });
    const full = await gmail.users.messages.get({ userId: 'me', id: req.params.id, format: 'full' });
    res.json(parseMessage(full.data));
  } catch (err) {
    console.error(err);
    res.status(500).json({ error: 'Could not load message' });
  }
});

async function runOpenAI(prompt) {
  const completion = await openai.createChatCompletion({
    model: 'gpt-4o-mini',
    messages: [{ role: 'user', content: prompt }],
    max_tokens: 320,
    temperature: 0.3
  });
  return completion.data.choices[0].message?.content?.trim() || '';
}

app.post('/api/summary', authenticated, async (req, res) => {
  const { body } = req.body;
  if (!body) return res.status(400).json({ error: 'Missing message body' });
  try {
    const prompt = `Summarize the following Gmail message in a short, professional style and include key action items:\n\n${body}`;
    const text = await runOpenAI(prompt);
    res.json({ summary: text });
  } catch (err) {
    console.error('OpenAI error', err);
    res.status(500).json({ error: 'Summary generation failed' });
  }
});

app.post('/api/reply', authenticated, async (req, res) => {
  const { body } = req.body;
  if (!body) return res.status(400).json({ error: 'Missing message body' });
  try {
    const prompt = `You are a professional email assistant. Draft a polished response to the message below and include a friendly closing:\n\n${body}`;
    const text = await runOpenAI(prompt);
    res.json({ reply: text });
  } catch (err) {
    console.error('OpenAI reply error', err);
    res.status(500).json({ error: 'Reply generation failed' });
  }
});

app.post('/api/priority', authenticated, async (req, res) => {
  const { body } = req.body;
  if (!body) return res.status(400).json({ error: 'Missing message body' });
  try {
    const prompt = `Review the email below and determine whether it is urgent, time-sensitive, or low priority. Return a short label and a one-sentence reason.\n\n${body}`;
    const text = await runOpenAI(prompt);
    res.json({ priority: text });
  } catch (err) {
    console.error('Priority error', err);
    res.status(500).json({ error: 'Priority detection failed' });
  }
});

app.post('/api/categorize', authenticated, async (req, res) => {
  const { body } = req.body;
  if (!body) return res.status(400).json({ error: 'Missing message body' });
  try {
    const prompt = `Categorize the following email into one or more of these categories: Work, Personal, Finance, Travel, Promotions, Social, Security, Other. Provide one short category and one explanation.\n\n${body}`;
    const text = await runOpenAI(prompt);
    res.json({ categories: text });
  } catch (err) {
    console.error('Categorize error', err);
    res.status(500).json({ error: 'Categorization failed' });
  }
});

app.post('/api/events', authenticated, async (req, res) => {
  const { body } = req.body;
  if (!body) return res.status(400).json({ error: 'Missing message body' });
  try {
    const prompt = `Extract any dates, times, locations, or meeting details from this email. If none exist, say 'No meetings or events detected.'\n\n${body}`;
    const text = await runOpenAI(prompt);
    res.json({ events: text });
  } catch (err) {
    console.error('Events error', err);
    res.status(500).json({ error: 'Meeting extraction failed' });
  }
});

app.post('/api/sentiment', authenticated, async (req, res) => {
  const { body } = req.body;
  if (!body) return res.status(400).json({ error: 'Missing message body' });
  try {
    const prompt = `Analyze the emotional tone of this email and summarize it in one sentence. Then provide a sentiment label: Positive, Neutral, or Negative.\n\n${body}`;
    const text = await runOpenAI(prompt);
    res.json({ sentiment: text });
  } catch (err) {
    console.error('Sentiment error', err);
    res.status(500).json({ error: 'Sentiment analysis failed' });
  }
});

app.post('/api/followup', authenticated, async (req, res) => {
  const { body } = req.body;
  if (!body) return res.status(400).json({ error: 'Missing message body' });
  try {
    const prompt = `Read the email below and suggest whether a follow-up is needed. If yes, provide a brief follow-up reminder note and a suggested timeline.\n\n${body}`;
    const text = await runOpenAI(prompt);
    res.json({ followup: text });
  } catch (err) {
    console.error('Followup error', err);
    res.status(500).json({ error: 'Follow-up detection failed' });
  }
});

app.post('/api/translate', authenticated, async (req, res) => {
  const { body, language } = req.body;
  if (!body) return res.status(400).json({ error: 'Missing message body' });
  if (!language) return res.status(400).json({ error: 'Missing target language' });
  try {
    const prompt = `Translate the following email content into ${language}, preserving meaning and tone.\n\n${body}`;
    const text = await runOpenAI(prompt);
    res.json({ translation: text });
  } catch (err) {
    console.error('Translate error', err);
    res.status(500).json({ error: 'Translation failed' });
  }
});

app.use(express.static(path.join(__dirname, 'public')));

app.listen(PORT, () => {
  console.log(`Gmail AI App listening at http://localhost:${PORT}`);
});
