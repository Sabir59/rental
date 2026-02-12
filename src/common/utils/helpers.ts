export const excludeFields = <T, Key extends keyof T>(
  obj: T,
  keys: Key[],
): Omit<T, Key> => {
  for (const key of keys) {
    delete obj[key];
  }
  return obj;
};

export const generateRandomString = (length: number): string => {
  const chars = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789';
  let result = '';
  for (let i = 0; i < length; i++) {
    result += chars.charAt(Math.floor(Math.random() * chars.length));
  }
  return result;
};