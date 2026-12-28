export function monthBounds(period: string) {
  if (!/^\d{4}-(0[1-9]|1[0-2])$/.test(period))
    throw new Error("Select a valid payroll month.");
  const [year, month] = period.split("-").map(Number);
  return {
    start: new Date(Date.UTC(year, month - 1, 1)),
    end: new Date(Date.UTC(year, month, 1)),
    days: new Date(Date.UTC(year, month, 0)).getUTCDate(),
  };
}
export function leaveDays(start: Date, end: Date) {
  return (
    Math.floor(
      (Date.UTC(end.getUTCFullYear(), end.getUTCMonth(), end.getUTCDate()) -
        Date.UTC(
          start.getUTCFullYear(),
          start.getUTCMonth(),
          start.getUTCDate(),
        )) /
        86400000,
    ) + 1
  );
}
export function calculatePay(input: {
  salaryPaise: number;
  hourlyRatePaise: number;
  payBasis: string;
  hours: number;
  unpaidDays: number;
  days: number;
  deductionPaise: number;
  reimbursementPaise: number;
}) {
  const basePaise =
    input.payBasis === "HOURLY"
      ? Math.round(input.hours * input.hourlyRatePaise)
      : input.salaryPaise;
  const lossOfPayPaise =
    input.payBasis === "HOURLY"
      ? 0
      : Math.min(
          basePaise,
          Math.round((basePaise * input.unpaidDays) / input.days),
        );
  const deductionPaise = Math.min(
    input.deductionPaise,
    Math.max(0, basePaise - lossOfPayPaise),
  );
  return {
    basePaise,
    lossOfPayPaise,
    deductionPaise,
    reimbursementPaise: input.reimbursementPaise,
    netPaise:
      basePaise - lossOfPayPaise - deductionPaise + input.reimbursementPaise,
  };
}
