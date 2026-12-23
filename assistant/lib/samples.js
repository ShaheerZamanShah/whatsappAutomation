// Made-up properties, so the page and the assistant can be tried before your own are in.
const p = (ref, type, purpose, area, block, size, unit, price, more = {}) => ({ ref, type, purpose, status: 'available', city: 'Lahore', area, block, size, unit, price, features: [], sample: true, ...more });
export const SAMPLES = [
  p('NQ-104', 'house', 'sale', 'DHA Phase 6', 'Block C', 1, 'kanal', 87500000, { beds: 5, baths: 6, floors: 2, parking: 3, year: 2024, road: 50, features: ['park', 'basement', 'solar', 'servant', 'drawing', 'gas'], landmarks: 'Block C park, Raya Golf Club, Main Boulevard', notes: 'Solar is 10 kW. Two kitchens.' }),
  p('NQ-098', 'house', 'sale', 'DHA Phase 5', 'Block L', 1, 'kanal', 79000000, { status: 'hold', beds: 5, baths: 5, floors: 2, road: 40, features: ['gas', 'drawing'], notes: 'Two kitchens.' }),
  p('NQ-127', 'house', 'sale', 'Wapda Town', 'Block F2', 1, 'kanal', 48500000, { beds: 5, baths: 5, floors: 2, road: 40, features: ['corner', 'garden', 'gas'], landmarks: 'Wapda Town roundabout, Shaukat Khanum Hospital', notes: 'Older house, good for a renovation.' }),
  p('NQ-117', 'house', 'sale', 'Bahria Town', 'Sector C', 10, 'marla', 36500000, { beds: 4, baths: 5, floors: 2, parking: 2, features: ['gated', 'backup', 'drawing'], landmarks: 'Bahria school, Grand Mosque' }),
  p('NQ-121', 'house', 'sale', 'Johar Town', 'Block H3', 5, 'marla', 21500000, { beds: 3, baths: 4, floors: 2, parking: 1, year: 2026, features: ['new', 'gas'], landmarks: 'Expo Centre, Emporium Mall' }),
  p('NQ-122', 'plot', 'sale', 'DHA Phase 9 Town', 'Block B', 5, 'marla', 8800000, { road: 30, possession: 'ready', features: ['level', 'electricity', 'water', 'sewerage', 'balloted'] }),
  p('NQ-109', 'plot', 'sale', 'DHA Phase 7', 'Block U', 1, 'kanal', 23500000, { road: 50, possession: 'ready', features: ['corner', 'electricity', 'water', 'sewerage', 'balloted'], notes: 'Two open sides.' }),
  p('NQ-125', 'plot', 'sale', 'Lake City', 'Sector M-2', 10, 'marla', 12500000, { possession: 'soon', features: ['balloted', 'gated'], landmarks: 'Golf course', notes: 'Possession is expected in about 6 months, not guaranteed.' }),
  p('NQ-112', 'flat', 'rent', 'Gulberg III', 'MM Alam Road', 1180, 'sqft', 165000, { beds: 2, baths: 2, floor: '7', parking: 1, features: ['furnished', 'lift', 'backup', 'ac'], landmarks: 'MM Alam Road restaurants, Liberty Market' }),
  p('NQ-130', 'flat', 'sale', 'Bahria Town', 'Sector E', 650, 'sqft', 9500000, { beds: 1, baths: 1, features: ['lift', 'gated'], notes: 'A tenant is living there now.' }),
  p('NQ-133', 'upper', 'rent', 'DHA Phase 4', 'Block EE', 10, 'marla', 110000, { beds: 3, baths: 3, parking: 1, features: ['separategate', 'separatemeter', 'gas'] }),
  p('NQ-115', 'building', 'sale', 'DHA Phase 6', 'Main Boulevard', 4, 'marla', 115000000, { floors: 4, features: ['mainroad', 'lift'], notes: 'Ground floor is rented to a bakery.' }),
  p('NQ-091', 'farmhouse', 'sale', 'Bedian Road', 'Off DHA Phase 10', 4, 'kanal', 140000000, { beds: 4, baths: 5, floors: 1, features: ['pool', 'garden'], notes: 'Mango orchard.' }),
  p('NQ-076', 'house', 'sale', 'Valencia', 'Block P', 1, 'kanal', 52000000, { status: 'done' })
];
