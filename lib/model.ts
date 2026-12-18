import { z } from 'zod'
import providers from '../sources/providers.json'

export { providers }
export const snapshotPlatforms = {
  greenhouse: 'Greenhouse',
  ashby: 'Ashby',
  lever: 'Lever',
  breezy: 'Breezy HR',
  recruitee: 'Recruitee',
  teamtailor: 'Teamtailor',
  workable: 'Workable',
}
export type SnapshotCode = keyof typeof snapshotPlatforms
export const snapshotCodes = Object.keys(snapshotPlatforms) as SnapshotCode[]
export const snapshotBoard = (code: SnapshotCode) => code + ':@stapply'
export type CareerCode = keyof typeof providers
export const careerCodes = Object.keys(providers) as CareerCode[]
export type Company = { name: string; provider: CareerCode; board: string }
export const boardKey = (c: Company) => c.provider + ':' + c.board.toLowerCase()
export const careerLink = (c: Company) => providers[c.provider].boardUrl.replace('{board}', c.board)
export const link = z.url({ protocol: /^https?$/ })
export const reviewAction = z.enum(['open', 'dismiss', 'restore', 'apply', 'unapply'])
export type ReviewAction = z.infer<typeof reviewAction>
export const employerKey = (name: string) =>
  name
    .normalize('NFKC')
    .toLowerCase()
    .replace(/[^\p{L}\p{N}]/gu, '')
export class InputError extends Error {}
export type Posting = {
  key?: string
  url: string
  postingUrl?: string
  title: string
  employer: string
  description: string
  location: string[]
  arrangement?: 'Remote' | 'Hybrid' | 'On-site'
  seniority?: string[]
  posted?: number
  terms?: string
  expires?: number
}

const regions = new Intl.DisplayNames('en', { type: 'region' })
const codes =
  'AD AE AF AG AI AL AM AO AQ AR AS AT AU AW AX AZ BA BB BD BE BF BG BH BI BJ BL BM BN BO BQ BR BS BT BV BW BY BZ CA CC CD CF CG CH CI CK CL CM CN CO CR CU CV CW CX CY CZ DE DJ DK DM DO DZ EC EE EG EH ER ES ET FI FJ FK FM FO FR GA GB GD GE GF GG GH GI GL GM GN GP GQ GR GS GT GU GW GY HK HM HN HR HT HU ID IE IL IM IN IO IQ IR IS IT JE JM JO JP KE KG KH KI KM KN KP KR KW KY KZ LA LB LC LI LK LR LS LT LU LV LY MA MC MD ME MF MG MH MK ML MM MN MO MP MQ MR MS MT MU MV MW MX MY MZ NA NC NE NF NG NI NL NO NP NR NU NZ OM PA PE PF PG PH PK PL PM PN PR PS PT PW PY QA RE RO RS RU RW SA SB SC SD SE SG SH SI SJ SK SL SM SN SO SR SS ST SV SX SY SZ TC TD TF TG TH TJ TK TL TM TN TO TR TT TV TW TZ UA UG UM US UY UZ VA VC VE VG VI VN VU WF WS XK YE YT ZA ZM ZW'
export const countryNames: Record<string, string> = Object.fromEntries(
  codes.split(' ').map((code) => [code, regions.of(code)!]),
)
