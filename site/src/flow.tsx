import { confluenceIcon, jiraIcon, jiraServiceManagementIcon } from '@atlaskit/logo/raw-icons'
import { BellRing, ChartNoAxesCombined, FileText, Link2, ListChecks } from 'lucide-react'
import { useEffect, useRef } from 'react'
import '@/site/process.css'

const products = [
  [confluenceIcon, 'Confluence'],
  [jiraIcon, 'Jira'],
  [jiraServiceManagementIcon, 'Jira Service Management'],
] as const

const results = [
  [ListChecks, 'Key obligations'],
  [Link2, 'Linked evidence'],
  [ChartNoAxesCombined, 'Projected impact'],
  [BellRing, 'Monitoring alerts'],
] as const

const paths = [
  'M80 40 H310 C410 40 370 142 500 142',
  'M80 120 H310 C410 120 390 154 500 154',
  'M80 200 H310 C410 200 390 166 500 166',
  'M80 280 H310 C410 280 370 178 500 178',
]

function Connections() {
  return (
    <svg className="connections" viewBox="0 0 1000 320" preserveAspectRatio="none" aria-hidden>
      {[false, true].map((outgoing) => (
        <g
          key={String(outgoing)}
          transform={outgoing ? 'translate(1000 0) scale(-1 1)' : undefined}
        >
          {paths.map((d, i) => (
            <g key={d}>
              <path d={d} />
              {i === (outgoing ? 2 : 0) && <path className="signal" d={d} pathLength="1" />}
            </g>
          ))}
        </g>
      ))}
    </svg>
  )
}

export function Flow() {
  const chart = useRef<HTMLDivElement>(null)
  useEffect(() => {
    const element = chart.current
    if (!element || !window.IntersectionObserver) return
    const observer = new IntersectionObserver(
      ([entry]) => {
        if (entry?.isIntersecting) {
          element.classList.add('flowing')
          observer.disconnect()
        }
      },
      { threshold: 0.6 },
    )
    observer.observe(element)
    return () => observer.disconnect()
  }, [])

  return (
    <div
      className="contract-flow"
      ref={chart}
      role="img"
      aria-label="Tzu extracts obligations from a contract or Confluence page, compares payment schedules and tests deadlines against Jira and Jira Service Management history, and monitors active terms when alerts are on."
    >
      <Connections />
      <div className="flow-sources">
        <div>
          <FileText aria-hidden />
          <span>Contract</span>
        </div>
        {products.map(([icon, name]) => (
          <div key={name}>
            <img width="32" height="32" src={icon} alt="" loading="lazy" />
            <span>{name}</span>
          </div>
        ))}
      </div>
      <div className="flow-tzu" />
      <div className="flow-results">
        {results.map(([Icon, name]) => (
          <div key={name}>
            <Icon aria-hidden />
            <span>{name}</span>
          </div>
        ))}
      </div>
    </div>
  )
}
