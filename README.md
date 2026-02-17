# AI Social Games

A platform for playing social deduction games with AI characters powered by Large Language Models.

The project currently features a fully functional **Mafia** (also known as Werewolf) game where you can play alongside AI-driven townspeople and hidden mafia members.

## Features

- **AI Players**: Each AI character has its own personality, bio, and reasoning process.
- **Dynamic Dialogue**: Characters react to game events, accusations, and other players' statements using LLMs.
- **Speech Integration**: Supports Text-to-Speech (TTS) for character dialogue to enhance immersion.
- **Real-time Interaction**: A sleek UI built with React and Tailwind CSS.
- **Vite-powered**: Fast development and building process.

## Tech Stack

- **Frontend**: React 18, TypeScript
- **Styling**: Tailwind CSS
- **Build Tool**: Vite
- **AI Integration**: Custom LLM services for character behavior and game mastering.

## Getting Started

### Prerequisites

- Node.js (Latest LTS recommended)
- npm or yarn

### Installation

1. Clone the repository:

   ```bash
   git clone https://github.com/your-username/ai-social-games.git
   cd ai-social-games
   ```

2. Install dependencies:

   ```bash
   npm install
   ```

3. **Local LLM Server**: This app currently expects a local LLM server (like LM Studio) running at `http://localhost:1234`. Ensure your server is active and the API endpoint is accessible.

4. Start the development server:

   ```bash
   npm run dev
   ```

5. Open [http://localhost:3000](http://localhost:3000) in your browser.

## Deployment

This project is configured to automatically deploy to GitHub Pages via GitHub Actions whenever changes are pushed to the `main` branch.

## License

ISC License
