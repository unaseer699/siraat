import { hintCategory, inferQuantity } from './expense-category-hints';

describe('hintCategory: the lines from The Vista that ended up wrong or in Miscellaneous', () => {
  it.each([
    ['Bricks 8000', 'BRICKS'],
    ['Chokhat', 'STEEL_WORK'],
    ['Refreshment', 'REFRESHMENT'],
    ['Refreshment Plinth Beam level', 'REFRESHMENT'],
    ['Shuttering labour Grey Structure first floor', 'SHUTTERING'],
    ['Shuttering and Beam Filing labour Grey Structure first floor', 'SHUTTERING'],
    ['Labour Mason Grey Structure', 'MASON_LABOUR'],
    ['Masonry Grey Structure labour Chunai', 'MASON_LABOUR'],
    ['Mason Work - Bricks and Soil level after back filling', 'MASON_LABOUR'],
    ['Contractor Labour paid to Arif', 'GENERAL_CONTRACTOR'],
    ['Excavation - 4ft', 'EXCAVATION'],
    ['Electricity Meter', 'PRE_CONSTRUCTION'],
    ['Water Boring (200 Feet)', 'PRE_CONSTRUCTION'],
    ['Gas connection fee', 'PRE_CONSTRUCTION'],
    ['Electrician wiring labour', 'ELECTRICIAN'],
    ['transfer fee', 'LAND_TRANSFER'],
    ['236-K tax', 'LAND_TRANSFER'],
    ['Vetting fee for my map', 'PRE_CONSTRUCTION'],
    ['RDA Map approval fees', 'PRE_CONSTRUCTION'],
    ['Non-utilization charges', 'PRE_CONSTRUCTION'],
    ['Steel 3 Ton', 'STEEL_MATERIAL'],
    ['Sand 600 cft', 'SAND_CRUSH'],
    ['Crush 600 cft', 'SAND_CRUSH'],
    ['Cement 50 bags', 'CEMENT'],
  ])('%s -> %s', (text, category) => {
    expect(hintCategory(text)?.category).toBe(category);
  });

  it('a labour word on a material makes it labour, not the material', () => {
    expect(hintCategory('Cement labour')).toEqual({ category: 'MASON_LABOUR', kind: 'LABOUR' });
    expect(hintCategory('Bricks 8000')).toEqual({ category: 'BRICKS', kind: 'MATERIAL' });
  });

  it('returns null when nothing is recognisable', () => {
    expect(hintCategory('Miscellaneous payment')).toBeNull();
    expect(hintCategory('Gera 5 Trolleys')?.category).toBe('MASON_GREY_STRUCTURE');
  });
});

describe('inferQuantity', () => {
  it('reads a brick count as pieces', () => {
    expect(inferQuantity('Bricks 8000')).toEqual({ quantity: 8000, unit: 'pcs' });
    expect(inferQuantity('8,000 bricks')).toEqual({ quantity: 8000, unit: 'pcs' });
    expect(inferQuantity('50k bricks')).toEqual({ quantity: 50000, unit: 'pcs' });
  });
  it('reads a count with a unit word', () => {
    expect(inferQuantity('Cement 50 bags')).toEqual({ quantity: 50, unit: 'bags' });
    expect(inferQuantity('Sand 600 cft')).toEqual({ quantity: 600, unit: 'cft' });
    expect(inferQuantity('Steel 3 Ton')).toEqual({ quantity: 3, unit: 'ton' });
  });
  it('invents nothing', () => {
    expect(inferQuantity('Cement')).toBeNull();
    expect(inferQuantity('Refreshment Lunch')).toBeNull();
    expect(inferQuantity('Brick mason labour 8000')).toBeNull();
  });
});
