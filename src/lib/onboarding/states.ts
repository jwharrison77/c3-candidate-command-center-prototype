/**
 * State income tax withholding, for the onboarding checklist's Tax tasks.
 *
 * Only states with a confirmed rule are listed. Every other state gets a
 * generic "State withholding form" task and a note to confirm with the
 * employer, so C3 never invents a form name. Plain guidance, not tax advice.
 */

export interface StateTaxRule {
  hasStateIncomeTax: boolean;
  /** The state's withholding certificate, when C3 knows its name. */
  withholdingFormName?: string;
  notes?: string;
}

/** When these rules were last checked. Shown under the Tax tasks. */
export const STATE_RULES_LAST_REVIEWED = "2026-12-07";

const NO_WAGE_TAX = "This state doesn't tax wages, so there's no state withholding form.";

export const STATE_TAX_RULES: Partial<Record<StateCode, StateTaxRule>> = {
  GA: { hasStateIncomeTax: true, withholdingFormName: "G-4", notes: "Georgia's Employee's Withholding Allowance Certificate." },
  AK: { hasStateIncomeTax: false, notes: NO_WAGE_TAX },
  FL: { hasStateIncomeTax: false, notes: NO_WAGE_TAX },
  NV: { hasStateIncomeTax: false, notes: NO_WAGE_TAX },
  NH: { hasStateIncomeTax: false, notes: NO_WAGE_TAX },
  SD: { hasStateIncomeTax: false, notes: NO_WAGE_TAX },
  TN: { hasStateIncomeTax: false, notes: NO_WAGE_TAX },
  TX: { hasStateIncomeTax: false, notes: NO_WAGE_TAX },
  WA: { hasStateIncomeTax: false, notes: NO_WAGE_TAX },
  WY: { hasStateIncomeTax: false, notes: NO_WAGE_TAX },
};

export const GENERIC_STATE_NOTE = "C3 doesn't have this state's form on file. Confirm the state withholding form with your employer.";

/** The rule for a state, or the generic default when the state isn't listed. */
export function stateTaxRule(code: string): StateTaxRule & { listed: boolean } {
  const rule = STATE_TAX_RULES[code as StateCode];
  return rule ? { ...rule, listed: true } : { hasStateIncomeTax: true, notes: GENERIC_STATE_NOTE, listed: false };
}

export const US_STATES = {
  AL: "Alabama",
  AK: "Alaska",
  AZ: "Arizona",
  AR: "Arkansas",
  CA: "California",
  CO: "Colorado",
  CT: "Connecticut",
  DE: "Delaware",
  DC: "District of Columbia",
  FL: "Florida",
  GA: "Georgia",
  HI: "Hawaii",
  ID: "Idaho",
  IL: "Illinois",
  IN: "Indiana",
  IA: "Iowa",
  KS: "Kansas",
  KY: "Kentucky",
  LA: "Louisiana",
  ME: "Maine",
  MD: "Maryland",
  MA: "Massachusetts",
  MI: "Michigan",
  MN: "Minnesota",
  MS: "Mississippi",
  MO: "Missouri",
  MT: "Montana",
  NE: "Nebraska",
  NV: "Nevada",
  NH: "New Hampshire",
  NJ: "New Jersey",
  NM: "New Mexico",
  NY: "New York",
  NC: "North Carolina",
  ND: "North Dakota",
  OH: "Ohio",
  OK: "Oklahoma",
  OR: "Oregon",
  PA: "Pennsylvania",
  RI: "Rhode Island",
  SC: "South Carolina",
  SD: "South Dakota",
  TN: "Tennessee",
  TX: "Texas",
  UT: "Utah",
  VT: "Vermont",
  VA: "Virginia",
  WA: "Washington",
  WV: "West Virginia",
  WI: "Wisconsin",
  WY: "Wyoming",
} as const;

export type StateCode = keyof typeof US_STATES;

export const isStateCode = (s: string): s is StateCode => Object.hasOwn(US_STATES, s);

/** A state code from a location like "Atlanta, GA" or "Austin, Texas", or undefined. */
export function stateFromLocation(location?: string): StateCode | undefined {
  if (!location) return undefined;
  const code = /(?:^|[\s,(])([A-Z]{2})(?:$|[\s,)])/.exec(location)?.[1];
  if (code && isStateCode(code)) return code;
  const lower = location.toLowerCase();
  // Longest names first, so "West Virginia" wins over "Virginia".
  const byName = (Object.entries(US_STATES) as [StateCode, string][]).sort((a, b) => b[1].length - a[1].length);
  return byName.find(([, name]) => lower.includes(name.toLowerCase()))?.[0];
}
