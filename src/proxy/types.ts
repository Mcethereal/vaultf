/**
 * Vault-proxied API calls ("credential_request").
 *
 * An agent asks VaultF to make an HTTP call with a stored credential. The
 * server injects the secret into the request itself and hands back only the
 * response, so the raw key never reaches the agent.
 *
 * This file has no Node imports: the UI imports it too.
 */

/** Where the secret goes in the outgoing request. */
export type ApiAuthPlacement =
  | {
      in: 'header';
      /** Header name, e.g. "Authorization" or "x-goog-api-key". */
      name: string;
      /**
       * Header value template. Placeholders:
       *   {secret}  the credential's primary value
       *   {secret2} the secondary secret (metadata.secret_value)
       *   {basic}   base64("username:secret"), for HTTP Basic auth
       */
      format: string;
    }
  | {
      in: 'query';
      /** Query parameter name, e.g. "key". The value is always {secret}. */
      name: string;
    };

/** Stored in a credential's metadata as `api_access`. Only the owner can set it. */
export interface ApiAccessConfig {
  /**
   * Hosts the secret may be sent to. Entries are a host name
   * ("generativelanguage.googleapis.com"), a subdomain wildcard
   * ("*.example.com"), optionally with a port ("api.local:8443").
   * HTTPS only, unless an entry starts with "http://" (for a local service).
   */
  hosts: string[];
  auth: ApiAuthPlacement;
}

export type ApiGrantStatus = 'pending' | 'approved' | 'denied';

export interface ApiGrant {
  id: string;
  secret_id: string;
  profile_id: string;
  agent_id: string;
  agent_name: string;
  status: ApiGrantStatus;
  requested_at: number;
  decided_at: number | null;
  last_used_at: number | null;
  use_count: number;
}

export const API_PLACEHOLDERS = ['{secret}', '{secret2}', '{basic}'] as const;

export interface ApiPreset {
  id: string;
  name: string;
  /** Provider ids (src/shared/providers.ts) this preset is suggested for. */
  providers: string[];
  config: ApiAccessConfig;
}

/** Ready-made settings for common services. The owner still saves them by hand. */
export const API_PRESETS: ApiPreset[] = [
  { id: 'gemini', name: 'Google Gemini', providers: ['google', 'firebase'],
    config: { hosts: ['generativelanguage.googleapis.com'], auth: { in: 'header', name: 'x-goog-api-key', format: '{secret}' } } },
  { id: 'openai', name: 'OpenAI', providers: ['openai'],
    config: { hosts: ['api.openai.com'], auth: { in: 'header', name: 'Authorization', format: 'Bearer {secret}' } } },
  { id: 'anthropic', name: 'Anthropic', providers: ['anthropic'],
    config: { hosts: ['api.anthropic.com'], auth: { in: 'header', name: 'x-api-key', format: '{secret}' } } },
  { id: 'openrouter', name: 'OpenRouter', providers: ['openrouter'],
    config: { hosts: ['openrouter.ai'], auth: { in: 'header', name: 'Authorization', format: 'Bearer {secret}' } } },
  { id: 'cloudflare', name: 'Cloudflare API token', providers: ['cloudflare'],
    config: { hosts: ['api.cloudflare.com'], auth: { in: 'header', name: 'Authorization', format: 'Bearer {secret}' } } },
  { id: 'github', name: 'GitHub token', providers: ['github'],
    config: { hosts: ['api.github.com'], auth: { in: 'header', name: 'Authorization', format: 'Bearer {secret}' } } },
  { id: 'huggingface', name: 'Hugging Face', providers: ['huggingface'],
    config: { hosts: ['router.huggingface.co', 'huggingface.co'], auth: { in: 'header', name: 'Authorization', format: 'Bearer {secret}' } } },
  { id: 'stripe', name: 'Stripe', providers: ['stripe'],
    config: { hosts: ['api.stripe.com'], auth: { in: 'header', name: 'Authorization', format: 'Bearer {secret}' } } },
  { id: 'resend', name: 'Resend', providers: ['resend'],
    config: { hosts: ['api.resend.com'], auth: { in: 'header', name: 'Authorization', format: 'Bearer {secret}' } } },
  { id: 'vercel', name: 'Vercel', providers: ['vercel'],
    config: { hosts: ['api.vercel.com'], auth: { in: 'header', name: 'Authorization', format: 'Bearer {secret}' } } },
  { id: 'bearer', name: 'Generic Bearer token', providers: [],
    config: { hosts: [], auth: { in: 'header', name: 'Authorization', format: 'Bearer {secret}' } } },
  { id: 'query-key', name: 'Generic ?key= parameter', providers: [],
    config: { hosts: [], auth: { in: 'query', name: 'key' } } },
];

export function presetForProvider(providerId: string | null | undefined): ApiPreset | undefined {
  if (!providerId) return undefined;
  return API_PRESETS.find((p) => p.providers.includes(providerId));
}
