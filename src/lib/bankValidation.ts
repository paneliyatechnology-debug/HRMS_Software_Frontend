export interface BankValidationErrors {
  accountNumber?: string;
  ifsc?: string;
}

/** Keep digits only, up to 18 characters. */
export function sanitizeAccountNumber(value: string): string {
  return String(value || '').replace(/\D/g, '').slice(0, 18);
}

/** Uppercase alphanumeric only (no spaces/special chars), up to 11 characters. */
export function sanitizeIfscCode(value: string): string {
  return String(value || '').toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 11);
}

/**
 * Validate Bank Account Number (9-18 digits, numbers only, required)
 * and IFSC Code (11 chars: 4 letters + '0' + 6 alphanumeric chars, no spaces).
 */
export function validateBankDetails(form: {
  accountNumber: string;
  ifsc: string;
}): BankValidationErrors | null {
  const errors: BankValidationErrors = {};
  const acc = String(form.accountNumber || '');
  const ifsc = String(form.ifsc || '').toUpperCase();

  if (!acc.trim()) {
    errors.accountNumber = 'Bank Account Number is required.';
  } else if (!/^\d+$/.test(acc)) {
    errors.accountNumber = 'Bank Account Number must contain numbers only.';
  } else if (acc.length < 9 || acc.length > 18) {
    errors.accountNumber = 'Bank Account Number must be between 9 and 18 digits.';
  }

  if (!ifsc.trim()) {
    errors.ifsc = 'IFSC Code is required.';
  } else if (/\s/.test(ifsc)) {
    errors.ifsc = 'IFSC Code must not contain spaces.';
  } else if (ifsc.length !== 11) {
    errors.ifsc = 'IFSC Code must be exactly 11 characters.';
  } else if (!/^[A-Z]{4}/.test(ifsc)) {
    errors.ifsc = 'First 4 characters of IFSC Code must be letters (A-Z).';
  } else if (ifsc[4] !== '0') {
    errors.ifsc = '5th character of IFSC Code must be 0.';
  } else if (!/^[A-Z]{4}0[A-Z0-9]{6}$/.test(ifsc)) {
    errors.ifsc = 'Last 6 characters of IFSC Code must be letters or numbers.';
  }

  return Object.keys(errors).length > 0 ? errors : null;
}
