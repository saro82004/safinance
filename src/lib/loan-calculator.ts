import { addMonths, addWeeks, format, parseISO } from 'date-fns';
import type { InterestMethod, LoanType, RateBasis } from '@/types/database';
import { round2 } from './utils';

export interface LoanCalculationInput {
  loanType: LoanType;
  principalAmount: number;
  interestRate: number; // percentage, e.g. 2.5 for 2.5%
  rateBasis: RateBasis;
  interestMethod: InterestMethod;
  duration: number; // weeks for weekly, months for monthly
  firstInstallmentDate: string; // YYYY-MM-DD
}

export interface CalculatedInstallment {
  installment_number: number;
  due_date: string;
  principal_due: number;
  interest_due: number;
  total_due: number;
  remaining_principal: number;
}

export interface LoanCalculationResult {
  installmentAmount: number;
  totalInterest: number;
  totalRepaymentAmount: number;
  periodicRatePercent: number;
  schedule: CalculatedInstallment[];
}

/**
 * Converts the user-supplied interest rate into a per-period decimal rate
 * (per week for weekly loans, per month for monthly loans).
 */
function getPeriodicRate(
  interestRate: number,
  rateBasis: RateBasis,
  loanType: LoanType,
  duration: number
): number {
  const rateDecimal = interestRate / 100;
  if (loanType === 'weekly') {
    switch (rateBasis) {
      case 'per_week':
        return rateDecimal;
      case 'per_month':
        return rateDecimal / 4.3333333333;
      case 'per_annum':
        return rateDecimal / 52;
      case 'flat_total':
        return duration > 0 ? rateDecimal / duration : 0;
    }
  } else {
    switch (rateBasis) {
      case 'per_month':
        return rateDecimal;
      case 'per_annum':
        return rateDecimal / 12;
      case 'per_week':
        return rateDecimal * 4.3333333333;
      case 'flat_total':
        return duration > 0 ? rateDecimal / duration : 0;
    }
  }
}

export function calculateManualInterestSchedule(input: {
  loanType: LoanType;
  principalAmount: number;
  totalInterestAmount: number;
  duration: number;
  firstInstallmentDate: string;
}): LoanCalculationResult {
  const { loanType, principalAmount, totalInterestAmount, duration, firstInstallmentDate } = input;

  if (principalAmount <= 0 || duration <= 0 || totalInterestAmount < 0) {
    return {
      installmentAmount: 0,
      totalInterest: 0,
      totalRepaymentAmount: 0,
      periodicRatePercent: 0,
      schedule: [],
    };
  }

  const startDue = parseISO(firstInstallmentDate);
  const totalInterest = round2(totalInterestAmount);
  const totalRepaymentAmount = round2(principalAmount + totalInterest);
  const basePrincipal = round2(principalAmount / duration);
  const baseInterest = round2(totalInterest / duration);

  let principalAcc = 0;
  let interestAcc = 0;
  const schedule: CalculatedInstallment[] = [];

  for (let i = 1; i <= duration; i++) {
    const isLast = i === duration;
    const pDue = isLast ? round2(principalAmount - principalAcc) : basePrincipal;
    const iDue = isLast ? round2(totalInterest - interestAcc) : baseInterest;
    const totalDue = round2(pDue + iDue);

    principalAcc = round2(principalAcc + pDue);
    interestAcc = round2(interestAcc + iDue);
    const remainingPrincipal = round2(Math.max(0, principalAmount - principalAcc));

    const dueDate =
      loanType === 'weekly' ? addWeeks(startDue, i - 1) : addMonths(startDue, i - 1);

    schedule.push({
      installment_number: i,
      due_date: format(dueDate, 'yyyy-MM-dd'),
      principal_due: pDue,
      interest_due: iDue,
      total_due: totalDue,
      remaining_principal: remainingPrincipal,
    });
  }

  return {
    installmentAmount: schedule[0]?.total_due ?? 0,
    totalInterest,
    totalRepaymentAmount,
    periodicRatePercent:
      principalAmount > 0 ? round2((totalInterest / principalAmount) * 100) : 0,
    schedule,
  };
}

export function calculateLoanSchedule(input: LoanCalculationInput): LoanCalculationResult {
  const {
    loanType,
    principalAmount,
    interestRate,
    rateBasis,
    interestMethod,
    duration,
    firstInstallmentDate,
  } = input;

  if (principalAmount <= 0 || duration <= 0 || interestRate < 0) {
    return {
      installmentAmount: 0,
      totalInterest: 0,
      totalRepaymentAmount: 0,
      periodicRatePercent: 0,
      schedule: [],
    };
  }

  const startDue = parseISO(firstInstallmentDate);
  const periodicRate = getPeriodicRate(interestRate, rateBasis, loanType, duration);
  const schedule: CalculatedInstallment[] = [];

  if (interestMethod === 'flat') {
    const totalInterest =
      rateBasis === 'flat_total'
        ? round2(principalAmount * (interestRate / 100))
        : round2(principalAmount * periodicRate * duration);

    const totalRepaymentAmount = round2(principalAmount + totalInterest);
    const basePrincipal = round2(principalAmount / duration);
    const baseInterest = round2(totalInterest / duration);

    let principalAcc = 0;
    let interestAcc = 0;
    let remainingPrincipal = principalAmount;

    for (let i = 1; i <= duration; i++) {
      const isLast = i === duration;
      const pDue = isLast ? round2(principalAmount - principalAcc) : basePrincipal;
      const iDue = isLast ? round2(totalInterest - interestAcc) : baseInterest;
      const totalDue = round2(pDue + iDue);

      principalAcc = round2(principalAcc + pDue);
      interestAcc = round2(interestAcc + iDue);
      remainingPrincipal = round2(Math.max(0, principalAmount - principalAcc));

      const dueDate =
        loanType === 'weekly' ? addWeeks(startDue, i - 1) : addMonths(startDue, i - 1);

      schedule.push({
        installment_number: i,
        due_date: format(dueDate, 'yyyy-MM-dd'),
        principal_due: pDue,
        interest_due: iDue,
        total_due: totalDue,
        remaining_principal: remainingPrincipal,
      });
    }

    return {
      installmentAmount: schedule[0]?.total_due ?? 0,
      totalInterest,
      totalRepaymentAmount,
      periodicRatePercent: round2(periodicRate * 100),
      schedule,
    };
  }

  // Reducing balance (EMI amortization)
  let emi: number;
  if (periodicRate === 0) {
    emi = round2(principalAmount / duration);
  } else {
    const factor = Math.pow(1 + periodicRate, duration);
    emi = round2((principalAmount * periodicRate * factor) / (factor - 1));
  }

  let balance = principalAmount;
  let totalInterest = 0;
  let totalRepaymentAmount = 0;

  for (let i = 1; i <= duration; i++) {
    const isLast = i === duration;
    const iDue = round2(balance * periodicRate);
    const pDue = isLast ? round2(balance) : round2(Math.min(balance, emi - iDue));
    const totalDue = round2(pDue + iDue);

    balance = round2(Math.max(0, balance - pDue));
    totalInterest = round2(totalInterest + iDue);
    totalRepaymentAmount = round2(totalRepaymentAmount + totalDue);

    const dueDate =
      loanType === 'weekly' ? addWeeks(startDue, i - 1) : addMonths(startDue, i - 1);

    schedule.push({
      installment_number: i,
      due_date: format(dueDate, 'yyyy-MM-dd'),
      principal_due: pDue,
      interest_due: iDue,
      total_due: totalDue,
      remaining_principal: balance,
    });
  }

  return {
    installmentAmount: emi,
    totalInterest,
    totalRepaymentAmount,
    periodicRatePercent: round2(periodicRate * 100),
    schedule,
  };
}
