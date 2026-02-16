import { useState, useCallback, useEffect, useRef } from "react";
import {
  Character,
  GameState,
  Role,
  ChatMessage,
  CharacterProfile,
  GAME_MASTER_ID,
} from "../types";
import { INITIAL_CHARACTERS } from "../data/characters";
import {
  generateCharacterResponse,
  generateGameMasterDecision,
  assignVoices,
} from "../services/llm";
import { shuffle } from "../utils";
import { speechService } from "../services/SpeechService";
import { TTSMode } from "../types";

const numMessagesToBuffer = 4;

const buildCharacters = (
  initialCharacters: CharacterProfile[],
): Character[] => {
  const characterIds = initialCharacters.map((c) =>
    c.name.toLowerCase().replace(/[^a-z0-9]+/gi, "_"),
  );
  const characterIdsWithSuffix = characterIds.map((id, i) => {
    const countBefore = characterIds
      .slice(0, i)
      .filter((id2) => id2 === id).length;
    const countAfter = characterIds
      .slice(i + 1)
      .filter((id2) => id2 === id).length;
    const countTotal = countBefore + countAfter;
    const suffix = countBefore + 1;
    return countTotal > 1 ? id + "_" + suffix : id;
  });
  return initialCharacters.map((c, i) => ({
    ...c,
    id: characterIdsWithSuffix[i],
    role: "Villager", // Default for display
    isAlive: true,
    history: [],
  }));
};

const timerForNumPlayers = (numPlayers: number) => 30 + numPlayers * 6;

export function useMafiaGame() {
  const [isAutoPlaying, setIsAutoPlaying] = useState(true);
  const [ttsMode, setTTSMode] = useState<TTSMode>("speech");
  const [isSpeaking, setIsSpeaking] = useState(false);
  const [speechStartedAt, setSpeechStartedAt] = useState<number | null>(null);
  const [isSpeakingCharacter, setIsSpeakingCharacter] = useState(false);
  const [visualTimerOffset, setVisualTimerOffset] = useState(0);

  const [gameState, setGameState] = useState<GameState>({
    phase: "setup",
    day: 0,
    characters: buildCharacters(INITIAL_CHARACTERS),
    messages: [],
    winner: null,
    spokenInCurrentDay: [],
    dayTimer: 60,
  });

  const [isProcessing, setIsProcessing] = useState(false);
  // revealedCount controls how many messages from gameState.messages are shown to the user
  const [revealedCount, setRevealedCount] = useState(0);
  const abortControllerRef = useRef<AbortController | null>(null);
  const timerStartMsRef = useRef<number | null>(null);
  const pauseStartMsRef = useRef<number | null>(null);

  const abortAnyLLM = useCallback(() => {
    if (abortControllerRef.current) {
      abortControllerRef.current.abort();
      abortControllerRef.current = null;
    }
  }, []);

  const getNewSignal = useCallback(() => {
    abortAnyLLM();
    abortControllerRef.current = new AbortController();
    return abortControllerRef.current.signal;
  }, [abortAnyLLM]);

  const toggleAutoPlay = () => {
    setIsAutoPlaying((prev) => {
      const next = !prev;
      if (next) {
        speechService.resume();
        if (pauseStartMsRef.current && timerStartMsRef.current) {
          timerStartMsRef.current += Date.now() - pauseStartMsRef.current;
        }
        pauseStartMsRef.current = null;
      } else {
        speechService.pause();
        pauseStartMsRef.current = Date.now();
      }
      return next;
    });
  };

  // Sync revealedCount with speech

  const findCharacterId = (
    text: string | undefined,
    characters: Character[],
  ): string | null => {
    if (!text) return null;
    const cleanText = text.toLowerCase();
    const exactId = characters.find((c) => c.id === cleanText);
    if (exactId) return exactId.id;
    const nameMatch = characters.find((c) =>
      cleanText.includes(c.name.toLowerCase()),
    );
    if (nameMatch) return nameMatch.id;
    const partial = characters.find((c) =>
      cleanText.includes(c.name.split(" ")[0].toLowerCase()),
    );
    if (partial) return partial.id;
    return null;
  };

  // Helper to upsert a streaming message
  const updateStreamingMessage = useCallback(
    (id: string, speakerId: string | "system", content: string) => {
      setGameState((prev) => {
        if (
          prev.phase !== "day_discussion" ||
          (prev.dayTimer <= 0 && speakerId !== "system")
        )
          return prev;

        const existingIndex = prev.messages.findIndex((m) => m.id === id);
        if (existingIndex === -1) {
          return {
            ...prev,
            messages: [
              ...prev.messages,
              {
                id,
                speakerId,
                type: "streaming",
                content,
                day: gameState.day,
                timestamp: Date.now(),
              },
            ],
          };
        } else {
          const newMessages = [...prev.messages];
          newMessages[existingIndex] = {
            ...newMessages[existingIndex],
            content,
          };
          return { ...prev, messages: newMessages };
        }
      });
    },
    [],
  );

  const removeMessage = useCallback((id: string) => {
    setGameState((prev) => ({
      ...prev,
      messages: prev.messages.filter((m) => m.id !== id),
    }));
  }, []);

  const startGame = useCallback(async (playerCount: number = 5) => {
    // 1. Select random characters from the pool
    const shuffledCharacterProfiles = shuffle(INITIAL_CHARACTERS);
    const characterProfiles = shuffledCharacterProfiles.slice(
      0,
      Math.min(playerCount, INITIAL_CHARACTERS.length),
    );

    // 2. Determine roles
    const mafiaCount = Math.max(1, Math.floor(playerCount / 4));
    const detectiveCount = playerCount >= 5 ? 1 : 0;
    const doctorCount = playerCount >= 4 ? 1 : 0;
    const villagerCount =
      playerCount - mafiaCount - detectiveCount - doctorCount;

    const roles: Role[] = [
      ...Array<Role>(mafiaCount).fill("Mafia"),
      ...Array<Role>(detectiveCount).fill("Detective"),
      ...Array<Role>(doctorCount).fill("Doctor"),
      ...Array<Role>(villagerCount).fill("Villager"),
    ];

    // 3. Shuffle roles and assign to characters
    const shuffledRoles = shuffle(roles);
    const characters = buildCharacters(characterProfiles).map(
      (c, i): Character => ({
        ...c,
        role: shuffledRoles[i],
      }),
    );

    // 4. Assign Voices using LLM
    setIsProcessing(true);
    let systemVoice = undefined;
    if (speechService.voices.length > 0) {
      const assignedVoices = await assignVoices(
        characters,
        speechService.voices,
      );
      for (const [id, voice] of assignedVoices) {
        const character = characters.find((c) => c.id === id);
        if (character) character.voice = voice;
      }
      systemVoice = assignedVoices.get(GAME_MASTER_ID);
    }

    setRevealedCount(0);
    setGameState({
      phase: "day_discussion",
      day: 1,
      characters,
      systemVoice,
      messages: [
        {
          id: "system-start",
          speakerId: "system",
          type: "system",
          content: `Day 1 begins with ${playerCount} players. 
Roles assigned: ${mafiaCount} Mafia, ${doctorCount} Doctor, ${detectiveCount} Detective, ${villagerCount} Villagers.
There are Mafia among you! Discuss!`,
          day: 1,
          timestamp: Date.now(),
        },
      ],
      winner: null,
      spokenInCurrentDay: [],
      dayTimer: timerForNumPlayers(playerCount),
    });
    setIsProcessing(false);
  }, []);

  const startVoting = useCallback(() => {
    abortAnyLLM();
    setGameState((prev) => ({
      ...prev,
      phase: "voting",
      messages: [
        ...prev.messages,
        {
          id: `vote-start-${Date.now()}`,
          speakerId: "system",
          type: "system",
          content: "Voting time! Who do you suspect?",
          day: gameState.day,
          timestamp: Date.now(),
        },
      ],
    }));
  }, []);

  const triggerSpeech = useCallback(async () => {
    if (gameState.phase !== "day_discussion" || gameState.dayTimer <= 0) return;

    const living = gameState.characters.filter((c) => c.isAlive);
    if (living.length === 0) return;

    setIsProcessing(true);
    const signal = getNewSignal();
    try {
      // 1. Game Master Phase
      const gameMasterMsgId = `game-master-stream-${Date.now()}`;

      const gameMaster = await generateGameMasterDecision(
        gameState.phase,
        gameState.day,
        gameState.messages,
        living,
        (partial) =>
          updateStreamingMessage(
            gameMasterMsgId,
            "system",
            `Game Master Thinking: ${partial}`,
          ),
        signal,
      );

      // Replace streaming message with final
      removeMessage(gameMasterMsgId);

      // Add permanent Game Master Thought record
      setGameState((prev) => {
        if (prev.phase !== "day_discussion" || prev.dayTimer <= 0) return prev;
        return {
          ...prev,
          messages: [
            ...prev.messages,
            {
              id: `game-master-final-${Date.now()}`,
              speakerId: "system",
              type: "thought",
              content: gameMaster.thought,
              day: gameState.day,
              timestamp: Date.now(),
              llmMetadata: gameMaster.llmMetadata,
            },
          ],
        };
      });

      // 2. Character Speech Phase
      const silentPlayers = living.filter(
        (p) => !gameState.spokenInCurrentDay.includes(p.id),
      );

      let speakerId: string | null = findCharacterId(
        gameMaster.decision,
        living,
      );

      if (!speakerId) {
        const candidates = silentPlayers.length > 0 ? silentPlayers : living;
        speakerId =
          candidates[Math.floor(Math.random() * candidates.length)].id;
      }

      const speaker = living.find((c) => c.id === speakerId)!;

      // Streaming Character Response
      const streamId = `char-stream-${Date.now()}`;
      const response = await generateCharacterResponse(
        speaker,
        gameState.phase,
        gameState.day,
        gameState.messages,
        gameState.characters,
        (partial) => updateStreamingMessage(streamId, speaker.id, partial),
        signal,
      );

      removeMessage(streamId);

      const now = Date.now();
      setGameState((prev) => {
        if (prev.phase !== "day_discussion" || prev.dayTimer <= 0) return prev;
        return {
          ...prev,
          spokenInCurrentDay: prev.spokenInCurrentDay.includes(speaker.id)
            ? prev.spokenInCurrentDay
            : [...prev.spokenInCurrentDay, speaker.id],
          messages: [
            ...prev.messages,
            {
              id: `thought-${now}`,
              speakerId: speaker.id,
              type: "thought",
              content: response.thought,
              day: gameState.day,
              timestamp: now,
              llmMetadata: response.llmMetadata,
            },
            {
              id: `speech-${now}`,
              speakerId: speaker.id,
              type: "speech",
              content: response.speech || "...",
              day: gameState.day,
              timestamp: now + 1,
            },
          ],
        };
      });
    } catch (e) {
      console.error("Turn Error", e);
    }

    setIsProcessing(false);
  }, [gameState, startVoting, updateStreamingMessage, removeMessage]);

  const processVotes = useCallback(async () => {
    if (isProcessing) return;
    setIsProcessing(true);
    const signal = getNewSignal();

    const living = gameState.characters.filter((c) => c.isAlive);
    const votes: Record<string, number> = {};
    const voteLog: string[] = [];

    // Execute sequentially to avoid UI chaos with 5 streams? No, parallel is requested style often.
    // Let's do parallel but manage streaming IDs.

    const votePromises = living.map(async (voter) => {
      const streamId = `vote-stream-${voter.id}-${Date.now()}`;

      const response = await generateCharacterResponse(
        voter,
        "voting",
        gameState.day,
        gameState.messages,
        gameState.characters,
        (partial) => updateStreamingMessage(streamId, voter.id, partial),
        signal,
      );

      removeMessage(streamId);

      // Check if player chose to skip voting
      const actionText = response.action?.trim().toLowerCase();
      const isSkip =
        actionText === "skip" ||
        actionText === '"skip"' ||
        actionText === "'skip'";
      const targetId = isSkip ? null : findCharacterId(response.action, living);

      return {
        voter,
        targetId,
        reason: response.thought,
        skipped: isSkip,
        llmMetadata: response.llmMetadata,
      };
    });

    const results = await Promise.all(votePromises);

    const voteMessages: ChatMessage[] = [];

    results.forEach(({ voter, targetId, reason, skipped, llmMetadata }) => {
      const decisionText = skipped
        ? "skip voting"
        : targetId
          ? `vote for ${gameState.characters.find((c) => c.id === targetId)?.name}`
          : "abstain";
      voteMessages.push({
        id: `vote-thought-${voter.id}-${Date.now()}`,
        speakerId: voter.id,
        type: "thought",
        content: `${reason}\n\nDecision: ${decisionText}`,
        day: gameState.day,
        timestamp: Date.now(),
        llmMetadata,
        actionInfo: targetId || undefined,
        actionType: "vote",
      });

      if (targetId) {
        votes[targetId] = (votes[targetId] || 0) + 1;
        voteLog.push(
          `${voter.name} voted for ${gameState.characters.find((c) => c.id === targetId)?.name}`,
        );
      } else {
        voteLog.push(
          `${voter.name} ${skipped ? "skipped voting" : "abstained"}.`,
        );
      }
    });

    // Tally Logic (Same as before)
    let eliminatedId: string | null = null;
    let maxVotes = 0;

    Object.entries(votes).forEach(([id, count]) => {
      if (count > maxVotes) {
        maxVotes = count;
        eliminatedId = id;
      } else if (count === maxVotes) {
        eliminatedId = null;
      }
    });

    const newChars = [...gameState.characters];
    let eliminationMsg =
      "Vote Results:\n" +
      voteLog.join("\n") +
      "\n\nNo one was eliminated (tie or no votes).";

    if (eliminatedId) {
      const victimIndex = newChars.findIndex((c) => c.id === eliminatedId);
      if (victimIndex !== -1) {
        const victim = newChars[victimIndex];
        newChars[victimIndex] = { ...victim, isAlive: false };
        eliminationMsg = `Vote Results:\n${voteLog.join("\n")}\n\n${victim.name} was eliminated! \nRole: ${victim.role}`;

        if (victim.role === "Mafia") {
          setGameState((prev) => ({
            ...prev,
            winner: "Villager",
            phase: "game_over",
            characters: newChars,
            messages: [
              ...prev.messages,
              ...voteMessages,
              {
                id: "win",
                speakerId: "system",
                type: "system",
                content:
                  eliminationMsg + "\n\nMAFIA ELIMINATED! VILLAGERS WIN!",
                day: gameState.day,
                timestamp: Date.now(),
              },
            ],
          }));
          setIsProcessing(false);
          return;
        }
      }
    }

    setGameState((prev) => ({
      ...prev,
      characters: newChars,
      phase: "night_action",
      messages: [
        ...prev.messages,
        ...voteMessages,
        {
          id: `vote-result-${Date.now()}`,
          speakerId: "system",
          type: "system",
          content: eliminationMsg + "\n\nNight falls...",
          day: gameState.day,
          timestamp: Date.now(),
        },
      ],
    }));

    setIsProcessing(false);
  }, [gameState, isProcessing, updateStreamingMessage, removeMessage]);

  const processNight = useCallback(async () => {
    if (isProcessing) return;
    setIsProcessing(true);
    const signal = getNewSignal();

    const living = gameState.characters.filter((c) => c.isAlive);
    let mafiaTarget: string | null = null;
    let doctorTarget: string | null = null;
    let investigationResult: ChatMessage | null = null;

    const nightActionMessages: ChatMessage[] = [];
    const nightMetadataInputs: string[] = [];
    const nightMetadataResponses: string[] = [];

    const runNightAction = async (actor: Character) => {
      const streamId = `night-stream-${actor.id}-${Date.now()}`;
      const res = await generateCharacterResponse(
        actor,
        "night_action",
        gameState.day,
        gameState.messages,
        gameState.characters,
        (partial) => updateStreamingMessage(streamId, actor.id, partial),
        signal,
      );
      removeMessage(streamId);

      const actionTargetId = findCharacterId(res.action, living);
      const actionType =
        actor.role === "Mafia"
          ? "kill"
          : actor.role === "Doctor"
            ? "save"
            : actor.role === "Detective"
              ? "investigate"
              : undefined;

      // Add thought to history so player (and user) can see it
      nightActionMessages.push({
        id: `night-thought-${actor.id}-${Date.now()}`,
        speakerId: actor.id,
        type: "thought",
        content: `${res.thought}${res.action ? `\n\nDecision: ${res.action}` : ""}`,
        day: gameState.day,
        timestamp: Date.now(),
        llmMetadata: res.llmMetadata,
        actionInfo: actionTargetId || undefined,
        actionType,
      });

      // Collect for system message metadata
      if (res.llmMetadata) {
        nightMetadataInputs.push(
          `[${actor.name}] System: ${res.llmMetadata.systemPrompt || "N/A"}\nInput: ${res.llmMetadata.input}`,
        );
        nightMetadataResponses.push(
          `--- ${actor.name} (${actor.role}) ---\n${res.llmMetadata.response}`,
        );
      }

      return res;
    };

    const livingMafia = living.filter((c) => c.role === "Mafia");
    const livingDoctor = living.filter((c) => c.role === "Doctor");
    const livingDetective = living.filter((c) => c.role === "Detective");

    // Mafia Action
    if (livingMafia.length > 0) {
      const res = await runNightAction(livingMafia[0]);
      const targetId = findCharacterId(res.action, living);
      if (targetId) mafiaTarget = targetId;
    }

    // Doctor Action
    if (livingDoctor.length > 0) {
      const res = await runNightAction(livingDoctor[0]);
      doctorTarget = findCharacterId(res.action, living);
    }

    // Detective Action
    if (livingDetective.length > 0) {
      const actor = livingDetective[0];
      const res = await runNightAction(actor);
      const targetId = findCharacterId(res.action, living);
      if (targetId) {
        const target = living.find((c) => c.id === targetId);
        const isMafia = target?.role === "Mafia";
        investigationResult = {
          id: `det-inv-${Date.now()}`,
          speakerId: actor.id,
          type: "thought",
          content: `I investigated ${target?.name} and found they are ${isMafia ? "MAFIA!" : "innocent."}`,
          day: gameState.day,
          timestamp: Date.now(),
        };
      }
    }

    // Resolution
    const newChars = [...gameState.characters];
    let nightMsg = "Night Report:\n";

    if (mafiaTarget) {
      if (doctorTarget === mafiaTarget) {
        nightMsg +=
          "Someone was attacked by the Mafia, but was saved by the Doctor!\n";
      } else {
        const victimIndex = newChars.findIndex((c) => c.id === mafiaTarget);
        if (victimIndex !== -1) {
          newChars[victimIndex] = { ...newChars[victimIndex], isAlive: false };
          nightMsg += `${newChars[victimIndex].name} was found dead this morning.\n`;
        }
      }
    } else {
      nightMsg += "The night was quiet.\n";
    }

    nightMsg += "The Mafia are still among us!";

    const aliveMafia = newChars.filter(
      (c) => c.isAlive && c.role === "Mafia",
    ).length;
    const aliveVillagers = newChars.filter(
      (c) => c.isAlive && c.role !== "Mafia",
    ).length;

    const reportMetadata = {
      input: nightMetadataInputs.join("\n\n"),
      response: nightMetadataResponses.join("\n\n"),
    };

    let nextPhaseMessages: ChatMessage[] = [
      ...gameState.messages,
      ...nightActionMessages,
      {
        id: `night-end-${Date.now()}`,
        speakerId: "system",
        type: "system",
        content: `Night ${gameState.day} ends. ${nightMsg}`,
        day: gameState.day,
        timestamp: Date.now(),
        llmMetadata: reportMetadata,
      },
    ];

    if (investigationResult) {
      nextPhaseMessages.push(investigationResult);
    }

    if (aliveMafia === 0) {
      setGameState((prev) => ({
        ...prev,
        winner: "Villager",
        phase: "game_over",
        characters: newChars,
        messages: [
          ...nextPhaseMessages,
          {
            id: "win",
            speakerId: "system",
            type: "system",
            content: "\n\nVILLAGERS WIN!",
            day: gameState.day,
            timestamp: Date.now(),
          },
        ],
      }));
    } else if (aliveMafia >= aliveVillagers) {
      setGameState((prev) => ({
        ...prev,
        winner: "Mafia",
        phase: "game_over",
        characters: newChars,
        messages: [
          ...nextPhaseMessages,
          {
            id: "win",
            speakerId: "system",
            type: "system",
            content: "MAFIA WINS!",
            day: gameState.day,
            timestamp: Date.now(),
          },
        ],
      }));
    } else {
      nextPhaseMessages.push({
        id: `day-start-${Date.now()}`,
        speakerId: "system",
        type: "system",
        content: `Day ${gameState.day + 1} begins.`,
        day: gameState.day + 1,
        timestamp: Date.now(),
      });

      setGameState((prev) => ({
        ...prev,
        characters: newChars,
        phase: "day_discussion",
        day: prev.day + 1,
        messages: nextPhaseMessages,
        spokenInCurrentDay: [],
        dayTimer: timerForNumPlayers(newChars.filter((c) => c.isAlive).length),
      }));
    }

    setIsProcessing(false);
  }, [gameState, isProcessing, updateStreamingMessage, removeMessage]);

  // Sync revealedCount with speech
  useEffect(() => {
    const speakNext = async () => {
      if (isSpeaking || revealedCount >= gameState.messages.length) return;

      const nextMessage = gameState.messages[revealedCount];

      // Determine if this message is something we should read
      const isSpeech = nextMessage.type === "speech";
      const isThought = nextMessage.type === "thought";
      const isSystem = nextMessage.type === "system";
      const isStreaming = nextMessage.type === "streaming";

      let shouldRead = false;
      if (ttsMode === "all") {
        shouldRead = isSpeech || isThought || isSystem;
      } else if (ttsMode === "speech") {
        shouldRead = isSpeech || isSystem;
      }

      // Don't start reading until message has finished streaming
      if (isStreaming && shouldRead) return;

      // Reveal the message
      setRevealedCount((prev) => prev + 1);

      if (shouldRead && nextMessage.content) {
        setIsSpeaking(true);
        const isCharSpeech = isSpeech && gameState.phase === "day_discussion";
        if (isCharSpeech) {
          const now = Date.now();
          timerStartMsRef.current = now;
          pauseStartMsRef.current = isAutoPlaying ? null : now;
          setSpeechStartedAt(now);
          setIsSpeakingCharacter(true);
        }

        await speechService.speak(
          nextMessage.content,
          nextMessage.speakerId === "system"
            ? gameState.systemVoice
            : gameState.characters.find((c) => c.id === nextMessage.speakerId)
                ?.voice,
        );

        setIsSpeaking(false);
        setSpeechStartedAt(null);
        setIsSpeakingCharacter(false);

        if (isCharSpeech && timerStartMsRef.current) {
          const endTime = pauseStartMsRef.current || Date.now();
          const duration = Math.floor(
            (endTime - timerStartMsRef.current) / 1000,
          );
          const wouldFinishTimer = gameState.dayTimer - duration <= 0;

          if (wouldFinishTimer) {
            setGameState((prev) => ({
              ...prev,
              dayTimer: 0,
              messages: prev.messages.slice(0, revealedCount + 1),
            }));
            startVoting();
          } else {
            setGameState((prev) => ({
              ...prev,
              dayTimer: prev.dayTimer - duration,
            }));
          }
          timerStartMsRef.current = null;
          pauseStartMsRef.current = null;
        }
      } else if (
        ttsMode === "none" &&
        nextMessage.content &&
        isSpeech &&
        gameState.phase === "day_discussion"
      ) {
        // Approximate speech duration: 150 words per minute = 2.5 words per second
        const words = nextMessage.content.trim().split(/\s+/).length;
        const estimatedSeconds = Math.max(1, Math.floor(words / 2.5));
        const wouldFinishTimer = gameState.dayTimer - estimatedSeconds <= 0;

        if (wouldFinishTimer) {
          setGameState((prev) => ({
            ...prev,
            dayTimer: 0,
            messages: prev.messages.slice(0, revealedCount),
          }));
          startVoting();
        } else {
          setGameState((prev) => ({
            ...prev,
            dayTimer: Math.max(0, prev.dayTimer - estimatedSeconds),
          }));
        }
      }
    };

    speakNext();
  }, [
    gameState.messages,
    revealedCount,
    isSpeaking,
    ttsMode,
    gameState.characters,
    gameState.systemVoice,
    gameState.phase,
  ]);

  // Synchronized countdown for UI only
  useEffect(() => {
    if (
      !speechStartedAt ||
      !isSpeakingCharacter ||
      gameState.phase !== "day_discussion" ||
      !timerStartMsRef.current
    ) {
      setVisualTimerOffset(0);
      return;
    }

    const interval = setInterval(() => {
      const endTime = pauseStartMsRef.current || Date.now();
      const elapsedMs = endTime - (timerStartMsRef.current || 0);
      setVisualTimerOffset(Math.floor(elapsedMs / 1000));
    }, 100);

    return () => clearInterval(interval);
  }, [speechStartedAt, isSpeakingCharacter, gameState.phase, isAutoPlaying]);

  useEffect(() => {
    if (
      !isAutoPlaying ||
      isProcessing ||
      gameState.winner ||
      gameState.phase === "setup" ||
      // Wait if we have too many unrevealed messages to avoid context getting too far ahead
      revealedCount < gameState.messages.length - numMessagesToBuffer
    )
      return;

    const timer = setTimeout(() => {
      if (gameState.phase === "day_discussion") {
        if (gameState.dayTimer > 0) {
          triggerSpeech();
        }
      } else if (gameState.phase === "voting") {
        processVotes();
      } else if (gameState.phase === "night_action") {
        processNight();
      }
    }, 1);
    return () => clearTimeout(timer);
  }, [
    isAutoPlaying,
    isProcessing,
    gameState.phase,
    gameState.winner,
    triggerSpeech,
    processVotes,
    processNight,
    revealedCount,
    gameState.messages.length,
  ]);

  return {
    gameState: {
      ...gameState,
      dayTimer: Math.max(0, gameState.dayTimer - visualTimerOffset),
    },
    isProcessing,
    isAutoPlaying,
    toggleAutoPlay,
    abortAnyLLM,
    startGame,
    triggerSpeech,
    startVoting,
    processVotes,
    processNight,
    ttsMode,
    setTTSMode,
    revealedCount,
    isSpeaking,
  };
}
