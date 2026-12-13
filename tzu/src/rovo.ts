import { rovo } from '@/agent/rovo-adapter'

export const readContract = rovo('read_contract')
export const gatherContext = rovo('gather_context')
export const simulate = rovo('simulate')
export const optimize = rovo('optimize')
export const generateReport = rovo('generate_report')
