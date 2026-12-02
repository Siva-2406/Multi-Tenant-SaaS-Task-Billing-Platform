export const PLANS = Object.freeze({
  free: { name: 'Free', price: 0, seats: 3, tasks: 25 },
  pro: { name: 'Pro', price: 19, seats: 10, tasks: 500 },
  business: { name: 'Business', price: 49, seats: 50, tasks: null }
});
export function getPlan(key) { return PLANS[key] || null; }
