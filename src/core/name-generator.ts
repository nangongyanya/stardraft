import {
  COMPOUND_SURNAMES,
  GIVEN_NAMES,
  SURNAMES,
  type NameGender,
  type NameStyle,
} from './name-data'

export interface NameGeneratorOptions {
  gender?: 'any' | 'male' | 'female'
  style?: 'any' | 'ancient' | 'modern'
  count?: number
  randomInt?: (maxExclusive: number) => number
}

export interface GeneratedName {
  name: string
  surname: string
  givenName: string
  gender: NameGender
  style: NameStyle
}

export function defaultRandomInt(maxExclusive: number): number {
  if (!Number.isInteger(maxExclusive) || maxExclusive <= 0) {
    throw new RangeError('随机数上限必须为正整数')
  }
  if (maxExclusive <= 0x1_0000_0000) {
    const buffer = new Uint32Array(1)
    globalThis.crypto.getRandomValues(buffer)
    const value = buffer[0] ?? 0
    // Rejection sampling for an unbiased result.
    const limit = Math.floor(0x1_0000_0000 / maxExclusive) * maxExclusive
    if (value < limit) return value % maxExclusive
  }
  const buffer = new Uint32Array(1)
  globalThis.crypto.getRandomValues(buffer)
  return (buffer[0] ?? 0) % maxExclusive
}

export function generateNames(options: NameGeneratorOptions = {}): GeneratedName[] {
  const gender = options.gender ?? 'any'
  const style = options.style ?? 'any'
  const count = options.count ?? 10
  const randomInt = options.randomInt ?? defaultRandomInt
  if (!Number.isInteger(count) || count < 1) throw new RangeError('生成数量必须为正整数')

  const styles: NameStyle[] = style === 'any' ? ['ancient', 'modern'] : [style]
  const genders: NameGender[] =
    gender === 'any' ? ['male', 'female', 'neutral'] : [gender, 'neutral']
  const surnames = [...SURNAMES, ...COMPOUND_SURNAMES]
  const candidates: GeneratedName[] = []
  const seen = new Set<string>()
  for (const styleKey of styles) {
    for (const genderKey of genders) {
      for (const surname of surnames) {
        for (const givenName of GIVEN_NAMES[styleKey][genderKey]) {
          const name = surname + givenName
          if (seen.has(name)) continue
          seen.add(name)
          candidates.push({ name, surname, givenName, gender: genderKey, style: styleKey })
        }
      }
    }
  }
  if (candidates.length < count) {
    throw new Error('名字库中没有足够的不重复组合')
  }
  for (let index = 0; index < count; index += 1) {
    const bound = candidates.length - index
    const offset = randomInt(bound)
    if (!Number.isInteger(offset) || offset < 0 || offset >= bound) {
      throw new RangeError('随机数超出范围')
    }
    const pick = index + offset
    const chosen = candidates[pick]
    const current = candidates[index]
    if (chosen === undefined || current === undefined) throw new Error('姓名生成失败')
    candidates[index] = chosen
    candidates[pick] = current
  }
  return candidates.slice(0, count)
}
