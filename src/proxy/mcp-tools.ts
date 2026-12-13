/**
 * MCP tool: credential_request. The agent names a credential; VaultF makes the
 * call with the secret and returns only the response.
 */
import type { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js';
import { z } from 'zod';
import { isLocked } from '../server/session.js';
import { verifyAgentToken } from '../server/auth.js';
import type { AgentClaims } from '../server/auth.js';
import { redactText } from '../shared/redact.js';
import { credentialRequest, CredentialRequestError, METHODS } from './service.js';

type Content =
  | { type: 'text'; text: string }
  | { type: 'image'; data: string; mimeType: string };

export function registerProxyTools(server: McpServer): void {
  server.tool(
    'credential_request',
    [
      'Call an HTTP API with a credential from the vault, without ever seeing the key.',
      'VaultF adds the key (header or query parameter, as the owner set it up) and returns the status, safe headers and body.',
      'Only hosts the owner allowed for that credential can be called, and redirects elsewhere are refused.',
      'The first call by an agent for a credential waits for the owner to approve it once in the VaultF UI.',
      'Do not add the auth header or key parameter yourself.',
      'Images in the response (image/* bodies, Gemini inlineData, OpenAI b64_json) come back as image content and are saved as files under the VaultF output folder; the JSON keeps a short marker in their place.',
    ].join(' '),
    {
      scoped_token: z.string(),
      credential: z.string().describe('Credential id or label (from list_accounts / list_secrets).'),
      profile_id: z.string().optional().describe('Limit the label lookup to this profile.'),
      method: z.enum(METHODS).default('GET'),
      url: z.string().describe('Full https URL on one of the credential\'s allowed hosts.'),
      headers: z.record(z.string(), z.string()).optional().describe('Extra request headers. Auth headers are refused.'),
      json: z.unknown().optional().describe('JSON request body (sets Content-Type: application/json).'),
      body: z.string().optional().describe('Raw request body, instead of json.'),
      images: z.enum(['both', 'inline', 'file', 'none']).optional().describe('What to do with images in the response. Default "both": return inline and save a file.'),
      save_as: z.string().optional().describe('Base file name for saved images or files, e.g. "net-metering-hero".'),
      max_chars: z.number().int().optional().describe('Longest text body to return (default 100000).'),
      timeout_ms: z.number().int().optional().describe('Request timeout, 1000-180000 ms (default 90000).'),
    },
    async (args) => {
      if (isLocked()) {
        return { content: [{ type: 'text' as const, text: 'Error: Vault is locked. Owner must unlock the vault first (open the VaultF UI and enter the passphrase).' }], isError: true };
      }
      let claims: AgentClaims;
      try { claims = await verifyAgentToken(args.scoped_token); } catch {
        return { content: [{ type: 'text' as const, text: 'Error: Invalid or expired token — call authenticate again.' }], isError: true };
      }
      try {
        const r = await credentialRequest(claims, {
          credential: args.credential,
          profile_id: args.profile_id,
          method: args.method,
          url: args.url,
          headers: args.headers,
          json: args.json,
          body: args.body,
          images: args.images,
          save_as: args.save_as,
          max_chars: args.max_chars,
          timeout_ms: args.timeout_ms,
        });
        const summary = {
          ok: r.ok,
          status: r.status,
          url: r.url,
          headers: r.headers,
          ...(r.body !== undefined ? { body: r.body } : {}),
          ...(r.truncated ? { truncated: true } : {}),
          ...(r.images.length ? { images: r.images.map(({ data: _d, ...rest }) => rest) } : {}),
          ...(r.files.length ? { files: r.files } : {}),
          ...(r.notes.length ? { notes: r.notes } : {}),
        };
        const content: Content[] = [{ type: 'text', text: JSON.stringify(summary, null, 2) }];
        for (const img of r.images) {
          if (img.inline && img.data) content.push({ type: 'image', data: img.data, mimeType: img.mime });
        }
        return { content, ...(r.ok ? {} : { isError: true }) };
      } catch (e: unknown) {
        // CredentialRequestError messages are already scrubbed; anything else
        // still goes through the generic redaction.
        const msg = e instanceof CredentialRequestError ? e.message : redactText(e instanceof Error ? e.message : 'Request failed');
        return { content: [{ type: 'text' as const, text: `Error: ${msg}` }], isError: true };
      }
    },
  );
}
