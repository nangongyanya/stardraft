import { describe, expect, it } from 'vitest'
import {
  ADVANCED_TOUR_STEPS,
  BASE_TOUR_STEPS,
  SAMPLE_WORK_TITLE,
  clampTourProgress,
  nextStepIndex,
  prevStepIndex,
  progressLabel,
  shouldPromptResume,
  tourSteps,
} from '../../src/core/tour-steps'

describe('tour-steps', () => {
  it('基础引导六步、高级引导三步，锚点各不相同', () => {
    expect(BASE_TOUR_STEPS).toHaveLength(6)
    expect(ADVANCED_TOUR_STEPS).toHaveLength(3)
    const anchors = BASE_TOUR_STEPS.flatMap((step) => (step.anchor === null ? [] : [step.anchor]))
    expect(new Set(anchors).size).toBe(anchors.length)
    expect(tourSteps('base')).toBe(BASE_TOUR_STEPS)
    expect(tourSteps('advanced')).toBe(ADVANCED_TOUR_STEPS)
  })

  it('只有最后一步的主按钮是「完成」', () => {
    expect(BASE_TOUR_STEPS.slice(0, -1).every((step) => step.primary === '下一步')).toBe(true)
    expect(BASE_TOUR_STEPS.at(-1)?.primary).toBe('完成')
    expect(ADVANCED_TOUR_STEPS.at(-1)?.primary).toBe('完成')
  })

  it('前进到末步后返回 null，回退不越界', () => {
    expect(nextStepIndex('base', 0)).toBe(1)
    expect(nextStepIndex('base', 4)).toBe(5)
    expect(nextStepIndex('base', 5)).toBeNull()
    expect(prevStepIndex(0)).toBe(0)
    expect(prevStepIndex(3)).toBe(2)
  })

  it('进度文案形如 1 / 6', () => {
    expect(progressLabel('base', 0)).toBe('1 / 6')
    expect(progressLabel('advanced', 2)).toBe('3 / 3')
  })

  it('越界进度被夹回合法范围', () => {
    expect(clampTourProgress('base', { completed: false, stepIndex: 99 })).toEqual({
      completed: false,
      stepIndex: 5,
    })
    expect(clampTourProgress('base', { completed: false, stepIndex: -3 })).toEqual({
      completed: false,
      stepIndex: 0,
    })
  })

  it('未完成且停在中间才提示继续', () => {
    expect(shouldPromptResume({ completed: false, stepIndex: 0 })).toBe(false)
    expect(shouldPromptResume({ completed: false, stepIndex: 2 })).toBe(true)
    expect(shouldPromptResume({ completed: true, stepIndex: 2 })).toBe(false)
  })

  it('示例作品标题带「可随时删除」', () => {
    expect(SAMPLE_WORK_TITLE).toContain('可随时删除')
  })
})
