const RESERVED = ['admin', 'root', 'support'];

export function normalizeUsername(name) {
  if (typeof name !== 'string') throw new TypeError('username must be a string');
  return name.trim().toLowerCase();
}

export function validateSignup(input) {
  const errors = [];
  const username = normalizeUsername(input.username ?? '');
  if (username.length < 3 || username.length > 20) errors.push('username length');
  else if (!/^[a-z0-9_]+$/.test(username)) errors.push('username chars');
  else if (RESERVED.includes(username)) errors.push('username reserved');
  if (!/^[^@\s]+@[^@\s]+\.[^@\s]{2,}$/.test(input.email ?? '')) errors.push('email');
  const pw = input.password ?? '';
  if (pw.length < 8) errors.push('password length');
  else if (!/[0-9]/.test(pw) || !/[A-Za-z]/.test(pw)) errors.push('password mix');
  if (!Number.isInteger(input.age) || input.age < 13 || input.age > 120) errors.push('age');
  return { valid: errors.length === 0, errors };
}
