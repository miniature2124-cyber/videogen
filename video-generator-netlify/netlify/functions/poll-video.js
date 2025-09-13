// Netlify function to poll for the video generation result with rate limiting.

const fetch = require('node-fetch');

const rateLimiter = {};
const RATE_LIMIT_WINDOW_MS = 60 * 1000; // 1 menit
const MAX_REQUESTS_PER_WINDOW = 20; // Polling boleh lebih sering

exports.handler = async (event) => {
  try {
    // --- Rate Limiting Check ---
    const ip = event.headers['x-nf-client-connection-ip'];
    const now = Date.now();
    const userRequests = (rateLimiter[ip] || []).filter(timestamp => now - timestamp < RATE_LIMIT_WINDOW_MS);
    
    if (userRequests.length >= MAX_REQUESTS_PER_WINDOW) {
      return { statusCode: 429, body: JSON.stringify({ error: 'Terlalu banyak permintaan.' }) };
    }
    rateLimiter[ip] = [...userRequests, now];

    // --- Google AI API Call ---
    const { operationName } = event.queryStringParameters;
    const apiKey = process.env.GOOGLE_API_KEY;

    if (!operationName) return { statusCode: 400, body: 'Parameter "operationName" dibutuhkan.' };
    if (!apiKey) throw new Error("API Key tidak diatur di Netlify.");

    const API_ENDPOINT = `https://generativelanguage.googleapis.com/v1beta/${operationName}?key=${apiKey}`;

    const response = await fetch(API_ENDPOINT);
    const data = await response.json();

    if (!response.ok) {
        console.error("Google API Error:", data);
        return {
            statusCode: response.status,
            body: JSON.stringify({ error: data.error.message || 'Gagal memeriksa status video.' })
        };
    }

    return { statusCode: 200, body: JSON.stringify(data) };

  } catch (error) {
    console.error('Error in poll-video function:', error);
    return { statusCode: 500, body: JSON.stringify({ error: error.message }) };
  }
};

