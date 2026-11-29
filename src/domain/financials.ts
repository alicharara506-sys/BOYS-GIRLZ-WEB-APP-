export type AccountActivity = {
  code: string;
  type: string;
  debit: number;
  credit: number;
};

// Financial cards follow the journal posting date in UTC. Refunds and restocked cost
// reversals belong to their posting period, including full returns. Delivery revenue
// remains until explicitly reversed. Order-date sales breakdowns are separate reports.
export function financials(activity: AccountActivity[], liabilities: number) {
  const sales = activity
    .filter((a) => a.type === "income" || a.type === "contra-income")
    .reduce((sum, a) => sum + a.credit - a.debit, 0);
  const cogs = activity
    .filter((a) => a.code === "5000")
    .reduce((sum, a) => sum + a.debit - a.credit, 0);
  const expense = activity
    .filter((a) => a.type === "expense" && a.code !== "5000")
    .reduce((sum, a) => sum + a.debit - a.credit, 0);
  return {
    Sales: sales,
    Expenses: expense,
    Liabilities: liabilities,
    COGS: cogs,
    "Gross Profit": sales - cogs,
    "Net Profit": sales - cogs - expense,
  };
}
