import { expect, test } from "@playwright/test";
import { liveRegion, readStoredDoc, seedDoc, seedLocal } from "./helpers";

const roleBar = (page: import("@playwright/test").Page) => page.getByRole("region", { name: /^Viewing as/ });
const dashTab = (page: import("@playwright/test").Page, name: string) => page.getByRole("tab", { name: new RegExp(`^${name}`) });

test("the dashboard shows what needs attention, metrics, needs, trends and compliance", async ({ page }) => {
  await page.goto("/team/");
  await expect(page.getByRole("heading", { level: 1, name: "Hiring dashboard" })).toBeVisible();
  await dashTab(page, "Needs Attention").click();
  const attention = page.locator("#attention");
  await expect(attention.getByRole("link", { name: /^Form W-9 received ?, Kenji Moreau/ })).toBeVisible();
  await expect(attention).toContainText("Days Overdue");
  await expect(attention).toContainText("Compliance");

  // Period buttons change the hires metric.
  await dashTab(page, "Metrics").click();
  await page.getByRole("button", { name: "Last 12 Months" }).click();
  await expect(page.getByRole("button", { name: "Last 12 Months" })).toHaveAttribute("aria-pressed", "true");
  await expect(page.getByText("Hires, Last 12 Months")).toBeVisible();

  // The chart has a table view with the same numbers.
  await page.getByRole("button", { name: "Days to Fill", exact: true }).click();
  await expect(page.getByRole("heading", { name: "Average days to fill" })).toBeVisible();
  await page.getByRole("button", { name: "Show as Table" }).click();
  await expect(page.locator("#trends table tbody tr")).toHaveCount(12);

  // Hiring needs are a table, filtered by health.
  await dashTab(page, "Hiring Needs").click();
  const needs = page.locator("#needs");
  await expect(needs.getByRole("table").locator("tbody tr")).toHaveCount(7);
  await needs.getByRole("group", { name: "Health" }).getByRole("button", { name: /^At Risk/ }).click();
  await expect(needs.getByRole("table").locator("tbody tr")).toHaveCount(3);
  await expect(needs.getByRole("table")).not.toContainText("Past Target Start");

  // The compliance calendar groups dates by when they're due. Items can be marked done, and that's kept for the tab.
  await dashTab(page, "Compliance").click();
  await expect(page).toHaveURL(/#compliance$/);
  await expect(page.locator("#compliance").getByRole("heading", { name: /^Overdue/ })).toBeVisible();
  const posters = page.locator("#compliance li", { hasText: "Labor law posters updated" });
  await posters.getByRole("button", { name: /Mark Done/ }).click();
  await expect(liveRegion(page)).toHaveText("Labor law posters updated marked done");
  await page.reload();
  await expect(page.locator("#compliance").getByRole("heading", { name: /^Done/ })).toBeVisible();
  await expect(page.locator("#compliance li", { hasText: "Labor law posters updated" }).getByRole("button", { name: /Mark Not Done/ })).toBeVisible();
});

test("the overview previews each section, and opens its tab", async ({ page }) => {
  await page.goto("/team/");
  await expect(page.getByRole("tablist", { name: "Dashboard sections" }).getByRole("tab")).toHaveText([
    "Overview",
    /^Needs Attention \d+$/,
    /^Hiring Needs \d+$/,
    /^Compliance \d+$/,
    /^Mentions \d+$/,
    "Metrics",
    "Sensitive Data",
  ]);
  await expect(dashTab(page, "Overview")).toHaveAttribute("aria-selected", "true");
  await expect(page.locator("#overview-needs")).toContainText("Most at risk");
  await expect(page.locator("#overview-compliance")).toContainText("1 overdue");

  // A team compliance date in Needs attention opens the calendar.
  await page.locator("#overview-compliance").getByRole("button", { name: "Open Compliance" }).click();
  await expect(dashTab(page, "Compliance")).toHaveAttribute("aria-selected", "true");
  await expect(dashTab(page, "Compliance")).toBeFocused();
  await dashTab(page, "Needs Attention").click();
  await page.locator("#attention").getByRole("button", { name: "Labor law posters updated" }).click();
  await expect(page.locator("#compliance")).toBeVisible();

  // Arrow keys move between tabs.
  await dashTab(page, "Compliance").focus();
  await page.keyboard.press("ArrowRight");
  await expect(dashTab(page, "Mentions")).toBeFocused();
});

test("an attention item links to the hire's open checklist, where tasks can be checked off", async ({ page }) => {
  await page.goto("/team/#attention");
  await page.locator("#attention").getByRole("link", { name: /^Form I-9 Section 2 verified ?, Jordan Pike/ }).click();
  await expect(page).toHaveURL(/\/team\/onboarding\/#hire-hire-jordan$/);
  const jordan = page.locator("#hire-hire-jordan");
  await expect(jordan.getByRole("button", { name: "Hide Checklist" })).toBeVisible();
  await expect(jordan).toContainText("12 of 19");

  await jordan.getByRole("checkbox", { name: /Form I-9 Section 2 verified/ }).check();
  await expect(liveRegion(page)).toHaveText("Form I-9 Section 2 verified: done");
  await expect(jordan).toContainText("13 of 19");
});

test("adding a contractor builds the contractor checklist: a W-9, no I-9", async ({ page }) => {
  await page.goto("/team/onboarding/");
  await expect(page.getByRole("heading", { level: 1, name: "Onboarding" })).toBeVisible();
  await page.getByRole("button", { name: "Add New Hire" }).click();
  const form = page.locator("#new-hire");
  await form.getByRole("button", { name: "Add New Hire" }).click();
  await expect(form.getByLabel("Name (required)")).toBeFocused();
  await expect(form.getByText("Enter the new hire's name.")).toBeVisible();

  await form.getByLabel("Name (required)").fill("Test Contractor");
  await form.getByLabel("Role (required)").fill("Analyst");
  await form.getByLabel("Department (required)").fill("Finance");
  await form.getByLabel("Manager (required)").fill("Grant Holloway");
  await form.getByLabel("Worker Type").selectOption("contractor");
  await form.getByRole("button", { name: "Add New Hire" }).click();
  await expect(liveRegion(page)).toHaveText("Added Test Contractor with 13 checklist tasks");

  const card = page.locator("li[id^=hire-]", { hasText: "Test Contractor" });
  await expect(card.getByRole("button", { name: "Hide Checklist" })).toBeVisible();
  await expect(card).toContainText("Form W-9 received");
  await expect(card).not.toContainText("I-9 Section");

  await page.getByRole("button", { name: "Contractors", exact: true }).click();
  await expect(page.locator("li[id^=hire-]")).toHaveCount(3);
});

test("a requisition's pipeline moves candidates, and hiring one starts their onboarding", async ({ page }) => {
  await page.goto("/team/#needs");
  await page.locator("#needs").getByRole("link", { name: "HRIS Analyst" }).click();
  await expect(page).toHaveURL(/\/team\/requisition\/\?id=req-hris$/);
  await expect(page.getByRole("heading", { level: 1, name: "HRIS Analyst" })).toBeVisible();
  await expect(page.getByRole("link", { name: "Back to Hiring Dashboard" })).toBeVisible();
  await expect(page.getByRole("navigation", { name: "Main" }).getByRole("link", { name: "Requisitions" })).toHaveAttribute("aria-current", "page");

  // Add a candidate: they start in Applied.
  await page.getByRole("button", { name: "Add Candidate" }).click();
  const form = page.locator("#add-candidate");
  await form.getByRole("button", { name: "Add Candidate" }).click();
  await expect(form.getByText("Enter the candidate's name.")).toBeVisible();
  await form.getByLabel("Name (required)").fill("Test Candidate");
  await form.getByRole("button", { name: "Add Candidate" }).click();
  await expect(liveRegion(page)).toHaveText("Test Candidate added to Applied");
  const applied = page.locator("section[aria-labelledby=col-applied]");
  await expect(applied.getByRole("heading", { name: "Test Candidate" })).toBeVisible();

  // Move with the menu, no dragging needed. Focus follows the card.
  await page.getByRole("button", { name: "Move Test Candidate to another stage" }).click();
  await page.getByRole("menuitem", { name: "Screening" }).click();
  await expect(liveRegion(page)).toHaveText("Test Candidate moved to Screening");
  await expect(page.locator("section[aria-labelledby=col-screening]").getByRole("heading", { name: "Test Candidate" })).toBeVisible();
  await expect(page.getByRole("button", { name: "Move Test Candidate to another stage" })).toBeFocused();

  // Hire the person with the offer. The requisition fills and onboarding begins.
  const offer = page.locator("section[aria-labelledby=col-offer] li").first();
  const name = (await offer.getByRole("heading").textContent())!;
  await offer.getByRole("button", { name: /Move .* to another stage/ }).click();
  await page.getByRole("menuitem", { name: "Hired" }).click();
  const dialog = page.getByRole("dialog", { name: `Hire ${name}?` });
  await expect(dialog.getByLabel("Start Date (required)")).toBeFocused();
  await dialog.getByRole("button", { name: "Hire and Start Onboarding" }).click();
  await expect(liveRegion(page)).toHaveText(`${name} hired. Onboarding checklist created`);
  await expect(page.locator("#decided")).toContainText(name);
  await expect(page.getByText("Filled", { exact: true }).first()).toBeVisible();
  await expect(page.getByRole("button", { name: "Add Candidate" })).toBeHidden();

  await page.getByRole("link", { name: "Open Checklist" }).click();
  await expect(page).toHaveURL(/\/team\/onboarding\/#hire-hire-/);
  const card = page.locator("li[id^=hire-]", { hasText: name });
  await expect(card.getByRole("button", { name: "Hide Checklist" })).toBeVisible();
  await expect(card).toContainText("HRIS Analyst");
  await expect(card).toContainText("Form I-9 Section 1 completed");
});

test("the requisitions list filters, and a new requisition opens its empty pipeline", async ({ page }) => {
  await page.goto("/team/requisitions/");
  await expect(page.getByRole("heading", { level: 1, name: "Requisitions" })).toBeVisible();
  await expect(page.getByRole("list", { name: "Requisitions" }).getByRole("listitem")).toHaveCount(8);
  await page.getByRole("button", { name: /^Filled/ }).click();
  await expect(page.getByRole("list", { name: "Requisitions" }).getByRole("listitem")).toHaveCount(1);
  await page.getByRole("button", { name: /^At Risk or Late/ }).click();
  await expect(page.getByRole("list", { name: "Requisitions" })).toContainText("Past Target Start");

  await page.getByRole("button", { name: "New Requisition" }).click();
  const form = page.locator("#new-req");
  await form.getByRole("button", { name: "Open Requisition" }).click();
  await expect(form.getByLabel("Job Title (required)")).toBeFocused();
  await form.getByLabel("Job Title (required)").fill("Lab Technician");
  await form.getByLabel("Department (required)").fill("Laboratory");
  await form.getByLabel("Hiring Manager (required)").fill("Renata Okafor");
  await form.getByLabel("Recruiter (required)").fill("Milo Vance");
  await form.getByLabel("Location (required)").fill("Onsite, Dayton, OH");
  await form.getByRole("button", { name: "Open Requisition" }).click();
  await expect(page.getByRole("heading", { level: 1, name: "Lab Technician" })).toBeVisible();
  await expect(page.getByRole("link", { name: "Back to Requisitions" })).toBeVisible();
  await expect(page.locator("section[aria-labelledby=col-applied]")).toContainText("No one in Applied yet.");

  await page.getByRole("button", { name: "Put on Hold" }).click();
  await expect(liveRegion(page)).toHaveText("Requisition put on hold");
  await expect(page.getByRole("button", { name: "Reopen" })).toBeVisible();
});

test("checklists follow the work state, and each state rule links to its source", async ({ page }) => {
  await page.goto("/team/onboarding/");
  await page.getByRole("button", { name: "Add New Hire" }).click();
  const form = page.locator("#new-hire");
  await form.getByLabel("Name (required)").fill("Test Texan");
  await form.getByLabel("Role (required)").fill("Analyst");
  await form.getByLabel("Department (required)").fill("Finance");
  await form.getByLabel("Manager (required)").fill("Grant Holloway");
  await form.getByLabel("Work State").selectOption("TX");
  await expect(form.getByText("18 checklist tasks")).toBeVisible();
  await form.getByLabel("Work State").selectOption("CA");
  await expect(form.getByText("20 checklist tasks")).toBeVisible();
  await form.getByRole("button", { name: "Add New Hire" }).click();

  const card = page.locator("li[id^=hire-]", { hasText: "Test Texan" });
  await expect(card).toContainText("Works in California");
  await expect(card).toContainText("California Form DE 4 submitted");
  await expect(card).toContainText("By 6 Months");
  const task = card.locator("li", { hasText: "California harassment prevention training completed" });
  await expect(task).toContainText("California rule, checked");
  const source = task.getByRole("link", { name: /^Source/ });
  await expect(source).toHaveAttribute("target", "_blank");
  await expect(source).toHaveAttribute("href", /^https:\/\/www\.dfeh\.ca\.gov\//);

  await page.getByRole("navigation", { name: "Main" }).getByRole("link", { name: "State Rules" }).click();
  await expect(page.getByRole("heading", { level: 1, name: "State rules" })).toBeVisible();
  await expect(page.getByRole("list", { name: "States" }).getByRole("heading", { level: 2 })).toHaveText(["California", "Illinois", "Massachusetts", "New York", "Ohio", "Texas"]);
  const texas = page.getByRole("list", { name: "States" }).getByRole("listitem").filter({ has: page.getByRole("heading", { name: "Texas" }) });
  await expect(texas).toContainText("Withholding form: none");
  const mass = page.getByRole("list", { name: "States" }).getByRole("listitem").filter({ has: page.getByRole("heading", { name: "Massachusetts" }) });
  await expect(mass).toContainText("New-hire report: within 14 days");
});

test("metrics switch between cards and graphs, with every number in a table view", async ({ page }) => {
  await page.goto("/team/#metrics");
  const metrics = page.getByRole("region", { name: "Metrics" });
  await metrics.getByRole("button", { name: "Graphs" }).click();
  await expect(metrics.getByRole("button", { name: "Graphs" })).toHaveAttribute("aria-pressed", "true");
  await expect(metrics.getByRole("img", { name: /^Hires, Last 3 Months/ })).toBeVisible();
  await expect(metrics.getByRole("img", { name: /^Open positions by health: \d+ open positions/ })).toBeVisible();
  await expect(metrics.getByRole("img", { name: /^Pipeline across open requisitions: \d+ Applied/ })).toBeVisible();
  await expect(metrics.getByRole("meter", { name: "Offer acceptance" })).toHaveAttribute("aria-valuetext", /accepted, \d+ declined/);
  // The legend names each status with an icon and words, not colour alone.
  await expect(metrics).toContainText("Past Target Start");
  await expect(metrics).toContainText("Due This Week");

  // The period still drives the highlighted months.
  await page.getByRole("button", { name: "Last 12 Months" }).click();
  await expect(metrics.getByRole("img", { name: /^Hires, Last 12 Months/ })).toBeVisible();

  await metrics.getByRole("button", { name: "Show as Table" }).click();
  await expect(metrics.getByRole("table", { name: "Hires and average days to fill, by month" }).locator("tbody tr")).toHaveCount(12);
  await expect(metrics.getByRole("table", { name: "Open positions by health" }).locator("tbody tr")).toHaveCount(4);

  // Graphs follow the role: IT sees only its tasks.
  await page.getByRole("region", { name: /^Viewing as/ }).getByLabel("Role").selectOption("it");
  await metrics.getByRole("button", { name: "Show as Graphs" }).click();
  await expect(metrics.getByRole("img", { name: /^IT tasks:/ })).toBeVisible();
  await expect(metrics.getByRole("img", { name: /^Open positions/ })).toHaveCount(0);
});

test("a shared task is split into steps with named people, and is done when every step is", async ({ page }) => {
  await page.goto("/team/onboarding/#hire-hire-marco");
  const task = page.locator("#hire-hire-marco li", { hasText: "Accounts created (email, HR system, payroll)" }).first();
  await expect(task).toContainText("1 of 3 steps done");
  await expect(task).toContainText("Shared by IT, HR, Finance");

  const it = task.getByLabel("Assigned To: Email and calendar account");
  await expect(it).toHaveValue("Sam Reyes");
  await it.selectOption("Noor Haddad");
  await expect(liveRegion(page)).toHaveText("Email and calendar account assigned to Noor Haddad");

  await task.getByRole("checkbox", { name: /HR system profile/ }).check();
  await expect(liveRegion(page)).toHaveText("HR system profile: done. 1 step left");
  await task.getByRole("checkbox", { name: /Payroll record and pay schedule/ }).check();
  await expect(liveRegion(page)).toHaveText("Payroll record and pay schedule: done. Accounts created (email, HR system, payroll): all steps done");
  await expect(task).toContainText("3 of 3 steps done");
  // Each step and the task record who finished it, with the date and time. HR Admin acts as Teresa Quintero in the demo.
  await expect(task.locator("li", { hasText: "Payroll record and pay schedule" })).toContainText(/Completed by Teresa Quintero \(HR\) on \w{3} \d{1,2}, \d{4} at \d{1,2}:\d{2} [AP]M/);
  await expect(task.getByText(/^Completed by Teresa Quintero \(HR\)/)).toHaveCount(3);

  // The assignment and progress are kept for the tab.
  await page.reload();
  await expect(page.locator("#hire-hire-marco li", { hasText: "Accounts created" }).first().getByLabel("Assigned To: Email and calendar account")).toHaveValue("Noor Haddad");
});

test("single tasks are assignable to anyone, shown with their department, and record who completed them", async ({ page }) => {
  await page.goto("/team/onboarding/#hire-hire-marco");
  const task = page.locator("#hire-hire-marco li", { hasText: "Laptop and equipment shipped" }).first();
  const select = task.getByLabel("Assigned To: Laptop and equipment shipped");
  await expect(select.locator("option:checked")).toHaveText("Sam Reyes (IT)");
  // Departments group the list, with the task's own team first.
  await expect(select.locator("optgroup")).toHaveCount(6);
  await expect(select.locator("optgroup").first()).toHaveAttribute("label", "IT");
  await select.selectOption("Noor Haddad");
  await expect(liveRegion(page)).toHaveText("Laptop and equipment shipped assigned to Noor Haddad");

  // IT sees the assignment as text and checks the task off as itself.
  await roleBar(page).getByLabel("Role").selectOption("it");
  const itTask = page.locator("#hire-hire-marco li", { hasText: "Laptop and equipment shipped" }).first();
  await expect(itTask).toContainText("Assigned to Noor Haddad (IT)");
  await expect(itTask.getByLabel(/^Assigned To/)).toHaveCount(0);
  await itTask.getByRole("checkbox", { name: /Laptop and equipment shipped/ }).check();
  await expect(itTask).toContainText(/Completed by Sam Reyes \(IT\) on \w{3} \d{1,2}, \d{4} at/);

  // Reopening clears the record.
  await itTask.getByRole("checkbox", { name: /Laptop and equipment shipped/ }).uncheck();
  await expect(itTask).not.toContainText("Completed by");
});

test("the welcome email is drafted from the hire's record, copied or opened in an email app, then marked sent", async ({ page, context }) => {
  await context.grantPermissions(["clipboard-read", "clipboard-write"]);
  await page.goto("/team/onboarding/#hire-hire-marco");
  await page.getByRole("button", { name: "Draft Welcome Email for Marco Ellison" }).click();
  const dialog = page.getByRole("dialog", { name: "Welcome email for Marco Ellison" });
  await expect(dialog.getByLabel("To")).toHaveValue("marco.ellison@example.com");
  await expect(dialog.getByLabel("Subject")).toHaveValue(/^Welcome to Northbeam Health, Marco: your first day on /);
  await expect(dialog.getByLabel("Message")).toHaveValue(/You choose which documents to bring/);
  await expect(dialog).toContainText("Keep sensitive details out of email");

  await dialog.getByLabel("Message").fill("Hi Marco,\n\nSee you Thursday.");
  await expect(dialog.getByRole("link", { name: "Open in Email" })).toHaveAttribute("href", /^mailto:marco\.ellison@example\.com\?subject=Welcome.*&body=Hi%20Marco%2C%0D%0A%0D%0ASee%20you%20Thursday\.$/);
  await dialog.getByRole("button", { name: "Copy Email" }).click();
  await expect(liveRegion(page)).toHaveText("Email copied");
  expect(await page.evaluate(() => navigator.clipboard.readText())).toMatch(/^Subject: Welcome to Northbeam Health, Marco[^\n]*\n\nHi Marco,/);

  await dialog.getByRole("button", { name: "Mark as Sent" }).click();
  await expect(dialog).toBeHidden();
  await expect(liveRegion(page)).toHaveText("Welcome email marked as sent");
  await expect(page.getByRole("checkbox", { name: /Welcome email with first-day details sent/ }).first()).toBeChecked();
  await expect(page.getByRole("button", { name: "Draft Welcome Email for Marco Ellison" })).toHaveCount(0);
});

test("candidates have profile links that open in a new tab, and only web addresses are saved", async ({ page }) => {
  await page.goto("/team/requisition/?id=req-csr");
  const firstLinked = page.locator('ul[aria-label^="Links for"]').first();
  await expect(firstLinked.getByRole("link", { name: /^LinkedIn/ })).toHaveAttribute("target", "_blank");

  const card = page.locator("li", { has: page.getByRole("button", { name: /^Edit links for / }) }).first();
  const name = (await card.getByRole("heading").textContent())!.trim();
  await card.getByRole("button", { name: `Edit links for ${name}` }).click();
  const dialog = page.getByRole("dialog", { name: `Links for ${name}` });
  await dialog.getByLabel("GitHub").fill("javascript:alert(1)");
  await dialog.getByRole("button", { name: "Save Links" }).click();
  await expect(dialog.getByText("Enter a web address, like github.com/name.")).toBeVisible();
  await expect(dialog.getByLabel("GitHub")).toBeFocused();
  await dialog.getByLabel("GitHub").fill("github.com/fictional-person");
  await dialog.getByRole("button", { name: "Save Links" }).click();
  await expect(dialog).toBeHidden();
  await expect(liveRegion(page)).toHaveText(`Links saved for ${name}`);
  await expect(page.getByRole("list", { name: `Links for ${name}` }).getByRole("link", { name: /^GitHub/ })).toHaveAttribute("href", "https://github.com/fictional-person");
  await expect(page.getByRole("button", { name: `Edit links for ${name}` })).toBeFocused();
});

test("notes on a new hire mention people, and warn when someone can't open the record", async ({ page }) => {
  await page.goto("/team/onboarding/#hire-hire-marco");
  await page.getByRole("button", { name: "Notes (1) for Marco Ellison" }).click();
  const dialog = page.getByRole("dialog", { name: "Notes on Marco Ellison" });
  await expect(dialog.getByRole("list", { name: "Notes on Marco Ellison" })).toContainText("Renata Okafor (Hiring Manager)");
  await expect(dialog.locator("strong", { hasText: "@Sam Reyes" })).toBeVisible();

  await dialog.getByRole("button", { name: "Post Note" }).click();
  await expect(dialog.getByText("Write a note first.")).toBeVisible();

  const note = dialog.getByLabel("Add a Note");
  await note.fill("Payroll needs the start date confirmed.");
  await dialog.getByLabel("Mention Someone").selectOption("Elliot Brandt");
  await dialog.getByRole("button", { name: "Add Mention" }).click();
  await expect(note).toHaveValue("Payroll needs the start date confirmed. @Elliot Brandt ");
  await expect(note).toBeFocused();
  // Finance has no role that can open new hires in this demo, so the writer is warned first.
  await expect(dialog).toContainText("Elliot Brandt (Finance) can't open this new hire in their role");
  await note.fill("@Noor Haddad can you set up the second monitor?");
  await expect(dialog).not.toContainText("can't open this new hire");
  await dialog.getByRole("button", { name: "Post Note" }).click();
  await expect(liveRegion(page)).toHaveText("Note posted. Mentioned Noor Haddad");
  await expect(dialog.getByRole("list", { name: "Notes on Marco Ellison" }).getByRole("listitem")).toHaveCount(2);
  await expect(dialog.getByRole("list", { name: "Notes on Marco Ellison" }).getByRole("listitem").first()).toContainText("Teresa Quintero (HR)");
  await page.keyboard.press("Escape");
  await expect(page.getByRole("button", { name: "Notes (2) for Marco Ellison" })).toBeVisible();
});

test("a candidate is shared with a colleague, who sees it in Mentions for you", async ({ page }) => {
  await page.goto("/team/requisition/?id=req-csr");
  const card = page.locator("li", { has: page.getByRole("button", { name: /^Notes for / }) }).first();
  const name = (await card.getByRole("heading").textContent())!.trim();
  await card.getByRole("button", { name: `Notes for ${name}` }).click();
  const dialog = page.getByRole("dialog", { name: `Notes on ${name}` });
  await expect(dialog).toContainText("No notes yet.");
  const share = dialog.getByRole("form", { name: `Share ${name}` });
  await share.getByRole("button", { name: "Share Candidate" }).click();
  await expect(share.getByText("Choose who to share with.")).toBeVisible();
  await share.getByLabel("Share With").selectOption("Ava Lindqvist");
  await expect(share).toContainText("Ava Lindqvist (Recruiting) can't open this candidate in their role");
  await share.getByLabel("Share With").selectOption("Lena Fairbanks");
  await expect(share).not.toContainText("can't open");
  await share.getByLabel("Message").fill("Worth a phone screen this week.");
  await share.getByRole("button", { name: "Share Candidate" }).click();
  await expect(liveRegion(page)).toHaveText(`Shared ${name} with Lena Fairbanks`);
  await expect(dialog.getByRole("list", { name: `Notes on ${name}` })).toContainText(`Teresa Quintero (HR) shared this`);
  await page.keyboard.press("Escape");

  await page.goto("/team/#mentions");
  await roleBar(page).getByLabel("Role").selectOption("hiring-manager");
  await roleBar(page).getByLabel("Hiring Manager", { exact: true }).selectOption("Lena Fairbanks");
  const mentions = page.getByRole("region", { name: "Mentions for you" });
  const first = mentions.getByRole("listitem").first();
  await expect(first).toContainText(`Shared ${name} with @Lena Fairbanks: Worth a phone screen this week.`);
  await first.getByRole("link", { name: `${name}: Candidate for Patient Support Representative` }).click();
  await expect(page).toHaveURL(/\/team\/requisition\/\?id=req-csr$/);
});

test("Mentions for you follows the role you're viewing as", async ({ page }) => {
  await page.goto("/team/#mentions");
  const mentions = page.getByRole("region", { name: "Mentions for you" });
  await expect(mentions).toContainText("In this demo, you're viewing as Teresa Quintero.");
  await expect(mentions.getByRole("link", { name: /^Jordan Pike: New hire/ })).toBeVisible();
  await roleBar(page).getByLabel("Role").selectOption("it");
  await expect(mentions).toContainText("Notes that mention Sam Reyes (IT)");
  await expect(mentions.getByRole("link", { name: /^Marco Ellison: New hire/ })).toBeVisible();
  await roleBar(page).getByLabel("Role").selectOption("recruiter");
  await expect(mentions).toContainText("No one has mentioned you yet.");
});

test("metrics that aren't self-explanatory say how they're calculated, in cards and graphs", async ({ page }) => {
  await page.goto("/team/#metrics");
  const metrics = page.getByRole("region", { name: "Metrics" });
  await metrics.getByRole("button", { name: "How Open Positions is calculated" }).click();
  const popover = page.getByRole("dialog");
  await expect(popover).toContainText("Requisitions on hold aren't counted here");
  await page.keyboard.press("Escape");
  await expect(popover).toBeHidden();
  await expect(metrics.getByRole("button", { name: "How Open Positions is calculated" })).toBeFocused();

  await metrics.getByRole("button", { name: "Graphs" }).click();
  await metrics.getByRole("button", { name: "How Open positions by health is calculated" }).click();
  await expect(page.getByRole("dialog")).toContainText("At Risk: the target start is within 3 weeks and no offer is out.");
  await page.keyboard.press("Escape");
  for (const name of ["Hires", "Avg days to fill", "Offer acceptance", "Pipeline across open requisitions", "Onboarding tasks"]) {
    await expect(metrics.getByRole("button", { name: `How ${name} is calculated` })).toBeVisible();
  }
});

test("the dashboard explains how sensitive data is handled", async ({ page }) => {
  await page.goto("/team/#data");
  const section = page.getByRole("region", { name: "How this demo handles sensitive data" });
  await expect(section).toContainText("No sensitive fields.");
  await expect(section).toContainText("Roles are a preview.");
});

test.describe("roles", () => {

  test("a recruiter sees only their requisitions and pipelines", async ({ page }) => {
    await page.goto("/team/");
    await roleBar(page).getByLabel("Role").selectOption("recruiter");
    await expect(liveRegion(page)).toHaveText("Viewing as Recruiter: Ava Lindqvist");
    await roleBar(page).getByLabel("Recruiter", { exact: true }).selectOption("Milo Vance");
    await expect(roleBar(page)).toContainText("Viewing as Recruiter: Milo Vance");

    const nav = page.getByRole("navigation", { name: "Main" });
    await expect(nav.getByRole("link", { name: "Requisitions" })).toBeVisible();
    await expect(nav.getByRole("link", { name: "Onboarding" })).toHaveCount(0);
    await expect(page.getByRole("tablist", { name: "Dashboard sections" }).getByRole("tab")).toHaveText([
      "Overview",
      /^Stalled \d+$/,
      /^Your Requisitions \d+$/,
      /^Mentions \d+$/,
      "Metrics",
      "Sensitive Data",
    ]);
    await expect(page.locator("#overview-stalled")).toBeVisible();
    await expect(page.getByRole("heading", { name: "Your requisitions" })).toBeVisible();
    await dashTab(page, "Stalled").click();
    await expect(page.locator("#stalled")).toBeVisible();

    await page.goto("/team/requisitions/");
    await expect(page.getByRole("list", { name: "Requisitions" }).getByRole("listitem")).toHaveCount(2);
    await expect(page.getByRole("button", { name: "New Requisition" })).toBeVisible();

    // Someone else's requisition, and a page this role doesn't use.
    await page.goto("/team/requisition/?id=req-hris");
    await expect(page.getByRole("heading", { level: 1, name: "Not in your requisitions" })).toBeVisible();
    await page.goto("/team/onboarding/");
    await expect(page.getByRole("heading", { level: 1, name: "Not part of the Recruiter view" })).toBeVisible();
  });

  test("a hiring manager sees their new hires, checks off only their own tasks, and can't move candidates", async ({ page }) => {
    await page.goto("/team/onboarding/");
    await roleBar(page).getByLabel("Role").selectOption("hiring-manager");
    await roleBar(page).getByLabel("Hiring Manager", { exact: true }).selectOption("Lena Fairbanks");
    await expect(page.locator("li[id^=hire-]")).toHaveCount(2);
    await expect(page.getByRole("button", { name: "Add New Hire" })).toHaveCount(0);

    const jordan = page.locator("#hire-hire-jordan");
    await jordan.getByRole("button", { name: "Show Checklist" }).click();
    await expect(jordan.getByRole("checkbox", { name: /Form I-9 Section 2 verified/ })).toBeDisabled();
    await expect(jordan.getByRole("checkbox", { name: /30-day check-in/ })).toBeEnabled();
    await expect(jordan).toContainText("HR (View Only)");

    await page.goto("/team/requisition/?id=req-csr");
    await expect(page.getByText(/Read only: the recruiter moves candidates/)).toBeVisible();
    await expect(page.getByRole("button", { name: /to another stage/ })).toHaveCount(0);
    await expect(page.getByRole("button", { name: "Add Candidate" })).toHaveCount(0);
  });

  test("IT sees only equipment and access tasks", async ({ page }) => {
    await page.goto("/team/");
    await roleBar(page).getByLabel("Role").selectOption("it");
    await expect(page.getByRole("navigation", { name: "Main" }).getByRole("link", { name: "Requisitions" })).toHaveCount(0);
    await expect(dashTab(page, "Hiring Needs")).toHaveCount(0);
    await dashTab(page, "Needs Attention").click();
    const items = page.locator("#attention li");
    await expect(items.first()).toBeVisible();
    for (const text of await items.allTextContents()) expect(text).toContain("· IT ·");

    await page.goto("/team/onboarding/");
    await expect(page.locator("#why")).toHaveCount(0);
    await page.getByRole("button", { name: "Show Checklist" }).first().click();
    // IT checks off all its own tasks. In shared tasks it sees the other teams' steps, view only.
    const disabled = page.locator("li[id^=hire-] input[type=checkbox]:disabled");
    const disabledSteps = page.locator('ul[aria-label^="Steps for"] input[type=checkbox]:disabled');
    await expect(disabledSteps.first()).toBeVisible();
    expect(await disabled.count()).toBe(await disabledSteps.count());
    await expect(page.getByLabel(/^Assigned To/)).toHaveCount(0);

    // The choice is kept for the tab.
    await page.reload();
    await expect(roleBar(page)).toContainText("Viewing as IT");
  });
});

test("the workspace switch moves between the job search and the demo, without touching job search data", async ({ page }) => {
  const doc = seedDoc();
  await seedLocal(page, doc);
  const before = await (async () => {
    await page.goto("/");
    return readStoredDoc(page);
  })();
  await page.getByRole("navigation", { name: "Workspace" }).getByRole("link", { name: "Hiring Team (Demo)" }).click();
  await expect(page.getByRole("heading", { level: 1, name: "Hiring dashboard" })).toBeVisible();
  await expect(page.getByRole("navigation", { name: "Main" }).getByRole("link", { name: "Onboarding" })).toBeVisible();
  // Job search shortcuts are off here.
  await page.keyboard.press("n");
  await expect(page.getByRole("dialog")).toBeHidden();

  await page.getByRole("navigation", { name: "Workspace" }).getByRole("link", { name: "My Job Search" }).click();
  await expect(page.getByRole("heading", { name: "Today", exact: true })).toBeVisible();
  expect(await readStoredDoc(page)).toBe(before);
});

test.describe("phones", () => {
  test.use({ viewport: { width: 320, height: 640 }, hasTouch: true, isMobile: true });

  test("team pages fit at 320px and the tab bar links back to the job search", async ({ page }) => {
    for (const url of ["/team/", "/team/onboarding/", "/team/requisitions/", "/team/requisition/?id=req-csr"]) {
      await page.goto(url);
      await expect(page.locator("main h1")).toBeVisible();
      const show = page.getByRole("button", { name: "Show Checklist" });
      if (await show.count()) await show.first().click();
      expect(await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)).toBeLessThanOrEqual(0);
    }
    const tabs = page.locator("nav[aria-label=Main]:visible").getByRole("link");
    await expect(tabs).toHaveText(["Home", "Requisitions", "Onboarding", "Job Search"]);
  });

  test("Settings opens the Hiring Team demo on phones", async ({ page }) => {
    await page.goto("/settings/");
    await page.getByRole("link", { name: "Open Hiring Team Demo" }).click();
    await expect(page.getByRole("heading", { level: 1, name: "Hiring dashboard" })).toBeVisible();
  });
});

test("People lists candidates, employees and contractors, with pay for HR and rehire status for recruiters", async ({ page }) => {
  await page.goto("/team/");
  await page.getByRole("link", { name: "Go to People" }).click();
  await expect(page.getByRole("heading", { level: 1, name: "People" })).toBeVisible();
  const table = page.getByRole("table");
  for (const col of ["Name", "Type", "Title", "Department", "Rate", "Bill Rate", "Salary", "Hire Date", "Termination Date", "Rehire Status"]) {
    await expect(table.getByRole("columnheader", { name: col, exact: true })).toBeVisible();
  }
  const kenji = table.getByRole("row", { name: /Kenji Moreau/ });
  await expect(kenji).toContainText("Contractor");
  await expect(kenji).toContainText("$105.00");
  await expect(kenji).toContainText("Contract ends");

  // Sorting by salary puts the highest first, and says so.
  await table.getByRole("button", { name: "Salary" }).click();
  await expect(table.getByRole("columnheader", { name: "Salary" })).toHaveAttribute("aria-sort", "descending");
  await expect(table.getByRole("rowheader").first()).toHaveText("Dana Whitlock");
  await expect(liveRegion(page)).toHaveText("Sorted by Salary, highest first");

  // Former workers carry their rehire status.
  await page.getByLabel("Show").selectOption("former");
  await page.getByRole("button", { name: "Employees", exact: true }).click();
  await expect(table.getByRole("row", { name: /Dylan Prescott/ })).toContainText("Not Eligible");
  await expect(table.getByRole("row", { name: /Harper Liang/ })).toContainText("Eligible for Rehire");
  await page.getByLabel("Search").fill("nobody here");
  await expect(page.getByText("No one matches these filters")).toBeVisible();
  await page.getByRole("button", { name: "Show Everyone" }).click();
  await expect(page.getByRole("status").filter({ hasText: /^Showing/ })).toHaveText(/Showing (\d+) of \1 people/);

  // A recruiter sees their candidates, a returning one's rehire status, and no pay.
  await roleBar(page).getByLabel("Role").selectOption("recruiter");
  await roleBar(page).getByLabel("Recruiter", { exact: true }).selectOption("Milo Vance");
  await expect(table.getByRole("columnheader", { name: "Salary" })).toHaveCount(0);
  await expect(page.getByText("Pay is visible to HR only.")).toBeVisible();
  const row = table.getByRole("row").filter({ hasText: "Worked here until Sep 27, 2024" });
  await expect(row).toContainText("Candidate");
  await expect(row).toContainText("Eligible for Rehire");

  // IT doesn't work with people records.
  await roleBar(page).getByLabel("Role").selectOption("it");
  await expect(page.getByRole("heading", { level: 1, name: "Not part of the IT view" })).toBeVisible();
});

test("on a phone the People table scrolls inside its own region, not the page", async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 800 });
  await page.goto("/team/people/");
  const region = page.getByRole("region", { name: /^People/ });
  await expect(region).toBeVisible();
  expect(await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)).toBeLessThanOrEqual(0);
  expect(await region.evaluate((el) => el.scrollWidth > el.clientWidth)).toBe(true);
  await region.focus();
  await expect(region).toBeFocused();
});
