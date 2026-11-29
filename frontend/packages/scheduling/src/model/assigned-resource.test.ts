import { expect, it } from 'vitest'
import { toModel } from './aps-mapper'
import { assignedResource } from './assigned-resource'
import { samplePlan } from './fixtures'

it('rebuilds saved equipment dimensions from the destination and prefers directory labels', () => {
  const model = toModel(samplePlan)
  const previous = model.tasks.find((task) => task.id === 'a1')!
  const next = model.tasks.find((task) => task.id === 'a2')!
  previous.dimensions = {
    workCenter: { id: 'WC-001', label: '旧中心' },
    device: { id: 'dev-1', label: '旧设备' },
    productionLine: { id: 'line-1', label: '旧产线' },
    workshop: { id: 'shop-1', label: '旧车间' },
  }
  next.resourceId = 'dev-2'
  next.dimensions = {
    workCenter: { id: 'WC-002', label: 'WC-002' },
    device: { id: 'dev-2', label: '二号机床' },
    productionLine: { id: 'line-2', label: '二号线' },
    workshop: { id: 'shop-2', label: 'shop-2' },
  }
  model.groupValues = {
    workCenter: [{ id: 'WC-002', label: '二号工作中心' }],
    workshop: [{ id: 'shop-2', label: '焊接车间' }],
  }
  expect(assignedResource(model, previous, 'dev-2', undefined, 'WC-002').dimensions).toEqual({
    workCenter: { id: 'WC-002', label: '二号工作中心' },
    device: { id: 'dev-2', label: '二号机床' },
    productionLine: { id: 'line-2', label: '二号线' },
    workshop: { id: 'shop-2', label: '焊接车间' },
  })
})
