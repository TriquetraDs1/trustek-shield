import { availableParallelism } from "node:os";

/**
 * The language model the researcher reads with: Qwen3 1.7B (Apache 2.0), run on the GitHub runner itself.
 * No key, no cost, and nothing is sent to an outside service. Nemotron 3 Nano 4B was tried first: on a
 * 2-core runner it took eight minutes a report, against about 25 seconds for this one. Needs `npm install --no-save node-llama-cpp@3.22.5`.
 */
export interface Model {
  /** Ask one question with no memory of earlier ones. The answer always fits the JSON schema. */
  ask<T>(system: string, prompt: string, schema: object, maxTokens: number): Promise<T>;
  close(): Promise<void>;
}

export async function loadModel(path: string): Promise<Model> {
  // Only installed where the agents run, so it isn't a project dependency.
  const library = "node-llama-cpp";
  const { getLlama, LlamaChatSession } = await import(library);
  const llama = await getLlama({ gpu: false, maxThreads: availableParallelism() });
  const model = await llama.loadModel({ modelPath: path });
  const context = await model.createContext({ contextSize: 4096, threads: availableParallelism() });
  const sequence = context.getSequence();
  return {
    async ask<T>(system: string, prompt: string, schema: object, maxTokens: number) {
      // Whatever this shares with the last question (the instructions) stays loaded and isn't read again.
      const session = new LlamaChatSession({ contextSequence: sequence, systemPrompt: system });
      const grammar = await llama.createGrammarForJsonSchema(schema);
      try {
        return grammar.parse(await session.prompt(prompt, { grammar, maxTokens, temperature: 0 })) as T;
      } finally {
        session.dispose({ disposeSequence: false });
      }
    },
    close: () => llama.dispose(),
  };
}
