# Sticker Clicker

Generate die-cut stickers with Nano Banana 3 (`gemini-nano-banana-3`), apply them to interactive 3D objects or a spinning postcard rack, stick them onto the studio canvas, and export real-scale A4 PDF print sheets.

Built with React, TypeScript, Tailwind CSS, Three.js, Express, jsPDF, and `@google/genai`.

## Prerequisites

- Node.js 22+
- A Google Gemini API key

## Setup

1. Install dependencies:

   ```bash
   npm install
   ```

2. Create a `.env` file from `.env.example` and add your Gemini API key:

   ```bash
   cp .env.example .env
   ```

   Set `GEMINI_API_KEY` in `.env` (in Google AI Studio, this is injected automatically on the server).

## Development

Run the full-stack development server (Express API + Vite middleware on port 3000):

```bash
npm run dev
```

Then open `http://localhost:3000`.

## Typecheck, Build & Production

Typecheck:

```bash
npm run lint
```

Build frontend and Express server bundle:

```bash
npm run build
```

Start production server:

```bash
npm start
```
