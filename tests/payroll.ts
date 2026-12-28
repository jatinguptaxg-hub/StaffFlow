import assert from "node:assert/strict";
import { calculatePay, leaveDays, monthBounds } from "../src/lib/payroll";
assert.equal(monthBounds("2028-02").days, 29);
assert.throws(() => monthBounds("2026-13"));
assert.equal(leaveDays(new Date("2026-09-30"), new Date("2026-10-01")), 2);
assert.deepEqual(
  calculatePay({
    salaryPaise: 6000000,
    hourlyRatePaise: 0,
    payBasis: "MONTHLY",
    hours: 0,
    unpaidDays: 3,
    days: 30,
    deductionPaise: 180000,
    reimbursementPaise: 100000,
  }),
  {
    basePaise: 6000000,
    lossOfPayPaise: 600000,
    deductionPaise: 180000,
    reimbursementPaise: 100000,
    netPaise: 5320000,
  },
);
assert.equal(
  calculatePay({
    salaryPaise: 0,
    hourlyRatePaise: 150000,
    payBasis: "HOURLY",
    hours: 35.5,
    unpaidDays: 3,
    days: 30,
    deductionPaise: 0,
    reimbursementPaise: 20000,
  }).netPaise,
  5345000,
);
assert.equal(
  calculatePay({
    salaryPaise: 100000,
    hourlyRatePaise: 0,
    payBasis: "MONTHLY",
    hours: 0,
    unpaidDays: 31,
    days: 31,
    deductionPaise: 50000,
    reimbursementPaise: 0,
  }).netPaise,
  0,
);
console.log(
  "PASS 6 payroll arithmetic checks: leap month, date range, salary proration, hourly pay, and non-negative net pay.",
);
