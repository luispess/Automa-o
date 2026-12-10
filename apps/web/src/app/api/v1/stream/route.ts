import { Redis } from "ioredis";
import { auth } from "@/lib/auth";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET(request: Request): Promise<Response> {
  const session = await auth();
  const userId = session?.user?.id;
  if (!userId) {
    return new Response(JSON.stringify({ error: "UNAUTHORIZED" }), {
      status: 401,
      headers: { "Content-Type": "application/json" },
    });
  }

  const encoder = new TextEncoder();
  const redisUrl = process.env.REDIS_URL;

  const stream = new ReadableStream<Uint8Array>({
    async start(controller) {
      controller.enqueue(encoder.encode(`data: ${JSON.stringify({ type: "connected", userId })}\n\n`));

      const sub = redisUrl ? new Redis(redisUrl, { maxRetriesPerRequest: null }) : null;
      const keepAlive = setInterval(() => {
        controller.enqueue(encoder.encode(`: ping ${Date.now()}\n\n`));
      }, 15_000);

      if (sub) {
        await sub.subscribe("automator:events", "automator:kill-switch");
        sub.on("message", (_channel, message) => {
          try {
            const parsed = JSON.parse(message) as { userId?: string; triggeredBy?: string };
            if (parsed.userId === userId || parsed.triggeredBy === userId || !parsed.userId) {
              controller.enqueue(encoder.encode(`data: ${message}\n\n`));
            }
          } catch {
            // ignora mensagem malformada
          }
        });
      }

      request.signal.addEventListener("abort", () => {
        clearInterval(keepAlive);
        if (sub) {
          void sub.unsubscribe().then(() => sub.quit());
        }
        controller.close();
      });
    },
  });

  return new Response(stream, {
    headers: {
      "Content-Type": "text/event-stream; charset=utf-8",
      "Cache-Control": "no-cache, no-transform",
      Connection: "keep-alive",
    },
  });
}
