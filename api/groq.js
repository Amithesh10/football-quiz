// /api/groq.js
// Serverless function (Vercel) that proxies requests to Groq.
// The API key lives only in the server environment variable GROQ_API_KEY —
// it is never sent to or visible from the browser.

export default async function handler(req, res) {
  if (req.method !== 'POST') {
    res.status(405).json({ error: 'Method not allowed' });
    return;
  }

  const apiKey = process.env.GROQ_API_KEY;
  if (!apiKey) {
    res.status(500).json({ error: 'Server is missing GROQ_API_KEY. Set it in your hosting provider\'s environment variables.' });
    return;
  }

  try {
    const { messages, wantJson } = req.body || {};

    if (!Array.isArray(messages)) {
      res.status(400).json({ error: 'Request body must include a "messages" array.' });
      return;
    }

    const body = {
      model: 'llama-3.3-70b-versatile',
      messages,
      max_tokens: 1800,
      temperature: 0.7,
    };
    if (wantJson) body.response_format = { type: 'json_object' };

    const groqRes = await fetch('https://api.groq.com/openai/v1/chat/completions', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'Authorization': 'Bearer ' + apiKey,
      },
      body: JSON.stringify(body),
    });

    const data = await groqRes.json();

    if (!groqRes.ok) {
      res.status(groqRes.status).json({ error: data.error?.message || 'Groq API error' });
      return;
    }

    res.status(200).json({ content: data.choices[0].message.content });

  } catch (err) {
    res.status(500).json({ error: err.message || 'Unexpected server error' });
  }
}
