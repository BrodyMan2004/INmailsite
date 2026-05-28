# Gmail AI App

A standalone dark-themed web app that connects to Gmail, loads your inbox, and generates AI summaries and reply drafts.

## Features
- Gmail sign-in using Google OAuth
- Inbox preview of recent messages
- Message detail viewer
- AI-powered email summary generation
- AI draft reply generation
- Sleek black glass-inspired UI

## Setup
1. Create a Google Cloud project and enable the Gmail API.
2. Create OAuth credentials (OAuth client ID) for a web application.
3. Set the authorized redirect URI to `http://localhost:3000/api/oauth2callback`.
4. Create a `.env` file in the project root with:

```env
GOOGLE_CLIENT_ID=your_google_client_id
GOOGLE_CLIENT_SECRET=your_google_client_secret
OPENAI_API_KEY=your_openai_api_key
SESSION_SECRET=some_random_secret
```

5. Install dependencies:

```bash
cd "c:\Users\gibbs\OneDrive\Desktop\Visual Studio Code Apps\gmail-ai-app"
npm install
```

6. Start the app:

```bash
npm start
```

7. Open `http://localhost:3000` in your browser.

## Notes
- The app stores OAuth tokens in server session memory, suitable for local use.
- Use your OpenAI API key to generate summaries and replies.
- Gmail API access must be granted by signing in through the app's login button.

## Customization
- Update `public/styles.css` to tune the dark glass aesthetic.
- Add new AI prompt behavior in `server.js` for advanced summaries or smart follow-ups.

## Troubleshooting
- If Gmail sign-in fails, verify your Google Cloud OAuth callback URI.
- If OpenAI generation fails, confirm `OPENAI_API_KEY` is valid and has access.
