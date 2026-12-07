/** Word lists for fictional small-business names. 30 x 8 x 24 = 5,760 distinct names. */
export const PLACES = [
  'Maple', 'Cedar', 'Willow', 'Juniper', 'Aspen', 'Birch', 'Hazel', 'Linden', 'Poplar', 'Sycamore',
  'Harbor', 'Meadow', 'Prairie', 'Copper', 'Granite', 'Amber', 'Bluebird', 'Foxglove', 'Lantern',
  'Orchard', 'Pebble', 'Quarry', 'River', 'Summit', 'Thistle', 'Valley', 'Windmill', 'Clover',
  'Sparrow', 'Heron',
] as const;

export const LOCATIONS = [
  'Street', 'Avenue', 'Hill', 'Park', 'Point', 'Ridge', 'Crossing', 'Corner',
] as const;

export const TRADES = [
  'Bakery', 'Dental', 'Plumbing', 'Landscaping', 'Studio', 'Cafe', 'Auto Repair', 'Florist',
  'Consulting', 'Fitness', 'Veterinary', 'Roofing', 'Catering', 'Books', 'Cleaners', 'Electric',
  'Pharmacy', 'Printing', 'Cycles', 'Optics', 'Framing', 'Pet Grooming', 'Accounting', 'Brewing',
] as const;

export const SUFFIXES = ['LLC', 'Inc', 'Co'] as const;

/** Values of the standard Account Industry picklist. */
export const INDUSTRIES = [
  'Construction', 'Consulting', 'Education', 'Food & Beverage', 'Healthcare', 'Hospitality',
  'Manufacturing', 'Retail', 'Technology', 'Transportation',
] as const;
