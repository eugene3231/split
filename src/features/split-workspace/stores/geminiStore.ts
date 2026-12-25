import { create } from 'zustand';
import {
  clearSessionGeminiApiKey,
  loadPersistedOcrSettings,
  loadSessionGeminiApiKey,
  savePersistedOcrSettings,
  saveSessionGeminiApiKey,
} from '@features/split-workspace/logic/geminiSettingsStorage';
import { normalizeGeminiModel } from '@features/receipt-scanner/logic/geminiModel';

export interface SavedApiKey {
  apiKey: string;
  model: string;
}

interface ApiKeyRequest {
  reason: string;
  resolve: (saved: SavedApiKey | null) => void;
}

type GeminiStore = {
  geminiApiKeyInput: string;
  geminiModel: string;
  showApiKeyModal: boolean;
  /** A failed scan waiting on a key. Null when the dialog was opened by hand. */
  apiKeyRequest: ApiKeyRequest | null;
  setGeminiApiKeyInput: (next: string) => void;
  setGeminiModel: (next: string) => void;
  setShowApiKeyModal: (show: boolean) => void;
  /** Opens the dialog with a reason. Resolves to null when it closes without a key. */
  askForApiKey: (reason: string) => Promise<SavedApiKey | null>;
};

function loadInitialGeminiModel(): string {
  const persistedSettings = loadPersistedOcrSettings();
  return normalizeGeminiModel(persistedSettings?.geminiModel ?? '');
}

export const useGeminiStore = create<GeminiStore>((set, get) => ({
  geminiApiKeyInput: loadSessionGeminiApiKey(),
  geminiModel: loadInitialGeminiModel(),
  showApiKeyModal: false,
  apiKeyRequest: null,

  // The key lives for the tab session only; an empty key forgets it.
  setGeminiApiKeyInput: (next) => {
    if (next.trim()) saveSessionGeminiApiKey(next);
    else clearSessionGeminiApiKey();
    set({ geminiApiKeyInput: next });
  },
  setGeminiModel: (next) => {
    const normalizedModel = normalizeGeminiModel(next);
    savePersistedOcrSettings({
      version: 1,
      geminiModel: normalizedModel,
      savedAt: new Date().toISOString(),
    });
    set({ geminiModel: normalizedModel });
  },
  setShowApiKeyModal: (show) => {
    get().apiKeyRequest?.resolve(null);
    set({ showApiKeyModal: show, apiKeyRequest: null });
  },
  askForApiKey: (reason) => {
    get().apiKeyRequest?.resolve(null);
    return new Promise((resolve) => {
      set({ showApiKeyModal: true, apiKeyRequest: { reason, resolve } });
    });
  },
}));
