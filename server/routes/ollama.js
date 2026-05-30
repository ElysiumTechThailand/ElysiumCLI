/**
 * Ollama REST routes (Elysium fork)
 *
 * Lightweight helpers for the UI:
 *  GET /api/ollama/health  — NUC primary status from the llm-router /health
 *  GET /api/ollama/models  — model list pulled live from /api/tags
 *
 * These never talk to the QNAP CPU fallback — the engine already enforces that.
 *
 * @module routes/ollama
 */

import express from 'express';
import { probeOllamaHealth, listOllamaModels, getActiveOllamaSessions } from '../ollama-engine.js';

const router = express.Router();

router.get('/health', async (_req, res) => {
  try {
    const status = await probeOllamaHealth();
    res.json({
      provider: 'ollama',
      ...status,
      activeSessions: getActiveOllamaSessions().length,
    });
  } catch (err) {
    res.status(500).json({ provider: 'ollama', ok: false, message: err?.message || String(err) });
  }
});

router.get('/models', async (_req, res) => {
  try {
    const models = await listOllamaModels();
    res.json({ provider: 'ollama', models });
  } catch (err) {
    res.status(500).json({ provider: 'ollama', models: [], message: err?.message || String(err) });
  }
});

export default router;
