import { describe, expect, it } from 'vitest'

import * as mobile from './index'

// Canonical mobile components in Appendix A6 of the NvUI naming map.
const NV_ALL = [
  'NvActionSheet',
  'NvAppShellMobile',
  'NvBottomSheet',
  'NvCell',
  'NvCellGroup',
  'NvFab',
  'NvInfiniteList',
  'NvListRow',
  'NvMobileAvatar',
  'NvMobileBadge',
  'NvMobileButton',
  'NvMobileCheckbox',
  'NvMobileCollapse',
  'NvMobileDatePicker',
  'NvMobileDialog',
  'NvMobileDivider',
  'NvMobileDropdownMenu',
  'NvMobileDropdownMenuItem',
  'NvMobileEmpty',
  'NvMobileErrorRetry',
  'NvMobileGrid',
  'NvMobileImage',
  'NvMobileInput',
  'NvMobileProgress',
  'NvMobileRadioGroup',
  'NvMobileRadioItem',
  'NvMobileRate',
  'NvMobileResult',
  'NvMobileSkeleton',
  'NvMobileSlider',
  'NvMobileSteps',
  'NvMobileSwitch',
  'NvMobileTabs',
  'NvMobileTag',
  'NvMobileToast',
  'NvNavBar',
  'NvNoticeBar',
  'NvNumberKeyboard',
  'NvPicker',
  'NvPullRefresh',
  'NvScanBar',
  'NvSearchBar',
  'NvStepper',
  'NvSwipeCell',
  'NvSwiper',
  'NvSwiperItem',
  'NvTabBar',
  'NvVirtualList',
] as const
const OLD_ALL = [
  'ActionSheet',
  'AppShellMobile',
  'Badge',
  'BottomSheet',
  'Cell',
  'CellGroup',
  'Collapse',
  'Divider',
  'DropdownMenu',
  'DropdownMenuItem',
  'Empty',
  'Fab',
  'InfiniteList',
  'ListRow',
  'MobileAvatar',
  'MobileButton',
  'MobileCheckbox',
  'MobileDatePicker',
  'MobileDialog',
  'MobileGrid',
  'MobileImage',
  'MobileInput',
  'MobileProgress',
  'MobileRadioGroup',
  'MobileRadioItem',
  'MobileSkeleton',
  'MobileSlider',
  'MobileSwitch',
  'MobileTabs',
  'MobileToast',
  'NavBar',
  'NoticeBar',
  'NumberKeyboard',
  'Picker',
  'PullRefresh',
  'Rate',
  'Result',
  'ScanBar',
  'SearchBar',
  'Stepper',
  'Steps',
  'SwipeCell',
  'Swiper',
  'SwiperItem',
  'TabBar',
  'Tag',
  'VirtualList',
]

describe('NvUI mobile Appendix A6 public exports', () => {
  it('exports every canonical mobile component and no extra Nv names', () => {
    const names = Object.keys(mobile).filter((name) => name.startsWith('Nv'))
    expect(names.sort()).toEqual([...NV_ALL].sort())
    for (const name of NV_ALL) expect.soft(mobile[name], name).toBeDefined()
  })

  it('excludes the retired aliases from the public entry', () => {
    const names = Object.keys(mobile)
    expect(names.filter((name) => OLD_ALL.includes(name))).toEqual([])
  })

  it('keeps the supported non-component exports', () => {
    expect(mobile.cn).toBeTypeOf('function')
    expect(mobile.MOBILE_OVERLAY_TARGET).toBeDefined()
  })
})
