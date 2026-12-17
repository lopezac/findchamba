import { countryNames, type Posting } from './model'
const normalized = (s: string) => s.toLowerCase().normalize('NFD').replace(/\p{M}/gu, '').trim()
const countries = new Map<string, string>()
for (const language of ['en', 'es', 'pt']) {
  const names = new Intl.DisplayNames(language, { type: 'region' })
  for (const code of Object.keys(countryNames)) {
    countries.set(normalized(names.of(code)!), code)
  }
}
for (const [name, code] of Object.entries({
  usa: 'US',
  'u.s.': 'US',
  'u.s.a.': 'US',
  uk: 'GB',
  brasil: 'BR',
  mexico: 'MX',
  'united states of america': 'US',
  uae: 'AE',
  'czech republic': 'CZ',
  turkey: 'TR',
  'hong kong': 'HK',
}))
  countries.set(name, code)

const south = 'AR BO BR CL CO EC GF GY PE PY SR UY VE'
const central = 'BZ CR GT HN NI PA SV'
const latin = south + ' ' + central + ' CU DO HT MX PR'
const regions: Record<string, string> = {
  latam: latin,
  'latin america': latin,
  latinoamerica: latin,
  'america latina': latin,
  'south america': south,
  sudamerica: south,
  'central america': central,
  centroamerica: central,
  americas: latin + ' US CA',
  amer: latin + ' US CA',
  'north america': 'CA MX US',
}
const anywhere = [
  'worldwide',
  'anywhere',
  'global',
  'world',
  'anywhere in the world',
  'mundial',
  'todo el mundo',
]
// Cities, provinces and states that name a country on their own, so "Buenos Aires" counts as
// Argentina and "Warsaw" or "British Columbia" as abroad. A country named in the same label
// takes precedence. Names shared with other places, such as Santa Fe or Georgia, are left out.
const cities: Record<string, string> = Object.fromEntries(
  Object.entries({
    AR: 'buenos aires,caba,capital federal,ciudad autonoma de buenos aires,gran buenos aires,provincia de buenos aires,amba,cordoba,rosario,mendoza,la plata,mar del plata,tucuman,san miguel de tucuman,neuquen,bahia blanca,tandil,salta,entre rios,misiones,corrientes,chubut,rio negro,jujuy,chaco,santiago del estero,catamarca,la pampa,tierra del fuego',
    UY: 'montevideo',
    CL: 'santiago,santiago de chile,valparaiso,vina del mar,concepcion',
    CO: 'bogota,medellin,cali,barranquilla,bucaramanga',
    PE: 'lima,arequipa',
    EC: 'quito,guayaquil',
    PY: 'asuncion',
    BO: 'la paz,santa cruz de la sierra,cochabamba',
    VE: 'caracas',
    BR: 'sao paulo,rio de janeiro,belo horizonte,curitiba,porto alegre,florianopolis,recife,campinas,brasilia,santa catarina,minas gerais,parana,rio grande do sul,pernambuco',
    MX: 'mexico city,ciudad de mexico,cdmx,guadalajara,monterrey,queretaro,merida,jalisco,nuevo leon',
    US: 'new york,new york city,nyc,san francisco,sf,bay area,san francisco bay area,seattle,austin,boston,chicago,los angeles,denver,miami,atlanta,dallas,houston,palo alto,mountain view,menlo park,san mateo,san diego,portland,philadelphia,washington dc,salt lake city,alabama,alaska,arizona,arkansas,california,colorado,connecticut,delaware,florida,hawaii,idaho,illinois,indiana,iowa,kansas,kentucky,louisiana,maine,maryland,massachusetts,michigan,minnesota,mississippi,missouri,montana,nebraska,nevada,new hampshire,new jersey,new mexico,north carolina,north dakota,ohio,oklahoma,oregon,pennsylvania,rhode island,south carolina,south dakota,tennessee,texas,utah,vermont,virginia,washington,west virginia,wisconsin,wyoming',
    CA: 'toronto,vancouver,montreal,ottawa,calgary,waterloo,ontario,quebec,british columbia,alberta,manitoba,saskatchewan,nova scotia,new brunswick,newfoundland,prince edward island',
    GB: 'london,manchester,edinburgh,cambridge,oxford,england,scotland,wales,northern ireland',
    IE: 'dublin',
    DE: 'berlin,munich,hamburg,frankfurt',
    FR: 'paris',
    NL: 'amsterdam,rotterdam',
    ES: 'madrid,barcelona,valencia,malaga',
    PT: 'lisbon,lisboa,porto',
    PL: 'warsaw,krakow,wroclaw',
    IN: 'bangalore,bengaluru,hyderabad,pune,mumbai,new delhi,gurgaon,gurugram,chennai,noida,karnataka,maharashtra,telangana,tamil nadu,gujarat',
    IL: 'tel aviv',
    JP: 'tokyo',
    AU: 'sydney,melbourne,new south wales,queensland',
    AE: 'dubai,abu dhabi',
  }).flatMap(([code, list]) => list.split(',').map((city) => [city, code])),
)
// "Little Rock, AR" and "New York, NY" are in the United States.
const states = new Set(
  'al ak az ar ca co ct de fl ga hi id il in ia ks ky la me md ma mi mn ms mo mt ne nv nh nj nm ny nc nd oh ok pa ri sc sd tn tx ut vt va wa wv wi wy dc'.split(
    ' ',
  ),
)
// Labels such as "Remote - LATAM", "Buenos Aires, Argentina" or "USA, Canada, USA timezones".
const separators = /[,;|/()[\]]|\s[-–—]\s|\bor\b/
const filler =
  /\b(?:remote|hybrid|on-?site|in-office|office|fully|anywhere in|based in|time ?zones?|hq|headquarters)\b/g
function placeName(part: string) {
  const key = part.trim().replace(/[- ]only$/, '')
  if (anywhere.includes(key)) return key
  return key
    .replace(filler, ' ')
    .replace(/\s+/g, ' ')
    .trim()
    .replace(/[- ]only$/, '')
    .replace(/^the /, '')
}
const escape = (word: string) => word.replace(/[.*+?^$()|[\]\\{}]/g, '\\$&')
// Phrases that keep a job to applicants outside Latin America, whatever else the text says.
const restricted =
  /\b(?:(?:must|should|need to|required to)\s+(?:be\s+)?(?:currently\s+)?(?:based|located|living|residing|reside|live)\s+(?:in|within)\s+(?:the\s+)?(?:us|u\.s\.?|usa|united states|uk|united kingdom|eu|europe|canada)\b|(?:us|u\.s\.)[- ]based\s+(?:candidates|applicants|only)|(?:legally\s+)?(?:authori[sz]ed|eligible)\s+to\s+work\s+in\s+the\s+(?:us|u\.s\.?|united states|uk|united kingdom)\b|(?:us|u\.s\.)\s+citizens?(?:hip)?\b|security\s+clearance)/i

const europe =
  'AD AL AT AX BA BE BG BY CH CY CZ DE DK EE ES FI FO FR GB GG GI GR HR HU IE IM IS IT JE LI LT LU LV MC MD ME MK MT NL NO PL PT RO RS SE SI SK SM UA VA XK'
const asiaPacific = 'AU BD BN CN HK ID IN JP KH KR LA LK MM MN MO MY NP NZ PH PK SG TH TW VN'
Object.assign(regions, {
  europe,
  apac: asiaPacific,
  eu: 'AT BE BG HR CY CZ DK EE FI FR DE GR HU IE IT LV LT LU MT NL PL PT RO SK SI ES SE',
  emea: europe + ' AE BH DZ EG GH IL JO KE KW LB MA NG QA SA TN TR ZA',
})
const mentions = new RegExp(
  '\\b(' +
    [
      ...countries.keys(),
      ...Object.keys(cities).filter((city) => city.includes(' ')),
      ...Object.keys(regions).filter((r) => r.length > 3),
    ]
      .sort((a, b) => b.length - a.length)
      .map(escape)
      .join('|') +
    ')\\b',
  'g',
)

// A region can indicate remote eligibility, but cannot establish a local office.
export function geography(job: Posting) {
  const local = new Set<string>()
  const remote = new Set<string>()
  let evidence = ''
  const add = (place: string, source: string, alone = false) => {
    const code =
      countries.get(place) ??
      cities[place] ??
      (alone && Object.hasOwn(countryNames, place.toUpperCase()) ? place.toUpperCase() : undefined)
    if (typeof code === 'string') local.add(code)
    else if (anywhere.includes(place)) remote.add('*')
    else if (Object.hasOwn(regions, place)) regions[place].split(' ').forEach((c) => remote.add(c))
    else return false
    evidence ||= source
    return true
  }
  for (const location of job.location) {
    const parts = normalized(location).split(separators).map(placeName).filter(Boolean)
    for (const part of parts) {
      if (add(part, location, parts.length === 1)) continue
      if (parts.length > 1 && states.has(part)) {
        local.add('US')
        evidence ||= location
      }
      for (const m of part.matchAll(mentions)) add(m[0], location)
    }
  }
  const text = normalized(job.title + ' ' + job.description)
  if (!local.size && !remote.size) {
    for (const m of normalized(job.title).matchAll(mentions)) add(m[0], job.title)
    if (!local.size && !remote.size) {
      for (const line of job.description.split('\n')) {
        if (
          !/location|based in|located in|remote (?:in|from)|reside in|ubicaci[oó]n|residir en/i.test(
            line,
          )
        )
          continue
        for (const m of normalized(line).matchAll(mentions)) add(m[0], m[0])
      }
    }
  }
  const limited = restricted.test(text)
  const codes = [...local]
  if (!job.arrangement || job.arrangement === 'Remote') codes.push(...remote)
  return { codes: [...new Set(codes)], evidence, limited, local: [...local] }
}

export function eligible(geo: ReturnType<typeof geography>, country: string) {
  if (!geo.codes.length) return null
  if (geo.limited && latin.split(' ').includes(country) && !geo.local.includes(country))
    return false
  return geo.codes.includes('*') || geo.codes.includes(country)
}
