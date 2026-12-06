export const HF_SPACE_BASE_URL = 'https://root-vs-local-cv-chatbot.hf.space';

const PRIMARY_ENDPOINT = '/gradio_api/call/chat';
const FALLBACK_ENDPOINT = '/gradio_api/call/respond';
const REQUEST_TIMEOUT_MS = 65_000;
const COLD_START_HINT_DELAY_MS = 3_500;

let cachedWorkingEndpoint: string | null = null;

export interface AskCvAssistantOptions {
  signal?: AbortSignal;
  onToken?: (partialText: string) => void;
  onColdStart?: () => void;
}

function extractGradioPayloadText(rawData: string): string | null {
  const trimmed = rawData.trim();
  if (!trimmed || trimmed === 'null') return null;

  try {
    const parsed: unknown = JSON.parse(trimmed);
    if (Array.isArray(parsed)) {
      const first = parsed[0];
      if (typeof first === 'string') return first;
      if (first && typeof first === 'object') {
        const record = first as Record<string, unknown>;
        if (typeof record.text === 'string') return record.text;
        if (typeof record.content === 'string') return record.content;
        if (typeof record.message === 'string') return record.message;
      }
      return null;
    }
    if (typeof parsed === 'string') return parsed;
    if (parsed && typeof parsed === 'object') {
      const record = parsed as Record<string, unknown>;
      if (typeof record.error === 'string') return record.error;
      if (typeof record.message === 'string') return record.message;
    }
  } catch {
    // Ignore non-JSON heartbeat payloads
  }

  return null;
}

async function initiateGradioJob(
  message: string,
  signal: AbortSignal
): Promise<{ endpoint: string; eventId: string }> {
  const candidates = cachedWorkingEndpoint
    ? [cachedWorkingEndpoint, FALLBACK_ENDPOINT]
    : [PRIMARY_ENDPOINT, FALLBACK_ENDPOINT];

  const uniqueEndpoints = Array.from(new Set(candidates));
  let lastErrorMessage = 'Impossibile contattare il server AI.';

  for (const endpoint of uniqueEndpoints) {
    const res = await fetch(`${HF_SPACE_BASE_URL}${endpoint}`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({ data: [message] }),
      signal,
    });

    if (res.ok) {
      const json = (await res.json()) as { event_id?: string };
      if (json && typeof json.event_id === 'string' && json.event_id.length > 0) {
        cachedWorkingEndpoint = endpoint;
        return { endpoint, eventId: json.event_id };
      }
      lastErrorMessage = 'Risposta inattesa dal server Gradio (event_id mancante).';
      continue;
    }

    // Automatic fallback when /chat returns 404 (or 405/500 on spaces exposing /respond)
    if (res.status === 404 || res.status === 405 || res.status === 500) {
      lastErrorMessage = `Endpoint ${endpoint} non disponibile (${res.status}).`;
      continue;
    }

    const errorBody = await res.text().catch(() => '');
    throw new Error(
      `Errore dal server AI (${res.status})${errorBody ? `: ${errorBody.slice(0, 140)}` : ''}`
    );
  }

  cachedWorkingEndpoint = null;
  throw new Error(lastErrorMessage);
}

export async function askCvAssistant(
  userMessage: string,
  options: AskCvAssistantOptions = {}
): Promise<string> {
  const { signal: externalSignal, onToken, onColdStart } = options;

  const controller = new AbortController();
  let timedOut = false;

  const onExternalAbort = () => controller.abort();
  if (externalSignal) {
    if (externalSignal.aborted) {
      throw new DOMException('Richiesta annullata.', 'AbortError');
    }
    externalSignal.addEventListener('abort', onExternalAbort, { once: true });
  }

  const timeoutId = window.setTimeout(() => {
    timedOut = true;
    controller.abort();
  }, REQUEST_TIMEOUT_MS);

  const coldStartId = window.setTimeout(() => {
    onColdStart?.();
  }, COLD_START_HINT_DELAY_MS);

  try {
    const { endpoint, eventId } = await initiateGradioJob(userMessage, controller.signal);

    const streamRes = await fetch(`${HF_SPACE_BASE_URL}${endpoint}/${eventId}`, {
      method: 'GET',
      headers: {
        Accept: 'text/event-stream',
      },
      signal: controller.signal,
    });

    if (!streamRes.ok) {
      throw new Error(`Errore nello stream della risposta (${streamRes.status}).`);
    }

    if (!streamRes.body) {
      throw new Error('Il browser non supporta lo streaming della risposta.');
    }

    const reader = streamRes.body.getReader();
    const decoder = new TextDecoder('utf-8');
    let buffer = '';
    let latestText = '';
    let receivedFirstToken = false;

    const processEventBlock = (block: string): boolean => {
      const lines = block.split(/\r?\n/);
      let eventName = 'message';
      const dataLines: string[] = [];

      for (const line of lines) {
        if (!line || line.startsWith(':')) continue;
        if (line.startsWith('event:')) {
          eventName = line.slice(6).trim();
        } else if (line.startsWith('data:')) {
          dataLines.push(line.slice(5).trimStart());
        }
      }

      if (dataLines.length === 0) return false;
      const rawData = dataLines.join('\n');

      if (eventName === 'error') {
        const errMsg = extractGradioPayloadText(rawData) || 'Errore durante la generazione della risposta.';
        throw new Error(errMsg);
      }

      const text = extractGradioPayloadText(rawData);
      if (text !== null) {
        if (!receivedFirstToken) {
          receivedFirstToken = true;
          window.clearTimeout(coldStartId);
        }
        latestText = text;
        onToken?.(text);
      }

      return eventName === 'complete';
    };

    while (true) {
      const { value, done } = await reader.read();
      if (done) break;

      buffer += decoder.decode(value, { stream: true });
      const blocks = buffer.split(/\r?\n\r?\n/);
      buffer = blocks.pop() ?? '';

      for (const block of blocks) {
        if (block.trim().length === 0) continue;
        const isComplete = processEventBlock(block);
        if (isComplete) {
          await reader.cancel().catch(() => {});
          return latestText;
        }
      }
    }

    // Flush any remaining buffered SSE block
    if (buffer.trim().length > 0) {
      processEventBlock(buffer);
    }

    if (latestText.trim().length > 0) {
      return latestText;
    }

    throw new Error('Nessuna risposta ricevuta dal server AI. Riprova tra qualche secondo.');
  } catch (err) {
    if (timedOut) {
      throw new Error(
        'Tempo di attesa scaduto: il server Hugging Face potrebbe essere in fase di riavvio. Riprova tra poco.'
      );
    }
    if (err instanceof DOMException && err.name === 'AbortError') {
      throw err;
    }
    if (err instanceof TypeError) {
      throw new Error(
        'Errore di connessione al server AI. Verifica la rete e riprova tra qualche istante.'
      );
    }
    throw err instanceof Error
      ? err
      : new Error('Si è verificato un errore imprevisto durante la richiesta.');
  } finally {
    window.clearTimeout(timeoutId);
    window.clearTimeout(coldStartId);
    if (externalSignal) {
      externalSignal.removeEventListener('abort', onExternalAbort);
    }
  }
}
