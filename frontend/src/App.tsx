import { useEffect, useMemo, useState } from 'react'
import {
  Alert,
  Card,
  Empty,
  Layout,
  List,
  Popover,
  Space,
  Spin,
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

type AICapabilityState = 'available' | 'downloadable' | 'unavailable'

type BuiltInAIAvailability = {
  prompt: AICapabilityState
  summarizer: AICapabilityState
}

type AIEnrichmentStatus = 'ai-enriched' | 'partially-enriched' | 'fallback-only'

type DomainProfilesResult = {
  profiles: Map<string, BlogProfile>
  enrichmentStatus: AIEnrichmentStatus
  canSummarizeWithAI: boolean
}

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

async function getBuiltInAIAvailability(): Promise<BuiltInAIAvailability> {
  const aiGlobal = globalThis as Record<string, unknown>
  const summarizerAPI = aiGlobal.Summarizer as
    | { availability?: () => Promise<AICapabilityState> }
    | undefined
  const languageModelAPI = aiGlobal.LanguageModel as
    | { availability?: () => Promise<AICapabilityState> }
    | undefined

  let summarizer: AICapabilityState = 'unavailable'
  let prompt: AICapabilityState = 'unavailable'

  if (summarizerAPI && typeof summarizerAPI.availability === 'function') {
    try {
      const value = await summarizerAPI.availability()
      summarizer = value === 'available' || value === 'downloadable' ? value : 'unavailable'
    } catch {
      summarizer = 'unavailable'
    }
  }

  if (languageModelAPI && typeof languageModelAPI.availability === 'function') {
    try {
      const value = await languageModelAPI.availability()
      prompt = value === 'available' || value === 'downloadable' ? value : 'unavailable'
    } catch {
      prompt = 'unavailable'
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
  const aiGlobal = globalThis as Record<string, unknown>
  const languageModelAPI = aiGlobal.LanguageModel as
    | { create?: (options?: Record<string, unknown>) => Promise<{ prompt: (input: string) => Promise<string>; destroy?: () => void }> }
    | undefined

  if (!languageModelAPI || typeof languageModelAPI.create !== 'function') {
    return null
  }

  const signalText = buildDomainSignalText(domain, signal)
  const prompt = [
    'Classify this blog domain into one category:',
    'tech, personal, news, design, business, other.',
    'If category is tech, include up to 3 techTopics from: web dev, ai/ml, programming, security, devops, data.',
    'Return only strict JSON with keys: category, techTopics, whyLabel.',
    'whyLabel should mention evidence from titles/summaries.',
    '',
    signalText,
  ].join('\n')

  const session = await languageModelAPI.create({ temperature: 0 })
  try {
    const raw = await session.prompt(prompt)
    const parsed = extractFirstJSONObject(raw) as
      | { category?: unknown; techTopics?: unknown; whyLabel?: unknown }
      | null
    if (!parsed || !isValidCategory(parsed.category)) {
      return null
    }

    const techTopics = parsed.category === 'tech' ? normalizeTechTopics(parsed.techTopics) : []
    const whyLabel =
      typeof parsed.whyLabel === 'string' && parsed.whyLabel.trim()
        ? normalizeAIText(parsed.whyLabel, 260)
        : 'AI-inferred from recent titles and summaries.'

    return {
      category: parsed.category,
      techTopics,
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
  const aiGlobal = globalThis as Record<string, unknown>
  const summarizerAPI = aiGlobal.Summarizer as
    | {
        create?: (options?: Record<string, unknown>) => Promise<{
          summarize: (input: string, options?: Record<string, unknown>) => Promise<string>
          destroy?: () => void
        }>
      }
    | undefined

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

async function buildProfilesByDomainWithAI(entries: FeedEntry[]): Promise<DomainProfilesResult> {
  const grouped = collectSignalsByDomain(entries)
  const localProfiles = buildProfilesByDomain(entries)
  const availability = await getBuiltInAIAvailability()
  const canCategorizeWithAI = availability.prompt === 'available'
  const canSummarizeWithAI = availability.summarizer === 'available'

  const profiles = new Map<string, BlogProfile>()
  let categorizedByAI = 0

  for (const [domain, signal] of grouped.entries()) {
    const localProfile =
      localProfiles.get(domain) ?? createFallbackProfile(domain)
    let profile: BlogProfile = localProfile
    let usedFallback = false

    if (canCategorizeWithAI) {
      try {
        const aiCategoryResult = await categorizeDomainWithAI(domain, signal)
        if (aiCategoryResult) {
          categorizedByAI += 1
          profile = {
            domain,
            category: aiCategoryResult.category,
            techTopics: aiCategoryResult.techTopics,
            overviewParagraph: generateOverviewParagraph(
              domain,
              aiCategoryResult.category,
              aiCategoryResult.techTopics,
            ),
            whyLabel: `AI category inference: ${aiCategoryResult.whyLabel}`,
          }
        } else {
          usedFallback = true
          profile = addFallbackReason(localProfile, 'local keyword classifier (AI categorizer returned invalid output)')
        }
      } catch {
        usedFallback = true
        profile = addFallbackReason(localProfile, 'local keyword classifier (AI categorizer failed)')
      }
    } else {
      usedFallback = true
      profile = addFallbackReason(localProfile, 'local keyword classifier (AI categorizer unavailable)')
    }

    if (!canSummarizeWithAI && !usedFallback) {
      profile = {
        ...profile,
        whyLabel:
          `${profile.whyLabel} • Overview is local for now (AI summarizer unavailable)`,
      }
    }

    profiles.set(domain, profile)
  }

  const domainCount = grouped.size
  const aiHits = categorizedByAI
  let enrichmentStatus: AIEnrichmentStatus = 'fallback-only'

  if (aiHits > 0) {
    const maxHits = domainCount
    enrichmentStatus = aiHits === maxHits ? 'ai-enriched' : 'partially-enriched'
  }

  return { profiles, enrichmentStatus, canSummarizeWithAI }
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

  useEffect(() => {
    const controller = new AbortController()

    async function loadFeed() {
      setLoading(true)
      setErrorMessage(null)

      try {
        const response = await fetch(FEED_API_PATH, { signal: controller.signal })
        if (!response.ok) {
          throw new Error(`Feed request failed (${response.status}).`)
        }

        const data = (await response.json()) as FeedResponse
        const result = await buildProfilesByDomainWithAI(data.entries)
        const signalsByDomain = collectSignalsByDomain(data.entries)
        const profilesByDomain = result.profiles
        const parsedEntries = data.entries.map((entry) => {
          const domain = getDomainFromLink(entry.link)
          const blogProfile = profilesByDomain.get(domain) ?? createFallbackProfile(domain)

          return {
            ...entry,
            blogProfile,
            summary: extractSummary(entry.summary),
          }
        })
        setEntries(parsedEntries)
        setEnrichmentStatus(result.enrichmentStatus)
        setCanSummarizeOnDemand(result.canSummarizeWithAI)
        setDomainSignals(signalsByDomain)
        setDomainOverviewStatus({})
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
    }

    void loadFeed()
    return () => controller.abort()
  }, [])

  const itemCountLabel = useMemo(() => `${entries.length} entries`, [entries])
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
        </Space>
      </Header>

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
            <div className="centered-state">
              <Spin tip="Loading Small Web feed..." />
            </div>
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
