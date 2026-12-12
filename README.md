# Shifts

### One chat. Eleven different ways to think.

**Shifts** is a multi-persona AI chat app for learning, creating, building, planning, and talking things through. Switch between focused AI companions, ask the general-purpose Assistant, or bring a local OpenAI-compatible model of your own.

**Built with React, FastAPI, Groq, and Supabase.**

[Authentication setup](docs/AUTH_SETUP.md) · [License](LICENSE)

---

## What you can do

- **Pick a Shift for the moment.** Each persona has its own role, tone, and boundaries.
- **Switch to Assistant mode** for general-purpose help, conversation context, and built-in tools for web search, webpage reading, calculations, and date/time.
- **Get a second perspective.** Council mode asks Neo, Pulse, and Nyra to respond to the same prompt.
- **Chat with images** or use voice input. Voice mode can also read responses aloud.
- **Use Maya without signing in** for an anonymous, supportive conversation.
- **Connect a local model** through an OpenAI-compatible endpoint, including a local or tunneled server.
- **Keep your chats across devices.** Account-scoped browser history syncs through Supabase after the [cloud history migration](docs/CLOUD_HISTORY.md) is applied.
- **Use a responsive interface** with light/dark themes, onboarding, persona browsing, and conversation history.

## Meet the Shifts

| Shift | Best for |
| --- | --- |
| **Aisha** | Finding the right Shift and getting everyday help |
| **Maya** | Calm reflection, emotional clarity, and venting |
| **Zenith** | Step-by-step learning, revision, and quizzes |
| **Aria** | English fluency, grammar, and communication |
| **Vikram** | Career planning, resumes, and mock interviews |
| **Neo** | Coding, debugging, and software design |
| **Pulse** | Focus, priorities, and honest reality checks |
| **Nyra** | Writing, content, hooks, and ideas |
| **Kaya** | Sustainable fitness and everyday meal planning |
| **Artha** | Budgeting and personal-finance clarity |
| **Diya** | Casual Hinglish conversation and everyday advice |

## How it fits together

```text
React + Vite
  ├─ Supabase sign-in and account-scoped browser history
  ├─ Persona chat, Assistant mode, streaming, images, and voice
  └─ Local-model settings
          │ HTTP / Server-Sent Events
          ▼
FastAPI
  ├─ Authentication and persona/API routes
  ├─ Safety, persona memory, and optional Redis
  ├─ Groq, optional Gemini, or configured local LLM
  └─ Assistant tools and audio transcription
```

Persona conversations and Assistant conversations use separate backend routes. A Supabase access token protects account routes; the API verifies it with Supabase rather than trusting a user ID supplied by the browser. Conversation transcripts stay cached in local storage and synchronize to Supabase after the cloud history migration is applied.

## Run locally

### Prerequisites

- Python 3.10+
- Node.js 22.12+ and npm
- A [Groq API key](https://console.groq.com/keys)
- A Supabase project for sign-in and account features

> **Note:** `GROQ_API_KEY` is required to start the backend, including when you plan to use a local model. Gemini is an optional additional provider. Anonymous Maya chat does not require signing in, but still uses the configured backend.

### 1. Configure and start the backend

From the repository root, create and activate a virtual environment:

```powershell
python -m venv .venv
.\.venv\Scripts\Activate.ps1
```

Install dependencies and create your local environment file:

```powershell
pip install -r backend\requirements.txt
Copy-Item .env.example .env
```

Edit `.env` and set your Groq key. For account sign-in, also set the Supabase project URL and public publishable key:

```dotenv
GROQ_API_KEY=your_groq_api_key
SUPABASE_URL=https://your-project.supabase.co
SUPABASE_PUBLISHABLE_KEY=your_publishable_key
```

Then start the API from the repository root:

```powershell
uvicorn backend.main:app --reload --port 8000
```

The API is at `http://localhost:8000`; interactive docs are at `http://localhost:8000/docs`.

### 2. Configure and start the frontend

In a second terminal:

```powershell
Copy-Item frontend\.env.example frontend\.env.local
Set-Location frontend
npm ci
npm run dev
```

Set `VITE_SUPABASE_URL` and `VITE_SUPABASE_PUBLISHABLE_KEY` in `frontend/.env.local` to the same Supabase project used by the backend. `VITE_API_URL` defaults to `http://localhost:8000` on localhost. Open the Vite URL printed in the terminal, usually `http://localhost:5173`.

For signup, email confirmation, Google sign-in, and password recovery, complete the provider and redirect configuration in the [Supabase authentication guide](docs/AUTH_SETUP.md). Never put a Supabase secret or `service_role` key in a `VITE_*` variable.

### Optional configuration

| Variable | Purpose |
| --- | --- |
| `GEMINI_API_KEY` | Enables the optional Gemini provider |
| `REDIS_URL` | Shared Redis for persona and emotion memory, response cache and rate limiting |
| `SHIFTS_REQUIRE_REDIS` | Set to `true` for multi-instance deployment; startup and shared-memory operations fail when Redis is unavailable |
| `FRONTEND_ORIGINS` | Comma-separated additional frontend origins allowed by backend CORS |
| `VITE_API_URL` | Frontend API base URL; set this for a non-local backend |

Other provider, knowledge-retrieval, and model settings are read in the backend; see `backend/groq_handler.py` and `backend/knowledge_fetcher.py`.

## API at a glance

Private routes require `Authorization: Bearer <supabase-access-token>`, except anonymous Maya routes.

| Method | Endpoint | Purpose |
| --- | --- | --- |
| `GET` | `/health` | Health check |
| `GET` | `/modes/list` | List available persona keys and names |
| `POST` | `/chat` · `/chat/stream` | Persona text chat |
| `POST` | `/chat/image` · `/chat/image/stream` | Persona image chat |
| `POST` | `/assistant/chat` · `/assistant/chat/stream` | General Assistant chat |
| `POST` | `/assistant/image` · `/assistant/image/stream` | Assistant image chat |
| `POST` | `/maya/anonymous/chat` · `/maya/anonymous/chat/stream` | Anonymous Maya chat |
| `POST` | `/audio/transcribe` | Transcribe an audio recording |
| `POST` | `/local-llm/test` | Test a configured local-model endpoint |
| `GET` / `POST` | `/memory` · `/memory/update` | Read or update default-persona memory |

Persona image uploads accept JPEG, PNG, GIF, or WebP up to 5 MB. Audio transcription accepts supported audio formats up to 10 MB. Uploaded images are temporary inputs and are not served from a public upload directory.

## Development

Run backend tests from the repository root:

```powershell
python -m pytest tests -q -p no:cacheprovider
```

Run frontend checks from `frontend`:

```powershell
npm run lint
npm run build
npm run test:auth
```

Useful project locations:

```text
backend/
  main.py                 FastAPI app and API routes
  assistant.py            General Assistant routes and context handling
  groq_handler.py         Provider calls, streaming, and persona generation
  personas.py             Persona definitions and aliases
  safety_engine.py        Safety and crisis-response helpers
  local_llm.py            OpenAI-compatible local-model adapter
  tools.py                Assistant tools
  emotion/                Emotion engine and persona state

frontend/
  src/App.jsx             App shell and chat experience
  src/components/         Auth, chat, history, onboarding, and persona UI
  src/hooks/              Chat, request, conversation, and auth state
  src/lib/                API, auth, streaming, voice, and preference helpers

tests/                    Backend tests
docs/AUTH_SETUP.md        Supabase configuration guide
```

## Safety and privacy

Shifts includes safety checks and persona-specific boundaries, but AI output can still be wrong or incomplete. It is not a substitute for professional medical, mental-health, legal, or financial advice, or emergency services.

Signed-in routes verify Supabase sessions. Browser chat history is account-scoped local storage, not encrypted cloud storage; anyone with access to that browser profile may be able to access it. Keep API keys in local environment files or hosting-provider secrets, and do not commit them.

## License

Shifts is distributed under the [Apache License 2.0](LICENSE).
