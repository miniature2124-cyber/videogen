// Netlify function to start the video generation process with security checks.

const fetch = require('node-fetch');

// Simple in-memory store for rate limiting.
// In a larger application, consider using a database like Redis.
const rateLimiter = {};
const RATE_LIMIT_WINDOW_MS = 60 * 1000; // 1 menit
const MAX_REQUESTS_PER_WINDOW = 5; // Maksimal 5 permintaan per menit per IP

exports.handler = async (event) => {
  if (event.httpMethod !== 'POST') {
    return { statusCode: 405, body: 'Method Not Allowed' };
  }

  try {
    // --- 1. Rate Limiting Check ---
    const ip = event.headers['x-nf-client-connection-ip'];
    const now = Date.now();
    const userRequests = (rateLimiter[ip] || []).filter(timestamp => now - timestamp < RATE_LIMIT_WINDOW_MS);

    if (userRequests.length >= MAX_REQUESTS_PER_WINDOW) {
      return { statusCode: 429, body: JSON.stringify({ error: 'Terlalu banyak permintaan. Coba lagi nanti.' }) };
    }
    rateLimiter[ip] = [...userRequests, now];

    // --- 2. reCAPTCHA Verification ---
    const { prompt, model, aspectRatio, recaptchaToken } = JSON.parse(event.body);
    const recaptchaSecret = process.env.RECAPTCHA_SECRET_KEY;

    if (!recaptchaToken) {
        return { statusCode: 400, body: JSON.stringify({ error: 'Verifikasi reCAPTCHA dibutuhkan.' })};
    }

    const recaptchaResponse = await fetch(`https://www.google.com/recaptcha/api/siteverify`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
        body: `secret=${recaptchaSecret}&response=${recaptchaToken}&remoteip=${ip}`
    });
    const recaptchaData = await recaptchaResponse.json();

    if (!recaptchaData.success) {
        return { statusCode: 403, body: JSON.stringify({ error: 'Verifikasi reCAPTCHA gagal.' })};
    }

    // --- 3. Google AI API Call (Jika semua aman) ---
    const apiKey = process.env.GOOGLE_API_KEY;
    if (!apiKey) throw new Error("API Key tidak diatur di Netlify.");

    const API_ENDPOINT = `https://generativelanguage.googleapis.com/v1beta/videos:generate?key=${apiKey}`;

    const requestBody = {
      model: model,
      prompt: prompt,
      generationConfig: { aspectRatio: aspectRatio },
    };

    const response = await fetch(API_ENDPOINT, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(requestBody),
    });

    const data = await response.json();

    if (!response.ok) {
        console.error("Google API Error:", data);
        return {
            statusCode: response.status,
            body: JSON.stringify({ error: data.error.message || 'Gagal memulai proses video.' })
        };
    }

    return { statusCode: 200, body: JSON.stringify(data) };

  } catch (error) {
    console.error('Error in generate-video function:', error);
    return { statusCode: 500, body: JSON.stringify({ error: error.message }) };
  }
};

