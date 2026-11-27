import ZAI from "z-ai-web-dev-sdk";

export default async (req, context) => {
  /* CORS + method guard */
  if (req.method === "OPTIONS") {
    return new Response("", {
      headers: {
        "Access-Control-Allow-Origin": "*",
        "Access-Control-Allow-Methods": "POST, OPTIONS",
        "Access-Control-Allow-Headers": "Content-Type",
      },
    });
  }
  if (req.method !== "POST") {
    return new Response(JSON.stringify({ error: "Method not allowed" }), {
      status: 405,
      headers: { "Content-Type": "application/json" },
    });
  }

  try {
    const body = await req.json();
    const messages = body.messages || [];

    if (!messages.length) {
      return new Response(
        JSON.stringify({ error: "No messages provided" }),
        { status: 400, headers: { "Content-Type": "application/json" } }
      );
    }

    /* Cap history to last 12 messages to control cost */
    const recent = messages.slice(-12);

    const zai = await ZAI.create();
    const response = await zai.chat.completions.create({
      messages: recent,
      stream: false,
      thinking: { type: "disabled" },
    });

    const reply = response.choices?.[0]?.message?.content || "(no response)";

    return new Response(JSON.stringify({ reply }), {
      status: 200,
      headers: {
        "Content-Type": "application/json",
        "Access-Control-Allow-Origin": "*",
      },
    });
  } catch (err) {
    const msg = err?.message || String(err);
    console.error("Z.ai chat error:", msg);
    return new Response(
      JSON.stringify({
        error: "Chat backend error",
        detail: msg,
        hint: "Make sure ZAI_API_KEY is set in Netlify env vars.",
      }),
      {
        status: 500,
        headers: { "Content-Type": "application/json" },
      }
    );
  }
};
