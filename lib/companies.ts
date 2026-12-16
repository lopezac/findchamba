import { careerCodes, careerLink, type CareerCode, type CareerPage, type Code } from './model'

// Public career pages for new searches. Started on 2026-12-16 from the company list of
// the job-radar project (MIT). Boards without current openings stay. Remove boards that disappear.
const boards: Record<CareerCode, string[]> = {
  greenhouse: [
    'airtable',
    'clara',
    'cloudflare',
    'datadog',
    'gitlab',
    'gofasti',
    'intercom',
    'knowbe4',
    'lifted',
    'mercury',
    'nortal',
    'payoneer',
    'praxent',
    'reltio',
    'remote',
    'santex',
    'telnyx54',
    'turing',
    'twilio',
    'upgrade',
    'vercel',
    'vtex',
    'wizeline',
  ],
  lever: [
    'bluecoding',
    'bluelightconsulting',
    'ciandt',
    'coderio',
    'despegar',
    'kavak',
    'oowlish',
    'palantir',
    'redbee',
    'TalentusGlobal',
    'toptal',
    'yuno',
  ],
  ashby: [
    'andela',
    'belvo',
    'buffer',
    'clickup',
    'close',
    'deel',
    'ekumenlabs',
    'elevenlabs',
    'langchain',
    'linear',
    'lovable',
    'mural',
    'n8n',
    'notion',
    'nubank',
    'perplexity',
    'posthog',
    'ramp',
    'replit',
    'sierra',
    'supabase',
    'truelogic',
    'vercel',
    'zapier',
  ],
  workable: [
    'ateliware',
    'avam',
    'azumo',
    'beon',
    'dacodes-mx',
    'howdy',
    'platzi',
    'workana-premium',
  ],
  hiringroom: ['accusys', 'elevva', 'grupost', 'itsmconsulting', 'mindithr'],
}
export const companyPages: CareerPage[] = careerCodes.flatMap((code) =>
  boards[code].map((board) => ({ code, board })),
)
// Snapshot only the selected boards so a retry can reproduce this run after the list changes.
export function companyLinks(sources: readonly Code[]) {
  return companyPages
    .filter(({ code }) => sources.includes(code))
    .map(careerLink)
    .join('\n')
}
