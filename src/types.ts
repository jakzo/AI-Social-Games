declare global {
  class SpeechRecognition extends EventTarget {
    constructor();
    continuous: boolean;
    interimResults: boolean;
    lang: string;
    start(): void;
    stop(): void;
  }

  interface SpeechRecognitionEvent {
    results: SpeechRecognitionResultList;
  }

  interface SpeechRecognitionErrorEvent {
    error: string;
  }

  interface Window {
    SpeechRecognition: typeof SpeechRecognition;
  }
}

export const GAME_MASTER_ID = "system";

export type Role = "Villager" | "Mafia" | "Doctor" | "Detective";

export type DeathCause = "vote" | "mafia";

export type CharacterId = string | typeof GAME_MASTER_ID;

export interface CharacterProfile {
  name: string;
  avatar: string; // Emoji
  bio: string;
}

export type TTSMode = "none" | "speech" | "all";

export interface Character extends CharacterProfile {
  id: CharacterId;
  role: Role;
  voice?: SpeechSynthesisVoice;
  isAlive: boolean;
  isHuman: boolean;
  history: ChatMessage[]; // Personal history/memory
  death?: {
    day: number;
    cause: DeathCause;
  };
}

export interface LLMMetadata {
  systemPrompt?: string;
  input: string;
  response: string;
  model?: string;
  reasoning?: string;
}

export interface ChatMessage {
  id: string;
  speakerId: CharacterId;
  type: "thought" | "speech" | "system" | "action" | "streaming";
  content: string;
  day: number;
  timestamp: number;
  llmMetadata?: LLMMetadata;
  actionInfo?: string;
  actionType?: string;
}

export type GamePhase =
  | "setup"
  | "day_discussion"
  | "voting"
  | "night_action"
  | "game_over";

export interface HumanAction {
  type: "vote" | "kill" | "save" | "investigate";
  actorId: string;
  targets: { id: string; name: string; avatar: string }[];
}

export interface GameState {
  phase: GamePhase;
  day: number;
  characters: Character[];
  messages: ChatMessage[]; // Public board
  winner: "Villager" | "Mafia" | null;
  systemVoice?: SpeechSynthesisVoice;
  spokenInCurrentDay: string[];
  dayTimer: number; // Seconds remaining in the day discussion
  humanAction: HumanAction | null;
  votes: Record<string, string | "skip">; // voterId -> targetId
}
