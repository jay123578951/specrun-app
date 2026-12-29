import { describe, expect, it } from 'vitest'
import { parseHexColor } from './hex-color'

describe('parseHexColor', () => {
  it('解析 #rrggbb', () => {
    expect(parseHexColor('#060607')).toEqual({ r: 6, g: 6, b: 7 })
  })

  it('去掉前後空白（getComputedStyle().getPropertyValue() 對 CSS 自訂屬性常回傳帶空白的值）', () => {
    expect(parseHexColor('  #82b4c9  ')).toEqual({ r: 130, g: 180, b: 201 })
  })

  it('沒有前導 # 也能解析', () => {
    expect(parseHexColor('82b4c9')).toEqual({ r: 130, g: 180, b: 201 })
  })
})
