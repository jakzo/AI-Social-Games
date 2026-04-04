import {
  Character,
  GamePhase,
  ChatMessage,
  LLMMetadata,
  CharacterId,
  GAME_MASTER_ID,
} from "../types";
import { LLMService } from "./LLMService";
import { badVoiceNames, goodVoiceNames } from "./SpeechService";

const messageHistoryLimit = 100;

export interface LlmResponse {
  thought: string;
  speech?: string;
  action?: string;
  decision?: string;
  llmMetadata?: LLMMetadata;
}

function getRoleDescription(role: string): string {
  switch (role) {
    case "Mafia":
      return "Kill all villagers. Deceive them.";
    case "Villager":
      return "Find and vote out the Mafia.";
    case "Doctor":
      return "Protect one person each night.";
    case "Detective":
      return "Investigate one person each night.";
    default:
      return "Survive.";
  }
}

function parseLlmResponse(text: string): LlmResponse {
  // Regex looking for THOUGHT: ... SPEECH: ... or ACTION: ...
  const thought =
    text.match(/THOUGHT:\s*(.*?)(?=(SPEECH:|ACTION:|DECISION:|$))/is)?.[1] ||
    "";
  const speech = text.match(
    /SPEECH:\s*["”“]?(.*?)["”“]?[\s\n]*(?=(ACTION:|DECISION:|$))/is,
  )?.[1];
  const action = text.match(/ACTION:\s*(.*?)(?=(DECISION:|$))/is)?.[1];
  const decision = text.match(/DECISION:\s*(.*?)(?=$)/is)?.[1];

  return {
    thought: thought.trim(),
    speech: speech ? speech.trim() : undefined,
    action: action ? action.trim() : undefined,
    decision: decision ? decision.trim() : undefined,
  };
}

export async function generateCharacterResponse(
  character: Character,
  phase: GamePhase,
  day: number,
  globalHistory: ChatMessage[],
  players: Character[],
  onUpdate?: (currentText: string) => void,
  signal?: AbortSignal,
): Promise<LlmResponse> {
  const roleDesc = getRoleDescription(character.role);

  // Filter history: Public messages + Own Thoughts only
  const context = globalHistory
    .filter(
      (m) =>
        m.type === "system" ||
        m.type === "speech" ||
        (m.type === "thought" && m.speakerId === character.id),
    )
    .slice(-messageHistoryLimit) // Context window
    .map((m) => {
      const time = new Date(m.timestamp).toLocaleTimeString();
      if (m.type === "thought")
        return `[${time}] ${m.speakerId} (private thought): ${m.content}`;
      if (m.type === "system") return `[${time} - GAME EVENT] ${m.content}`;
      return `[${time}] ${m.speakerId}: ${m.content}`;
    })
    .join("\n");

  const alivePlayers = players.filter((p) => p.isAlive);

  let systemPrompt = `You are playing a game of Mafia. Each night after the day's discussion finishes one person will be voted out by the village (unless there is a tie or everyone abstains), one person will be killed by the mafia, the person killed by the mafia may be saved by a doctor, and one person may be investigated by a detective.
You are ${character.name}, with bio: ${character.bio}
Your Role is: ${character.role}. 
Role Goal: ${roleDesc}

Current Phase: Day ${day}, ${phase}.
Alive Players:
${alivePlayers
  .map((p) => `- ${p.name} (ID: ${p.id})`) // no bio since when they see it they tend to vote based on it
  // .map((p) => `- ${p.name} (ID: ${p.id}, Bio: ${p.bio})`)
  .join("\n")}
Dead Players:
${players
  .filter((p) => !p.isAlive)
  .map(
    (p) =>
      `- ${p.name} (ID: ${p.id}, Died on day ${p.death?.day} by ${p.death?.cause}, Role: ${p.death?.cause === "vote" ? p.role : "unknown"})`,
  )
  .join("\n")}

Instructions:
- Stay in character.
- Try to win the game by pointing out lies and inconsistencies in other players' stories.
- Do not make up things which are not in the history, judge only by what has been said there.
- If you are ready to vote or skip, make your intentions known.
- Be concise (1-2 sentences).
- Others do not know your role or bio.
- If you are Mafia, do NOT reveal it. If you are doctor or detective, be careful when to reveal it.
`;

  let userPrompt = "";
  const allowSkipping = true;

  const characterReminder = `(${character.name} with role ${character.role})`;

  if (phase === "day_discussion") {
    systemPrompt += `\nGoal: Discuss who might be Mafia. Defend yourself if accused.`;
    userPrompt = `Recent Conversation:
${context}

Based on this, what do you ${characterReminder} think and what do you say?

Format:
THOUGHT: [Your internal monologue]
SPEECH: [What you say out loud]`;
  } else if (phase === "voting") {
    systemPrompt += `\nGoal: Vote for one player to eliminate, or skip if you're unsure.`;
    userPrompt = `Recent Conversation:
${context}

Who do you vote to eliminate? You ${characterReminder} can vote for a player ID${allowSkipping ? " or abstain" : ""}.
Allowed targets: ${alivePlayers
      .filter((p) => p.id !== character.id) // everyone but yourself
      .map((p) => p.name)
      .join(", ")}

Format:
THOUGHT: [Your reasoning]
ACTION: [The ID of the player you are voting for${allowSkipping ? ' or "SKIP" to abstain' : ""}]`;
  } else if (phase === "night_action") {
    if (character.role === "Mafia") {
      const mafia = players.filter((p) => p.role === "Mafia");
      userPrompt = `Game History:
${context}

Who do you ${characterReminder} want to KILL tonight?
Mafia: ${players
        .filter((p) => p.role === "Mafia")
        .map((p) => p.name)
        .join(", ")}
Allowed targets: ${alivePlayers
        // everyone but yourself if 1 mafia, otherwise allowed to kill mafia
        .filter((p) => mafia.length > 1 || p.id !== character.id)
        .map((p) => p.name)
        .join(", ")}

Format:
THOUGHT: [Why this target?]
ACTION: [ID of target]`;
    } else if (character.role === "Doctor") {
      const lastSavedId = globalHistory
        .filter(
          (m) =>
            m.day === day - 1 &&
            m.speakerId === character.id &&
            m.actionType === "save",
        )
        .slice(-1)[0]?.actionInfo;
      userPrompt = `Game History:
${context}

Who do you ${characterReminder} want to SAVE from the Mafia tonight?
Note: You can save yourself, but you are not allowed to save the same person twice in a row.
Allowed targets: ${alivePlayers
        .filter((p) => p.id !== lastSavedId) // everyone but the person you saved last night
        .map((p) => p.name)
        .join(", ")}

Format:
THOUGHT: [Why this target?]
ACTION: [ID of target]`;
    } else if (character.role === "Detective") {
      userPrompt = `Game History:
${context}

Who do you ${characterReminder} want to INVESTIGATE to see if they are Mafia?
Allowed targets: ${alivePlayers
        .filter((p) => p.id !== character.id) // everyone but yourself
        .map((p) => p.name)
        .join(", ")}
Format:
THOUGHT: [Why this target?]
ACTION: [ID of target]`;
    } else {
      // Villager
      return { thought: "I hope I survive the night.", action: "sleep" };
    }
  } else {
    return { thought: "Waiting...", speech: "..." };
  }

  let fullResponse = "";
  let metadata: LLMMetadata | undefined;

  try {
    const result = await LLMService.streamResponse(
      userPrompt,
      systemPrompt,
      (token: string) => {
        fullResponse += token;
        if (onUpdate) onUpdate(fullResponse);
      },
      (fullText: string) => {
        fullResponse = fullText;
      }, // On Complete
      (err: Error) => {
        throw err;
      }, // On Error
      undefined,
      undefined,
      signal,
    );

    metadata = {
      systemPrompt: result.systemPrompt,
      input: result.input,
      response: result.response,
      model: result.model,
      reasoning: result.reasoning,
    };

    const parsed = parseLlmResponse(result.response);
    return { ...parsed, llmMetadata: metadata };
  } catch (e) {
    console.error("LLM Error", e);
    return {
      thought: "(Error connecting to AI)",
      speech: "...",
    };
  }
}

export async function generateGameMasterDecision(
  phase: GamePhase,
  day: number,
  globalHistory: ChatMessage[],
  alivePlayers: Character[],
  onUpdate?: (currentText: string) => void,
  signal?: AbortSignal,
): Promise<LlmResponse> {
  // Game Master sees ALL history including thoughts
  const context = globalHistory
    .map((m) => {
      const time = new Date(m.timestamp).toLocaleTimeString();
      const speaker = m.speakerId === "system" ? "System" : m.speakerId;
      return `[${time}] ${speaker} (${m.type}): ${m.content}`;
    })
    .join("\n");

  // Count speeches in current day to determine nudging
  const dayStartIndex = globalHistory.findIndex(
    (m) => m.type === "system" && m.content.includes("Day"),
  );
  const speechesThisPhase = globalHistory
    .slice(dayStartIndex)
    .filter((m) => m.type === "speech");

  const systemPrompt = `You are the Game Master of a Mafia game story.
Current Phase: Day ${day}, ${phase}.
Alive Players:
${alivePlayers
  .map((p) => `- ${p.name} (ID: ${p.id}, Role: ${p.role}, Bio: ${p.bio})`)
  .join("\n")}

Your goal is to decide who speaks next.
You see everyone's thoughts and speech.
Decide who should speak next based on who you think wants to talk most.
If a player is being accused, allow them to respond before moving to voting.
Prioritise allowing players to respond to a direct accusation or question.
If the conversation is going in circles, pick someone who hasn't spoken in a while.

Instructions:
- Pick the NEXT SPEAKER from the alive players.
- Explain your decision in your thought in no more than 2 sentences.`;

  const lastSpeakerId = globalHistory
    .filter((m) => m.type === "speech")
    .slice(-1)[0]?.speakerId;

  const lastSpeakerNote = lastSpeakerId
    ? " Note that you cannot pick the last speaker again."
    : "";

  const prompt =
    day === 1 && speechesThisPhase.length === 0
      ? `State:\n${context}\n\nWho speaks first?`
      : `Story So Far:\n${context}\n\nWho speaks next?${lastSpeakerNote}`;
  const userPrompt = `${prompt} Allowed choices: ${alivePlayers
    .filter((p) => p.id !== lastSpeakerId && !p.isHuman)
    .map((p) => p.id)
    .join(", ")}

Format:
THOUGHT: [Why this decision?]
DECISION: [ID of next speaker]`;

  let fullResponse = "";
  let metadata: LLMMetadata | undefined;

  try {
    const result = await LLMService.streamResponse(
      userPrompt,
      systemPrompt,
      (token: string) => {
        fullResponse += token;
        if (onUpdate) onUpdate(fullResponse);
      },
      () => {},
      (err: Error) => {
        throw err;
      },
      "off",
      undefined,
      signal,
    );

    metadata = {
      systemPrompt: result.systemPrompt,
      input: result.input,
      response: result.response,
      model: result.model,
      reasoning: result.reasoning,
    };

    const parsed = parseLlmResponse(result.response);

    return { ...parsed, llmMetadata: metadata };
  } catch (e) {
    console.error("Game Master Error", e);
    return {
      thought: "Error connecting to Game Master, picking random.",
      decision:
        alivePlayers[Math.floor(Math.random() * alivePlayers.length)]?.id ||
        "VOTE",
    };
  }
}

export async function assignVoices(
  characters: Character[],
  availableVoices: SpeechSynthesisVoice[],
  signal?: AbortSignal,
): Promise<Map<CharacterId, SpeechSynthesisVoice>> {
  const availableVoiceNames = availableVoices.map((v) => v.name);
  const systemPrompt = `You are a creative director. You need to assign the best fitting voice names to characters for a Mafia game.

Instructions:
- Assign one unique voice to each character and one for the game master.
- Match individual personalities/bios to voice names if they sound like they match gender and age.
- Make sure to use the high quality voices first and only use the others if there are no high quality ones left.
- Return ONLY a list in this format with one line per character:
ID: [Character ID] | VOICE: [Voice Name]`;

  const input = `Characters:
${characters
  .map(
    (c) =>
      `- ID: ${c.id} (Name: ${c.name}, Avatar: ${c.avatar}, Bio: ${c.bio})`,
  )
  .join("\n")}
- ${GAME_MASTER_ID} (voice of the game master, narrator and other system messages)

High Quality Voice Names:
${availableVoiceNames.filter((v) => goodVoiceNames.has(v)).join("\n")}

Low Quality Voice Names:
${availableVoiceNames
  .filter((v) => !goodVoiceNames.has(v) && !badVoiceNames.has(v))
  .join("\n")}`;

  const assignments = new Map<CharacterId, SpeechSynthesisVoice>();
  try {
    const result = await LLMService.streamResponse(
      input,
      systemPrompt,
      () => {},
      () => {},
      (err: Error) => {
        throw err;
      },
      "off",
      undefined,
      signal,
    );

    const lines = result.response.split("\n");
    for (const line of lines) {
      const match = /ID:\s*(.*?)\s*\|\s*VOICE:\s*(.*?)\s*$/.exec(line);
      if (match) {
        const [, characterId, voiceName] = match;
        assignments.set(
          characterId,
          availableVoices.find((v) => v.name === voiceName)!,
        );
      }
    }
  } catch (err) {
    console.error("Error assigning voices to characters:", err);
  }
  return assignments;
}
