/**
 * C3 tracks whether onboarding steps are done, never the sensitive values
 * themselves. This guard rejects text that looks like a Social Security
 * number or a bank routing or account number.
 */

export const SENSITIVE_MESSAGE = "For your security, keep this in the employer's onboarding portal. C3 only tracks whether it's done.";

// 123-45-6789 or 123 45 6789: a formatted Social Security number.
const FORMATTED_SSN = /(?<!\d)\d{3}[- ]\d{2}[- ]\d{4}(?!\d)/;
// 9 to 17 digits in a row: an unformatted SSN, a routing number, or an account number.
const LONG_NUMBER = /(?<!\d)\d{9,17}(?!\d)/;

export function looksSensitive(text: string | undefined): boolean {
  if (!text) return false;
  return FORMATTED_SSN.test(text) || LONG_NUMBER.test(text);
}

/** The security message when the text looks sensitive, otherwise undefined. For form errors. */
export function sensitiveError(text: string | undefined): string | undefined {
  return looksSensitive(text) ? SENSITIVE_MESSAGE : undefined;
}

/** Throws the security message, so the repository never saves a sensitive value. */
export function assertNotSensitive(...texts: (string | undefined)[]): void {
  if (texts.some(looksSensitive)) throw new Error(SENSITIVE_MESSAGE);
}
