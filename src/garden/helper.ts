import { supabase } from '@/integrations/supabase/client';

/** Something that can read a long, tangled sentence. Never used before the person says yes. */
export interface Helper {
  /** Shown before the first use: who reads it and what they are sent. */
  notice: string;
  ask: (prompt: string, signal: AbortSignal) => Promise<string>;
}

/** The app's existing AI conversation function. It replies with at most a few short changes. */
export const appHelper: Helper = {
  notice: 'That one needs the AI helper. It sends what you said, your open tasks and your parts of life to OpenAI.',
  async ask(prompt, signal) {
    const stopped = new Promise<never>((_, no) => signal.addEventListener('abort', () => no(new Error('stopped')), { once: true }));
    const { data, error } = await Promise.race([supabase.functions.invoke('ai-conversation', { body: { message: prompt } }), stopped]);
    if (error || !data?.success || typeof data.response !== 'string') throw new Error('The AI helper did not answer');
    return data.response;
  },
};
