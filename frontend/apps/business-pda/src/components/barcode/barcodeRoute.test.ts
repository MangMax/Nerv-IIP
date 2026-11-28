import type { BusinessConsoleBarcodeResolveCandidate } from '@nerv-iip/api-client'
import { describe, expect, it } from 'vitest'

import { barcodeCandidateRoute } from './barcodeRoute'

function candidate(
  objectType: string,
  strongIds: Record<string, string>,
): BusinessConsoleBarcodeResolveCandidate {
  return { objectType, strongIds }
}

const routeForMes = (target: BusinessConsoleBarcodeResolveCandidate) =>
  barcodeCandidateRoute(target, (permission) => permission.startsWith('business.mes.'))

describe('barcodeCandidateRoute', () => {
  it('maps a work order strong ID to the server-revalidating report page', () => {
    expect(routeForMes(candidate('mes-work-order', { workOrderId: ' WO-1 ' }))).toEqual({
      path: '/mes/report',
      query: { workOrderId: 'WO-1' },
    })
  })

  it('requires both strong IDs before routing an MES operation', () => {
    expect(
      routeForMes(candidate('mes-operation', { workOrderId: 'WO-1', operationTaskId: 'OP-1' })),
    ).toEqual({
      path: '/mes/operation',
      query: { workOrderId: 'WO-1', operationTaskId: 'OP-1' },
    })
    expect(routeForMes(candidate('mes-operation', { operationTaskId: 'OP-1' }))).toBeNull()
    expect(routeForMes(candidate('mes-operation', { workOrderId: 'WO-1' }))).toBeNull()
  })

  it('does not route targets that cannot revalidate the strong ID or blank IDs', () => {
    expect(routeForMes(candidate('equipment-device', { deviceAssetId: 'DEV-1' }))).toBeNull()
    expect(
      routeForMes(candidate('mes-material-issue-request', { materialIssueRequestId: 'MI-1' })),
    ).toBeNull()
    expect(routeForMes(candidate('mes-work-order', { workOrderId: '  ' }))).toBeNull()
  })
  it('routes a device to point inspection or the authorized work order list', () => {
    const deviceAssetId = '019f0000-0000-7000-8000-000000000302'
    const device = candidate('equipment-device', { deviceAssetId })
    expect(
      barcodeCandidateRoute(device, (code) => code === 'business.maintenance.plans.read'),
    ).toEqual({
      path: '/equipment/inspect',
      query: { deviceAssetId },
    })
    const workOrdersRead = 'business.maintenance.work-orders.read'
    const resourcesRead = 'business.masterdata.resources.read'
    expect(
      barcodeCandidateRoute(device, (code) => [workOrdersRead, resourcesRead].includes(code)),
    ).toEqual({
      path: '/equipment/work-orders',
      query: { deviceAssetId },
    })
    expect(barcodeCandidateRoute(device, (code) => code === workOrdersRead)).toBeNull()
  })

  it('does not open production routes for a warehouse user', () => {
    expect(
      barcodeCandidateRoute(
        candidate('mes-work-order', { workOrderId: 'WO-1' }),
        (code) => code === 'business.wms.receipts.read',
      ),
    ).toBeNull()
  })
})
