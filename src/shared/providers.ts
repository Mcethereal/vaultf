/**
 * Provider registry: which service a secret belongs to.
 *
 * VaultF holds many accounts per service (two Cloudflare accounts, three
 * GitHub logins...). Knowing the provider lets the UI group and brand them and
 * lets agents ask "which Cloudflare accounts can I use?" without reading any
 * values. Detection only looks at non-secret fields: explicit provider,
 * tags, URL host and label. Never at the value.
 */

export interface ProviderInfo {
  id: string;
  name: string;
  /** Brand accent colour (hex, no alpha). */
  color: string;
  /** Hostnames (suffix match) that identify the provider. */
  hosts?: string[];
  /** Extra words in labels/tags that identify it, besides id and name. */
  keywords?: string[];
  /** Monogram for providers without a bundled logo. */
  mono?: string;
}

export const PROVIDERS: readonly ProviderInfo[] = [
  { id: 'cloudflare',   name: 'Cloudflare',    color: '#F38020', hosts: ['cloudflare.com'], keywords: ['cf', 'workers', 'r2'] },
  { id: 'github',       name: 'GitHub',        color: '#8B5CF6', hosts: ['github.com'], keywords: ['gh'] },
  { id: 'gitlab',       name: 'GitLab',        color: '#FC6D26', hosts: ['gitlab.com'] },
  { id: 'zoho',         name: 'Zoho',          color: '#E42527', hosts: ['zoho.com', 'zoho.eu', 'zoho.in', 'zoho.com.au', 'zoho.jp'] },
  { id: 'google',       name: 'Google',        color: '#4285F4', hosts: ['google.com', 'googleapis.com', 'googleusercontent.com'], keywords: ['gmail', 'gcp'] },
  { id: 'aws',          name: 'AWS',           color: '#FF9900', hosts: ['aws.amazon.com', 'amazonaws.com'], keywords: ['amazon', 'iam', 's3'], mono: 'AWS' },
  { id: 'azure',        name: 'Azure',         color: '#0078D4', hosts: ['azure.com', 'microsoft.com'], keywords: ['microsoft'], mono: 'Az' },
  { id: 'vercel',       name: 'Vercel',        color: '#A1A1AA', hosts: ['vercel.com'] },
  { id: 'netlify',      name: 'Netlify',       color: '#00C7B7', hosts: ['netlify.com', 'netlify.app'] },
  { id: 'supabase',     name: 'Supabase',      color: '#3ECF8E', hosts: ['supabase.com', 'supabase.co'] },
  { id: 'firebase',     name: 'Firebase',      color: '#FFCA28', hosts: ['firebase.google.com'] },
  { id: 'digitalocean', name: 'DigitalOcean',  color: '#0080FF', hosts: ['digitalocean.com'] },
  { id: 'hetzner',      name: 'Hetzner',       color: '#D50C2D', hosts: ['hetzner.com', 'hetzner.cloud'] },
  { id: 'openai',       name: 'OpenAI',        color: '#10A37F', hosts: ['openai.com'], keywords: ['gpt', 'chatgpt'], mono: 'AI' },
  { id: 'anthropic',    name: 'Anthropic',     color: '#D97757', hosts: ['anthropic.com', 'claude.ai'], keywords: ['claude'] },
  { id: 'openrouter',   name: 'OpenRouter',    color: '#6467F2', hosts: ['openrouter.ai'] },
  { id: 'huggingface',  name: 'Hugging Face',  color: '#FFD21E', hosts: ['huggingface.co'], keywords: ['hf'] },
  { id: 'stripe',       name: 'Stripe',        color: '#635BFF', hosts: ['stripe.com'] },
  { id: 'discord',      name: 'Discord',       color: '#5865F2', hosts: ['discord.com', 'discord.gg'] },
  { id: 'slack',        name: 'Slack',         color: '#E01E5A', hosts: ['slack.com'], mono: 'Sl' },
  { id: 'telegram',     name: 'Telegram',      color: '#26A5E4', hosts: ['telegram.org', 't.me'] },
  { id: 'notion',       name: 'Notion',        color: '#A1A1AA', hosts: ['notion.so', 'notion.com'] },
  { id: 'linear',       name: 'Linear',        color: '#5E6AD2', hosts: ['linear.app'] },
  { id: 'resend',       name: 'Resend',        color: '#A1A1AA', hosts: ['resend.com'] },
  { id: 'twilio',       name: 'Twilio',        color: '#F22F46', hosts: ['twilio.com'], mono: 'Tw' },
  { id: 'bitwarden',    name: 'Bitwarden',     color: '#175DDC', hosts: ['bitwarden.com'] },
  { id: 'docker',       name: 'Docker',        color: '#2496ED', hosts: ['docker.com', 'docker.io'], keywords: ['dockerhub'] },
  { id: 'npm',          name: 'npm',           color: '#CB3837', hosts: ['npmjs.com'] },
  { id: 'postgres',     name: 'PostgreSQL',    color: '#4169E1', keywords: ['postgresql', 'pg', 'neon'] },
  { id: 'mysql',        name: 'MySQL',         color: '#4479A1', keywords: ['mariadb', 'planetscale'] },
  { id: 'mongodb',      name: 'MongoDB',       color: '#47A248', hosts: ['mongodb.com'], keywords: ['mongo', 'atlas'] },
  { id: 'redis',        name: 'Redis',         color: '#FF4438', hosts: ['redis.io', 'upstash.com'], keywords: ['upstash'] },
];

const BY_ID = new Map(PROVIDERS.map(p => [p.id, p]));

export function getProvider(id: string | null | undefined): ProviderInfo | undefined {
  return id ? BY_ID.get(id.toLowerCase()) : undefined;
}

/** Fields detection may look at. All of them are non-secret. */
export interface DetectInput {
  label?: string | undefined;
  provider?: string | undefined;
  tags?: string[] | undefined;
  url?: string | undefined;
  url_normalized?: string | undefined;
}

function hostOf(url: string | undefined): string | null {
  if (!url) return null;
  try { return new URL(url.includes('://') ? url : `https://${url}`).hostname.toLowerCase(); }
  catch { return null; }
}

function words(s: string): string[] {
  return s.toLowerCase().split(/[^a-z0-9]+/).filter(Boolean);
}

/**
 * Best guess at the provider. Order: explicit provider, tag, URL host,
 * label words. Returns null when nothing matches; that is the honest answer.
 */
export function detectProvider(input: DetectInput): string | null {
  const explicit = getProvider(input.provider);
  if (explicit) return explicit.id;

  for (const t of input.tags ?? []) {
    const p = getProvider(t.trim());
    if (p) return p.id;
  }

  const host = hostOf(input.url_normalized) ?? hostOf(input.url);
  if (host) {
    for (const p of PROVIDERS) {
      if (p.hosts?.some(h => host === h || host.endsWith(`.${h}`))) return p.id;
    }
  }

  if (input.label) {
    const w = new Set(words(input.label));
    const joined = input.label.toLowerCase().replace(/[^a-z0-9]+/g, '');
    for (const p of PROVIDERS) {
      const compact = p.name.toLowerCase().replace(/\s+/g, '');
      // Substring match only for long names ("GitHubBot"), never "aws" in "rawsecret".
      if (w.has(p.id) || w.has(compact) || (compact.length >= 6 && joined.includes(compact))) return p.id;
    }
    // Short keywords (cf, gh, hf...) only count as whole words, and only after
    // full names failed, so "do" never beats a real match.
    for (const p of PROVIDERS) {
      if (p.keywords?.some(k => w.has(k))) return p.id;
    }
  }
  return null;
}
