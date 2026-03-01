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
  const grouped = new Map<string, { titles: string[]; summaries: string[] }>()

  for (const entry of entries) {
    const domain = getDomainFromLink(entry.link)
    const existing = grouped.get(domain) ?? { titles: [], summaries: [] }
    existing.titles.push(entry.title)
    existing.summaries.push(extractTextContent(entry.summary))
    grouped.set(domain, existing)
  }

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
        const profilesByDomain = buildProfilesByDomain(data.entries)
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

  return (
    <Layout className="app-layout">
      <Header className="app-header">
        <Title level={3} className="app-title">
          Small Web Digest
        </Title>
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
                        <Popover
                          title="Blog overview"
                          trigger={['hover', 'click']}
                          placement="top"
                          content={
                            <Paragraph className="overview-popover-content">
                              {entry.blogProfile.overviewParagraph}
                            </Paragraph>
                          }
                        >
                          <Tag color={CATEGORY_TAG_COLORS[entry.blogProfile.category]}>
                            {CATEGORY_LABELS[entry.blogProfile.category]}
                          </Tag>
                        </Popover>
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
