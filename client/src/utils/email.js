// Checks the format only, not that the address exists.
// Keep in sync with EMAIL_PATTERN in server/index.js
const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

export const isValidEmail = (email) =>
  typeof email === "string" && EMAIL_PATTERN.test(email);
