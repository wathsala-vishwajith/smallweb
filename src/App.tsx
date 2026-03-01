import { useEffect, useMemo, useState } from 'react'
import { Alert, Card, Empty, Layout, List, Space, Spin, Typography } from 'antd'

const { Content, Header } = Layout
const { Paragraph, Text, Title } = Typography

type FeedEntry = {
  id: string
  title: string
  link: string
  updatedAt: string
  summary: string
}

const FEED_PUBLIC_URL = 'https://kagi.com/api/v1/smallweb/feed/'
const FEED_API_PATH = '/api/smallweb/feed/'

function extractTextContent(value: string): string {
  const html = new DOMParser().parseFromString(value, 'text/html')
  const text = html.body.textContent ?? ''
  return text.replace(/\s+/g, ' ').trim()
}

function extractSummary(summaryRaw: string): string {
  return extractTextContent(summaryRaw).slice(0, 360)
}

function getNodeText(parent: Element, selector: string): string {
  return parent.getElementsByTagName(selector)[0]?.textContent?.trim() ?? ''
}

function parseFeed(xmlText: string): FeedEntry[] {
  const xml = new DOMParser().parseFromString(xmlText, 'application/xml')
  const parserError = xml.getElementsByTagName('parsererror')[0]
  if (parserError) {
    throw new Error('Unable to parse feed response.')
  }

  return Array.from(xml.getElementsByTagName('entry')).map((entry) => {
    const title = getNodeText(entry, 'title') || 'Untitled'
    const link =
      entry.getElementsByTagName('link')[0]?.getAttribute('href') ||
      getNodeText(entry, 'id') ||
      '#'
    const updatedAt =
      getNodeText(entry, 'updated') || getNodeText(entry, 'published')
    const summaryRaw = getNodeText(entry, 'summary')

    return {
      id: getNodeText(entry, 'id') || link,
      title,
      link,
      updatedAt,
      summary: extractSummary(summaryRaw),
    }
  })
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
  const [entries, setEntries] = useState<FeedEntry[]>([])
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

        const xml = await response.text()
        const parsedEntries = parseFeed(xml)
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
                      <Text type="secondary">{formatDate(entry.updatedAt)}</Text>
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
