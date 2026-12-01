// Items accepted in the daily market-rate message. `ref_cost` is what the
// founder's finished 25 x 50 house (2,700 sq ft) paid for that item, and is
// the weight the forecast uses to reprice its group. `ref_rate` is the unit
// rate paid there where known; items without one take their first quote as the
// baseline (editable on the Daily Rates page).
export type RateUnit = 'bag' | 'pc' | 'cft' | 'kg' | 'sqft' | 'rft' | 'roll' | 'set' | 'lot';
export type RateGroup = 'STRUCTURE' | 'SERVICES' | 'FINISHING' | 'SITE_OTHER';

// How often a rate needs a fresh quote, and which build stage buys the item.
// DAILY items move often (the five structure materials); everything else is
// confirmed weekly. GREY = up to the roof slab, brickwork, plaster and rough-in
// work; FINISHING = everything bought after that.
export type RateCadence = 'DAILY' | 'WEEKLY';
export type RateStage = 'GREY' | 'FINISHING';

export interface MarketRateItem {
  key: string;
  // Items quoted as material and labour separately that also have a reference
  // price for the finished, fitted item: the labour line that completes it, and
  // the name of the combined price. Forecast and BOQ price these as
  // material + labour (see market-rate-combine.ts).
  // Unit this item is quoted in when it differs from the stored unit. Tiles are
  // sold per square metre and steel per ton; the rate is stored per sq ft / per kg
  // (converted on save).
  quoteUnit?: 'sqm' | 'ton';
  labourKey?: string;
  fullLabel?: string;
  cadence: RateCadence;
  stage: RateStage;
  label: string;
  group: RateGroup;
  unit: RateUnit;
  aliases: string[];
  ref_cost: number;
  ref_rate: number | null;
  // Optional typo guard for items with a known range.
  min?: number;
  max?: number;
}

type RawItem = Omit<MarketRateItem, 'cadence' | 'stage'>;

const RAW_ITEMS: RawItem[] = [
  // STRUCTURE
  { key: 'CEMENT', label: 'Cement', group: 'STRUCTURE', unit: 'bag', aliases: ['cement'], ref_cost: 857_450, ref_rate: 1299, min: 500, max: 5000 },
  { key: 'BRICKS', label: 'Bricks', group: 'STRUCTURE', unit: 'pc', aliases: ['brick', 'bricks', 'eent', 'int'], ref_cost: 1_014_800, ref_rate: 21.27, min: 5, max: 100 },
  { key: 'SAND', label: 'Sand', group: 'STRUCTURE', unit: 'cft', aliases: ['sand', 'ravi sand', 'chenab sand', 'reti', 'raiti'], ref_cost: 337_000, ref_rate: 74.1, min: 20, max: 300 },
  { key: 'CRUSH', label: 'Crush', group: 'STRUCTURE', unit: 'cft', aliases: ['crush', 'crushed', 'bajri', 'crush stone'], ref_cost: 223_500, ref_rate: 93.1, min: 30, max: 400 },
  { key: 'STEEL', quoteUnit: 'ton', label: 'Steel', group: 'STRUCTURE', unit: 'kg', aliases: ['steel', 'sariya', 'saria', 'sia', 'rebar', 'sootar', 'grade 60 steel', 'grade 40 steel'], ref_cost: 1_016_575, ref_rate: 216.3, min: 100, max: 600 },
  { key: 'MASON_LABOUR', label: 'Mason labour', group: 'STRUCTURE', unit: 'sqft', aliases: ['mason labour', 'mason labor', 'mistri labour', 'mason', 'structure labour', 'labour structure', 'labour mason'], ref_cost: 971_300, ref_rate: null },
  { key: 'PARAPET_LABOUR', label: 'Boundary / parapet labour', group: 'STRUCTURE', unit: 'rft', aliases: ['parapet', 'parapet labour', 'boundary parapet', 'boundary wall parapet roof boundary', 'roof boundary', 'boundary parapet roof boundary', 'parapet roof boundary'], ref_cost: 48_300, ref_rate: null },
  { key: 'FRONT_DESIGN', label: 'Front design plaster', group: 'STRUCTURE', unit: 'lot', aliases: ['front design', 'front design plaster', 'front elevation design', 'plaster design', 'front design elevation'], ref_cost: 30_000, ref_rate: 30_000 },
  // SERVICES
  { key: 'ELECTRIC_LABOUR', label: 'Electrician labour', group: 'SERVICES', unit: 'sqft', aliases: ['electric labour', 'electrician labour', 'electrical labour', 'wiring labour', 'electric labor', 'labour wiring', 'labour electric'], ref_cost: 80_000, ref_rate: null },
  { key: 'WIRE_7_29', label: 'Wire 7/29', group: 'SERVICES', unit: 'roll', aliases: ['wire 7 29', 'wire 7/29', 'wiring 7 29', 'cable 7 29', 'wire 7 29 roll'], ref_cost: 97_972, ref_rate: null },
  { key: 'WIRE_3_29', label: 'Wire 3/29', group: 'SERVICES', unit: 'roll', aliases: ['wire 3 29', 'wire 3/29', 'wiring 3 29', 'cable 3 29', 'wire 3 29 roll'], ref_cost: 97_972, ref_rate: null },
  { key: 'PLUMBING_LABOUR', label: 'Plumber labour', group: 'SERVICES', unit: 'sqft', aliases: ['plumbing labour', 'plumber labour', 'plumbing labor', 'labour plumbing', 'labour plumber'], ref_cost: 110_000, ref_rate: null },
  { key: 'PLUMBING_PIPES', label: 'Plumbing pipes & fittings', group: 'SERVICES', unit: 'rft', aliases: ['plumbing pipes', 'pipes', 'pipe', 'plumbing material', 'plumbing pipes fittings', 'pipes fittings'], ref_cost: 216_000, ref_rate: null },
  { key: 'SANITARY', label: 'Sanitary ware', group: 'SERVICES', unit: 'set', aliases: ['sanitary', 'sanitary ware', 'sanitary set', 'bathroom fittings', 'commode set'], ref_cost: 589_500, ref_rate: null },
  // Priced per sq ft of covered area for the public BOQ estimate only (ref_cost 0: the forecast already prices these works through the items above).
  { key: 'ELECTRICAL_ROUGH_IN', label: 'Electrical rough-in', group: 'SERVICES', unit: 'sqft', aliases: ['electrical rough in', 'electric rough in', 'electrical roughin', 'electrical rough'], ref_cost: 0, ref_rate: 166.89 },
  { key: 'PLUMBING_ROUGH_IN', label: 'Plumbing rough-in', group: 'SERVICES', unit: 'sqft', aliases: ['plumbing rough in', 'plumbing roughin', 'plumbing rough'], ref_cost: 0, ref_rate: 143.42 },
  { key: 'FALSE_CEILING', labourKey: 'FALSE_CEILING_LABOUR', fullLabel: 'False ceiling (material + labour)', label: 'False ceiling (material only)', group: 'SERVICES', unit: 'sqft', aliases: ['false ceiling', 'ceiling', 'gypsum ceiling'], ref_cost: 245_000, ref_rate: null },
  { key: 'FALSE_CEILING_LABOUR', label: 'False ceiling labour', group: 'SERVICES', unit: 'sqft', aliases: ['false ceiling labour', 'ceiling labour', 'false ceiling fitting', 'gypsum ceiling labour'], ref_cost: 0, ref_rate: null },
  // FINISHING
  { key: 'TILES', quoteUnit: 'sqm', label: 'Tiles (floor & wall, material only)', group: 'FINISHING', unit: 'sqft', aliases: ['tiles', 'tile', 'floor tiles', 'tiles material', 'tiles floor wall', 'wall tiles'], ref_cost: 694_750, ref_rate: null },
  { key: 'CHIPS', label: 'Chips / mosaic (material only)', group: 'FINISHING', unit: 'sqft', aliases: ['chips', 'chip', 'mosaic', 'chips flooring'], ref_cost: 106_815, ref_rate: null },
  { key: 'CHIPS_LABOUR', label: 'Chips / mosaic labour', group: 'FINISHING', unit: 'sqft', aliases: ['chips labour', 'chip labour', 'mosaic labour', 'chips labor', 'labour chips'], ref_cost: 0, ref_rate: null },
  { key: 'TILE_LABOUR', label: 'Tile labour (floor & wall)', group: 'FINISHING', unit: 'sqft', aliases: ['tile labour', 'tiles labour floor wall', 'tiles labour', 'tile labor', 'tiling labour', 'labour tiles', 'labour tile'], ref_cost: 252_000, ref_rate: null },
  { key: 'ELEVATION_TILES', quoteUnit: 'sqm', label: 'Elevation tiles (material only)', group: 'FINISHING', unit: 'sqft', aliases: ['elevation tiles', 'elevation tile', 'elevation tiles material', 'front elevation tiles', 'facade tiles', 'front tiles'], ref_cost: 0, ref_rate: null },
  { key: 'ELEVATION_TILE_LABOUR', label: 'Elevation tile labour', group: 'FINISHING', unit: 'sqft', aliases: ['elevation tile labour', 'elevation tiles labour', 'elevation labour', 'elevation tile labor', 'front elevation labour', 'facade tile labour'], ref_cost: 0, ref_rate: null },
  { key: 'MARBLE', label: 'Marble / granite (material only)', group: 'FINISHING', unit: 'sqft', aliases: ['marble', 'granite', 'marble granite'], ref_cost: 192_000, ref_rate: null },
  { key: 'MARBLE_LABOUR', label: 'Marble / granite labour', group: 'FINISHING', unit: 'sqft', aliases: ['marble labour', 'granite labour', 'marble labor', 'marble fixing', 'marble fixing labour', 'labour marble'], ref_cost: 0, ref_rate: null },
  { key: 'WOOD', label: 'Wood (material only)', group: 'FINISHING', unit: 'cft', aliases: ['wood', 'timber', 'kikar', 'deodar', 'lakri'], ref_cost: 546_200, ref_rate: null },
  { key: 'DOORS', labourKey: 'DOOR_FITTING_LABOUR', fullLabel: 'Doors (material + labour)', label: 'Doors (material only)', group: 'FINISHING', unit: 'pc', aliases: ['door', 'doors'], ref_cost: 245_000, ref_rate: 15_000 },
  { key: 'DOOR_FITTING_LABOUR', label: 'Door fitting labour', group: 'FINISHING', unit: 'pc', aliases: ['door fitting labour', 'door fitting', 'door labour', 'doors labour', 'door fixing', 'door fixing labour'], ref_cost: 0, ref_rate: null },
  { key: 'SOIL_TEST', label: 'Soil test (per hole, 20 ft, with report)', group: 'SITE_OTHER', unit: 'lot', aliases: ['soil test', 'soil testing', 'soil test per hole'], ref_cost: 0, ref_rate: 9_000 },
  { key: 'WATER_BORING', label: 'Water boring (per ft)', group: 'SITE_OTHER', unit: 'rft', aliases: ['water boring', 'boring', 'tube well boring', 'boring per ft'], ref_cost: 0, ref_rate: 700 },
  { key: 'DOOR_HANDLE', label: 'Door handle (room door)', group: 'FINISHING', unit: 'pc', aliases: ['door handle', 'door handles', 'room door handle', 'handle'], ref_cost: 0, ref_rate: 1_300 },
  { key: 'MAIN_DOOR_HANDLE', label: 'Main door handle / lock', group: 'FINISHING', unit: 'pc', aliases: ['main door handle', 'main door handles', 'main door lock', 'main handle'], ref_cost: 0, ref_rate: 3_625 },
  { key: 'CARPENTER_LABOUR', label: 'Carpenter labour (wood work)', group: 'FINISHING', unit: 'sqft', aliases: ['carpenter labour', 'carpenter labor', 'wood labour', 'labour carpenter'], ref_cost: 130_000, ref_rate: null },
  { key: 'ALUMINIUM_WINDOWS', labourKey: 'ALUMINIUM_WINDOWS_LABOUR', fullLabel: 'Aluminium windows (material + labour)', label: 'Aluminium windows (material only)', group: 'FINISHING', unit: 'sqft', aliases: ['aluminium windows', 'aluminum windows', 'aluminium', 'aluminum', 'windows', 'window'], ref_cost: 462_000, ref_rate: 1_000 },
  { key: 'ALUMINIUM_WINDOWS_LABOUR', label: 'Aluminium windows labour (fabrication & fitting)', group: 'FINISHING', unit: 'sqft', aliases: ['aluminium windows labour', 'aluminium window labour', 'aluminum windows labour', 'window labour', 'windows labour', 'aluminium labour', 'window fitting labour'], ref_cost: 0, ref_rate: null },
  { key: 'GATE', labourKey: 'GATE_LABOUR', fullLabel: 'Gate (material + labour)', label: 'Gate (material only)', group: 'FINISHING', unit: 'lot', aliases: ['gate', 'main gate', 'iron gate', 'steel gate'], ref_cost: 97_250, ref_rate: 97_250 },
  { key: 'GATE_LABOUR', label: 'Gate labour (fabrication & fitting)', group: 'FINISHING', unit: 'lot', aliases: ['gate labour', 'gate fabrication', 'gate fitting labour', 'main gate labour'], ref_cost: 0, ref_rate: null },
  { key: 'STAIR_RAILING', labourKey: 'STAIR_RAILING_LABOUR', fullLabel: 'Stair railing (material + labour)', label: 'Stair railing (material only)', group: 'FINISHING', unit: 'lot', aliases: ['stair railing', 'stair grill', 'stairs railing', 'stair rail', 'stairs grill'], ref_cost: 60_000, ref_rate: 60_000 },
  { key: 'STAIR_RAILING_LABOUR', label: 'Stair railing labour', group: 'FINISHING', unit: 'lot', aliases: ['stair railing labour', 'stair grill labour', 'stairs railing labour', 'railing labour'], ref_cost: 0, ref_rate: null },
  { key: 'WINDOW_GRILLS', labourKey: 'WINDOW_GRILLS_LABOUR', fullLabel: 'Window iron grills (material + labour)', label: 'Window iron grills, 5 windows (material only)', group: 'FINISHING', unit: 'lot', aliases: ['window grills', 'window grill', 'windows iron grill', 'iron grill', 'grill windows', '5 windows iron grill', 'window iron grills', 'window iron grills 5 windows'], ref_cost: 90_000, ref_rate: 90_000 },
  { key: 'WINDOW_GRILLS_LABOUR', label: 'Window iron grills labour', group: 'FINISHING', unit: 'lot', aliases: ['window grills labour', 'window grill labour', 'iron grill labour', 'grills labour', 'window iron grills labour'], ref_cost: 0, ref_rate: null },
  { key: 'STEEL_WORK', label: 'Steel work, other (chokhats, back grill)', group: 'FINISHING', unit: 'kg', aliases: ['steel work', 'iron work', 'welding', 'chokhat', 'chokhats', 'steel work other'], ref_cost: 157_152, ref_rate: null },
  { key: 'PAINT_LABOUR', label: 'Paint labour', group: 'FINISHING', unit: 'sqft', aliases: ['paint labour', 'painter labour', 'paint labor', 'labour paint', 'labour painter'], ref_cost: 150_000, ref_rate: null },
  { key: 'PAINT_MATERIAL', label: 'Paint material', group: 'FINISHING', unit: 'sqft', aliases: ['paint material', 'paint', 'paints', 'emulsion', 'paint materials'], ref_cost: 138_000, ref_rate: 51.11 },
  // SITE
  { key: 'BOUNDARY_WALL', label: 'Boundary wall', group: 'SITE_OTHER', unit: 'rft', aliases: ['boundary wall', 'boundary', 'boundary wall rate'], ref_cost: 0, ref_rate: null },
  // ADDED Dec 2026 so no cost line of a real project is left without a rate. ref_cost 0
  // keeps the cost forecast exactly as it was: these only show today's price and
  // price the BOQ (excavation); they carry no weight in the group price factor.
  { key: 'EXCAVATION', label: 'Excavation (khudai)', group: 'STRUCTURE', unit: 'cft', aliases: ['excavation', 'khudai', 'digging', 'excavation rate'], ref_cost: 0, ref_rate: null },
  { key: 'STEEL_FIXING_LABOUR', label: 'Steel fixing labour', group: 'STRUCTURE', unit: 'kg', aliases: ['steel fixing', 'steel fixing labour', 'bar bending', 'bar bending labour', 'sariya labour', 'steel fixer'], ref_cost: 0, ref_rate: null },
  { key: 'SHUTTERING_LABOUR', label: 'Shuttering labour', group: 'STRUCTURE', unit: 'sqft', aliases: ['shuttering', 'shuttering labour', 'centering', 'centring', 'formwork'], ref_cost: 0, ref_rate: null },
  { key: 'WATERPROOFING', label: 'Roof waterproofing', group: 'STRUCTURE', unit: 'sqft', aliases: ['waterproofing', 'roof waterproofing', 'water proofing', 'bitumen', 'roof insulation'], ref_cost: 0, ref_rate: null },
  { key: 'ANTI_TERMITE', label: 'Anti-termite treatment', group: 'STRUCTURE', unit: 'sqft', aliases: ['anti termite', 'antitermite', 'termite treatment', 'termite proofing', 'anti termite treatment'], ref_cost: 0, ref_rate: null },
  { key: 'WATER_TANK', label: 'Water tank (per tank)', group: 'SERVICES', unit: 'lot', aliases: ['water tank', 'overhead tank', 'underground tank', 'tank'], ref_cost: 0, ref_rate: null },
  { key: 'TILE_ADHESIVE', label: 'Tile adhesive', group: 'FINISHING', unit: 'bag', aliases: ['tile adhesive', 'tiles adhesive', 'tile fix', 'tile glue', 'adhesive'], ref_cost: 0, ref_rate: null },
  { key: 'SWITCHES_SOCKETS', label: 'Switches & sockets (whole house)', group: 'SERVICES', unit: 'lot', aliases: ['switches', 'switches sockets', 'switch socket', 'sockets', 'electric fittings', 'electrical fittings'], ref_cost: 0, ref_rate: null },
  { key: 'LIGHTS_FANS', label: 'Lights & fans (whole house)', group: 'SERVICES', unit: 'lot', aliases: ['lights', 'lights fans', 'lights and fans', 'lighting', 'fans', 'light fittings'], ref_cost: 0, ref_rate: null },
  { key: 'KITCHEN_CABINETS', label: 'Kitchen cabinets (material only)', group: 'FINISHING', unit: 'rft', aliases: ['kitchen cabinets', 'kitchen cabinet', 'kitchen woodwork', 'kitchen work', 'kitchen'], ref_cost: 0, ref_rate: null },
  { key: 'KITCHEN_CABINETS_LABOUR', label: 'Kitchen cabinets labour', group: 'FINISHING', unit: 'rft', aliases: ['kitchen cabinets labour', 'kitchen cabinet labour', 'kitchen labour', 'kitchen work labour'], ref_cost: 0, ref_rate: null },
  { key: 'WARDROBES', label: 'Wardrobes / cupboards (material only)', group: 'FINISHING', unit: 'sqft', aliases: ['wardrobes', 'wardrobe', 'cupboards', 'cupboard', 'almari'], ref_cost: 0, ref_rate: null },
  { key: 'WARDROBES_LABOUR', label: 'Wardrobes / cupboards labour', group: 'FINISHING', unit: 'sqft', aliases: ['wardrobes labour', 'wardrobe labour', 'cupboards labour', 'cupboard labour', 'almari labour'], ref_cost: 0, ref_rate: null },
  { key: 'GLASS', label: 'Glass (doors, partitions)', group: 'FINISHING', unit: 'sqft', aliases: ['glass', 'glass work', 'glazing', 'shisha'], ref_cost: 0, ref_rate: null },
  { key: 'WOOD_POLISH_LABOUR', label: 'Wood polish labour', group: 'FINISHING', unit: 'sqft', aliases: ['wood polish', 'wood polish labour', 'polish labour', 'polish'], ref_cost: 0, ref_rate: null },
  // Labour for items that used to be one combined line. Always priced separately from the material.
  // Material and labour are always separate lines. Elevation (front facade) tile is its own pair because
  // both its tile price and its fixing labour differ from floor and wall tile.
];

// Cadence and stage for every item. A missing entry is a startup error (see the
// check below) so a new item can never silently fall out of the templates.
const PLAN: Record<string, { cadence: RateCadence; stage: RateStage }> = {
  CEMENT: { cadence: 'DAILY', stage: 'GREY' },
  BRICKS: { cadence: 'DAILY', stage: 'GREY' },
  SAND: { cadence: 'DAILY', stage: 'GREY' },
  CRUSH: { cadence: 'DAILY', stage: 'GREY' },
  STEEL: { cadence: 'DAILY', stage: 'GREY' },
  MASON_LABOUR: { cadence: 'WEEKLY', stage: 'GREY' },
  PARAPET_LABOUR: { cadence: 'WEEKLY', stage: 'GREY' },
  FRONT_DESIGN: { cadence: 'WEEKLY', stage: 'GREY' },
  EXCAVATION: { cadence: 'WEEKLY', stage: 'GREY' },
  STEEL_FIXING_LABOUR: { cadence: 'WEEKLY', stage: 'GREY' },
  SHUTTERING_LABOUR: { cadence: 'WEEKLY', stage: 'GREY' },
  WATERPROOFING: { cadence: 'WEEKLY', stage: 'GREY' },
  ANTI_TERMITE: { cadence: 'WEEKLY', stage: 'GREY' },
  ELECTRICAL_ROUGH_IN: { cadence: 'WEEKLY', stage: 'GREY' },
  PLUMBING_ROUGH_IN: { cadence: 'WEEKLY', stage: 'GREY' },
  ELECTRIC_LABOUR: { cadence: 'WEEKLY', stage: 'GREY' },
  PLUMBING_LABOUR: { cadence: 'WEEKLY', stage: 'GREY' },
  PLUMBING_PIPES: { cadence: 'WEEKLY', stage: 'GREY' },
  WATER_TANK: { cadence: 'WEEKLY', stage: 'GREY' },
  SOIL_TEST: { cadence: 'WEEKLY', stage: 'GREY' },
  WATER_BORING: { cadence: 'WEEKLY', stage: 'GREY' },
  BOUNDARY_WALL: { cadence: 'WEEKLY', stage: 'GREY' },
  WIRE_7_29: { cadence: 'WEEKLY', stage: 'FINISHING' },
  WIRE_3_29: { cadence: 'WEEKLY', stage: 'FINISHING' },
  SANITARY: { cadence: 'WEEKLY', stage: 'FINISHING' },
  FALSE_CEILING: { cadence: 'WEEKLY', stage: 'FINISHING' },
  SWITCHES_SOCKETS: { cadence: 'WEEKLY', stage: 'FINISHING' },
  LIGHTS_FANS: { cadence: 'WEEKLY', stage: 'FINISHING' },
  TILES: { cadence: 'WEEKLY', stage: 'FINISHING' },
  CHIPS: { cadence: 'WEEKLY', stage: 'FINISHING' },
  TILE_LABOUR: { cadence: 'WEEKLY', stage: 'FINISHING' },
  TILE_ADHESIVE: { cadence: 'WEEKLY', stage: 'FINISHING' },
  DOOR_FITTING_LABOUR: { cadence: 'WEEKLY', stage: 'FINISHING' },
  ALUMINIUM_WINDOWS_LABOUR: { cadence: 'WEEKLY', stage: 'FINISHING' },
  GATE_LABOUR: { cadence: 'WEEKLY', stage: 'FINISHING' },
  STAIR_RAILING_LABOUR: { cadence: 'WEEKLY', stage: 'FINISHING' },
  WINDOW_GRILLS_LABOUR: { cadence: 'WEEKLY', stage: 'FINISHING' },
  FALSE_CEILING_LABOUR: { cadence: 'WEEKLY', stage: 'FINISHING' },
  KITCHEN_CABINETS_LABOUR: { cadence: 'WEEKLY', stage: 'FINISHING' },
  WARDROBES_LABOUR: { cadence: 'WEEKLY', stage: 'FINISHING' },
  ELEVATION_TILES: { cadence: 'WEEKLY', stage: 'FINISHING' },
  ELEVATION_TILE_LABOUR: { cadence: 'WEEKLY', stage: 'FINISHING' },
  CHIPS_LABOUR: { cadence: 'WEEKLY', stage: 'FINISHING' },
  MARBLE_LABOUR: { cadence: 'WEEKLY', stage: 'FINISHING' },
  MARBLE: { cadence: 'WEEKLY', stage: 'FINISHING' },
  WOOD: { cadence: 'WEEKLY', stage: 'FINISHING' },
  DOORS: { cadence: 'WEEKLY', stage: 'FINISHING' },
  DOOR_HANDLE: { cadence: 'WEEKLY', stage: 'FINISHING' },
  MAIN_DOOR_HANDLE: { cadence: 'WEEKLY', stage: 'FINISHING' },
  CARPENTER_LABOUR: { cadence: 'WEEKLY', stage: 'FINISHING' },
  WOOD_POLISH_LABOUR: { cadence: 'WEEKLY', stage: 'FINISHING' },
  KITCHEN_CABINETS: { cadence: 'WEEKLY', stage: 'FINISHING' },
  WARDROBES: { cadence: 'WEEKLY', stage: 'FINISHING' },
  ALUMINIUM_WINDOWS: { cadence: 'WEEKLY', stage: 'FINISHING' },
  GLASS: { cadence: 'WEEKLY', stage: 'FINISHING' },
  GATE: { cadence: 'WEEKLY', stage: 'FINISHING' },
  STAIR_RAILING: { cadence: 'WEEKLY', stage: 'FINISHING' },
  WINDOW_GRILLS: { cadence: 'WEEKLY', stage: 'FINISHING' },
  STEEL_WORK: { cadence: 'WEEKLY', stage: 'FINISHING' },
  PAINT_LABOUR: { cadence: 'WEEKLY', stage: 'FINISHING' },
  PAINT_MATERIAL: { cadence: 'WEEKLY', stage: 'FINISHING' },
};

export const MARKET_RATE_ITEMS: MarketRateItem[] = RAW_ITEMS.map((i) => {
  const plan = PLAN[i.key];
  if (!plan) throw new Error(`Market rate item ${i.key} has no cadence/stage in PLAN`);
  return { ...i, ...plan };
});

export const RATE_GROUP_LABELS: Record<RateGroup, string> = {
  STRUCTURE: 'Structure',
  SERVICES: 'Services',
  FINISHING: 'Finishing',
  SITE_OTHER: 'Site & other',
};

// 'sqm' is a square metre; 'meter' is ambiguous and read as a square metre for
// area items (tiles) or a running metre for length items.
export type ParsedUnit = RateUnit | 'ton' | 'sqm' | 'meter';
export const SQFT_PER_SQM = 10.7639;
export const FT_PER_METRE = 3.28084;
export const UNIT_WORDS: Record<string, ParsedUnit> = {
  bag: 'bag', bags: 'bag',
  pc: 'pc', pcs: 'pc', piece: 'pc', pieces: 'pc', each: 'pc', no: 'pc', nos: 'pc', door: 'pc',
  cft: 'cft', cuft: 'cft', cubicft: 'cft',
  kg: 'kg', kgs: 'kg',
  ton: 'ton', tons: 'ton', tonne: 'ton', mt: 'ton',
  sqft: 'sqft', sft: 'sqft', sf: 'sqft', sq: 'sqft', sqfeet: 'sqft', squarefoot: 'sqft', squarefeet: 'sqft',
  rft: 'rft', rf: 'rft', ft: 'rft', runningft: 'rft', runningfoot: 'rft', rfeet: 'rft',
  roll: 'roll', rolls: 'roll',
  set: 'set', sets: 'set',
  sqm: 'sqm', sqmt: 'sqm', sqmtr: 'sqm', sqmeter: 'sqm', sqmeters: 'sqm', sqmetre: 'sqm', squaremeter: 'sqm', squaremeters: 'sqm', squaremetre: 'sqm',
  meter: 'meter', meters: 'meter', metre: 'meter', metres: 'meter', mtr: 'meter', mtrs: 'meter',
  lot: 'lot', hole: 'lot', holes: 'lot', lumpsum: 'lot', lump: 'lot', ls: 'lot', lumpsump: 'lot',
};

export function normaliseUnit(raw: string): ParsedUnit | null {
  const k = raw.toLowerCase().replace(/[^a-z]/g, '');
  return UNIT_WORDS[k] ?? null;
}

export function findMarketRateItem(name: string): MarketRateItem | null {
  const n = name.toLowerCase().replace(/[^a-z0-9 ]/g, ' ').replace(/\s+/g, ' ').trim();
  if (!n) return null;
  return (
    MARKET_RATE_ITEMS.find((i) => i.aliases.includes(n) || i.label.toLowerCase().replace(/[^a-z0-9 ]/g, ' ').replace(/\s+/g, ' ').trim() === n) ??
    MARKET_RATE_ITEMS.find((i) => i.aliases.some((a) => n.startsWith(`${a} `) || n.endsWith(` ${a}`))) ??
    null
  );
}

const TEMPLATE_UNIT: Record<RateUnit, string> = { bag: 'bag', pc: 'pc', cft: 'cft', kg: 'kg', sqft: 'sqft', rft: 'rft', roll: 'roll', set: 'set', lot: 'lumpsum' };

function templateLines(items: MarketRateItem[]): string[] {
  const lines: string[] = [];
  for (const g of ['STRUCTURE', 'SERVICES', 'FINISHING', 'SITE_OTHER'] as RateGroup[]) {
    const inGroup = items.filter((x) => x.group === g);
    if (inGroup.length === 0) continue;
    lines.push('', `${RATE_GROUP_LABELS[g].toUpperCase()}`);
    for (const i of inGroup) lines.push(`${i.label}: ___ /${i.quoteUnit === 'sqm' ? 'meter' : i.quoteUnit ?? TEMPLATE_UNIT[i.unit]}`);
  }
  return lines;
}

export type RateTemplateKind = 'ALL' | 'DAILY' | 'WEEKLY_GREY' | 'WEEKLY_FINISHING';

const TEMPLATE_HEADING: Record<RateTemplateKind, string> = {
  ALL: 'Market Rates',
  DAILY: 'Daily Rates',
  WEEKLY_GREY: 'Weekly Rates - Grey Structure',
  WEEKLY_FINISHING: 'Weekly Rates - Finishing',
};

export function itemsForTemplate(kind: RateTemplateKind): MarketRateItem[] {
  switch (kind) {
    case 'DAILY':
      return MARKET_RATE_ITEMS.filter((i) => i.cadence === 'DAILY');
    case 'WEEKLY_GREY':
      return MARKET_RATE_ITEMS.filter((i) => i.cadence === 'WEEKLY' && i.stage === 'GREY');
    case 'WEEKLY_FINISHING':
      return MARKET_RATE_ITEMS.filter((i) => i.cadence === 'WEEKLY' && i.stage === 'FINISHING');
    default:
      return MARKET_RATE_ITEMS;
  }
}

export function buildTemplate(kind: RateTemplateKind = 'ALL'): string {
  return [TEMPLATE_HEADING[kind], 'Date: DD-MM-YYYY', ...templateLines(itemsForTemplate(kind))].join('\n');
}

export const MARKET_RATE_TEMPLATE = buildTemplate('ALL');
export const RATE_TEMPLATES: Record<RateTemplateKind, string> = {
  ALL: MARKET_RATE_TEMPLATE,
  DAILY: buildTemplate('DAILY'),
  WEEKLY_GREY: buildTemplate('WEEKLY_GREY'),
  WEEKLY_FINISHING: buildTemplate('WEEKLY_FINISHING'),
};

// ─── FRESHNESS ───────────────────────────────────────────────────────────────
// A rate is CURRENT while it is no older than one cadence period, DUE for a
// couple of days after that, and OVERDUE (stale) beyond it. Daily items allow
// one day of grace (no quote on a Sunday or holiday is normal); weekly items
// allow the week plus three days.
export type RateStatus = 'CURRENT' | 'DUE' | 'OVERDUE' | 'MISSING';
const CURRENT_UP_TO_DAYS: Record<RateCadence, number> = { DAILY: 1, WEEKLY: 7 };
export const STALE_AFTER_DAYS: Record<RateCadence, number> = { DAILY: 3, WEEKLY: 10 };

export function rateStatus(cadence: RateCadence, ageDays: number | null): RateStatus {
  if (ageDays === null) return 'MISSING';
  if (ageDays <= CURRENT_UP_TO_DAYS[cadence]) return 'CURRENT';
  return ageDays > STALE_AFTER_DAYS[cadence] ? 'OVERDUE' : 'DUE';
}

export function staleDaysFor(key: string): number {
  const item = MARKET_RATE_ITEMS.find((i) => i.key === key);
  return STALE_AFTER_DAYS[item?.cadence ?? 'WEEKLY'];
}

export interface DueItem {
  key: string;
  label: string;
  cadence: RateCadence;
  stage: RateStage;
  status: Exclude<RateStatus, 'CURRENT'>;
  age_days: number | null;
}

// Every tracked item whose rate is not CURRENT, given the current rates
// (anything with no quote at all is MISSING).
export function dueItems(current: { key: string; age_days: number }[]): DueItem[] {
  const age = new Map(current.map((c) => [c.key, c.age_days]));
  const out: DueItem[] = [];
  for (const i of MARKET_RATE_ITEMS) {
    const status = rateStatus(i.cadence, age.has(i.key) ? age.get(i.key)! : null);
    if (status === 'CURRENT') continue;
    out.push({ key: i.key, label: i.label, cadence: i.cadence, stage: i.stage, status, age_days: age.has(i.key) ? age.get(i.key)! : null });
  }
  return out;
}

function dueText(d: DueItem): string {
  if (d.status === 'MISSING') return `${d.label} (no rate yet)`;
  return `${d.label} (${d.age_days} day${d.age_days === 1 ? '' : 's'} old)`;
}

export function formatDue(due: DueItem[], maxPerList = 8): string {
  if (due.length === 0) return 'All rates are up to date.';
  const section = (title: string, list: DueItem[]): string[] => {
    if (list.length === 0) return [];
    const shown = list.slice(0, maxPerList).map(dueText);
    const more = list.length - shown.length;
    return [`${title}: ${shown.join(', ')}${more > 0 ? ` and ${more} more` : ''}`];
  };
  return [
    'Still due:',
    ...section('Daily', due.filter((d) => d.cadence === 'DAILY')),
    ...section('Weekly, grey structure', due.filter((d) => d.cadence === 'WEEKLY' && d.stage === 'GREY')),
    ...section('Weekly, finishing', due.filter((d) => d.cadence === 'WEEKLY' && d.stage === 'FINISHING')),
  ].join('\n');
}
