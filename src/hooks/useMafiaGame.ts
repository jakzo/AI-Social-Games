import { useState, useCallback, useEffect, useRef } from "react";
import {
  Character,
  GameState,
  Role,
  ChatMessage,
  CharacterProfile,
  GAME_MASTER_ID,
  TTSMode,
} from "../types";
import { INITIAL_CHARACTERS } from "../data/characters";
import {
  generateCharacterResponse,
  generateGameMasterDecision,
  assignVoices,
} from "../services/llm";
import { shuffle } from "../utils";
import { speechService } from "../services/SpeechService";

const numMessagesToBuffer = 4;

const buildCharacters = (
  initialCharacters: CharacterProfile[],
  humanName?: string,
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
    isHuman: !!humanName && i === 0,
    history: [],
  }));
};

const timerForNumPlayers = (numPlayers: number) => 30 + numPlayers * 6;

export function useMafiaGame() {
  const [isAutoPlaying, setIsAutoPlaying] = useState(true);
  const [ttsMode, setTTSMode] = useState<TTSMode>(() => {
    return (localStorage.getItem("mafia_ttsMode") as TTSMode) || "speech";
  });

  useEffect(() => {
    localStorage.setItem("mafia_ttsMode", ttsMode);
  }, [ttsMode]);
  const [isSpeaking, setIsSpeaking] = useState(false);
  const [speechStartedAt, setSpeechStartedAt] = useState<number | null>(null);
  const [isSpeakingCharacter, setIsSpeakingCharacter] = useState(false);
  const [visualTimerOffset, setVisualTimerOffset] = useState(0);
  const [isListening, setIsListening] = useState(false);
  const recognitionRef = useRef<any>(null);
  const lastTranscriptRef = useRef<string>("");
  const humanStreamIdRef = useRef<string | null>(null);

  const [gameState, setGameState] = useState<GameState>({
    phase: "setup",
    day: 0,
    characters: buildCharacters(INITIAL_CHARACTERS),
    messages: [],
    winner: null,
    spokenInCurrentDay: [],
    dayTimer: 60,
    humanAction: null,
    votes: {},
  });

  const [isProcessing, setIsProcessing] = useState(false);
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

  const updateStreamingMessage = useCallback(
    (id: string, speakerId: string | "system", content: string) => {
      setGameState((prev) => {
        if (
          prev.phase !== "day_discussion" ||
          (prev.dayTimer <= 0 && speakerId !== "system") ||
          isListening || // Don't allow AI streaming while human is talking
          humanStreamIdRef.current // Robust check for human activity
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
                day: prev.day,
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

  const startGame = useCallback(
    async (playerCount: number = 5, humanName?: string) => {
      if (isProcessing) return;
      setIsProcessing(true);
      try {
        const pool = [...INITIAL_CHARACTERS];
        const actualProfiles: CharacterProfile[] = [];

        if (humanName) {
          actualProfiles.push({
            name: humanName,
            avatar: "👤",
            bio: `${humanName} is a human player participating in this simulation.`,
          });
        }

        const randomProfilesCount = Math.max(
          0,
          playerCount - actualProfiles.length,
        );
        const shuffledCharacterProfiles = shuffle(pool);
        const characterProfiles = [
          ...actualProfiles,
          ...shuffledCharacterProfiles.slice(0, randomProfilesCount),
        ];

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

        const shuffledRoles = shuffle(roles);
        const characters = buildCharacters(characterProfiles, humanName).map(
          (c, i): Character => ({
            ...c,
            role: shuffledRoles[i],
          }),
        );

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
          humanAction: null,
          votes: {},
        });
      } finally {
        setIsProcessing(false);
      }
    },
    [isProcessing],
  );

  const sendHumanMessage = useCallback(
    (content: string) => {
      const human = gameState.characters.find((c) => c.isHuman && c.isAlive);
      if (!human) return;

      abortAnyLLM();
      speechService.stop();
      setIsProcessing(false);

      const now = Date.now();
      setGameState((prev) => {
        const newMessages = [
          ...prev.messages,
          {
            id: `human-speech-${now}`,
            speakerId: human.id,
            type: "speech" as const,
            content,
            day: prev.day,
            timestamp: now,
          },
        ];
        return {
          ...prev,
          messages: newMessages,
          spokenInCurrentDay: prev.spokenInCurrentDay.includes(human.id)
            ? prev.spokenInCurrentDay
            : [...prev.spokenInCurrentDay, human.id],
        };
      });
      setRevealedCount((prev) => prev + 1);
    },
    [gameState.characters, abortAnyLLM],
  );

  const startListening = useCallback(() => {
    if (!window.SpeechRecognition) {
      alert("Speech recognition not supported in this browser.");
      return;
    }

    // Set immediately to block GM/auto-play races
    setIsListening(true);

    // Stop and block everything
    abortAnyLLM();
    speechService.stop();
    setIsProcessing(false);
    setIsSpeaking(false);

    // Discard queued unread messages (actually remove them from state)
    // AND add a streaming placeholder for the human
    const human = gameState.characters.find((c) => c.isHuman && c.isAlive);
    const streamId = `human-stream-${Date.now()}`;
    humanStreamIdRef.current = streamId;

    setGameState((prev) => ({
      ...prev,
      messages: [
        ...prev.messages.slice(0, revealedCount),
        ...(human
          ? [
              {
                id: streamId,
                speakerId: human.id,
                type: "streaming" as const,
                content: "...",
                day: prev.day,
                timestamp: Date.now(),
              },
            ]
          : []),
      ],
    }));

    // Start recognition
    const recognition = new window.SpeechRecognition();
    recognition.continuous = true;
    recognition.interimResults = true;
    recognition.lang = "en-US";

    recognition.addEventListener("start", () => {
      // For timer progression: treat as speech if in discussion
      if (gameState.phase === "day_discussion" && !timerStartMsRef.current) {
        timerStartMsRef.current = Date.now();
        setIsSpeakingCharacter(true);
      }
    });

    recognition.addEventListener("end", () => {
      // Logic moved to stopListening to respect grace period
    });

    recognition.addEventListener("error", (event: any) => {
      console.error("Speech Recognition Error", event.error);
      setIsListening(false);
      humanStreamIdRef.current = null;
    });

    recognition.addEventListener("result", (event: any) => {
      let fullTranscript = "";
      for (let i = 0; i < event.results.length; ++i) {
        fullTranscript += event.results[i][0].transcript;
      }
      lastTranscriptRef.current = fullTranscript;

      // Update the UI live
      if (human && humanStreamIdRef.current) {
        updateStreamingMessage(
          humanStreamIdRef.current,
          human.id,
          fullTranscript || "...",
        );
      }
    });

    lastTranscriptRef.current = "";
    recognition.start();
    recognitionRef.current = recognition;
  }, [abortAnyLLM, gameState.phase, revealedCount]);

  const stopListening = useCallback(() => {
    // Delay by 750ms to avoid cutting off the end of sentences
    setTimeout(() => {
      if (recognitionRef.current) {
        recognitionRef.current.stop();
        recognitionRef.current = null;

        // Wrap up timer if it was running for us
        if (timerStartMsRef.current) {
          const duration = Math.floor(
            (Date.now() - timerStartMsRef.current) / 1000,
          );
          setGameState((prev) => ({
            ...prev,
            dayTimer: Math.max(0, prev.dayTimer - duration),
          }));
          timerStartMsRef.current = null;
          setIsSpeakingCharacter(false);
        }

        const text = lastTranscriptRef.current.trim();
        if (text) {
          // Finalize by converting stream to actual message
          const streamId = humanStreamIdRef.current;
          setGameState((prev) => {
            const human = prev.characters.find((c) => c.isHuman && c.isAlive);
            if (!human || !streamId) return prev;
            return {
              ...prev,
              messages: prev.messages.map((m) =>
                m.id === streamId
                  ? {
                      ...m,
                      type: "speech",
                      content: text,
                      timestamp: Date.now(),
                    }
                  : m,
              ),
              revealedCount: prev.messages.length, // Ensure it's counted
              spokenInCurrentDay: prev.spokenInCurrentDay.includes(human.id)
                ? prev.spokenInCurrentDay
                : [...prev.spokenInCurrentDay, human.id],
            };
          });
        } else {
          // Empty release: remove the streaming placeholder
          if (humanStreamIdRef.current) {
            removeMessage(humanStreamIdRef.current);
          }
        }
        humanStreamIdRef.current = null;
        setIsListening(false); // Only allow next phase after grace period
      }
    }, 750);
  }, [removeMessage]);

  const startVoting = useCallback(() => {
    if (isProcessing) return;
    abortAnyLLM();
    setGameState((prev) => ({
      ...prev,
      phase: "voting",
      votes: {},
      messages: [
        ...prev.messages,
        {
          id: `vote-start-${Date.now()}`,
          speakerId: "system",
          type: "system",
          content: "Voting time! Who do you suspect?",
          day: prev.day,
          timestamp: Date.now(),
        },
      ],
    }));
  }, [isProcessing, abortAnyLLM]);

  const triggerSpeech = useCallback(async () => {
    if (
      isProcessing ||
      isListening ||
      gameState.phase !== "day_discussion" ||
      gameState.dayTimer <= 0
    )
      return;

    const living = gameState.characters.filter((c) => c.isAlive);
    const livingAIs = living.filter((c) => !c.isHuman);
    if (livingAIs.length === 0) return;

    setIsProcessing(true);
    const signal = getNewSignal();
    try {
      const gameMasterMsgId = `gm-stream-${Date.now()}`;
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

      removeMessage(gameMasterMsgId);

      // CRITICAL: Block GM message if we started listening or were aborted
      if (signal.aborted || isListening) return;

      setGameState((prev) => {
        if (prev.phase !== "day_discussion" || prev.dayTimer <= 0) return prev;
        return {
          ...prev,
          messages: [
            ...prev.messages,
            {
              id: `gm-final-${Date.now()}`,
              speakerId: "system",
              type: "thought",
              content: gameMaster.thought,
              day: prev.day,
              timestamp: Date.now(),
              llmMetadata: gameMaster.llmMetadata,
            },
          ],
        };
      });

      // ONLY select AI players to speak
      let speakerId: string | null = findCharacterId(
        gameMaster.decision,
        livingAIs,
      );
      if (!speakerId) {
        const silentAIs = livingAIs.filter(
          (p) => !gameState.spokenInCurrentDay.includes(p.id),
        );
        const candidates = silentAIs.length > 0 ? silentAIs : livingAIs;
        speakerId =
          candidates[Math.floor(Math.random() * candidates.length)].id;
      }

      const speaker = livingAIs.find((c) => c.id === speakerId)!;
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

      // CRITICAL: If aborted while we were waiting, or we started listening, do NOT apply results
      if (signal.aborted) return;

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
              day: prev.day,
              timestamp: now,
              llmMetadata: response.llmMetadata,
            },
            {
              id: `speech-${now}`,
              speakerId: speaker.id,
              type: "speech",
              content: response.speech || "...",
              day: prev.day,
              timestamp: now + 1,
            },
          ],
        };
      });
    } catch (e) {
      console.error("Trigger Speech Error", e);
    } finally {
      setIsProcessing(false);
    }
  }, [gameState, getNewSignal, updateStreamingMessage, removeMessage]);

  const resolveVotes = useCallback(() => {
    setGameState((prev) => {
      const voteLog: string[] = [];
      const votesTally: Record<string, number> = {};

      // Build vote log and tally from the votes record
      Object.entries(prev.votes).forEach(([voterId, targetId]) => {
        const voter = prev.characters.find((c) => c.id === voterId);
        if (targetId === "skip") {
          voteLog.push(`${voter?.name} skipped voting.`);
        } else {
          votesTally[targetId] = (votesTally[targetId] || 0) + 1;
          const target = prev.characters.find((c) => c.id === targetId);
          voteLog.push(`${voter?.name} voted for ${target?.name}.`);
        }
      });

      // Tie detection
      let eliminatedId: string | null = null;
      let maxVotes = 0;
      Object.entries(votesTally).forEach(([id, count]) => {
        if (count > maxVotes) {
          maxVotes = count;
          eliminatedId = id;
        } else if (count === maxVotes) {
          eliminatedId = null;
        }
      });

      const newChars = [...prev.characters];
      let eliminationMsg =
        "Vote Results:\n" + voteLog.join("\n") + "\n\nNo one was eliminated.";

      if (eliminatedId) {
        const victimIdx = newChars.findIndex((c) => c.id === eliminatedId);
        if (victimIdx !== -1) {
          const victim = newChars[victimIdx];
          newChars[victimIdx] = {
            ...victim,
            isAlive: false,
            death: { day: prev.day, cause: "vote" },
          };
          eliminationMsg = `Vote Results:\n${voteLog.join("\n")}\n\n${victim.name} was eliminated! Role: ${victim.role}`;

          if (
            victim.role === "Mafia" &&
            newChars.filter((c) => c.isAlive && c.role === "Mafia").length === 0
          ) {
            return {
              ...prev,
              winner: "Villager",
              phase: "game_over",
              characters: newChars,
              humanAction: null,
              messages: [
                ...prev.messages,
                {
                  id: "vote-res-win",
                  speakerId: "system",
                  type: "system",
                  content: eliminationMsg + "\n\nVILLAGERS WIN!",
                  day: prev.day,
                  timestamp: Date.now(),
                },
              ],
            };
          }
        }
      }

      return {
        ...prev,
        characters: newChars,
        phase: "night_action",
        humanAction: null,
        messages: [
          ...prev.messages,
          {
            id: `vote-res-${Date.now()}`,
            speakerId: "system",
            type: "system",
            content: eliminationMsg + "\n\nNight falls...",
            day: prev.day,
            timestamp: Date.now(),
          },
        ],
      };
    });
  }, []);

  const processVotes = useCallback(
    async (humanTargetId?: string | "skip") => {
      // Don't re-trigger AI logic if we're already processing their votes
      if (isProcessing && humanTargetId === undefined) return;

      const living = gameState.characters.filter((c) => c.isAlive);
      const humanVoter = living.find((c) => c.isHuman);

      // 1. If human is voting, record it and potentially finish
      if (humanTargetId !== undefined && humanVoter) {
        setGameState((prev) => ({
          ...prev,
          votes: { ...prev.votes, [humanVoter.id]: humanTargetId },
          humanAction: null,
          messages: [
            ...prev.messages,
            {
              id: `vote-thought-human-${Date.now()}`,
              speakerId: humanVoter.id,
              type: "thought",
              content: `I have made my choice.\n\nDecision: ${humanTargetId === "skip" ? "skip voting" : `vote for ${prev.characters.find((c) => c.id === humanTargetId)?.name}`}`,
              day: prev.day,
              timestamp: Date.now(),
              actionInfo: humanTargetId === "skip" ? undefined : humanTargetId,
              actionType: "vote",
            },
          ],
        }));
        return;
      }

      // 2. Start AI votes in parallel
      setIsProcessing(true);
      const signal = getNewSignal();

      if (humanVoter && !gameState.votes[humanVoter.id]) {
        setGameState((prev) => ({
          ...prev,
          humanAction: {
            type: "vote",
            actorId: humanVoter.id,
            targets: living
              .filter((c) => c.id !== humanVoter.id) // Can't vote for self
              .map((c) => ({
                id: c.id,
                name: c.name,
                avatar: c.avatar,
              })),
          },
        }));
      }

      const aiVoters = living.filter((c) => !c.isHuman);

      // Execute all AI votes in parallel
      await Promise.all(
        aiVoters.map(async (voter) => {
          // Skip if already voted
          if (gameState.votes[voter.id]) return;

          const streamId = `vote-stream-${voter.id}-${Date.now()}`;
          try {
            const res = await generateCharacterResponse(
              voter,
              "voting",
              gameState.day,
              gameState.messages,
              gameState.characters,
              (partial) => updateStreamingMessage(streamId, voter.id, partial),
              signal,
            );
            removeMessage(streamId);

            const actionText = res.action?.trim().toLowerCase();
            const isSkip = actionText === "skip" || actionText === '"skip"';
            const targetId = isSkip
              ? "skip"
              : findCharacterId(res.action, living) || "skip";

            setGameState((prev) => ({
              ...prev,
              votes: { ...prev.votes, [voter.id]: targetId },
              messages: [
                ...prev.messages,
                {
                  id: `vote-thought-${voter.id}-${Date.now()}`,
                  speakerId: voter.id,
                  type: "thought",
                  content: `${res.thought}\n\nDecision: ${targetId === "skip" ? "skip voting" : `vote for ${prev.characters.find((c) => c.id === targetId)?.name}`}`,
                  day: prev.day,
                  timestamp: Date.now(),
                  llmMetadata: res.llmMetadata,
                  actionInfo: targetId === "skip" ? undefined : targetId,
                  actionType: "vote",
                },
              ],
            }));
          } catch (e) {
            console.error(`Error in AI Vote for ${voter.name}`, e);
            setGameState((prev) => ({
              ...prev,
              votes: { ...prev.votes, [voter.id]: "skip" },
            }));
          }
        }),
      );

      setIsProcessing(false);
    },
    [
      gameState,
      isProcessing,
      getNewSignal,
      updateStreamingMessage,
      removeMessage,
    ],
  );

  const processNight = useCallback(
    async (humanTargetId?: string) => {
      if (isProcessing && humanTargetId === undefined) return;
      setIsProcessing(true);
      const signal = getNewSignal();

      try {
        const living = gameState.characters.filter((c) => c.isAlive);
        let mafiaTarget: string | null = null;
        let doctorTarget: string | null = null;
        let investigationResult: ChatMessage | null = null;

        const nightActionMessages: ChatMessage[] = [];
        const livingMafia = living.filter((c) => c.role === "Mafia");
        const livingDoctor = living.filter((c) => c.role === "Doctor");
        const livingDetective = living.filter((c) => c.role === "Detective");

        const runNightAction = async (
          actor: Character,
          providedTargetId?: string,
        ) => {
          if (actor.isHuman && providedTargetId === undefined) {
            setGameState((prev) => ({
              ...prev,
              humanAction: {
                type:
                  actor.role === "Mafia"
                    ? "kill"
                    : actor.role === "Doctor"
                      ? "save"
                      : "investigate",
                actorId: actor.id,
                targets: living
                  .filter((c) => {
                    if (actor.role === "Doctor") {
                      const lastSavedId = gameState.messages
                        .filter(
                          (m) =>
                            m.day === gameState.day - 1 &&
                            m.speakerId === actor.id &&
                            m.actionType === "save",
                        )
                        .slice(-1)[0]?.actionInfo;
                      return c.id !== lastSavedId;
                    }
                    if (actor.role === "Mafia") {
                      const otherMafiaCount = living.filter(
                        (p) => p.role === "Mafia",
                      ).length;
                      return otherMafiaCount > 1 || c.id !== actor.id;
                    }
                    return c.id !== actor.id; // Detective can't investigate self
                  })
                  .map((c) => ({ id: c.id, name: c.name, avatar: c.avatar })),
              },
            }));
            setIsProcessing(false);
            return null;
          }

          let actionTargetId: string | null = null;
          let res: any = null;

          if (actor.isHuman) {
            actionTargetId = providedTargetId || null;
            res = {
              thought: "Decision made.",
              action: actionTargetId,
              llmMetadata: undefined,
            };
          } else {
            const streamId = `night-stream-${actor.id}-${Date.now()}`;
            res = await generateCharacterResponse(
              actor,
              "night_action",
              gameState.day,
              gameState.messages,
              gameState.characters,
              (partial) => updateStreamingMessage(streamId, actor.id, partial),
              signal,
            );
            removeMessage(streamId);
            actionTargetId = findCharacterId(res.action, living);
          }

          nightActionMessages.push({
            id: `night-thought-${actor.id}-${Date.now()}`,
            speakerId: actor.id,
            type: "thought",
            content: `${res.thought}${res.action ? `\n\nDecision: ${res.action}` : ""}`,
            day: gameState.day,
            timestamp: Date.now(),
            llmMetadata: res.llmMetadata,
            actionInfo: actionTargetId || undefined,
            actionType:
              actor.role === "Mafia"
                ? "kill"
                : actor.role === "Doctor"
                  ? "save"
                  : "investigate",
          });

          return res;
        };

        setGameState((prev) => ({ ...prev, humanAction: null }));

        if (livingMafia.length > 0) {
          const res = await runNightAction(livingMafia[0], humanTargetId);
          if (res === null) return;
          if (res.action) mafiaTarget = findCharacterId(res.action, living);
        }

        if (livingDoctor.length > 0) {
          const res = await runNightAction(livingDoctor[0], humanTargetId);
          if (res === null) return;
          doctorTarget = findCharacterId(res.action, living);
        }

        if (livingDetective.length > 0) {
          const actor = livingDetective[0];
          const res = await runNightAction(actor, humanTargetId);
          if (res === null) return;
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

        const newChars = [...gameState.characters];
        let nightMsg = "Night Report:\n";
        if (mafiaTarget) {
          if (doctorTarget === mafiaTarget)
            nightMsg +=
              "Someone was attacked by the Mafia, but was saved by the Doctor!\n";
          else {
            const victimIdx = newChars.findIndex((c) => c.id === mafiaTarget);
            if (victimIdx !== -1) {
              newChars[victimIdx] = {
                ...newChars[victimIdx],
                isAlive: false,
                death: { day: gameState.day, cause: "mafia" },
              };
              nightMsg += `${newChars[victimIdx].name} was killed.\n`;
            }
          }
        } else nightMsg += "The night was quiet.\n";

        const aliveMafia = newChars.filter(
          (c) => c.isAlive && c.role === "Mafia",
        ).length;
        const aliveVillagers = newChars.filter(
          (c) => c.isAlive && c.role !== "Mafia",
        ).length;

        let nextMessages: ChatMessage[] = [
          ...gameState.messages,
          ...nightActionMessages,
          {
            id: `night-end-${Date.now()}`,
            speakerId: "system",
            type: "system",
            content: `Night ${gameState.day} ends. ${nightMsg}`,
            day: gameState.day,
            timestamp: Date.now(),
          },
        ];
        if (investigationResult) nextMessages.push(investigationResult);

        if (aliveMafia === 0) {
          setGameState((prev) => ({
            ...prev,
            winner: "Villager",
            phase: "game_over",
            characters: newChars,
            messages: [
              ...nextMessages,
              {
                id: "win",
                speakerId: "system",
                type: "system",
                content: "VILLAGERS WIN!",
                day: prev.day,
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
              ...nextMessages,
              {
                id: "win",
                speakerId: "system",
                type: "system",
                content: "MAFIA WINS!",
                day: prev.day,
                timestamp: Date.now(),
              },
            ],
          }));
        } else {
          nextMessages.push({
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
            messages: nextMessages,
            spokenInCurrentDay: [],
            dayTimer: timerForNumPlayers(
              newChars.filter((c) => c.isAlive).length,
            ),
          }));
        }
      } catch (e) {
        console.error("Process Night Error", e);
      } finally {
        setIsProcessing(false);
      }
    },
    [
      gameState,
      isProcessing,
      updateStreamingMessage,
      removeMessage,
      getNewSignal,
    ],
  );

  useEffect(() => {
    const speakNext = async () => {
      if (isSpeaking || revealedCount >= gameState.messages.length) return;
      const nextMessage = gameState.messages[revealedCount];
      const isSpeech = nextMessage.type === "speech";
      const isThought = nextMessage.type === "thought";
      const isSystem = nextMessage.type === "system";
      const isStreaming = nextMessage.type === "streaming";

      let shouldRead = false;
      if (ttsMode === "all") shouldRead = isSpeech || isThought || isSystem;
      else if (ttsMode === "speech") shouldRead = isSpeech || isSystem;

      if (isStreaming && shouldRead) return;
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
          const duration = Math.floor(
            ((pauseStartMsRef.current || Date.now()) -
              timerStartMsRef.current) /
              1000,
          );
          if (gameState.dayTimer - duration <= 0) {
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
        const estSec = Math.max(
          1,
          Math.floor(nextMessage.content.trim().split(/\s+/).length / 4),
        );
        if (gameState.dayTimer - estSec <= 0) {
          setGameState((prev) => ({
            ...prev,
            dayTimer: 0,
            messages: prev.messages.slice(0, revealedCount),
          }));
          startVoting();
        } else {
          setGameState((prev) => ({
            ...prev,
            dayTimer: Math.max(0, prev.dayTimer - estSec),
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
    startVoting,
    isAutoPlaying,
  ]);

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
      setVisualTimerOffset(
        Math.floor(
          ((pauseStartMsRef.current || Date.now()) -
            (timerStartMsRef.current || 0)) /
            1000,
        ),
      );
    }, 100);
    return () => clearInterval(interval);
  }, [speechStartedAt, isSpeakingCharacter, gameState.phase, isAutoPlaying]);

  useEffect(() => {
    if (gameState.phase !== "voting") return;
    const living = gameState.characters.filter((c) => c.isAlive);
    const votesCount = Object.keys(gameState.votes).length;
    if (votesCount === living.length) {
      // Small delay to let the last message be read/revealed
      const timer = setTimeout(() => {
        resolveVotes();
      }, 1000);
      return () => clearTimeout(timer);
    }
  }, [gameState.votes, gameState.phase, gameState.characters, resolveVotes]);

  useEffect(() => {
    if (
      !isAutoPlaying ||
      isProcessing ||
      isListening ||
      gameState.winner ||
      gameState.phase === "setup" ||
      revealedCount < gameState.messages.length - numMessagesToBuffer ||
      !!gameState.humanAction
    )
      return;

    const timer = setTimeout(() => {
      if (gameState.phase === "day_discussion") {
        if (gameState.dayTimer > 0) {
          triggerSpeech();
        } else {
          startVoting();
        }
      } else if (gameState.phase === "voting") {
        processVotes();
      } else if (gameState.phase === "night_action") {
        processNight();
      }
    }, 10);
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
    gameState.dayTimer,
    gameState.humanAction,
    isListening,
  ]);

  const performHumanAction = useCallback(
    (targetId: string | "skip") => {
      if (gameState.phase === "voting") processVotes(targetId);
      else if (gameState.phase === "night_action")
        processNight(targetId !== "skip" ? targetId : undefined);
    },
    [gameState.phase, processVotes, processNight],
  );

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
    sendHumanMessage,
    performHumanAction,
    resolveVotes,
    isListening,
    startListening,
    stopListening,
  };
}
