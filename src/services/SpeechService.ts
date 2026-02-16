export type TTSMode = "none" | "speech" | "all";

export const goodVoiceNames = new Set<string>([
  "Karen",
  "Daniel",
  "Moira",
  "Rishi",
  "Samantha",
  "Tessa",
  "Aman",
  "Tara",
  "Google US English",
  "Google UK English Female",
  "Google UK English Male",
]);

export const badVoiceNames = new Set<string>([
  "Bad News",
  "Bahh",
  "Albert",
  "Bells",
  "Boing",
  "Bubbles",
  "Cellos",
  "Wobble",
  "Good News",
  "Jester",
  "Organ",
  "Whisper",
  "Trinoids",
  "Zarvox",
]);

class SpeechService {
  public voices: SpeechSynthesisVoice[] = [];

  private synth: SpeechSynthesis | undefined = window.speechSynthesis;

  constructor() {
    this.loadVoices();
    this.synth?.addEventListener("voiceschanged", () => this.loadVoices());
  }

  private loadVoices() {
    this.voices =
      this.synth?.getVoices().filter((v) => v.lang.startsWith("en")) ?? [];
  }

  speak(
    text: string,
    voice?: SpeechSynthesisVoice,
    isMonologue?: boolean,
  ): Promise<void> {
    return new Promise(async (resolve) => {
      if (!this.synth || !text) {
        resolve();
        return;
      }

      // Stop any current speech
      if (this.synth.speaking) {
        this.synth.cancel();
        await new Promise((resolve) => setTimeout(resolve, 100));
      }

      const utterance = new SpeechSynthesisUtterance(text);
      if (isMonologue) {
        utterance.rate = 1.3;
        utterance.pitch = 1.3;
      } else {
        utterance.rate = 1.1;
      }
      if (voice) utterance.voice = voice;

      utterance.onend = () => {
        resolve();
      };

      utterance.onerror = (event) => {
        console.error("SpeechSynthesisUtterance error", event);
        resolve();
      };

      this.synth.speak(utterance);
    });
  }

  pause() {
    this.synth?.pause();
  }

  resume() {
    this.synth?.resume();
  }

  stop() {
    this.synth?.cancel();
  }
}

export const speechService = new SpeechService();
