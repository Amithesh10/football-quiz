// /api/settings.js
// Shared quiz settings (timers, question count, lock state) backed by Vercel KV.
// GET  -> returns current settings (merged with defaults)
// POST -> body: partial or full settings object to merge and save

import { kv } from '@vercel/kv';

const SETTINGS_KEY = 'quiz_settings';

const DEFAULT_SETTINGS = {
  mcqTimer: 30,
  openTimer: 60,
  numQuestions: 10,
  quizLocked: false,
  lockMessage: 'The quiz is temporarily closed. Please check back soon.',
};

export default async function handler(req, res) {
  try {
    if (req.method === 'GET') {
      const stored = (await kv.get(SETTINGS_KEY)) || {};
      res.status(200).json({ settings: { ...DEFAULT_SETTINGS, ...stored } });
      return;
    }

    if (req.method === 'POST') {
      const incoming = req.body || {};
      const current = (await kv.get(SETTINGS_KEY)) || {};
      const merged = { ...DEFAULT_SETTINGS, ...current, ...incoming };

      // Basic validation / clamping
      merged.numQuestions = Math.min(20, Math.max(4, parseInt(merged.numQuestions, 10) || 10));
      merged.mcqTimer     = Math.min(120, Math.max(5, parseInt(merged.mcqTimer, 10) || 30));
      merged.openTimer    = Math.min(180, Math.max(10, parseInt(merged.openTimer, 10) || 60));
      merged.quizLocked   = Boolean(merged.quizLocked);
      merged.lockMessage  = String(merged.lockMessage || DEFAULT_SETTINGS.lockMessage).slice(0, 200);

      await kv.set(SETTINGS_KEY, merged);
      res.status(200).json({ settings: merged });
      return;
    }

    res.status(405).json({ error: 'Method not allowed' });

  } catch (err) {
    res.status(500).json({ error: err.message || 'Unexpected server error' });
  }
}
