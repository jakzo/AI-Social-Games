import React, { useMemo, useState } from "react";

export const VoiceTester: React.FC = () => {
  const voices = useMemo(
    () => speechSynthesis.getVoices().filter((v) => v.lang.startsWith("en")),
    [],
  );
  const selectedVoices = useMemo(() => new Set<string>(), []);
  const [text, setText] = useState(
    "The quick brown fox jumps over the lazy dog.",
  );
  const [currentVoiceIndex, setCurrentVoiceIndex] = useState(0);
  const speak = (i: number) => {
    const utterance = new SpeechSynthesisUtterance(text);
    utterance.voice = voices[i];
    speechSynthesis.speak(utterance);
    utterance.addEventListener("end", () => {
      setCurrentVoiceIndex((i) => i + 1);
      speak(i + 1);
    });
  };
  return (
    <div>
      <h1>Voice Tester</h1>
      <input value={text} onChange={(e) => setText(e.target.value)} />
      <button onClick={() => speak(0)}>Start</button>
      {voices.map((v) => (
        <div key={v.name}>
          <input
            id={`voice-${v.name}`}
            type="checkbox"
            onChange={(e) => {
              if (e.target.checked) {
                selectedVoices.add(v.name);
              } else {
                selectedVoices.delete(v.name);
              }
              console.log([...selectedVoices].map((v) => `"${v}"`).join(","));
            }}
          />
          <label
            htmlFor={`voice-${v.name}`}
            style={{
              color: voices[currentVoiceIndex] === v ? "green" : undefined,
            }}
          >
            {v.name}
          </label>
        </div>
      ))}
    </div>
  );
};
