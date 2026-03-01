import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import { ConfigProvider } from 'antd'
import './index.css'
import './styles/app.less'
import App from './App.tsx'

const cssPrimaryColor =
  getComputedStyle(document.documentElement)
    .getPropertyValue('--color-primary')
    .trim() || '#2563eb'

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <ConfigProvider
      theme={{
        token: {
          colorPrimary: cssPrimaryColor,
        },
      }}
    >
      <App />
    </ConfigProvider>
  </StrictMode>,
)
