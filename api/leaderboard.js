// /api/leaderboard.js
// Shared leaderboard backed by Vercel KV (Upstash Redis under the hood).
// GET  -> returns all entries, sorted by score desc
// POST -> adds a new entry  { name, score, pct, category, difficulty, date }
// DELETE -> body: { index } removes one entry, or { all: true } wipes everything

import { kv } from '@vercel/kv';

const LB_KEY = 'leaderboard';
const MAX_ENTRIES = 200;

export default async function handler(req, res) {
  try {
    if (req.method === 'GET') {
      const lb = (await kv.get(LB_KEY)) || [];
      res.status(200).json({ leaderboard: lb });
      return;
    }

    if (req.method === 'POST') {
      const { name, score, pct, category, difficulty } = req.body || {};
      if (!name || typeof score !== 'number') {
        res.status(400).json({ error: 'Missing required fields: name, score' });
        return;
      }
      const entry = {
        id: Date.now(),
        name: String(name).slice(0, 30),
        score,
        pct: pct ?? null,
        category: category || 'General',
        difficulty: difficulty || 'Easy',
        date: new Date().toLocaleDateString('en-GB'),
      };

      const lb = (await kv.get(LB_KEY)) || [];
      lb.push(entry);
      lb.sort((a, b) => b.score - a.score);
      const trimmed = lb.slice(0, MAX_ENTRIES);
      await kv.set(LB_KEY, trimmed);

      res.status(200).json({ leaderboard: trimmed });
      return;
    }

    if (req.method === 'DELETE') {
      const { index, all } = req.body || {};
      if (all) {
        await kv.set(LB_KEY, []);
        res.status(200).json({ leaderboard: [] });
        return;
      }
      if (typeof index === 'number') {
        const lb = (await kv.get(LB_KEY)) || [];
        lb.splice(index, 1);
        await kv.set(LB_KEY, lb);
        res.status(200).json({ leaderboard: lb });
        return;
      }
      res.status(400).json({ error: 'DELETE requires { index } or { all: true }' });
      return;
    }

    res.status(405).json({ error: 'Method not allowed' });

  } catch (err) {
    res.status(500).json({ error: err.message || 'Unexpected server error' });
  }
}
