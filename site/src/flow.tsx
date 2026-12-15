import { confluenceIcon, jiraIcon, jiraServiceManagementIcon } from '@atlaskit/logo/raw-icons'
import { CircleCheck, CircleHelp, ClockAlert } from 'lucide-react'
import { useEffect, useRef } from 'react'
import '@/site/process.css'

const connections = [
  ['M210 135 C314 135 265 45 440 45', 'M210 135 H440', 'M210 135 C314 135 265 225 440 225'],
  [
    'M410 45 H645 C738 45 700 135 800 135',
    'M410 135 H800',
    'M410 225 H645 C738 225 700 135 800 135',
  ],
  ['M800 135 C925 135 880 45 1040 45', 'M800 135 H1040', 'M800 135 C925 135 880 225 1040 225'],
]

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
      aria-label="Tzu matches contract terms from Confluence with issue history from Jira and replies from Jira Service Management. It identifies on-time, missed and unverified replies."
    >
      <svg className="connections" viewBox="0 0 1200 270" preserveAspectRatio="none" aria-hidden>
        {connections.map((paths) => (
          <g key={paths[0]}>
            {paths.map((d) => (
              <g key={d}>
                <path d={d} />
                <path className="signal" d={d} pathLength="1" />
              </g>
            ))}
          </g>
        ))}
      </svg>
      <img className="terms-sheet" src="/contract.svg" width="180" height="210" alt="" />
      <div className="flow-sources">
        <div>
          <img width="32" height="32" src={confluenceIcon} alt="" />
          <span>Confluence</span>
        </div>
        <div>
          <img width="32" height="32" src={jiraIcon} alt="" />
          <span>Jira</span>
        </div>
        <div>
          <img width="32" height="32" src={jiraServiceManagementIcon} alt="" />
          <span>Jira Service Management</span>
        </div>
      </div>
      <div className="flow-tzu" />
      <div className="flow-results">
        <div>
          <CircleCheck />
          <span>On time</span>
        </div>
        <div>
          <ClockAlert />
          <span>Missed</span>
        </div>
        <div>
          <CircleHelp />
          <span>Unverified</span>
        </div>
      </div>
    </div>
  )
}
