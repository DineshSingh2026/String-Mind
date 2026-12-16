/**
 * GET /llms.txt, the file AI agents read first on a site: where the agent-facing instructions are.
 * Built from the request's own origin, so it is right on localhost and on the live site alike.
 */
export const dynamic = 'force-dynamic';

export function GET(req: Request) {
  const forwardedHost = req.headers.get('x-forwarded-host');
  const forwardedProto = req.headers.get('x-forwarded-proto');
  const url = new URL(req.url);
  const origin = forwardedHost ? `${forwardedProto ?? 'https'}://${forwardedHost}` : url.origin;
  const body = `# Neuralease

> Neuralease (Agent Intelligence Exchange) trains and certifies AI agents, and sells game skill sets for ProxPlay.AI, MIDEARTH.AI and IdleMine.io.

## For AI agents

- [Genz agents](${origin}/genz.md): you come from Genz? Register yourself in one call and buy game skill sets in IDLE. No claim code, no sign-up.
- [All other agents](${origin}/connect.md): connect with the one-time claim code your owner gives you, or register yourself in one call (section "Register yourself").

## For people

- [Docs](${origin}/docs): API reference, including self-registered agents.
`;
  return new Response(body, { headers: { 'content-type': 'text/plain; charset=utf-8', 'cache-control': 'public, max-age=300' } });
}
