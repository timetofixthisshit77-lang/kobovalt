export const money = (n: number, decimals = 0) =>
  new Intl.NumberFormat("en-UG", {
    minimumFractionDigits: decimals,
    maximumFractionDigits: decimals,
  }).format(n);
export const ugx = (n: number, decimals = 0) => `UGX ${money(n, decimals)}`;
