// ============================================================================
// GARO Finder — Cloudflare Pages Function
// Backend del chat Z.ai. Reemplaza a netlify/functions/chat.mjs cuando
// despliegas en Cloudflare Pages.
//
// Ruta automática: este archivo se sirve en /api/chat (Cloudflare Pages
// Functions convierte functions/api/chat.js → /api/chat sin configuración).
//
// La clave ZAI_API_KEY se configura como SECRET en:
//   Cloudflare Dashboard → tu proyecto Pages → Settings → Environment variables
//
// Compatibilidad: mismo contrato que la versión Netlify.
//   Request:  POST { messages: [{role, content}, ...] }
//   Response: { reply: "..." }
//
// El frontend (index.html / paxcargo.html) YA envía el system prompt como
// primer mensaje, así que aquí solo reenviamos a la API de Z.ai.
// ============================================================================

export async function onRequest({ request, env }) {
  const headers = {
    "Content-Type": "application/json",
    "Access-Control-Allow-Origin": "*",
    "Access-Control-Allow-Methods": "POST, OPTIONS",
    "Access-Control-Allow-Headers": "Content-Type",
  };

  // Preflight CORS
  if (request.method === "OPTIONS") {
    return new Response(null, { headers });
  }

  if (request.method !== "POST") {
    return new Response(JSON.stringify({ error: "Method not allowed" }), {
      status: 405,
      headers,
    });
  }

  // Validar que la clave esté configurada
  if (!env.ZAI_API_KEY) {
    console.error("ZAI_API_KEY no configurada en Cloudflare Pages");
    return new Response(
      JSON.stringify({
        error: "Chat backend error",
        detail: "ZAI_API_KEY missing",
        hint: "Set ZAI_API_KEY as a secret in Cloudflare Pages → Settings → Environment variables.",
      }),
      { status: 500, headers }
    );
  }

  try {
    const body = await request.json();
    const messages = Array.isArray(body.messages) ? body.messages : [];

    if (messages.length === 0) {
      return new Response(
        JSON.stringify({ error: "No messages provided" }),
        { status: 400, headers }
      );
    }

    // Cap history to last 12 messages (mismo comportamiento que netlify/functions/chat.mjs)
    const recent = messages.slice(-12);

    // Base URL de la API de Z.ai (configurable vía env var, con default)
    const baseUrl = (env.ZAI_BASE_URL || "https://api.z.ai/api/paas/v4")
      .replace(/\/$/, "");

    const apiResponse = await fetch(`${baseUrl}/chat/completions`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "Authorization": `Bearer ${env.ZAI_API_KEY}`,
        "X-Z-AI-From": "Z",
      },
      body: JSON.stringify({
        model: env.ZAI_MODEL || "glm-4.6",
        messages: recent,
        stream: false,
        thinking: { type: "disabled" },
      }),
    });

    if (!apiResponse.ok) {
      const errText = await apiResponse.text();
      console.error(`Z.ai API error ${apiResponse.status}: ${errText}`);
      throw new Error(`Z.ai API responded ${apiResponse.status}`);
    }

    const data = await apiResponse.json();
    const reply =
      (data && data.choices && data.choices[0] && data.choices[0].message &&
       data.choices[0].message.content) || "(no response)";

    return new Response(JSON.stringify({ reply }), {
      status: 200,
      headers,
    });
  } catch (err) {
    const msg = (err && err.message) || String(err);
    console.error("Z.ai chat error:", msg);
    return new Response(
      JSON.stringify({
        error: "Chat backend error",
        detail: msg,
        hint: "Make sure ZAI_API_KEY is set in Cloudflare Pages env vars.",
      }),
      { status: 500, headers }
    );
  }
}
