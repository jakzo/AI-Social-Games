import React, { useEffect, useRef, useState } from "react";
import { useMafiaGame } from "./hooks/useMafiaGame";
import { Character, ChatMessage } from "./types";
import { LLMService, ModelId } from "./services/LLMService";
import { INITIAL_CHARACTERS } from "./data/characters";

const CharacterCard = ({ character }: { character: Character }) => (
  <div
    className={`relative p-3 rounded-xl border transition-all duration-300 ${
      character.isAlive
        ? "bg-white border-gray-200 shadow-sm hover:shadow-md"
        : "bg-gray-100 border-gray-300 opacity-60 grayscale"
    }`}
    title={character.bio}
  >
    <div className="flex items-center space-x-3">
      <span className="text-3xl filter drop-shadow-sm">{character.avatar}</span>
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
    {/* Role View - Always visible */}
    <div className="absolute top-2 right-2 text-[10px] text-gray-500 font-mono border border-gray-200 px-1 rounded bg-gray-50">
      {character.role}
    </div>
  </div>
);

const MessageBubble = ({
  message,
  characters,
  isExpanded,
  showDebug,
  onToggleExpand,
}: {
  message: ChatMessage;
  characters: Character[];
  isExpanded: boolean;
  showDebug: boolean;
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

  return (
    <div
      className={`flex justify-start my-3 hover:bg-gray-50/50 p-1 rounded-lg transition-colors`}
    >
      <div className="flex-shrink-0 mr-3 mt-1">
        <div className="w-8 h-8 rounded-full bg-indigo-100 flex items-center justify-center text-lg border border-indigo-200">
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
  } = useMafiaGame();
  const messagesEndRef = useRef<HTMLDivElement>(null);
  const scrollContainerRef = useRef<HTMLDivElement>(null);
  const [shouldAutoScroll, setShouldAutoScroll] = useState(true);

  const [model, setModel] = useState<ModelId>(LLMService.getModel());
  const [showThoughts, setShowThoughts] = useState(false);
  const [showDebug, setShowDebug] = useState(false);
  const [expandedMessageId, setExpandedMessageId] = useState<string | null>(
    null,
  );

  const displayedMessages = gameState.messages.slice(0, revealedCount);
  const [playerCount, setPlayerCount] = useState(5);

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
              Autonomous Agent Simulation
            </p>
          </div>

          <div className="flex flex-col space-y-1">
            <label className="text-xs font-bold text-slate-400 uppercase tracking-wider">
              Model
            </label>
            <select
              value={model}
              onChange={handleModelChange}
              className="text-xs p-2 rounded border border-slate-200 bg-white text-slate-700 focus:outline-none focus:ring-2 focus:ring-indigo-500"
            >
              <option value="openai/gpt-oss-20b">GPT OSS 20B</option>
              <option value="qwen/qwen3-vl-30b">Qwen 3 VL 30B</option>
              <option value="zai-org/glm-4.7-flash">GLM 4.7 Flash</option>
              <option value="zai-org/glm-4.6v-flash">GLM 4.6v Flash</option>
              <option value="google/gemma-3-4b">Gemma 3 4b</option>
              <option value="google/gemma-3-27b">Gemma 3 27b</option>
              <option value="liquid/lfm2.5-1.2b">Liquid LFM 2.5 1.2B</option>
            </select>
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
                <CharacterCard key={char.id} character={char} />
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
              <label className="flex items-center space-x-2 text-xs font-bold text-slate-600 bg-slate-50 px-3 py-1.5 rounded-lg border border-slate-200 cursor-pointer hover:bg-slate-100 transition-colors">
                <input
                  type="checkbox"
                  checked={showThoughts}
                  onChange={() => setShowThoughts(!showThoughts)}
                  className="form-checkbox h-4 w-4 text-yellow-600 rounded focus:ring-yellow-500 border-gray-300 transition duration-150 ease-in-out"
                />
                <span>💭 Thoughts</span>
              </label>
              <label className="flex items-center space-x-2 text-xs font-bold text-slate-600 bg-slate-50 px-3 py-1.5 rounded-lg border border-slate-200 cursor-pointer hover:bg-slate-100 transition-colors">
                <input
                  type="checkbox"
                  checked={showDebug}
                  onChange={() => setShowDebug(!showDebug)}
                  className="form-checkbox h-4 w-4 text-rose-600 rounded focus:ring-rose-500 border-gray-300 transition duration-150 ease-in-out"
                />
                <span>🛠️ Debug</span>
              </label>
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
                <div className="text-center mb-8">
                  <span className="text-6xl mb-4 block">🎭</span>
                  <h2 className="text-2xl font-black text-slate-800">
                    Ready to simulate?
                  </h2>
                  <p className="text-slate-500 max-w-md mx-auto">
                    Configure your game and start the simulation to see AI
                    agents play Mafia.
                  </p>
                </div>

                <div className="grid grid-cols-5 gap-3 opacity-40 grayscale group-hover:grayscale-0 transition-all duration-700">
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
                  onToggleExpand={() => toggleMessageExpanded(msg.id)}
                />
              ))}

            {isProcessing &&
              (showThoughts || showDebug) &&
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

          {/* Controls */}
          <div className="bg-white border-t border-slate-200 p-4 md:p-6 shadow-[0_-4px_10px_rgba(0,0,0,0.02)] z-20">
            <div className="flex items-center justify-between max-w-3xl mx-auto space-x-4">
              {gameState.phase === "setup" && (
                <div className="w-full flex flex-col space-y-4">
                  {playerCountSlider}
                  <button
                    onClick={() => startGame(playerCount)}
                    className="w-full bg-indigo-600 text-white font-bold py-3 px-6 rounded-xl hover:bg-indigo-700 transition-all shadow-lg shadow-indigo-200 hover:shadow-indigo-300 active:transform active:scale-95 flex items-center justify-center gap-2"
                  >
                    Start New Game 🎭
                  </button>
                </div>
              )}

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
                  onClick={processVotes}
                  disabled={isProcessing}
                  className="w-full bg-rose-600 text-white font-bold py-3 px-6 rounded-xl hover:bg-rose-700 transition-all shadow-lg shadow-rose-200 disabled:opacity-50"
                >
                  Tally Votes ⚖️
                </button>
              )}

              {gameState.phase === "night_action" && !gameState.winner && (
                <button
                  onClick={processNight}
                  disabled={isProcessing}
                  className="w-full bg-indigo-900 text-indigo-100 font-bold py-3 px-6 rounded-xl hover:bg-indigo-800 transition-all shadow-lg shadow-indigo-900/20 disabled:opacity-50 border border-indigo-700/50"
                >
                  Process Night Actions 🌙
                </button>
              )}

              {gameState.winner && (
                <div className="w-full flex flex-col space-y-4">
                  {playerCountSlider}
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
