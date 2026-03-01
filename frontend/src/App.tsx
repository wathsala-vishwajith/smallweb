import { useEffect, useMemo, useState } from 'react'
import {
  Alert,
  Button,
  Card,
  Empty,
  Layout,
  List,
  Modal,
  Popover,
  Skeleton,
  Space,
  Tag,
  Tooltip,
  Typography,
} from 'antd'

const { Content, Header } = Layout
const { Paragraph, Text, Title } = Typography

type FeedEntry = {
  id: string
  title: string
  link: string
  updatedAt: string
  publishedAt: string
  summary: string
}

type FeedResponse = {
  sourceUrl: string
  updatedAt: string
  entries: FeedEntry[]
}

type BlogCategory =
  | 'tech'
  | 'personal'
  | 'news'
  | 'design'
  | 'business'
  | 'other'

type BlogProfile = {
  domain: string
  category: BlogCategory
  techTopics: string[]
  overviewParagraph: string
  whyLabel: string
}

type EnrichedFeedEntry = FeedEntry & {
  blogProfile: BlogProfile
}

type DomainSignal = {
  titles: string[]
  summaries: string[]
}

type AICapabilityState = 'available' | 'downloadable' | 'downloading' | 'unavailable'

type BuiltInAIAvailability = {
  prompt: AICapabilityState
  summarizer: AICapabilityState
}

type AIEnrichmentStatus = 'ai-enriched' | 'partially-enriched' | 'fallback-only'


const FEED_PUBLIC_URL = 'https://kagi.com/api/v1/smallweb/feed/'
const FEED_API_PATH = '/api/smallweb/feed'

const CATEGORY_LABELS: Record<BlogCategory, string> = {
  tech: 'Tech',
  personal: 'Personal',
  news: 'News',
  design: 'Design',
  business: 'Business',
  other: 'Other',
}

const CATEGORY_TAG_COLORS: Record<BlogCategory, string> = {
  tech: 'blue',
  personal: 'green',
  news: 'volcano',
  design: 'purple',
  business: 'gold',
  other: 'default',
}

const CATEGORY_KEYWORDS: Record<BlogCategory, string[]> = {
  tech: [
    'software',
    'developer',
    'engineering',
    'code',
    'programming',
    'javascript',
    'typescript',
    'python',
    'api',
    'open source',
    'machine learning',
    'ai',
    'devops',
    'cloud',
  ],
  personal: ['life', 'diary', 'thoughts', 'personal', 'journal', 'family', 'travel notes'],
  news: ['news', 'breaking', 'report', 'analysis', 'today', 'weekly roundup', 'headline'],
  design: ['design', 'ux', 'ui', 'typography', 'visual', 'illustration', 'product design'],
  business: ['startup', 'marketing', 'finance', 'saas', 'growth', 'sales', 'strategy', 'funding'],
  other: [],
}

const DOMAIN_HINTS: Array<{ needle: string; category: BlogCategory }> = [
  { needle: 'dev', category: 'tech' },
  { needle: 'tech', category: 'tech' },
  { needle: 'ai', category: 'tech' },
  { needle: 'news', category: 'news' },
  { needle: 'design', category: 'design' },
  { needle: 'studio', category: 'design' },
  { needle: 'business', category: 'business' },
  { needle: 'startup', category: 'business' },
]

const TECH_TOPIC_KEYWORDS: Record<string, string[]> = {
  'web dev': ['web', 'frontend', 'backend', 'react', 'next.js', 'css', 'html', 'typescript'],
  'ai/ml': ['ai', 'llm', 'machine learning', 'ml', 'model', 'neural', 'prompt'],
  programming: ['programming', 'code', 'developer', 'engineering', 'algorithm', 'language'],
  security: ['security', 'vulnerability', 'auth', 'encryption', 'threat', 'exploit'],
  devops: ['devops', 'kubernetes', 'docker', 'deployment', 'ci/cd', 'infra', 'cloud'],
  data: ['data', 'database', 'sql', 'analytics', 'warehouse', 'etl'],
}

const AI_SIGNAL_TITLE_LIMIT = 5
const AI_SIGNAL_SUMMARY_LIMIT = 5
const VALID_CATEGORIES: BlogCategory[] = ['tech', 'personal', 'news', 'design', 'business', 'other']
const VALID_TECH_TOPICS = Object.keys(TECH_TOPIC_KEYWORDS)
const ENRICHMENT_STATUS_LABELS: Record<AIEnrichmentStatus, string> = {
  'ai-enriched': 'AI Enriched',
  'partially-enriched': 'Partially AI',
  'fallback-only': 'Fallback Only',
}
const ENRICHMENT_STATUS_COLORS: Record<AIEnrichmentStatus, string> = {
  'ai-enriched': 'success',
  'partially-enriched': 'processing',
  'fallback-only': 'default',
}

type PromptSession = {
  prompt: (input: string) => Promise<string>
  destroy?: () => void
}

type PromptAPI = {
  availability?: () => Promise<unknown>
  create?: (options?: Record<string, unknown>) => Promise<PromptSession>
}

type SummarizerSession = {
  summarize: (input: string, options?: Record<string, unknown>) => Promise<string>
  destroy?: () => void
}

type SummarizerAPI = {
  availability?: () => Promise<unknown>
  create?: (options?: Record<string, unknown>) => Promise<SummarizerSession>
}

function extractTextContent(value: string): string {
  const html = new DOMParser().parseFromString(value, 'text/html')
  const text = html.body.textContent ?? ''
  return text.replace(/\s+/g, ' ').trim()
}

function extractSummary(summaryRaw: string): string {
  return extractTextContent(summaryRaw).slice(0, 360)
}

function getDomainFromLink(link: string): string {
  try {
    const url = new URL(link)
    return url.hostname.replace(/^www\./, '').toLowerCase()
  } catch {
    return 'unknown'
  }
}

function collectKeywordMatches(signal: string, keywords: string[]): string[] {
  const matched: string[] = []
  for (const keyword of keywords) {
    if (signal.includes(keyword)) {
      matched.push(keyword)
    }
  }
  return matched
}

function isValidCategory(value: unknown): value is BlogCategory {
  return typeof value === 'string' && VALID_CATEGORIES.includes(value as BlogCategory)
}

function normalizeTechTopics(value: unknown): string[] {
  if (!Array.isArray(value)) {
    return []
  }

  const topics = value
    .filter((item): item is string => typeof item === 'string')
    .map((item) => item.trim().toLowerCase())
    .filter((item) => VALID_TECH_TOPICS.includes(item))

  return Array.from(new Set(topics)).slice(0, 3)
}

function collectSignalsByDomain(entries: FeedEntry[]): Map<string, DomainSignal> {
  const grouped = new Map<string, DomainSignal>()

  for (const entry of entries) {
    const domain = getDomainFromLink(entry.link)
    const existing = grouped.get(domain) ?? { titles: [], summaries: [] }
    existing.titles.push(entry.title)
    existing.summaries.push(extractTextContent(entry.summary))
    grouped.set(domain, existing)
  }

  return grouped
}

function buildDomainSignalText(domain: string, signal: DomainSignal): string {
  const titles = signal.titles.slice(0, AI_SIGNAL_TITLE_LIMIT).join('\n- ')
  const summaries = signal.summaries.slice(0, AI_SIGNAL_SUMMARY_LIMIT).join('\n- ')

  return [
    `Domain: ${domain}`,
    '',
    'Recent titles:',
    `- ${titles || 'N/A'}`,
    '',
    'Recent summaries:',
    `- ${summaries || 'N/A'}`,
  ].join('\n')
}

function addFallbackReason(profile: BlogProfile, reason: string): BlogProfile {
  return {
    ...profile,
    whyLabel: `${profile.whyLabel} • Fallback: ${reason}`,
  }
}

function normalizeAIText(text: string, maxLength = 420): string {
  return text.replace(/\s+/g, ' ').trim().slice(0, maxLength)
}

function normalizeAvailabilityState(value: unknown): AICapabilityState {
  if (typeof value !== 'string') {
    return 'unavailable'
  }

  const state = value.trim().toLowerCase()
  if (state === 'available' || state === 'readily') {
    return 'available'
  }
  if (
    state === 'downloadable' ||
    state === 'after-download' ||
    state.includes('download')
  ) {
    return 'downloadable'
  }
  if (state === 'downloading' || state.includes('loading')) {
    return 'downloading'
  }
  if (state === 'unavailable' || state === 'no') {
    return 'unavailable'
  }

  // Be permissive for undocumented states so we don't skip AI unnecessarily.
  return 'available'
}

function getPromptAPI(): PromptAPI | undefined {
  const aiGlobal = globalThis as Record<string, unknown>
  const languageModelAPI = aiGlobal.LanguageModel as PromptAPI | undefined
  if (languageModelAPI) {
    return languageModelAPI
  }

  const aiNamespace = aiGlobal.ai as
    | { languageModel?: PromptAPI }
    | undefined
  if (aiNamespace?.languageModel) {
    return aiNamespace.languageModel
  }

  console.warn('[SmallWeb AI] Prompt API not found. globalThis.LanguageModel and globalThis.ai.languageModel are both undefined. Check chrome://flags/#prompt-api-for-gemini-nano')
  return undefined
}

function getSummarizerAPI(): SummarizerAPI | undefined {
  const aiGlobal = globalThis as Record<string, unknown>
  const summarizerAPI = aiGlobal.Summarizer as SummarizerAPI | undefined
  if (summarizerAPI) {
    return summarizerAPI
  }

  const aiNamespace = aiGlobal.ai as
    | { summarizer?: SummarizerAPI }
    | undefined
  if (aiNamespace?.summarizer) {
    return aiNamespace.summarizer
  }

  console.warn('[SmallWeb AI] Summarizer API not found. globalThis.Summarizer and globalThis.ai.summarizer are both undefined.')
  return undefined
}

async function getBuiltInAIAvailability(): Promise<BuiltInAIAvailability> {
  const summarizerAPI = getSummarizerAPI()
  const languageModelAPI = getPromptAPI()

  let summarizer: AICapabilityState = 'unavailable'
  let prompt: AICapabilityState = 'unavailable'

  if (summarizerAPI) {
    if (typeof summarizerAPI.availability === 'function') {
      try {
        const raw = await summarizerAPI.availability()
        summarizer = normalizeAvailabilityState(raw)
      } catch (err) {
        summarizer = 'unavailable'
        console.error('[SmallWeb AI] summarizerAPI.availability() threw:', err)
      }
    } else {
      console.warn('[SmallWeb AI] summarizerAPI.availability is not a function. Methods on the object:', Object.keys(summarizerAPI as object))
    }
  }

  if (languageModelAPI) {
    if (typeof languageModelAPI.availability === 'function') {
      try {
        const raw = await languageModelAPI.availability()
        prompt = normalizeAvailabilityState(raw)
      } catch (err) {
        prompt = 'unavailable'
        console.error('[SmallWeb AI] languageModelAPI.availability() threw:', err)
      }
    } else {
      console.warn('[SmallWeb AI] languageModelAPI.availability is not a function. Methods on the object:', Object.keys(languageModelAPI as object))
    }
  }

  return { prompt, summarizer }
}

function extractFirstJSONObject(payload: string): unknown {
  const trimmed = payload.trim()
  if (!trimmed) return null

  try {
    return JSON.parse(trimmed)
  } catch {
    const firstBrace = trimmed.indexOf('{')
    const lastBrace = trimmed.lastIndexOf('}')
    if (firstBrace < 0 || lastBrace < firstBrace) {
      return null
    }
    try {
      return JSON.parse(trimmed.slice(firstBrace, lastBrace + 1))
    } catch {
      return null
    }
  }
}

async function categorizeDomainWithAI(
  domain: string,
  signal: DomainSignal,
): Promise<Pick<BlogProfile, 'category' | 'techTopics' | 'whyLabel'> | null> {
  const languageModelAPI = getPromptAPI()

  if (!languageModelAPI) {
    console.warn(`[SmallWeb AI] categorizeDomainWithAI(${domain}): Prompt API not available.`)
    return null
  }
  if (typeof languageModelAPI.create !== 'function') {
    console.warn(`[SmallWeb AI] categorizeDomainWithAI(${domain}): languageModelAPI.create is not a function. API shape:`, Object.keys(languageModelAPI as object))
    return null
  }

  const signalText = buildDomainSignalText(domain, signal)
  const prompt = [
    'Classify this blog domain into one category:',
    'tech, personal, news, design, business, other.',
    'If category is tech, include up to 3 techTopics from: web dev, ai/ml, programming, security, devops, data.',
    'Return JSON with keys: category, techTopics, whyLabel.',
    'If you cannot output JSON, output lines exactly in this format:',
    'category: <one category>',
    'techTopics: <comma-separated topics or empty>',
    'whyLabel: <short reason based on titles/summaries>',
    '',
    signalText,
  ].join('\n')

  console.groupCollapsed(`[SmallWeb AI] Categorizing: ${domain}`)

  let session: PromptSession
  try {
    session = await languageModelAPI.create({ temperature: 0, topK: 1 })
  } catch (err) {
    console.error(`[SmallWeb AI] languageModelAPI.create() failed for ${domain}:`, err)
    console.groupEnd()
    throw err
  }

  try {
    const raw = await session.prompt(prompt)

    const parsed = extractFirstJSONObject(raw) as
      | { category?: unknown; techTopics?: unknown; whyLabel?: unknown }
      | null

    if (parsed && isValidCategory(parsed.category)) {
      const techTopics = parsed.category === 'tech' ? normalizeTechTopics(parsed.techTopics) : []
      const whyLabel =
        typeof parsed.whyLabel === 'string' && parsed.whyLabel.trim()
          ? normalizeAIText(parsed.whyLabel, 260)
          : 'AI-inferred from recent titles and summaries.'

      console.groupEnd()
      return {
        category: parsed.category,
        techTopics,
        whyLabel,
      }
    }

    const categoryMatch = raw.match(
      /\bcategory\b\s*[:=]\s*(tech|personal|news|design|business|other)\b/i,
    )
    if (!categoryMatch) {
      console.warn(`[SmallWeb AI] Could not parse a valid category from response for ${domain}. Returning null.`)
      console.groupEnd()
      return null
    }
    const category = categoryMatch[1].toLowerCase() as BlogCategory

    const topicsMatch = raw.match(/\btechtopics\b\s*[:=]\s*([^\n]+)/i)
    const looseTopics = topicsMatch
      ? topicsMatch[1].split(',').map((topic) => topic.trim().toLowerCase())
      : []

    const whyMatch = raw.match(/\bwhylabel\b\s*[:=]\s*([^\n]+)/i)
    const whyLabel = whyMatch?.[1]?.trim()
      ? normalizeAIText(whyMatch[1], 260)
      : normalizeAIText(raw, 260)

    console.groupEnd()
    return {
      category,
      techTopics: category === 'tech' ? normalizeTechTopics(looseTopics) : [],
      whyLabel,
    }
  } finally {
    if (typeof session.destroy === 'function') {
      session.destroy()
    }
  }
}

async function summarizeDomainWithAI(
  domain: string,
  signal: DomainSignal,
  category: BlogCategory,
  techTopics: string[],
): Promise<string | null> {
  const summarizerAPI = getSummarizerAPI()

  if (!summarizerAPI || typeof summarizerAPI.create !== 'function') {
    return null
  }

  const domainSignalText = buildDomainSignalText(domain, signal)
  const context = [
    `Category: ${category}.`,
    techTopics.length > 0 ? `Tech topics: ${techTopics.join(', ')}.` : 'No specific tech topics.',
    'Create one concise paragraph about what this blog generally posts about.',
  ].join(' ')

  const summarizer = await summarizerAPI.create({
    type: 'tldr',
    format: 'plain-text',
    length: 'medium',
    sharedContext: 'Summarize a blog domain profile from feed titles and summaries.',
  })

  try {
    const summary = await summarizer.summarize(domainSignalText, { context })
    const normalized = normalizeAIText(summary)
    return normalized || null
  } finally {
    if (typeof summarizer.destroy === 'function') {
      summarizer.destroy()
    }
  }
}

function createFallbackProfile(domain: string): BlogProfile {
  return {
    domain,
    category: 'other',
    techTopics: [],
    overviewParagraph:
      domain === 'unknown'
        ? 'This source has limited metadata, so the blog theme is currently unclear.'
        : `${domain} has limited visible signal in the current feed sample, so it is labeled as a general-interest source for now.`,
    whyLabel:
      'No strong category keywords were found in current titles/summaries. Classification will improve as more entries arrive.',
  }
}

function generateOverviewParagraph(
  domain: string,
  category: BlogCategory,
  techTopics: string[],
): string {
  if (category === 'tech') {
    if (techTopics.length > 0) {
      return `${domain} appears to be a tech-focused blog, with recent posts centered on ${techTopics.join(', ')}. Based on the feed titles and summaries, it likely publishes practical ideas, commentary, and implementation-focused writing in these areas.`
    }

    return `${domain} appears to be a technology blog. The recent feed signal suggests software-focused content and engineering commentary, though topic-specific signals are still limited.`
  }

  if (category === 'personal') {
    return `${domain} appears to be a personal blog with reflective or life-oriented posts. The feed language suggests first-person writing and general observations rather than a single technical niche.`
  }

  if (category === 'news') {
    return `${domain} appears to be a news-oriented source, with updates and reporting-style posts. The current feed suggests timely coverage and commentary on current topics.`
  }

  if (category === 'design') {
    return `${domain} appears to focus on design-related topics, likely including product thinking, visual craft, and user experience themes. The feed language indicates creative and design-centric content.`
  }

  if (category === 'business') {
    return `${domain} appears to focus on business and growth-oriented writing, including startup, strategy, or market-related topics. The feed sample points to practical business commentary.`
  }

  return `${domain} appears to publish mixed or broad-topic posts. The available feed text does not provide enough concentrated signals to confidently assign a narrower theme yet.`
}

function classifyDomain(
  domain: string,
  titles: string[],
  summaries: string[],
): BlogProfile {
  const normalizedSignal = `${titles.join(' ')} ${summaries.join(' ')}`.toLowerCase()
  const categoryScores: Record<BlogCategory, number> = {
    tech: 0,
    personal: 0,
    news: 0,
    design: 0,
    business: 0,
    other: 0,
  }
  const categoryMatches: Record<BlogCategory, string[]> = {
    tech: [],
    personal: [],
    news: [],
    design: [],
    business: [],
    other: [],
  }

  for (const category of Object.keys(CATEGORY_KEYWORDS) as BlogCategory[]) {
    const matches = collectKeywordMatches(normalizedSignal, CATEGORY_KEYWORDS[category])
    categoryMatches[category] = matches
    categoryScores[category] += matches.length
  }

  const domainHintMatches: string[] = []
  for (const hint of DOMAIN_HINTS) {
    if (domain.includes(hint.needle)) {
      categoryScores[hint.category] += 2
      domainHintMatches.push(hint.needle)
    }
  }

  let selectedCategory: BlogCategory = 'other'
  let highest = 0
  for (const category of Object.keys(categoryScores) as BlogCategory[]) {
    if (categoryScores[category] > highest) {
      highest = categoryScores[category]
      selectedCategory = category
    }
  }

  if (highest < 2) {
    selectedCategory = 'other'
  }

  const topicScores: Array<{ topic: string; score: number; matches: string[] }> = []
  if (selectedCategory === 'tech') {
    for (const [topic, keywords] of Object.entries(TECH_TOPIC_KEYWORDS)) {
      const matches = collectKeywordMatches(normalizedSignal, keywords)
      if (matches.length > 0) {
        topicScores.push({ topic, score: matches.length, matches })
      }
    }
  }

  topicScores.sort((a, b) => b.score - a.score)
  const techTopics = topicScores.slice(0, 3).map((item) => item.topic)
  const topCategoryMatches = categoryMatches[selectedCategory].slice(0, 4)
  const topTopicMatches = topicScores.flatMap((item) => item.matches).slice(0, 4)
  const titleSamples = titles.slice(0, 2)

  const whyParts: string[] = []
  if (topCategoryMatches.length > 0) {
    whyParts.push(`Category keywords: ${topCategoryMatches.join(', ')}`)
  }
  if (topTopicMatches.length > 0) {
    whyParts.push(`Tech topic signals: ${topTopicMatches.join(', ')}`)
  }
  if (domainHintMatches.length > 0) {
    whyParts.push(`Domain hints: ${domainHintMatches.join(', ')}`)
  }
  if (titleSamples.length > 0) {
    whyParts.push(`Sample titles: ${titleSamples.join(' | ')}`)
  }

  return {
    domain,
    category: selectedCategory,
    techTopics,
    overviewParagraph: generateOverviewParagraph(domain, selectedCategory, techTopics),
    whyLabel:
      whyParts.join(' • ') ||
      'This label is inferred from title and summary language for this domain.',
  }
}

function buildProfilesByDomain(entries: FeedEntry[]): Map<string, BlogProfile> {
  const grouped = collectSignalsByDomain(entries)

  const profiles = new Map<string, BlogProfile>()
  for (const [domain, signal] of grouped.entries()) {
    profiles.set(domain, classifyDomain(domain, signal.titles, signal.summaries))
  }

  return profiles
}


function formatDate(dateString: string): string {
  if (!dateString) return 'Unknown date'

  const parsed = new Date(dateString)
  if (Number.isNaN(parsed.getTime())) {
    return dateString
  }

  return new Intl.DateTimeFormat(undefined, {
    dateStyle: 'medium',
    timeStyle: 'short',
  }).format(parsed)
}

function App() {
  const [entries, setEntries] = useState<EnrichedFeedEntry[]>([])
  const [loading, setLoading] = useState(true)
  const [errorMessage, setErrorMessage] = useState<string | null>(null)
  const [enrichmentStatus, setEnrichmentStatus] = useState<AIEnrichmentStatus>('fallback-only')
  const [domainSignals, setDomainSignals] = useState<Map<string, DomainSignal>>(new Map())
  const [domainOverviewStatus, setDomainOverviewStatus] = useState<
    Record<string, 'idle' | 'loading' | 'done' | 'error'>
  >({})
  const [canSummarizeOnDemand, setCanSummarizeOnDemand] = useState(false)
  const [warmupLoading, setWarmupLoading] = useState(false)
  const [reloadKey, setReloadKey] = useState(0)
  const [aiEnrichingDomains, setAiEnrichingDomains] = useState<Set<string>>(new Set())
  const [aboutModalOpen, setAboutModalOpen] = useState(false)

  useEffect(() => {
    const controller = new AbortController()

    async function loadFeed() {
      setLoading(true)
      setErrorMessage(null)
      setAiEnrichingDomains(new Set())

      let rawEntries: FeedEntry[] | null = null
      let signalsByDomain: Map<string, DomainSignal> | null = null
      let localProfiles: Map<string, BlogProfile> | null = null

      try {
        const response = await fetch(FEED_API_PATH, { signal: controller.signal })
        if (!response.ok) {
          throw new Error(`Feed request failed (${response.status}).`)
        }

        const data = (await response.json()) as FeedResponse
        rawEntries = data.entries
        signalsByDomain = collectSignalsByDomain(data.entries)
        localProfiles = buildProfilesByDomain(data.entries)

        const initialEntries = data.entries.map((entry) => {
          const domain = getDomainFromLink(entry.link)
          const blogProfile = localProfiles!.get(domain) ?? createFallbackProfile(domain)
          return { ...entry, blogProfile, summary: extractSummary(entry.summary) }
        })

        setEntries(initialEntries)
        setDomainSignals(signalsByDomain)
        setDomainOverviewStatus({})
        setAiEnrichingDomains(new Set(signalsByDomain.keys()))
      } catch (error) {
        if (error instanceof DOMException && error.name === 'AbortError') {
          return
        }
        setErrorMessage(
          error instanceof Error
            ? error.message
            : 'Something went wrong while loading the feed.',
        )
      } finally {
        setLoading(false)
      }

      if (!rawEntries || !signalsByDomain || !localProfiles) return

      // Phase 2: incremental AI enrichment — one domain at a time
      const availability = await getBuiltInAIAvailability()
      if (controller.signal.aborted) return

      const canCategorize =
        availability.prompt === 'available' ||
        availability.prompt === 'downloadable' ||
        availability.prompt === 'downloading'
      const canSummarize =
        availability.summarizer === 'available' ||
        availability.summarizer === 'downloadable' ||
        availability.summarizer === 'downloading'

      setCanSummarizeOnDemand(canSummarize)

      if (!canCategorize) {
        setAiEnrichingDomains(new Set())
        setEnrichmentStatus('fallback-only')
        return
      }

      let categorizedByAI = 0
      const totalDomains = signalsByDomain.size

      for (const [domain, signal] of signalsByDomain.entries()) {
        if (controller.signal.aborted) break

        const localProfile = localProfiles.get(domain) ?? createFallbackProfile(domain)
        let finalProfile: BlogProfile = localProfile
        let usedFallback = false

        try {
          const aiResult = await categorizeDomainWithAI(domain, signal)
          if (aiResult) {
            categorizedByAI++
            finalProfile = {
              domain,
              category: aiResult.category,
              techTopics: aiResult.techTopics,
              overviewParagraph: generateOverviewParagraph(
                domain,
                aiResult.category,
                aiResult.techTopics,
              ),
              whyLabel: `AI category inference: ${aiResult.whyLabel}`,
            }
          } else {
            usedFallback = true
            finalProfile = addFallbackReason(
              localProfile,
              'local keyword classifier (AI categorizer returned invalid output)',
            )
            console.warn(`[SmallWeb AI] ${domain} → AI returned null/invalid; using local fallback.`)
          }
        } catch (err) {
          usedFallback = true
          finalProfile = addFallbackReason(
            localProfile,
            `local keyword classifier (AI categorizer failed; prompt availability=${availability.prompt})`,
          )
          console.error(`[SmallWeb AI] ${domain} → AI categorization threw; using local fallback:`, err)
        }

        if (!canSummarize && !usedFallback) {
          finalProfile = {
            ...finalProfile,
            whyLabel: `${finalProfile.whyLabel} • Overview is local for now (AI summarizer unavailable)`,
          }
        }

        setEntries((prev) =>
          prev.map((entry) =>
            entry.blogProfile.domain === domain
              ? { ...entry, blogProfile: finalProfile }
              : entry,
          ),
        )
        setAiEnrichingDomains((prev) => {
          const next = new Set(prev)
          next.delete(domain)
          return next
        })
      }

      if (!controller.signal.aborted) {
        const status: AIEnrichmentStatus =
          categorizedByAI === 0
            ? 'fallback-only'
            : categorizedByAI === totalDomains
              ? 'ai-enriched'
              : 'partially-enriched'
        setEnrichmentStatus(status)
      }
    }

    void loadFeed()
    return () => controller.abort()
  }, [reloadKey])

  const itemCountLabel = useMemo(() => `${entries.length} entries`, [entries])
  const warmUpAndRetryAI = async () => {
    if (warmupLoading) {
      return
    }

    const languageModelAPI = getPromptAPI()
    const summarizerAPI = getSummarizerAPI()

    setWarmupLoading(true)
    try {
      if (languageModelAPI && typeof languageModelAPI.create === 'function') {
        const session = await languageModelAPI.create({ temperature: 0 })
        if (typeof session.destroy === 'function') {
          session.destroy()
        }
      }

      if (summarizerAPI && typeof summarizerAPI.create === 'function') {
        const summarizer = await summarizerAPI.create({
          type: 'tldr',
          format: 'plain-text',
          length: 'short',
        })
        if (typeof summarizer.destroy === 'function') {
          summarizer.destroy()
        }
      }

      setReloadKey((prev) => prev + 1)
    } catch (error) {
      setErrorMessage(
        error instanceof Error
          ? `Chrome Built-in AI warmup failed: ${error.message}`
          : 'Chrome Built-in AI warmup failed.',
      )
    } finally {
      setWarmupLoading(false)
    }
  }

  const ensureOverviewForDomain = async (domain: string) => {
    if (!canSummarizeOnDemand) return

    const status = domainOverviewStatus[domain]
    if (status === 'loading' || status === 'done') {
      return
    }

    const signal = domainSignals.get(domain)
    if (!signal) return

    const seedEntry = entries.find((entry) => entry.blogProfile.domain === domain)
    if (!seedEntry) return

    setDomainOverviewStatus((prev) => ({ ...prev, [domain]: 'loading' }))
    try {
      const summary = await summarizeDomainWithAI(
        domain,
        signal,
        seedEntry.blogProfile.category,
        seedEntry.blogProfile.techTopics,
      )

      if (!summary) {
        setDomainOverviewStatus((prev) => ({ ...prev, [domain]: 'error' }))
        return
      }

      setEntries((prevEntries) =>
        prevEntries.map((entry) => {
          if (entry.blogProfile.domain !== domain) {
            return entry
          }

          const aiOverviewMarker = 'Overview from Chrome Summarizer API (on demand)'
          const nextWhyLabel = entry.blogProfile.whyLabel.includes(aiOverviewMarker)
            ? entry.blogProfile.whyLabel
            : `${entry.blogProfile.whyLabel} • ${aiOverviewMarker}`

          return {
            ...entry,
            blogProfile: {
              ...entry.blogProfile,
              overviewParagraph: summary,
              whyLabel: nextWhyLabel,
            },
          }
        }),
      )
      setDomainOverviewStatus((prev) => ({ ...prev, [domain]: 'done' }))
    } catch {
      setDomainOverviewStatus((prev) => ({ ...prev, [domain]: 'error' }))
    }
  }

  return (
    <Layout className="app-layout">
      <Header className="app-header">
        <Space size={12} className="app-header-content">
          <Title level={3} className="app-title">
            Small Web Digest
          </Title>
          <Tooltip
            title={
              loading
                ? 'Checking Chrome Built-in AI availability.'
                : enrichmentStatus === 'ai-enriched'
                  ? 'Categories are generated with Chrome Built-in AI. Overview paragraphs are generated on demand when you open a category popover.'
                  : enrichmentStatus === 'partially-enriched'
                    ? 'Some domains used Chrome Built-in AI categories; others used local fallback. Overview paragraphs are generated on demand.'
                    : 'Chrome Built-in AI categorization was unavailable, so local fallback was used.'
            }
          >
            <Tag color={loading ? 'processing' : ENRICHMENT_STATUS_COLORS[enrichmentStatus]}>
              {loading ? 'Checking AI' : ENRICHMENT_STATUS_LABELS[enrichmentStatus]}
            </Tag>
          </Tooltip>
          {enrichmentStatus !== 'ai-enriched' && (
            <Button size="small" loading={warmupLoading} onClick={() => void warmUpAndRetryAI()}>
              Enable AI
            </Button>
          )}
          <div style={{ flex: 1 }} />
          <Tooltip title="About">
            <Button
              type="text"
              shape="circle"
              className="about-btn"
              onClick={() => setAboutModalOpen(true)}
              aria-label="About"
              icon={
                <svg viewBox="64 64 896 896" width="1em" height="1em" fill="currentColor">
                  <path d="M512 64C264.6 64 64 264.6 64 512s200.6 448 448 448 448-200.6 448-448S759.4 64 512 64zm0 820c-205.4 0-372-166.6-372-372s166.6-372 372-372 372 166.6 372 372-166.6 372-372 372z" />
                  <path d="M464 336a48 48 0 1 0 96 0 48 48 0 1 0-96 0zm72 112h-48c-4.4 0-8 3.6-8 8v272c0 4.4 3.6 8 8 8h48c4.4 0 8-3.6 8-8V456c0-4.4-3.6-8-8-8z" />
                </svg>
              }
            />
          </Tooltip>
        </Space>
      </Header>

      <Modal
        open={aboutModalOpen}
        onCancel={() => setAboutModalOpen(false)}
        footer={null}
        title="About"
        width={400}
      >
        <Space direction="vertical" size={20} style={{ width: '100%', paddingTop: 8 }}>
          <Text strong style={{ fontSize: 16 }}>By: Wathsala Vishwajith</Text>
          <Space direction="vertical" size={12}>
            <a
              href="https://github.com/wathsala-vishwajith/smallweb"
              target="_blank"
              rel="noopener noreferrer"
              className="about-modal-link"
            >
              <svg viewBox="64 64 896 896" width="1em" height="1em" fill="currentColor" className="about-modal-link-icon">
                <path d="M511.6 76.3C264.3 76.2 64 276.4 64 523.5 64 718.9 189.3 885 363.8 946c23.5 5.9 19.9-10.8 19.9-22.2v-77.5c-135.7 15.9-141.2-73.9-150.3-88.9C215 726 171.5 718 184.5 703c30.9-15.9 62.4 4 98.9 57.9 26.4 37.1 77.9 31 103.4 24.9 5.4-24.3 19.7-47.4 38.3-61.9-152.9-27.2-214.5-119-214.5-228.7 0-49.5 16.3-95 48.3-131.7-20.4-60.5 1.9-112.3 4.9-120 58.1-5.2 118.5 41.6 123.2 45.3 33-8.9 70.7-13.6 112.9-13.6 42.4 0 80.2 4.9 113.5 13.9 11.3-8.6 67.3-48.8 121.3-43.9 2.9 7.7 24.7 58.3 5.5 118 32.4 36.8 48.9 82.7 48.9 132.3 0 109.8-61.9 201.9-215.1 228.7 38.7 31.9 61.7 79.4 61.7 132.5v96.9c0.5 9 0 17.9 15 17.9 177.1-59.7 304.6-227 304.6-424.1-.1-247.2-200.4-447.3-447.5-447.3z" />
              </svg>
              github.com/wathsala-vishwajith/smallweb
            </a>
            <a
              href="https://www.linkedin.com/in/wathsala-vishwajith/"
              target="_blank"
              rel="noopener noreferrer"
              className="about-modal-link"
            >
              <svg viewBox="0 0 24 24" width="1em" height="1em" fill="currentColor" className="about-modal-link-icon">
                <path d="M20.447 20.452h-3.554v-5.569c0-1.328-.027-3.037-1.852-3.037-1.853 0-2.136 1.445-2.136 2.939v5.667H9.351V9h3.414v1.561h.046c.477-.9 1.637-1.85 3.37-1.85 3.601 0 4.267 2.37 4.267 5.455v6.286zM5.337 7.433a2.062 2.062 0 0 1-2.063-2.065 2.064 2.064 0 1 1 2.063 2.065zm1.782 13.019H3.555V9h3.564v11.452zM22.225 0H1.771C.792 0 0 .774 0 1.729v20.542C0 23.227.792 24 1.771 24h20.451C23.2 24 24 23.227 24 22.271V1.729C24 .774 23.2 0 22.222 0h.003z" />
              </svg>
              linkedin.com/in/wathsala-vishwajith
            </a>
          </Space>
        </Space>
      </Modal>

      <Content className="app-content">
        <Space direction="vertical" size="large" className="app-stack">
          <Card className="intro-card">
            <Space direction="vertical" size={4}>
              <Text className="feed-label">Source</Text>
              <a href={FEED_PUBLIC_URL} target="_blank" rel="noopener noreferrer">
                {FEED_PUBLIC_URL}
              </a>
              <Text type="secondary">{itemCountLabel}</Text>
            </Space>
          </Card>

          {loading && (
            <List
              className="feed-list"
              grid={{ gutter: 16, xs: 1, sm: 1, md: 2, lg: 2, xl: 2 }}
              dataSource={Array.from({ length: 8 }, (_, i) => i)}
              renderItem={() => (
                <List.Item>
                  <Card className="entry-card">
                    <Skeleton active title={{ width: '75%' }} paragraph={{ rows: 3 }} />
                  </Card>
                </List.Item>
              )}
            />
          )}

          {!loading && errorMessage && (
            <Alert
              type="error"
              showIcon
              message="Unable to load feed"
              description={errorMessage}
            />
          )}

          {!loading && !errorMessage && entries.length === 0 && (
            <Card>
              <Empty description="No entries available right now." />
            </Card>
          )}

          {!loading && !errorMessage && entries.length > 0 && (
            <List
              className="feed-list"
              grid={{ gutter: 16, xs: 1, sm: 1, md: 2, lg: 2, xl: 2 }}
              dataSource={entries}
              renderItem={(entry) => (
                <List.Item>
                  {aiEnrichingDomains.has(entry.blogProfile.domain) ? (
                    <Card className="entry-card">
                      <Skeleton active title={{ width: '75%' }} paragraph={{ rows: 3 }} />
                    </Card>
                  ) : (
                    <Card
                      className="entry-card"
                      title={
                        <a
                          href={entry.link}
                          target="_blank"
                          rel="noopener noreferrer"
                        >
                          {entry.title}
                        </a>
                      }
                    >
                      <Space direction="vertical" size={8}>
                        <Space size={8} wrap>
                          <Text type="secondary">{formatDate(entry.updatedAt)}</Text>
                          {(() => {
                            const overviewStatus =
                              domainOverviewStatus[entry.blogProfile.domain] ?? 'idle'

                            return (
                              <Popover
                                title="Blog overview"
                                trigger={['hover', 'click']}
                                placement="top"
                                onOpenChange={(open) => {
                                  if (open) {
                                    void ensureOverviewForDomain(entry.blogProfile.domain)
                                  }
                                }}
                                content={
                                  <Paragraph className="overview-popover-content">
                                    {overviewStatus === 'loading'
                                      ? 'Generating AI overview...'
                                      : entry.blogProfile.overviewParagraph}
                                  </Paragraph>
                                }
                              >
                                <Tag color={CATEGORY_TAG_COLORS[entry.blogProfile.category]}>
                                  {CATEGORY_LABELS[entry.blogProfile.category]}
                                </Tag>
                              </Popover>
                            )
                          })()}
                          <Tooltip title={entry.blogProfile.whyLabel} placement="topLeft">
                            <Text className="why-label-trigger">Why this label?</Text>
                          </Tooltip>
                        </Space>
                        <Paragraph className="entry-summary">
                          {entry.summary || 'No summary provided.'}
                        </Paragraph>
                      </Space>
                    </Card>
                  )}
                </List.Item>
              )}
            />
          )}
        </Space>
      </Content>
    </Layout>
  )
}

export default App
