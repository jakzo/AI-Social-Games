import React, { useCallback, useEffect, useRef, useState } from "react";
import { useMafiaGame } from "./hooks/useMafiaGame";
import { Character, ChatMessage } from "./types";
import { LLMService, ModelId, ReasoningEffort } from "./services/LLMService";
import { INITIAL_CHARACTERS } from "./data/characters";
import { Role } from "./types";

const ROLE_COLORS: Record<
  Role,
  { text: string; border: string; bg: string; iconBg: string }
> = {
  Mafia: {
    text: "text-rose-600",
    border: "border-rose-200",
    bg: "bg-rose-50",
    iconBg: "bg-rose-100",
  },
  Doctor: {
    text: "text-cyan-600",
    border: "border-cyan-200",
    bg: "bg-cyan-50",
    iconBg: "bg-cyan-100",
  },
  Detective: {
    text: "text-amber-600",
    border: "border-amber-200",
    bg: "bg-amber-50",
    iconBg: "bg-amber-100",
  },
  Villager: {
    text: "text-emerald-600",
    border: "border-emerald-200",
    bg: "bg-emerald-50",
    iconBg: "bg-emerald-100",
  },
};

const CharacterCard = ({
  character,
  isGameOver,
  isRevealedManual,
  onToggleReveal,
  showThoughts,
}: {
  character: Character;
  isGameOver: boolean;
  isRevealedManual: boolean;
  onToggleReveal: () => void;
  showThoughts: boolean;
}) => {
  const isRevealed =
    character.isHuman ||
    isGameOver ||
    character.death?.cause === "vote" ||
    showThoughts ||
    isRevealedManual;

  const colors = ROLE_COLORS[character.role] || {
    text: "text-gray-500",
    border: "border-gray-200",
    bg: "bg-gray-50",
  };

  return (
    <div
      onClick={onToggleReveal}
      className={`relative group p-3 rounded-xl border transition-all duration-300 cursor-pointer ${
        character.isAlive
          ? isRevealedManual
            ? `bg-white shadow-md ring-2 ring-opacity-50 ${colors.border.replace("border-", "ring-")}`
            : "bg-white border-gray-200 shadow-sm hover:shadow-md"
          : "bg-gray-100 border-gray-300 opacity-60 grayscale"
      }`}
      title={character.bio}
    >
      <div className="flex items-center space-x-3">
        <span className="text-3xl filter drop-shadow-sm">
          {character.avatar}
        </span>
        <div>
          <p
            className={`font-bold text-sm ${character.isAlive ? "text-gray-800" : "text-gray-500 line-through"}`}
          >
            {character.name}
          </p>
          <div className="flex items-center space-x-1">
            <span
              className={`w-2 h-2 rounded-full ${character.isAlive ? "bg-green-500 animate-pulse" : "bg-red-500"}`}
            ></span>
            <span className="text-xs text-gray-500">
              {character.isAlive ? "Alive" : "Eliminated"}
            </span>
          </div>
        </div>
      </div>
      {/* Role View - Revealed based on logic, otherwise hover */}
      <div
        className={`absolute top-2 right-2 text-[10px] font-mono border px-1 rounded transition-opacity duration-300 ${colors.bg} ${colors.text} ${colors.border} ${
          isRevealed ? `opacity-100` : "opacity-0"
        }`}
      >
        {character.role}
      </div>
      {!isRevealed && (
        <div className="absolute inset-0 bg-transparent group-hover:bg-black/5 rounded-xl transition-colors flex items-center justify-center">
          <span className="opacity-0 group-hover:opacity-100 text-[8px] font-bold text-gray-400 uppercase tracking-widest bg-white/90 px-2 py-0.5 rounded-full shadow-sm">
            Click to Reveal
          </span>
        </div>
      )}
    </div>
  );
};

const MessageBubble = ({
  message,
  characters,
  isExpanded,
  showDebug,
  showThoughts,
  onToggleExpand,
}: {
  message: ChatMessage;
  characters: Character[];
  isExpanded: boolean;
  showDebug: boolean;
  showThoughts: boolean;
  onToggleExpand: () => void;
}) => {
  const speaker = characters.find((c) => c.id === message.speakerId);
  const isSystem = message.type === "system";
  const isThought = message.type === "thought";
  const isStreaming = message.type === "streaming";
  const isGameMaster = message.speakerId === "system" && isThought;
  const hasMetadata = !!message.llmMetadata;

  if (isSystem) {
    return (
      <div className="flex flex-col items-center my-4">
        <div
          onClick={showDebug && hasMetadata ? onToggleExpand : undefined}
          className={`bg-gray-100 text-gray-600 text-xs py-1 px-4 rounded-xl border border-gray-200 shadow-sm whitespace-pre-wrap ${
            showDebug && hasMetadata
              ? "cursor-pointer hover:bg-gray-200 transition-colors"
              : ""
          }`}
        >
          {message.content}
        </div>
        {isExpanded && showDebug && hasMetadata && (
          <div className="mt-2 bg-slate-900 text-slate-100 text-xs p-3 rounded-lg max-w-[80%] font-mono overflow-x-auto text-left">
            <div className="mb-2 text-blue-300 font-bold">
              📋 LLM Action Data:
            </div>
            {message.llmMetadata!.systemPrompt && (
              <div className="mb-2 border-l-2 border-blue-500 pl-2">
                <div className="text-blue-400 font-semibold">System:</div>
                <div className="text-slate-300 whitespace-pre-wrap">
                  {message.llmMetadata!.systemPrompt}
                </div>
              </div>
            )}
            <div className="mb-2 border-l-2 border-green-500 pl-2">
              <div className="text-green-400 font-semibold">Input:</div>
              <div className="text-slate-300 whitespace-pre-wrap">
                {message.llmMetadata!.input}
              </div>
            </div>
            <div className="mt-3 mb-2 text-blue-300 font-bold">
              💬 LLM Response:
            </div>
            {message.llmMetadata!.reasoning && (
              <div className="mb-4 border-l-2 border-amber-500 pl-2 bg-amber-950/20 py-1">
                <div className="text-amber-400 font-semibold mb-1">
                  🧠 Reasoning:
                </div>
                <div className="text-amber-200/80 whitespace-pre-wrap italic text-[11px]">
                  {message.llmMetadata!.reasoning}
                </div>
              </div>
            )}
            <div className="text-slate-300 whitespace-pre-wrap border-l-2 border-blue-500 pl-2">
              {message.llmMetadata!.response}
            </div>
          </div>
        )}
      </div>
    );
  }

  if (isThought) {
    if (isGameMaster) {
      return (
        <div className="my-2">
          <div
            onClick={showDebug && hasMetadata ? onToggleExpand : undefined}
            className={`bg-purple-50 border border-purple-200 text-purple-900 text-xs italic py-2 px-3 rounded-lg max-w-[80%] rounded-tl-none ml-10 shadow-sm whitespace-pre-wrap ${
              showDebug && hasMetadata
                ? "cursor-pointer hover:bg-purple-100 transition-colors"
                : ""
            }`}
          >
            <span className="font-semibold not-italic mr-1">
              🎬 Game Master thinks:
            </span>
            {message.content}
          </div>
          {isExpanded && showDebug && hasMetadata && (
            <div className="ml-10 mt-2 bg-slate-900 text-slate-100 text-xs p-3 rounded-lg max-w-[80%] font-mono overflow-x-auto">
              <div className="mb-2 text-purple-300 font-bold">
                📋 LLM Prompt:
              </div>
              {message.llmMetadata!.systemPrompt && (
                <div className="mb-2 border-l-2 border-purple-500 pl-2">
                  <div className="text-purple-400 font-semibold">System:</div>
                  <div className="text-slate-300 whitespace-pre-wrap">
                    {message.llmMetadata!.systemPrompt}
                  </div>
                </div>
              )}
              <div className="mb-2 border-l-2 border-green-500 pl-2">
                <div className="text-green-400 font-semibold">Input:</div>
                <div className="text-slate-300 whitespace-pre-wrap">
                  {message.llmMetadata!.input}
                </div>
              </div>
              <div className="mt-3 mb-2 text-purple-300 font-bold">
                💬 LLM Response:
              </div>
              {message.llmMetadata!.reasoning && (
                <div className="mb-4 border-l-2 border-amber-500 pl-2 bg-amber-950/20 py-1">
                  <div className="text-amber-400 font-semibold mb-1">
                    🧠 Reasoning:
                  </div>
                  <div className="text-amber-200/80 whitespace-pre-wrap italic text-[11px]">
                    {message.llmMetadata!.reasoning}
                  </div>
                </div>
              )}
              <div className="text-slate-300 whitespace-pre-wrap border-l-2 border-purple-500 pl-2">
                {message.llmMetadata!.response}
              </div>
              {message.llmMetadata!.model && (
                <div className="mt-2 text-purple-400 text-[10px]">
                  Model: {message.llmMetadata!.model}
                </div>
              )}
            </div>
          )}
        </div>
      );
    }

    // Character thoughts
    return (
      <div className="my-2">
        <div
          onClick={showDebug && hasMetadata ? onToggleExpand : undefined}
          className={`bg-yellow-50 border border-yellow-100 text-amber-800 text-xs italic py-2 px-3 rounded-lg max-w-[80%] rounded-tl-none ml-10 shadow-sm whitespace-pre-wrap ${
            showDebug && hasMetadata
              ? "cursor-pointer hover:bg-yellow-100 transition-colors"
              : ""
          }`}
        >
          <span className="font-semibold not-italic mr-1">
            💭 {speaker?.name || "Unknown"} thinks:
          </span>
          {message.content}
        </div>
        {isExpanded && showDebug && hasMetadata && (
          <div className="ml-10 mt-2 bg-slate-900 text-slate-100 text-xs p-3 rounded-lg max-w-[80%] font-mono overflow-x-auto">
            <div className="mb-2 text-yellow-300 font-bold">📋 LLM Prompt:</div>
            {message.llmMetadata!.systemPrompt && (
              <div className="mb-2 border-l-2 border-yellow-500 pl-2">
                <div className="text-yellow-400 font-semibold">System:</div>
                <div className="text-slate-300 whitespace-pre-wrap">
                  {message.llmMetadata!.systemPrompt}
                </div>
              </div>
            )}
            <div className="mb-2 border-l-2 border-green-500 pl-2">
              <div className="text-green-400 font-semibold">Input:</div>
              <div className="text-slate-300 whitespace-pre-wrap">
                {message.llmMetadata!.input}
              </div>
            </div>
            <div className="mt-3 mb-2 text-yellow-300 font-bold">
              💬 LLM Response:
            </div>
            {message.llmMetadata!.reasoning && (
              <div className="mb-4 border-l-2 border-amber-500 pl-2 bg-amber-950/20 py-1">
                <div className="text-amber-400 font-semibold mb-1">
                  🧠 Reasoning:
                </div>
                <div className="text-amber-200/80 whitespace-pre-wrap italic text-[11px]">
                  {message.llmMetadata!.reasoning}
                </div>
              </div>
            )}
            <div className="text-slate-300 whitespace-pre-wrap border-l-2 border-yellow-500 pl-2">
              {message.llmMetadata!.response}
            </div>
            {message.llmMetadata!.model && (
              <div className="mt-2 text-yellow-400 text-[10px]">
                Model: {message.llmMetadata!.model}
              </div>
            )}
          </div>
        )}
      </div>
    );
  }

  if (isStreaming) {
    return (
      showDebug && (
        <div className="flex justify-start my-2 opacity-90">
          <div className="bg-slate-50 border border-slate-200 text-slate-600 text-xs font-mono py-2 px-3 rounded-lg max-w-[80%] ml-10 shadow-sm whitespace-pre-wrap">
            <span className="font-semibold mr-1 animate-pulse">
              ⚡ {speaker?.name || "AI"}:
            </span>
            {message.content}
          </div>
        </div>
      )
    );
  }

  const colors =
    showThoughts && speaker
      ? ROLE_COLORS[speaker.role]
      : { iconBg: "bg-indigo-100", border: "border-indigo-200" };

  return (
    <div
      className={`flex justify-start my-3 hover:bg-gray-50/50 p-1 rounded-lg transition-colors`}
    >
      <div className="flex-shrink-0 mr-3 mt-1">
        <div
          className={`w-8 h-8 rounded-full flex items-center justify-center text-lg border transition-colors duration-300 ${colors.iconBg} ${colors.border}`}
        >
          {speaker?.avatar || "?"}
        </div>
      </div>
      <div className="max-w-[85%]">
        <div className="flex items-center space-x-2 mb-1">
          <span className="text-xs font-bold text-indigo-900">
            {speaker?.name}
          </span>
          <span className="text-[10px] text-gray-400">
            {new Date(message.timestamp).toLocaleTimeString([], {
              hour: "2-digit",
              minute: "2-digit",
              second: "2-digit",
            })}
          </span>
        </div>
        <div className="bg-white text-gray-800 text-sm py-2 px-3 rounded-2xl rounded-tl-none border border-gray-100 shadow-sm whitespace-pre-wrap">
          {message.content}
        </div>
      </div>
    </div>
  );
};

const useLMStudioPolling = (customModel: string, isEnabled: boolean) => {
  const [lmStudioStatus, setLMStudioStatus] = useState<{
    isRunning: boolean;
    availableModels: string[];
    error?: string;
  }>({ isRunning: false, availableModels: [] });

  const statusRef = useRef(lmStudioStatus);
  useEffect(() => {
    statusRef.current = lmStudioStatus;
  }, [lmStudioStatus]);

  const pollLMStudio = useCallback(async () => {
    try {
      const response = await fetch("http://127.0.0.1:1234/v1/models");
      if (response.ok) {
        const data = await response.json();
        const models = data.data.map((m: any) => m.id);
        const nextStatus = { isRunning: true, availableModels: models };
        setLMStudioStatus(nextStatus);
      } else {
        setLMStudioStatus({ isRunning: false, availableModels: [] });
      }
    } catch (err) {
      setLMStudioStatus({
        isRunning: false,
        availableModels: [],
        error: "LM Studio not detected",
      });
    }
  }, []);

  useEffect(() => {
    if (!isEnabled) return;

    // Immediate poll on mount or when customModel changes
    pollLMStudio();

    let timeoutId: NodeJS.Timeout;

    const schedulePoll = () => {
      const isHealthy =
        statusRef.current.isRunning &&
        statusRef.current.availableModels.includes(customModel);
      // 10 minutes if healthy, 5 seconds otherwise
      const interval = isHealthy ? 10 * 60 * 1000 : 5000;

      timeoutId = setTimeout(async () => {
        if (document.visibilityState === "visible") {
          await pollLMStudio();
        }
        schedulePoll();
      }, interval);
    };

    schedulePoll();

    const handleVisibilityChange = () => {
      if (document.visibilityState === "visible") {
        pollLMStudio();
      }
    };

    document.addEventListener("visibilitychange", handleVisibilityChange);

    return () => {
      clearTimeout(timeoutId);
      document.removeEventListener("visibilitychange", handleVisibilityChange);
    };
  }, [isEnabled, pollLMStudio, customModel]);

  return lmStudioStatus;
};

const App: React.FC = () => {
  const {
    gameState,
    isProcessing,
    isAutoPlaying,
    toggleAutoPlay,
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
    isListening,
    startListening,
    stopListening,
  } = useMafiaGame();
  const messagesEndRef = useRef<HTMLDivElement>(null);
  const scrollContainerRef = useRef<HTMLDivElement>(null);
  const [shouldAutoScroll, setShouldAutoScroll] = useState(true);

  const [model, setModel] = useState<ModelId>(LLMService.getModel());
  const [reasoningEffort, setReasoningEffortState] = useState<ReasoningEffort>(
    LLMService.getReasoningEffort(),
  );
  const [showThoughts, setShowThoughts] = useState(() => {
    const saved = localStorage.getItem("mafia_showThoughts");
    return saved !== null ? JSON.parse(saved) : false;
  });
  const [showDebug, setShowDebug] = useState(() => {
    const saved = localStorage.getItem("mafia_showDebug");
    return saved !== null ? JSON.parse(saved) : false;
  });
  const [expandedMessageId, setExpandedMessageId] = useState<string | null>(
    null,
  );
  const [showAdvanced, setShowAdvanced] = useState(false);
  const [customModel, setCustomModel] = useState(
    localStorage.getItem("mafia_model") || "openai/gpt-oss-20b",
  );
  const [manuallyRevealedIds, setManuallyRevealedIds] = useState<Set<string>>(
    new Set(),
  );

  const isGameStarted = gameState.phase !== "setup" || isProcessing;
  const lmStudioStatus = useLMStudioPolling(customModel, !isGameStarted);

  const [isChrome, setIsChrome] = useState(true);

  useEffect(() => {
    // Basic Chrome detection
    const isChromium = (window as any).chrome;
    const winNav = window.navigator;
    const vendorName = winNav.vendor;
    const isOpera = typeof (window as any).opr !== "undefined";
    const isIEedge = winNav.userAgent.indexOf("Edge") > -1;
    const isIOSChrome = winNav.userAgent.indexOf("CriOS") > -1;

    if (isIOSChrome) {
      setIsChrome(true);
    } else if (
      isChromium !== null &&
      typeof isChromium !== "undefined" &&
      vendorName === "Google Inc." &&
      isOpera === false &&
      isIEedge === false
    ) {
      setIsChrome(true);
    } else {
      setIsChrome(false);
    }
  }, []);

  useEffect(() => {
    localStorage.setItem("mafia_showThoughts", JSON.stringify(showThoughts));
  }, [showThoughts]);

  useEffect(() => {
    localStorage.setItem("mafia_showDebug", JSON.stringify(showDebug));
  }, [showDebug]);

  const toggleCardReveal = (id: string) => {
    setManuallyRevealedIds((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  };

  const displayedMessages = gameState.messages.slice(0, revealedCount);
  const [playerCount, setPlayerCount] = useState(() => {
    const saved = localStorage.getItem("mafia_playerCount");
    return saved !== null ? parseInt(saved, 10) : 8;
  });
  const [isHumanEnabled, setIsHumanEnabled] = useState(() => {
    const saved = localStorage.getItem("mafia_isHumanEnabled");
    return saved !== null ? JSON.parse(saved) : true;
  });
  const [humanName, setHumanName] = useState(() => {
    return localStorage.getItem("mafia_humanName") || "Human";
  });
  const [humanInput, setHumanInput] = useState("");

  useEffect(() => {
    localStorage.setItem("mafia_playerCount", playerCount.toString());
  }, [playerCount]);

  useEffect(() => {
    localStorage.setItem(
      "mafia_isHumanEnabled",
      JSON.stringify(isHumanEnabled),
    );
  }, [isHumanEnabled]);

  useEffect(() => {
    localStorage.setItem("mafia_humanName", humanName);
  }, [humanName]);

  const humanPlayer = gameState.characters.find((c) => c.isHuman);
  const isHumanTurnToTalk =
    gameState.phase === "day_discussion" && humanPlayer?.isAlive;

  const handleScroll = () => {
    if (scrollContainerRef.current) {
      const { scrollTop, scrollHeight, clientHeight } =
        scrollContainerRef.current;
      // If we're within 100px of the bottom, stay at the bottom
      const isNearBottom = scrollHeight - scrollTop - clientHeight < 100;
      setShouldAutoScroll(isNearBottom);
    }
  };

  useEffect(() => {
    if (shouldAutoScroll) {
      messagesEndRef.current?.scrollIntoView({ behavior: "smooth" });
    }
  }, [displayedMessages, shouldAutoScroll]);

  const handleModelChange = (e: React.ChangeEvent<HTMLSelectElement>) => {
    const newModel = e.target.value as ModelId;
    setModel(newModel);
    setCustomModel(newModel);
    LLMService.setModel(newModel);
  };

  const handleReasoningEffortChange = (
    e: React.ChangeEvent<HTMLSelectElement>,
  ) => {
    const newEffort = e.target.value as ReasoningEffort;
    setReasoningEffortState(newEffort);
    LLMService.setReasoningEffort(newEffort);
  };

  const handleCustomModelChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const newModel = e.target.value as ModelId;
    setCustomModel(newModel);
    setModel("custom" as any); // Mark as custom in the dropdown if it matches nothing
    LLMService.setModel(newModel);
  };

  const toggleMessageExpanded = (messageId: string) => {
    setExpandedMessageId(expandedMessageId === messageId ? null : messageId);
  };

  const playerCountSlider = (
    <div className="flex items-center justify-between bg-slate-50 p-4 rounded-xl border border-slate-200">
      <div className="flex flex-col">
        <span className="text-sm font-bold text-slate-700">
          Players: {playerCount}
        </span>
        <span className="text-[10px] text-slate-500">
          Recommended: 5-10 for best balance
        </span>
      </div>
      <input
        type="range"
        min="4"
        max="15"
        value={playerCount}
        onChange={(e) => setPlayerCount(parseInt(e.target.value))}
        className="w-1/2 h-2 bg-indigo-100 rounded-lg appearance-none cursor-pointer accent-indigo-600"
      />
    </div>
  );

  const humanPlayerSettings = (
    <div className="flex flex-col space-y-3 bg-indigo-50/50 p-4 rounded-xl border border-indigo-100 mb-4">
      <label className="flex items-center space-x-3 cursor-pointer">
        <input
          type="checkbox"
          checked={isHumanEnabled}
          onChange={(e) => setIsHumanEnabled(e.target.checked)}
          className="w-5 h-5 text-indigo-600 rounded border-gray-300 focus:ring-indigo-500"
        />
        <span className="text-sm font-bold text-slate-700">
          Play as a Human Player
        </span>
      </label>

      {isHumanEnabled && (
        <div className="animate-in fade-in slide-in-from-top-2 duration-300">
          <label className="text-[10px] font-bold text-slate-400 uppercase tracking-wider mb-1 block">
            Your Name
          </label>
          <input
            type="text"
            value={humanName}
            onChange={(e) => setHumanName(e.target.value)}
            placeholder="Enter your name..."
            className="w-full bg-white border border-slate-200 rounded-lg p-2 text-sm focus:outline-none focus:ring-2 focus:ring-indigo-500"
          />
        </div>
      )}
    </div>
  );

  const handleSendHumanMessage = (e?: React.FormEvent) => {
    e?.preventDefault();
    if (!humanInput.trim()) return;
    sendHumanMessage(humanInput);
    setHumanInput("");
  };

  return (
    <div className="min-h-screen bg-slate-50 flex items-center justify-center p-4 font-sans">
      {/* <VoiceTester /> */}
      <div className="w-full max-w-6xl h-[90vh] bg-white rounded-3xl shadow-2xl flex overflow-hidden border border-slate-200">
        {/* Sidebar: Status Panel */}
        <div className="w-64 bg-slate-50 border-r border-slate-200 p-6 flex flex-col space-y-6 hidden md:flex">
          <div>
            <h2 className="text-xl font-black text-slate-800 tracking-tight flex items-start space-x-2">
              <span>🕵️‍♂️</span> <span>AI Mafia</span>
            </h2>
            <p className="text-xs text-slate-500 mt-1">
              Human & AI Social Deduction
            </p>
          </div>

          <div className="flex flex-col space-y-4">
            <button
              onClick={() => setShowAdvanced(!showAdvanced)}
              className="flex items-center justify-between w-full text-xs font-bold text-slate-400 uppercase tracking-wider hover:text-slate-600 transition-colors"
            >
              <span>⚙️ Advanced Settings</span>
              <span
                className={`transform transition-transform ${showAdvanced ? "rotate-180" : ""}`}
              >
                ▼
              </span>
            </button>

            {showAdvanced && (
              <div className="flex flex-col space-y-3 p-3 bg-white rounded-xl border border-slate-200 animate-in fade-in slide-in-from-top-2 duration-200">
                <div className="flex flex-col space-y-1">
                  <label className="text-[10px] font-bold text-slate-400 uppercase tracking-widest">
                    Model Selection
                  </label>
                  <select
                    value={model}
                    onChange={handleModelChange}
                    className="text-[11px] p-2 rounded border border-slate-200 bg-white text-slate-700 focus:outline-none focus:ring-2 focus:ring-indigo-500"
                  >
                    <option value="openai/gpt-oss-20b">GPT OSS 20B</option>
                    <option value="qwen/qwen3-vl-30b">Qwen 3 VL 30B</option>
                    <option value="zai-org/glm-4.7-flash">GLM 4.7 Flash</option>
                    <option value="zai-org/glm-4.6v-flash">
                      GLM 4.6v Flash
                    </option>
                    <option value="google/gemma-3-4b">Gemma 3 4b</option>
                    <option value="google/gemma-3-27b">Gemma 3 27b</option>
                    <option value="liquid/lfm2.5-1.2b">
                      Liquid LFM 2.5 1.2B
                    </option>
                    <option value="custom">Custom Model...</option>
                  </select>
                </div>

                <div className="flex flex-col space-y-1">
                  <label className="text-[10px] font-bold text-slate-400 uppercase tracking-widest">
                    Model Name
                  </label>
                  <input
                    type="text"
                    value={customModel}
                    onChange={handleCustomModelChange}
                    placeholder="Enter model name..."
                    className={`text-[11px] p-2 rounded border bg-white focus:outline-none focus:ring-2 focus:ring-indigo-500 ${
                      lmStudioStatus.isRunning &&
                      !lmStudioStatus.availableModels.includes(customModel)
                        ? "border-amber-400 text-amber-700"
                        : "border-slate-200 text-slate-700"
                    }`}
                  />
                  {lmStudioStatus.isRunning &&
                    !lmStudioStatus.availableModels.includes(customModel) && (
                      <span className="text-[9px] font-bold text-amber-600 animate-in fade-in slide-in-from-top-1 px-1">
                        ⚠️ Model not found in LM Studio list
                      </span>
                    )}
                </div>

                <div className="flex items-center space-x-1 bg-slate-50 px-3 py-1.5 rounded-lg border border-slate-200">
                  <span className="text-[10px] font-bold text-slate-400 uppercase">
                    Voice
                  </span>
                  <select
                    value={ttsMode}
                    onChange={(e) => setTTSMode(e.target.value as any)}
                    className="text-xs font-bold text-slate-600 bg-transparent border-none focus:outline-none cursor-pointer"
                  >
                    <option value="none">Off</option>
                    <option value="speech">Speech Only</option>
                    <option value="all">Everything</option>
                  </select>
                </div>

                <div className="flex items-center space-x-1 bg-slate-50 px-3 py-1.5 rounded-lg border border-slate-200">
                  <span className="text-[10px] font-bold text-slate-400 uppercase">
                    Reasoning
                  </span>
                  <select
                    value={reasoningEffort}
                    onChange={handleReasoningEffortChange}
                    className="text-xs font-bold text-slate-600 bg-transparent border-none focus:outline-none cursor-pointer"
                  >
                    <option value="off">Off</option>
                    <option value="low">Low</option>
                    <option value="medium">Medium</option>
                    <option value="high">High</option>
                    <option value="on">On</option>
                  </select>
                </div>

                <div className="flex flex-col space-y-2 pt-2 border-t border-slate-100">
                  <label className="flex items-center space-x-2 text-[11px] font-bold text-slate-600 cursor-pointer hover:bg-slate-50 p-1.5 rounded transition-colors">
                    <input
                      type="checkbox"
                      checked={showThoughts}
                      onChange={() => setShowThoughts(!showThoughts)}
                      className="form-checkbox h-3.5 w-3.5 text-yellow-600 rounded focus:ring-yellow-500 border-gray-300"
                    />
                    <span>💭 Show Thoughts</span>
                  </label>
                  <label className="flex items-center space-x-2 text-[11px] font-bold text-slate-600 cursor-pointer hover:bg-slate-50 p-1.5 rounded transition-colors">
                    <input
                      type="checkbox"
                      checked={showDebug}
                      onChange={() => setShowDebug(!showDebug)}
                      className="form-checkbox h-3.5 w-3.5 text-rose-600 rounded focus:ring-rose-500 border-gray-300"
                    />
                    <span>🛠️ Debug Mode</span>
                  </label>
                </div>
              </div>
            )}
          </div>

          <div className="flex-1 overflow-y-auto space-y-2 pr-2 custom-scrollbar">
            <h3 className="text-xs font-bold text-slate-400 uppercase tracking-wider mb-2">
              {gameState.phase === "setup" ? "Character Pool" : "Players"}
            </h3>
            {gameState.phase === "setup" ? (
              <div className="text-[10px] text-slate-500 italic bg-blue-50 p-2 rounded border border-blue-100">
                {INITIAL_CHARACTERS.length} characters available. A random set
                will be chosen.
              </div>
            ) : (
              gameState.characters.map((char) => (
                <CharacterCard
                  key={char.id}
                  character={char}
                  isGameOver={gameState.phase === "game_over"}
                  isRevealedManual={manuallyRevealedIds.has(char.id)}
                  onToggleReveal={() => toggleCardReveal(char.id)}
                  showThoughts={showThoughts}
                />
              ))
            )}
          </div>

          <div className="pt-4 border-t border-slate-200">
            <div className="bg-white p-3 rounded-xl border border-slate-200 shadow-sm">
              <h3 className="text-xs font-bold text-slate-600 uppercase mb-1">
                Game State
              </h3>
              <div className="flex justify-between items-center">
                <span className="text-sm font-medium text-slate-800 flex items-center gap-1">
                  {gameState.phase.includes("day")
                    ? "☀️ Day"
                    : gameState.phase.includes("night")
                      ? "🌙 Night"
                      : "🌑 Setup"}
                  {gameState.day > 0 && ` ${gameState.day}`}
                </span>
                {gameState.winner && (
                  <span className="text-xs font-bold px-2 py-0.5 bg-green-100 text-green-700 rounded-full">
                    {gameState.winner} Wins!
                  </span>
                )}
              </div>
            </div>
          </div>
        </div>

        {/* Main Chat Area */}
        <div className="flex-1 flex flex-col bg-slate-100/50">
          {/* Header */}
          <div className="bg-white border-b border-slate-100 p-4 flex justify-between items-center shadow-sm z-10">
            <div className="text-sm text-slate-500 font-medium flex items-center gap-2">
              {!isChrome && (
                <span className="flex items-center gap-1 text-[10px] bg-amber-50 text-amber-600 px-2 py-0.5 rounded-full border border-amber-100 animate-in fade-in zoom-in duration-300">
                  <span>⚠️</span> Best in Chrome
                </span>
              )}
              {gameState.phase === "setup" && "Waiting to start..."}
              {gameState.phase === "day_discussion" && (
                <div className="flex items-center space-x-2">
                  <span>Discussion...</span>
                  <span
                    className={`font-mono font-bold px-2 py-0.5 rounded border ${
                      gameState.dayTimer < 10
                        ? "bg-red-100 text-red-600 border-red-200 animate-pulse"
                        : "bg-slate-100 text-slate-700 border-slate-200"
                    }`}
                  >
                    {Math.floor(gameState.dayTimer / 60)}:
                    {(gameState.dayTimer % 60).toString().padStart(2, "0")}
                  </span>
                </div>
              )}
              {gameState.phase === "voting" && "Voting..."}
              {gameState.phase === "night_action" && "Night Processing..."}
              {gameState.phase === "game_over" && "Game Over"}
              {isSpeaking && (
                <span className="flex items-center gap-1 text-[10px] bg-indigo-50 text-indigo-600 px-2 py-0.5 rounded-full animate-pulse border border-indigo-100">
                  <span>🔊</span> Speaking
                </span>
              )}
            </div>
            <div className="flex space-x-2 items-center">
              <button
                onClick={toggleAutoPlay}
                className={`flex items-center space-x-2 text-xs font-bold px-3 py-1.5 rounded-lg border transition-all duration-200 ${
                  isAutoPlaying
                    ? "bg-amber-50 text-amber-700 border-amber-200 hover:bg-amber-100 shadow-sm"
                    : "bg-green-50 text-green-700 border-green-200 hover:bg-green-100 shadow-sm"
                }`}
              >
                {isAutoPlaying ? (
                  <>
                    <span className="text-sm">⏸️</span>
                    <span>Pause</span>
                  </>
                ) : (
                  <>
                    <span className="text-sm">▶️</span>
                    <span>Play</span>
                  </>
                )}
              </button>
            </div>
          </div>

          {/* Messages */}
          <div
            ref={scrollContainerRef}
            onScroll={handleScroll}
            className="flex-1 overflow-y-auto p-4 md:p-6 space-y-2 relative"
          >
            {gameState.phase === "setup" && (
              <div className="absolute inset-0 flex flex-col items-center justify-center p-8 bg-white/50 backdrop-blur-sm">
                <div className="text-center mb-6">
                  <span className="text-6xl mb-4 block">🎭</span>
                  <h2 className="text-2xl font-black text-slate-800">
                    Ready to play?
                  </h2>
                  <p className="text-slate-500 max-w-md mx-auto mb-6">
                    Configure your game and start playing alongside advanced AI
                    agents in this classic social deduction game.
                  </p>

                  <div className="bg-indigo-50 border border-indigo-100 rounded-2xl p-6 text-left max-w-lg mx-auto shadow-sm">
                    <h3 className="font-bold text-indigo-900 mb-3 flex items-center gap-2">
                      <span className="text-lg">💻</span> LM Studio Setup
                    </h3>
                    <ul className="text-sm text-indigo-800 space-y-3">
                      <li className="flex gap-3">
                        <div className="flex-shrink-0 w-5 h-5 bg-indigo-200 rounded-full flex items-center justify-center text-[10px] font-bold">
                          1
                        </div>
                        <div className="flex-1 flex justify-between items-start">
                          <span>
                            Download and install from{" "}
                            <a
                              href="https://lmstudio.ai/"
                              target="_blank"
                              rel="noreferrer"
                              className="underline font-bold"
                            >
                              lmstudio.ai
                            </a>
                          </span>
                        </div>
                      </li>
                      <li className="flex gap-3">
                        <div className="flex-shrink-0 w-5 h-5 bg-indigo-200 rounded-full flex items-center justify-center text-[10px] font-bold">
                          2
                        </div>
                        <div className="flex-1 flex justify-between items-start">
                          <span>
                            Enable the <b>Web Server</b> in the developer tab at{" "}
                            <code className="bg-indigo-100 px-1 rounded">
                              http://127.0.0.1:1234
                            </code>
                          </span>
                          <span
                            className={`text-[10px] px-1.5 py-0.5 rounded font-bold ml-2 ${lmStudioStatus.isRunning ? "bg-green-100 text-green-700" : "bg-red-100 text-red-700"}`}
                          >
                            {lmStudioStatus.isRunning ? "RUNNING" : "STOPPED"}
                          </span>
                        </div>
                      </li>
                      <li className="flex gap-3">
                        <div className="flex-shrink-0 w-5 h-5 bg-indigo-200 rounded-full flex items-center justify-center text-[10px] font-bold">
                          3
                        </div>
                        <div className="flex-1 flex justify-between items-start">
                          <span>
                            Find and download{" "}
                            <code className="bg-indigo-100 px-1 rounded">
                              {customModel}
                            </code>{" "}
                            in the model searcher
                          </span>
                          <span
                            className={`text-[10px] px-1.5 py-0.5 rounded font-bold ml-2 ${
                              lmStudioStatus.isRunning &&
                              lmStudioStatus.availableModels.includes(
                                customModel,
                              )
                                ? "bg-green-100 text-green-700"
                                : "bg-amber-100 text-amber-700"
                            }`}
                          >
                            {lmStudioStatus.isRunning &&
                            lmStudioStatus.availableModels.includes(customModel)
                              ? "DOWNLOADED"
                              : "NOT FOUND"}
                          </span>
                        </div>
                      </li>
                    </ul>

                    {!isGameStarted &&
                      lmStudioStatus.isRunning &&
                      !lmStudioStatus.availableModels.includes(customModel) && (
                        <div className="mt-4 bg-amber-100 border border-amber-200 rounded-xl p-3 flex items-start gap-3 animate-in fade-in slide-in-from-top-2">
                          <span className="text-xl">⚠️</span>
                          <div>
                            <p className="text-xs font-bold text-amber-900">
                              Selected Model Not Found
                            </p>
                            <p className="text-[10px] text-amber-800 leading-tight mt-0.5">
                              The model "{customModel}" is not currently loaded
                              in LM Studio. Please download it or change the
                              model in the Advanced Settings sidebar.
                            </p>
                          </div>
                        </div>
                      )}

                    <div className="mt-6 pt-4 border-t border-indigo-100 flex items-center justify-between">
                      <div className="flex items-center gap-2">
                        <div
                          className={`w-2 h-2 rounded-full ${lmStudioStatus.isRunning ? "bg-green-500 animate-pulse" : "bg-red-500"}`}
                        ></div>
                        <span className="text-xs font-bold text-indigo-900">
                          LM Studio:{" "}
                          {lmStudioStatus.isRunning ? "Connected" : "Not Found"}
                        </span>
                      </div>
                      {lmStudioStatus.isRunning && (
                        <div className="text-[10px] text-indigo-600 font-medium">
                          {lmStudioStatus.availableModels.length} models loaded
                        </div>
                      )}
                    </div>
                  </div>
                </div>

                <div className="grid grid-cols-5 gap-3 opacity-20 grayscale group-hover:grayscale-0 transition-all duration-700">
                  {INITIAL_CHARACTERS.slice(0, 10).map((c, i) => (
                    <div key={i} className="flex flex-col items-center">
                      <div className="w-12 h-12 rounded-full bg-slate-200 flex items-center justify-center text-2xl border border-slate-300">
                        {c.avatar}
                      </div>
                      <span className="text-[10px] mt-1 font-bold text-slate-400">
                        {c.name}
                      </span>
                    </div>
                  ))}
                </div>
                <div className="mt-4 text-[10px] text-slate-400 font-medium bg-slate-100 px-3 py-1 rounded-full border border-slate-200 shadow-sm animate-pulse">
                  + {INITIAL_CHARACTERS.length - 10} more possible characters
                </div>
              </div>
            )}

            {displayedMessages
              .filter((msg) => {
                if (msg.type === "thought" && !showThoughts) return false;
                return true;
              })
              .map((msg) => (
                <MessageBubble
                  key={msg.id}
                  message={msg}
                  characters={gameState.characters}
                  isExpanded={expandedMessageId === msg.id}
                  showDebug={showDebug}
                  showThoughts={showThoughts}
                  onToggleExpand={() => toggleMessageExpanded(msg.id)}
                />
              ))}

            {isProcessing &&
              !gameState.messages.some((m) => m.type === "streaming") && (
                <div className="flex justify-center my-4 opacity-50">
                  {/* Fallback spinner if stream hasn't started yet */}
                  <div className="flex items-center space-x-2 bg-white px-4 py-2 rounded-full shadow-sm border border-slate-200">
                    <div className="w-2 h-2 bg-indigo-500 rounded-full animate-bounce"></div>
                    <div className="w-2 h-2 bg-indigo-500 rounded-full animate-bounce delay-75"></div>
                    <div className="w-2 h-2 bg-indigo-500 rounded-full animate-bounce delay-150"></div>
                    <span className="text-xs text-indigo-800 font-medium">
                      Connecting...
                    </span>
                  </div>
                </div>
              )}
            <div ref={messagesEndRef} />
          </div>

          <div className="px-4 md:px-6">
            {gameState.humanAction && (
              <div className="mb-4 animate-in slide-in-from-bottom-4 fade-in duration-300">
                <div className="bg-white rounded-2xl shadow-2xl border-2 border-indigo-500 p-4">
                  <div className="flex items-center justify-between mb-3">
                    <div className="flex items-center space-x-2">
                      <span className="text-2xl">
                        {gameState.humanAction.type === "vote"
                          ? "⚖️"
                          : gameState.humanAction.type === "kill"
                            ? "🗡️"
                            : gameState.humanAction.type === "save"
                              ? "🩺"
                              : "🔍"}
                      </span>
                      <h3 className="text-sm font-black text-slate-800 uppercase tracking-tight">
                        Your Turn:{" "}
                        {gameState.humanAction.type === "vote"
                          ? "Vote for elimination"
                          : gameState.humanAction.type === "kill"
                            ? "Select target to eliminate"
                            : gameState.humanAction.type === "save"
                              ? "Select player to save"
                              : "Select player to investigate"}
                      </h3>
                    </div>
                    {gameState.humanAction.type === "vote" && (
                      <button
                        onClick={() => performHumanAction("skip")}
                        className="text-[10px] font-bold text-slate-400 hover:text-slate-600 uppercase"
                      >
                        Skip Voting
                      </button>
                    )}
                  </div>
                  <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-5 gap-2">
                    {gameState.humanAction.targets.map((target) => (
                      <button
                        key={target.id}
                        onClick={() => performHumanAction(target.id)}
                        className="flex flex-col items-center p-2 rounded-xl border border-slate-200 hover:border-indigo-500 hover:bg-indigo-50 transition-all group"
                      >
                        <span className="text-2xl mb-1 group-hover:scale-110 transition-transform">
                          {target.avatar}
                        </span>
                        <span className="text-[10px] font-bold text-slate-700 truncate w-full text-center">
                          {target.name}
                        </span>
                      </button>
                    ))}
                  </div>
                </div>
              </div>
            )}
            {isHumanTurnToTalk && (
              <form
                onSubmit={handleSendHumanMessage}
                className="flex items-center space-x-2 mb-4"
              >
                <div className="relative flex-1 group">
                  <input
                    type="text"
                    value={humanInput}
                    onChange={(e) => setHumanInput(e.target.value)}
                    placeholder={
                      isListening
                        ? "Listening... (Release mic to send)"
                        : `Talk as ${humanPlayer?.name}... (Enters will interrupt AIs)`
                    }
                    className={`w-full bg-white border-2 rounded-2xl py-3 px-5 pr-12 text-sm shadow-sm transition-all outline-none ${
                      isListening
                        ? "border-red-500 ring-2 ring-red-100"
                        : "border-slate-200 focus:border-indigo-500"
                    }`}
                  />
                  <button
                    type="submit"
                    disabled={!humanInput.trim() || isListening}
                    className="absolute right-2 top-2 p-1.5 bg-indigo-600 text-white rounded-xl disabled:opacity-30 disabled:grayscale hover:bg-indigo-700 transition-colors shadow-md"
                  >
                    <svg
                      xmlns="http://www.w3.org/2000/svg"
                      className="h-5 w-5"
                      viewBox="0 0 20 20"
                      fill="currentColor"
                    >
                      <path d="M10.894 2.553a1 1 0 00-1.788 0l-7 14a1 1 0 001.169 1.409l5-1.429A1 1 0 009 15.571V11a1 1 0 112 0v4.571a1 1 0 00.725.962l5 1.428a1 1 0 001.17-1.408l-7-14z" />
                    </svg>
                  </button>
                </div>

                <button
                  type="button"
                  onMouseDown={startListening}
                  onMouseUp={stopListening}
                  onMouseLeave={isListening ? stopListening : undefined}
                  onTouchStart={(e) => {
                    e.preventDefault();
                    startListening();
                  }}
                  onTouchEnd={(e) => {
                    e.preventDefault();
                    stopListening();
                  }}
                  className={`flex-shrink-0 w-12 h-12 rounded-2xl flex items-center justify-center transition-all shadow-lg active:scale-90 ${
                    isListening
                      ? "bg-red-600 text-white animate-pulse ring-4 ring-red-200"
                      : "bg-white border-2 border-slate-200 text-slate-400 hover:text-indigo-600 hover:border-indigo-200"
                  }`}
                  title="Hold to speak (Push-to-Talk)"
                >
                  {isListening ? (
                    <div className="relative">
                      <span className="text-xl">🛑</span>
                      <div className="absolute -top-1 -right-1 w-3 h-3 bg-white rounded-full animate-ping"></div>
                    </div>
                  ) : (
                    <svg
                      xmlns="http://www.w3.org/2000/svg"
                      className="h-6 w-6"
                      fill="none"
                      viewBox="0 0 24 24"
                      stroke="currentColor"
                    >
                      <path
                        strokeLinecap="round"
                        strokeLinejoin="round"
                        strokeWidth={2}
                        d="M19 11a7 7 0 01-7 7m0 0a7 7 0 01-7-7m7 7v4m0 0H8m4 0h4m-4-8a3 3 0 01-3-3V5a3 3 0 116 0v6a3 3 0 01-3 3z"
                      />
                    </svg>
                  )}
                </button>
              </form>
            )}
          </div>

          {/* Controls */}
          <div className="bg-white border-t border-slate-200 p-4 md:p-6 shadow-[0_-4px_10px_rgba(0,0,0,0.02)] z-20">
            <div className="flex flex-col max-w-3xl mx-auto space-y-4">
              {gameState.phase === "setup" && (
                <div className="flex flex-col space-y-4 w-full">
                  {playerCountSlider}
                  {humanPlayerSettings}
                </div>
              )}

              <div className="flex items-center justify-center w-full">
                <button
                  onClick={() =>
                    startGame(
                      playerCount,
                      isHumanEnabled ? humanName || "Human" : undefined,
                    )
                  }
                  disabled={
                    (isHumanEnabled && !humanName.trim()) || isGameStarted
                  }
                  className={`w-full font-bold py-3 px-6 rounded-xl transition-all shadow-lg flex items-center justify-center gap-2 disabled:opacity-50 disabled:grayscale ${
                    !isGameStarted
                      ? "bg-indigo-600 text-white hover:bg-indigo-700 shadow-indigo-200 hover:shadow-indigo-300 active:transform active:scale-95"
                      : "bg-slate-200 text-slate-400 cursor-not-allowed"
                  }`}
                >
                  {!isGameStarted ? "Start New Game 🎭" : "Game in Progress 🎮"}
                </button>
              </div>

              {gameState.phase === "day_discussion" && !gameState.winner && (
                <div className="grid grid-cols-2 gap-4 w-full">
                  <button
                    onClick={triggerSpeech}
                    disabled={isProcessing}
                    className="bg-white border-2 border-slate-200 text-slate-700 font-bold py-3 px-6 rounded-xl hover:border-indigo-500 hover:text-indigo-600 transition-all disabled:opacity-50 disabled:cursor-not-allowed flex items-center justify-center gap-2"
                  >
                    💬 Let someone speak
                  </button>
                  <button
                    onClick={startVoting}
                    disabled={isProcessing}
                    className="bg-slate-800 text-white font-bold py-3 px-6 rounded-xl hover:bg-slate-900 transition-all shadow-lg shadow-slate-300 disabled:opacity-50 flex items-center justify-center gap-2"
                  >
                    🗳️ Start Voting
                  </button>
                </div>
              )}

              {gameState.phase === "voting" && !gameState.winner && (
                <button
                  onClick={() => processVotes()}
                  disabled={
                    isProcessing ||
                    Object.keys(gameState.votes).length <
                      gameState.characters.filter((c) => c.isAlive).length
                  }
                  className="w-full bg-rose-600 text-white font-bold py-3 px-6 rounded-xl hover:bg-rose-700 transition-all shadow-lg shadow-rose-200 disabled:opacity-50 flex items-center justify-center gap-2"
                >
                  {Object.keys(gameState.votes).length <
                  gameState.characters.filter((c) => c.isAlive).length ? (
                    <>
                      <span className="animate-spin text-lg">⏳</span>
                      Waiting for votes ({Object.keys(gameState.votes).length}/
                      {gameState.characters.filter((c) => c.isAlive).length})
                    </>
                  ) : (
                    "Tally Votes ⚖️"
                  )}
                </button>
              )}

              {gameState.phase === "night_action" && !gameState.winner && (
                <button
                  onClick={() => processNight()}
                  disabled={isProcessing}
                  className="w-full bg-indigo-900 text-indigo-100 font-bold py-3 px-6 rounded-xl hover:bg-indigo-800 transition-all shadow-lg shadow-indigo-900/20 disabled:opacity-50 border border-indigo-700/50"
                >
                  Process Night Actions 🌙
                </button>
              )}

              {gameState.winner && (
                <div className="w-full flex flex-col space-y-4">
                  <button
                    onClick={() => startGame(playerCount)}
                    className="w-full bg-indigo-600 text-white font-bold py-3 px-6 rounded-xl hover:bg-indigo-700 transition-all shadow-lg shadow-indigo-200"
                  >
                    Play Again 🔄
                  </button>
                </div>
              )}
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};

export default App;
