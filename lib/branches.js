// The three business units. Every job, enquiry and customer belongs to one.
// Inventory is shared by all three.
export const BRANCHES = [
  { id: "b1", name: "Branch 1", tag: "", short: "B1" },
  { id: "b2", name: "Branch 2", tag: "B2", short: "B2" },
  { id: "ec", name: "E-Commerce", tag: "EC", short: "EC" },
];
export const BRANCH_IDS = BRANCHES.map((b) => b.id);
export const normBranch = (v) => (BRANCH_IDS.includes(v) ? v : "b1");
export const branchInfo = (id) => BRANCHES.find((b) => b.id === normBranch(id));
export const branchName = (id) => branchInfo(id).name;

// Roles that can open every branch (pick one on the landing page, switch any time).
export const ALL_BRANCH_ROLES = ["owner", "viewer"];
export const canSeeAllBranches = (role) => ALL_BRANCH_ROLES.includes(role);

// The branch a signed-in request works in (old sessions without one = Branch 1).
export const sessionBranch = (s) => normBranch(s?.branch);

// Bill / receipt header. Per-branch override: BUSINESS_NAME_B2, BUSINESS_ADDRESS_EC, ...
export function businessFor(branch) {
  const tag = branchInfo(branch).tag;
  const env = (k) => (tag && process.env[`BUSINESS_${k}_${tag}`]) || process.env[`BUSINESS_${k}`] || "";
  return {
    name: env("NAME") || "NPC – New Print Creations",
    address: env("ADDRESS"), phone: env("PHONE"), gstin: env("GSTIN"),
    branch: branchName(branch),
  };
}
