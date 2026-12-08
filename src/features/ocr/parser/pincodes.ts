/**
 * Indian PIN codes are allocated by region: the first three digits identify
 * the postal circle and, for almost all ranges, the state. Ambiguous ranges
 * (e.g. 160 Chandigarh/Punjab, 605 Puducherry/Tamil Nadu) return null.
 */
const RANGES: [number, number, string][] = [
  [110, 110, 'Delhi'],
  [121, 136, 'Haryana'],
  [140, 159, 'Punjab'],
  [171, 177, 'Himachal Pradesh'],
  [180, 193, 'Jammu and Kashmir'],
  [194, 194, 'Ladakh'],
  [246, 249, 'Uttarakhand'],
  [263, 263, 'Uttarakhand'],
  [201, 285, 'Uttar Pradesh'],
  [301, 345, 'Rajasthan'],
  [360, 396, 'Gujarat'],
  [403, 403, 'Goa'],
  [400, 445, 'Maharashtra'],
  [450, 488, 'Madhya Pradesh'],
  [490, 497, 'Chhattisgarh'],
  [500, 509, 'Telangana'],
  [510, 535, 'Andhra Pradesh'],
  [560, 591, 'Karnataka'],
  [600, 604, 'Tamil Nadu'],
  [606, 643, 'Tamil Nadu'],
  [670, 695, 'Kerala'],
  [737, 737, 'Sikkim'],
  [744, 744, 'Andaman and Nicobar Islands'],
  [700, 743, 'West Bengal'],
  [751, 770, 'Odisha'],
  [781, 788, 'Assam'],
  [790, 792, 'Arunachal Pradesh'],
  [793, 794, 'Meghalaya'],
  [795, 795, 'Manipur'],
  [796, 796, 'Mizoram'],
  [797, 798, 'Nagaland'],
  [799, 799, 'Tripura'],
  [814, 816, 'Jharkhand'],
  [822, 835, 'Jharkhand'],
  [800, 855, 'Bihar'],
];

export function stateFromPin(pin: string): string | null {
  if (!/^[1-9]\d{5}$/.test(pin)) return null;
  const prefix = Number(pin.slice(0, 3));
  // Specific ranges are listed before the broad ones they sit inside.
  for (const [from, to, state] of RANGES) if (prefix >= from && prefix <= to) return state;
  return null;
}
