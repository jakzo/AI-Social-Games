export type ModelId = string;
export type ReasoningEffort = "off" | "on" | "low" | "medium" | "high";

class LLMServiceClass {
  private currentModel: ModelId =
    localStorage.getItem("mafia_model") || "openai/gpt-oss-20b";
  private defaultReasoningEffort: ReasoningEffort =
    (localStorage.getItem("mafia_reasoning_effort") as ReasoningEffort) || "low";
  private API_URL = "http://localhost:1234/api/v1/chat";

  public setModel(model: ModelId) {
    this.currentModel = model;
    localStorage.setItem("mafia_model", model);
    console.log(
      `%c[LLM Service] Model set to: ${model}`,
      "color: magenta; font-weight: bold",
    );
  }

  public getModel(): ModelId {
    return this.currentModel;
  }

  public setReasoningEffort(effort: ReasoningEffort) {
    this.defaultReasoningEffort = effort;
    localStorage.setItem("mafia_reasoning_effort", effort);
    console.log(
      `%c[LLM Service] Default reasoning effort set to: ${effort}`,
      "color: magenta; font-weight: bold",
    );
  }

  public getReasoningEffort(): ReasoningEffort {
    return this.defaultReasoningEffort;
  }

  public async streamResponse(
    input: string,
    systemPrompt: string | undefined,
    onToken: (token: string) => void,
    onComplete: (fullText: string) => void,
    onError: (error: Error) => void,
    reasoningEffort?: ReasoningEffort,
    forceModel?: string,
    signal?: AbortSignal,
  ): Promise<{
    input: string;
    systemPrompt?: string;
    response: string;
    model: string;
    reasoning?: string;
  }> {
    const model = forceModel ?? this.currentModel;

    // Console Log with Colors
    console.log(
      `%c[LLM Request] %c${model}`,
      "color: cyan; font-weight: bold",
      "color: yellow",
      `System: ${systemPrompt || "N/A"}\n\nInput: ${input}`,
    );

    try {
      const response = await fetch(this.API_URL, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        signal,
        body: JSON.stringify({
          model: model,
          input: input,
          system_prompt: systemPrompt,
          stream: true,
          temperature: 0.7,
          repeat_penalty: 1.15,
          store: false,
          reasoning: reasoningEffort ?? this.defaultReasoningEffort,
        }),
      });

      if (!response.ok) {
        const errText = await response.text();
        throw new Error(`LLM API Error ${response.status}: ${errText}`);
      }

      const reader = response.body?.getReader();
      const decoder = new TextDecoder();
      let fullText = "";
      let reasoningText = "";

      if (!reader) throw new Error("No response body");

      try {
        let chunkBuffer = "";
        while (true) {
          const { done, value } = await reader.read();
          if (done) break;

          chunkBuffer += decoder.decode(value, { stream: true });
          const lines = chunkBuffer.split("\n");

          // Keep the last partial line in the buffer
          chunkBuffer = lines.pop() || "";

          for (const line of lines) {
            const trimmedLine = line.trim();
            if (!trimmedLine || !trimmedLine.startsWith("data: ")) continue;

            const dataStr = trimmedLine.replace("data: ", "").trim();
            if (dataStr === "[DONE]") break; // Legacy marker

            try {
              const data = JSON.parse(dataStr);

              // Handle LM Studio native v1 event format
              if (data.type === "message.delta" && data.content) {
                const token = data.content;
                fullText += token;
                onToken(token);
              } else if (data.type === "reasoning.delta" && data.content) {
                const token = data.content;
                reasoningText += token;
                onToken(token);
              } else if (
                data.type === "message.end" ||
                data.type === "chat.end"
              ) {
                // Generation finished
                break;
              } else if (data.type === "error") {
                throw new Error(data.error?.message || "Streaming error");
              }
            } catch (e) {
              console.warn("Error parsing chunk", e, dataStr);
            }
          }
        }
      } finally {
        reader.releaseLock();
      }

      console.log(
        `%c[LLM Response] %c${fullText.length} chars`,
        "color: green; font-weight: bold",
        "color: gray",
        (reasoningText ? reasoningText + "\n\n" : "") + fullText,
      );

      // Handle common thinking tag patterns
      const thinkEndTag = "</think>";
      const thinkEndTagIndex = fullText.indexOf(thinkEndTag);
      const output =
        thinkEndTagIndex !== -1
          ? fullText.slice(thinkEndTagIndex + thinkEndTag.length).trim()
          : fullText.trim();

      onComplete(output);
      return {
        input,
        systemPrompt,
        response: output,
        model,
        reasoning: reasoningText.trim() || undefined,
      };
    } catch (e: any) {
      if (e.name === "AbortError") {
        console.log(
          "%c[LLM Request Aborted]",
          "color: orange; font-weight: bold",
        );
        return { input, systemPrompt, response: "", model };
      }
      console.error("%c[LLM Error]", "color: red; font-weight: bold", e);
      onError(e);
      return { input, systemPrompt, response: "", model };
    }
  }
}

export const LLMService = new LLMServiceClass();
