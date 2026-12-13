/**
 * Zoho data centres. The mail module only ever talks to the hosts listed here:
 * every outbound request is checked against this allowlist before it is sent.
 */

export interface ZohoRegion {
  accounts: string;
  mail: string;
}

export const ZOHO_REGIONS: Record<string, ZohoRegion> = {
  'com':    { accounts: 'accounts.zoho.com',    mail: 'mail.zoho.com' },
  'eu':     { accounts: 'accounts.zoho.eu',     mail: 'mail.zoho.eu' },
  'in':     { accounts: 'accounts.zoho.in',     mail: 'mail.zoho.in' },
  'com.au': { accounts: 'accounts.zoho.com.au', mail: 'mail.zoho.com.au' },
  'jp':     { accounts: 'accounts.zoho.jp',     mail: 'mail.zoho.jp' },
  'ca':     { accounts: 'accounts.zohocloud.ca', mail: 'mail.zohocloud.ca' },
  'sa':     { accounts: 'accounts.zoho.sa',     mail: 'mail.zoho.sa' },
  'uk':     { accounts: 'accounts.zoho.uk',     mail: 'mail.zoho.uk' },
};

export const ALLOWED_HOSTS: ReadonlySet<string> = new Set(
  Object.values(ZOHO_REGIONS).flatMap((r) => [r.accounts, r.mail]),
);

export function getRegion(region: string): ZohoRegion {
  const r = ZOHO_REGIONS[region];
  if (!r) throw new Error(`Unknown Zoho region "${region}". Use one of: ${Object.keys(ZOHO_REGIONS).join(', ')}`);
  return r;
}

/** Scopes the Self Client needs. No delete scope: agents cannot delete mail. */
export const ZOHO_SCOPES = [
  'ZohoMail.accounts.READ',
  'ZohoMail.folders.READ',
  'ZohoMail.tags.READ',
  'ZohoMail.messages.READ',
  'ZohoMail.messages.CREATE',
  'ZohoMail.messages.UPDATE',
].join(',');
