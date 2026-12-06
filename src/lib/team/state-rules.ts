/**
 * Rules per state for onboarding. Each rule names its official source and
 * the date it was last checked against that source, so anyone reading the
 * checklist can see where a deadline comes from and how fresh it is.
 *
 * This demo covers six states. Rules change, and this isn't legal advice: a
 * production version would have the vendor maintain these and counsel
 * review them.
 */

export const WORK_STATES = ["OH", "CA", "IL", "MA", "NY", "TX"] as const;
export type WorkState = (typeof WORK_STATES)[number];

/** When every rule below was last checked against its source. */
export const RULES_CHECKED_AT = "2026-12-06";

export interface RuleSource {
  /** The agency or law, like "Ohio Administrative Code 5101:12-10-90.1". */
  label: string;
  url: string;
}

export interface NewHireReportRule {
  /** Days after hire the report is due. */
  days: number;
  /** How the state words the deadline. */
  basis: string;
  contractors: { required: boolean; detail: string };
  source: RuleSource;
  contractorSource?: RuleSource;
}

export interface WithholdingRule {
  form: string;
  name: string;
  source: RuleSource;
}

export interface TrainingRule {
  title: string;
  detail: string;
  /** Due this many days after the start date, or this many months. */
  days?: number;
  months?: number;
  /**
   * True when the state sets no fixed deadline for new hires and the due
   * date is this demo's suggestion, so the checklist says so.
   */
  suggested?: boolean;
  source: RuleSource;
}

export interface StateRules {
  code: WorkState;
  name: string;
  newHireReport: NewHireReportRule;
  /** Left out where the state has no income tax. */
  withholding?: WithholdingRule;
  /** Extra steps for new hires, like a policy given at hire. */
  atHire?: { title: string; detail: string; source: RuleSource }[];
  training?: TrainingRule;
}

export const STATE_RULES: Record<WorkState, StateRules> = {
  OH: {
    code: "OH",
    name: "Ohio",
    newHireReport: {
      days: 20,
      basis: "No later than 20 days after hiring an employee or engaging a contractor",
      contractors: { required: true, detail: "Independent contractors are reported too" },
      source: { label: "Ohio Administrative Code 5101:12-10-90.1", url: "https://codes.ohio.gov/ohio-administrative-code/rule-5101:12-10-90.1" },
    },
    withholding: {
      form: "IT 4",
      name: "Employee's Withholding Exemption Certificate",
      source: { label: "Ohio Department of Taxation, Form IT 4", url: "https://dam.assets.ohio.gov/image/upload/tax.ohio.gov/forms/employer_withholding/generic/wth_it4.pdf" },
    },
  },
  CA: {
    code: "CA",
    name: "California",
    newHireReport: {
      days: 20,
      basis: "Within 20 days of the first day of work (Form DE 34, or a copy of the W-4)",
      contractors: {
        required: true,
        detail: "Report individual contractors paid, or contracted for, $600 or more in a calendar year (Form DE 542)",
      },
      source: { label: "California EDD, Required Filings and Due Dates", url: "https://edd.ca.gov/en/payroll_taxes/Required_Filings_and_Due_Dates" },
      contractorSource: { label: "California EDD, Independent Contractor Reporting", url: "https://edd.ca.gov/en/payroll_taxes/independent_contractor_reporting" },
    },
    withholding: {
      form: "DE 4",
      name: "Employee's Withholding Allowance Certificate",
      source: { label: "California EDD, Form DE 4", url: "https://edd.ca.gov/siteassets/files/pdf_pub_ctr/de4.pdf" },
    },
    training: {
      title: "California harassment prevention training completed",
      detail: "Employers with 5 or more employees train new hires within 6 months: 1 hour, or 2 hours for supervisors, then every 2 years",
      months: 6,
      source: {
        label: "California Civil Rights Department, training FAQ for employers",
        url: "https://www.dfeh.ca.gov/wp-content/uploads/sites/32/2022/11/Sexual-Harassment-Prevention-Training-For-Employers-FAQ_ENG.pdf",
      },
    },
  },
  IL: {
    code: "IL",
    name: "Illinois",
    newHireReport: {
      days: 20,
      basis: "Within 20 days of hire",
      contractors: { required: true, detail: "Independent contractors are reported too, since January 1, 2024" },
      source: { label: "Illinois Department of Employment Security, New Hires", url: "https://ides.illinois.gov/employer-resources/taxes-reporting/new-hires.html" },
    },
    withholding: {
      form: "IL-W-4",
      name: "Employee's and other Payee's Illinois Withholding Allowance Certificate",
      source: { label: "Illinois Department of Revenue, Form IL-W-4", url: "https://tax.illinois.gov/content/dam/soi/en/web/tax/forms/withholding/documents/currentyear/il-w-4.pdf" },
    },
    training: {
      title: "Illinois harassment prevention training completed",
      detail: "Every employee is trained each calendar year. The state asks for new staff to be trained as soon as possible after hire, or by December 31",
      days: 30,
      suggested: true,
      source: { label: "Illinois Department of Human Rights, training FAQ", url: "https://dhr.illinois.gov/about-us/idhr-faqs/training-faqs.html" },
    },
  },
  MA: {
    code: "MA",
    name: "Massachusetts",
    newHireReport: {
      days: 14,
      basis: "Within 14 days of the first day of work",
      contractors: { required: true, detail: "Report contractors who will earn $600 or more in a year" },
      source: { label: "Massachusetts DOR, Report New Hires", url: "https://www.mass.gov/how-to/report-new-hires" },
    },
    withholding: {
      form: "M-4",
      name: "Massachusetts Employee's Withholding Exemption Certificate",
      source: {
        label: "Massachusetts DOR, Form M-4",
        url: "https://www.mass.gov/doc/form-m-4-massachusetts-employees-withholding-exemption-certificate/download",
      },
    },
  },
  NY: {
    code: "NY",
    name: "New York",
    newHireReport: {
      days: 20,
      basis: "Within 20 days of hire",
      contractors: { required: true, detail: "Report contractors whose contracts exceed $2,500, since January 1, 2022" },
      source: { label: "New York Department of Taxation and Finance, New Hire Reporting", url: "https://tax.ny.gov/bus/wt/newhire.htm" },
    },
    withholding: {
      form: "IT-2104",
      name: "Employee's Withholding Allowance Certificate",
      source: { label: "New York Department of Taxation and Finance, withholding certificates", url: "https://www.tax.ny.gov/forms/income_with_allow_forms.htm" },
    },
    atHire: [
      {
        title: "New York harassment prevention policy given in writing",
        detail: "Employers give the written policy at hire and again at each annual training",
        source: {
          label: "New York State, Employer Guide for Sexual Harassment Prevention",
          url: "https://ny.gov/combating-sexual-harassment-workplace/employer-guide-sexual-harassment-prevention",
        },
      },
    ],
    training: {
      title: "New York harassment prevention training completed",
      detail: "Every employee, including part-time staff, is trained each year. The state sets no fixed deadline for new hires",
      days: 30,
      suggested: true,
      source: {
        label: "New York State, Employer Guide for Sexual Harassment Prevention",
        url: "https://ny.gov/combating-sexual-harassment-workplace/employer-guide-sexual-harassment-prevention",
      },
    },
  },
  TX: {
    code: "TX",
    name: "Texas",
    newHireReport: {
      days: 20,
      basis: "Within 20 calendar days of the date the employee starts earning wages",
      contractors: { required: true, detail: "Contractors whose pay is reported on Form 1099 are reported too, since September 1, 2015" },
      source: { label: "Texas Office of the Attorney General, New Hire Reporting", url: "https://texasattorneygeneral.gov/child-support/employers/new-hire-reporting" },
    },
  },
};

export const stateName = (code: WorkState) => STATE_RULES[code].name;

/** Where the rules behind a task come from, by key. */
export type RuleKey = "new-hire-report" | "contractor-report" | "withholding" | "at-hire" | "training";

export function ruleSource(state: WorkState, key: RuleKey): RuleSource | null {
  const r = STATE_RULES[state];
  switch (key) {
    case "new-hire-report":
      return r.newHireReport.source;
    case "contractor-report":
      return r.newHireReport.contractorSource ?? r.newHireReport.source;
    case "withholding":
      return r.withholding?.source ?? null;
    case "at-hire":
      return r.atHire?.[0]?.source ?? null;
    case "training":
      return r.training?.source ?? null;
  }
}
